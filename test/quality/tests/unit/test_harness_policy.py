"""Harness policy: agents cannot reach production, CI runs the Docker gate once,
risk levels and content guards hold. These tests read the versioned contract files."""
import importlib.util, json, os, re, subprocess
from pathlib import Path
import pytest, yaml

ROOT=next(p for p in Path(__file__).resolve().parents if (p/'projects.json').is_file())
WORKFLOWS=ROOT/'.github/workflows'
RETIRED_WORKFLOWS=Path(__file__).parent/'fixtures/retired-workflows'


def load(name,path):
    spec=importlib.util.spec_from_file_location(name,ROOT/path)
    module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
    return module


# Every Railway MCP tool known on 2026-11-07. A new tool must be classified here.
RAILWAY_READ={
    'whoami','list-projects','list-services','list-deployments','list-domains','list-traces',
    'get-status','get-logs','get-deployment-diagnosis','get-service-metrics','get-trace','get-tracing',
    'http-error-rate','http-requests','http-response-time','search-docs','fetch-docs',
}
RAILWAY_NOT_ALLOWED={
    # Writes, deploys and configuration changes.
    'accept-deploy','connect-service-source','create-bucket','create-deployment','create-function',
    'create-project','create-service','create-tcp-proxy','create-volume','create-webhook','delete-bucket',
    'delete-domain','delete-feature-flag','delete-service','delete-tcp-proxy','delete-volume','delete-webhook',
    'deploy-template','generate-domain','purge-cdn-cache','railway-agent','redeploy','reset-bucket-credentials',
    'restart-service','retry-domain-certificate','set-beta-feature','set-feature-flag','set-service-tracing',
    'set-variables','test-webhook','update-bucket','update-domain','update-function-source-code',
    'update-service','update-volume','update-webhook',
    # Reads that expose secrets.
    'list-variables','get-bucket-credentials',
}


def settings():
    return json.loads((ROOT/'.claude/settings.json').read_text())['permissions']


def test_railway_mcp_writes_and_secret_reads_are_denied_and_only_reads_allowed():
    permissions=settings()
    deny,allow=set(permissions['deny']),set(permissions.get('allow',[]))
    missing=sorted(t for t in RAILWAY_NOT_ALLOWED if 'mcp__railway__'+t not in deny)
    assert not missing, f'Railway MCP tools not denied: {missing}'
    allowed=sorted(a.removeprefix('mcp__railway__') for a in allow if a.startswith('mcp__railway__'))
    assert set(allowed)<=RAILWAY_READ, f'non-read Railway tools allowed: {set(allowed)-RAILWAY_READ}'
    assert not any(a in ('mcp__railway','mcp__railway__*') for a in allow|set(permissions.get('ask',[])))
    assert not deny & allow


@pytest.mark.parametrize('command',['up','deploy','redeploy','down','ssh','run','shell','connect','variables',
                                    'service','environment','link','add','delete','volume','domain'])
def test_railway_cli_subcommands_that_change_or_open_production_are_denied(command):
    assert f'Bash(railway {command} *)' in settings()['deny']


def test_production_make_targets_and_confirmation_are_denied_to_agents():
    deny=settings()['deny']
    assert 'Bash(make prod-*)' in deny and 'Bash(CONFIRM_PRODUCTION=*)' in deny
    assert 'Bash(gh pr merge *)' in deny


def make_targets():
    text=(ROOT/'Makefile').read_text()
    return {m.group(1):m.group(2) for m in re.finditer(r'^([A-Za-z0-9_-]+):([^=\n]*)$',text,re.M)}


def test_every_target_that_reaches_production_requires_prod_guard():
    text=(ROOT/'Makefile').read_text()
    targets=make_targets()
    for name,body in re.findall(r'^([A-Za-z0-9_-]+):[^\n]*\n((?:\t[^\n]*\n)+)',text,re.M):
        if re.search(r'railway\s+(ssh|up|run|variables|connect)|ONIX_SYNC_URL|test/integracion/production',body):
            assert name.startswith('prod-') and 'prod-guard' in targets[name], name
    assert not {'verify','sync','test-production','clean-production','test-erp-production'} & set(targets)


def prod_guard_script():
    """The prod-guard recipe as a shell script, so the test does not need make."""
    text=(ROOT/'Makefile').read_text()
    body=re.search(r'^prod-guard:\n((?:\t[^\n]*\n)+)',text,re.M).group(1)
    return '\n'.join(line.strip().lstrip('@').replace('$$','$') for line in body.splitlines())


def test_prod_guard_blocks_without_confirmation_and_without_a_terminal():
    env={k:v for k,v in os.environ.items() if k!='CONFIRM_PRODUCTION'}
    script=['bash','-c','set -e\n'+prod_guard_script()]
    blocked=subprocess.run(script,stdin=subprocess.DEVNULL,capture_output=True,text=True,env=env)
    assert blocked.returncode and 'PROD_BLOCKED' in blocked.stdout
    confirmed=subprocess.run(script,stdin=subprocess.DEVNULL,capture_output=True,text=True,env={**env,'CONFIRM_PRODUCTION':'yes'})
    assert confirmed.returncode and 'terminal interactiva' in confirmed.stdout


def test_production_e2e_suite_and_railway_deployer_agent_are_gone():
    assert not (ROOT/'test/integracion/production').exists()
    assert not (ROOT/'apps/libreria/.claude/agents/railway-deployer.md').exists()
    assert not (ROOT/'apps/libreria/.specify').exists()
    assert not list((ROOT/'apps/libreria/.claude').glob('skills/speckit*'))
    for agent in (ROOT/'apps/libreria/.claude/agents').glob('*.md'):
        text=agent.read_text()
        assert 'gh pr merge' not in text and 'set_variables' not in text and 'set-variables' not in text, agent.name


def test_monitoring_deploy_script_refuses_without_confirmation():
    result=subprocess.run(['python3',str(ROOT/'apps/monitoring/deploy-service.py'),'grafana','--project','x','--environment','y'],
                          stdin=subprocess.DEVNULL,capture_output=True,text=True,env={k:v for k,v in os.environ.items() if k!='CONFIRM_PRODUCTION'})
    assert result.returncode and 'PROD_BLOCKED' in (result.stdout+result.stderr)


# ---- CI: one Docker gate, pinned actions, labels never cancel verify-pr -------------

def retired_workflow(name):
    data=yaml.safe_load((RETIRED_WORKFLOWS/name).read_text())
    data['on']=data.pop(True,data.get('on'))
    return data


def test_every_action_is_pinned_to_a_full_commit_sha():
    for path in [*WORKFLOWS.glob('*.yml'), *RETIRED_WORKFLOWS.glob('*.yml')]:
        for uses in re.findall(r'^\s*-?\s*uses:\s*(\S+)',path.read_text(),re.M):
            assert uses.startswith('./') or re.fullmatch(r'[\w.-]+/[\w./-]+@[0-9a-f]{40}',uses), f'{path.name}: {uses}'


def test_only_smoke_and_dora_are_installed_as_workflows():
    assert {path.name for path in WORKFLOWS.iterdir() if path.suffix in {'.yml', '.yaml'}} == {
        'smoke.yml', 'dora.yml',
    }


def test_retired_quality_and_manual_workflow_contracts():
    automatic = retired_workflow('quality.yml')
    assert set(automatic['on']) == {'push', 'pull_request'}
    assert set(automatic['jobs']['verify-pr']['needs']) == {'quality-gate','unit-coverage','baseline-approval'}
    assert automatic['jobs']['verify-pr']['if'] == 'always()'
    approval = automatic['jobs']['baseline-approval']
    assert approval['if'] == "needs.unit-coverage.outputs.baseline_approval == 'true'"
    assert approval['uses'] == './.github/workflows/baseline-approval.yml'
    assert approval['permissions'] == {'pull-requests': 'read'}
    manual = retired_workflow('verify-full.yml')
    assert set(manual['on']) == {'workflow_dispatch'}
    assert 'make verify-full' in str(manual['jobs']['verify-full']['steps'])
    assert 'Quality' in retired_workflow('project-status.yml')['on']['workflow_run']['workflows']


def test_automatic_jobs_use_the_base_policy_and_never_select_full():
    body = (RETIRED_WORKFLOWS/'quality.yml').read_text()
    assert 'make qa-pr-check BASE="$BASE_SHA"' in body
    assert 'pr_gate.py plan --base "$BASE_SHA"' in body
    for forbidden in ('make verify-full','make qa-ci','QA_PATH=full','--path full'):
        assert forbidden not in body
    policy = (ROOT/'.agent-workflow/test_scope.py').read_text()
    assert "git(root, 'show', ancestor + ':.agent-workflow/diff_guard.py')" in policy


# ---- Risk levels ---------------------------------------------------------------

risk=load('agent_risk','.agent-workflow/risk.py')
CONFIG=risk.load_config(str(ROOT))


@pytest.mark.parametrize('path,level',[
    ('docs/harness-agentes.md','low'),
    ('apps/libreria/frontends/literaria/src/modules/home/components/hero.tsx','normal'),
    ('apps/libreria/frontends/segundazo/src/lib/data/products.ts','normal'),
    ('apps/libreria/backend/src/api/store/products/route.ts','normal'),
    ('apps/catalogo-libros/src/akeneo-mapping.mjs','normal'),
    ('apps/enriquecimiento-editorial/extractor.py','normal'),
    ('apps/integraciones/n8n/workflows/sync.json','normal'),
    ('apps/libreria/frontends/literaria/src/app/[countryCode]/(checkout)/checkout/page.tsx','critical'),
    ('apps/libreria/frontends/literaria/src/app/[countryCode]/auth/login/page.tsx','critical'),
    ('apps/libreria/frontends/filosofica/src/modules/checkout/components/payment.tsx','critical'),
    ('apps/libreria/frontends/literaria/src/app/api/mercadopago/route.ts','critical'),
    ('apps/libreria/backend/src/api/store/mercadopago/sessions/[id]/route.ts','critical'),
    ('apps/libreria/backend/src/api/store/bookstore-auth/route.ts','critical'),
    ('apps/libreria/backend/src/api/store/customers/me/active-cart/route.ts','critical'),
    ('apps/libreria/backend/src/modules/wishlist/service.ts','critical'),
    ('apps/libreria/backend/src/modules/wishlist/migrations/Migration1.ts','critical'),
    ('apps/libreria/mercadopago/src/index.ts','critical'),
    ('apps/inventario/bookstore_imports/hooks.py','critical'),
    ('apps/enriquecimiento-editorial/Makefile','critical'),
    ('apps/libreria/frontends/literaria/AGENTS.md','critical'),
    ('.agent-workflow/diff_guard.py','critical'),
    ('agent-risk.yml','critical'),
    ('test/quality/budgets.json','critical'),
    ('apps/monitoring/agent/preload.cjs','critical'),
    ('some/new/unclassified.file','critical'),
])
def test_risk_levels(path,level):
    assert risk.classify_files([path],CONFIG)['level']==level


def test_risk_config_matches_codeowners():
    assert subprocess.run(['python3',str(ROOT/'.agent-workflow/risk.py'),'validate','--root',str(ROOT),'--strict'],capture_output=True).returncode==0


# ---- diff_guard ------------------------------------------------------------------

guard=load('diff_guard','.agent-workflow/diff_guard.py')


def rules(rows,added):
    return sorted({f['rule'] for f in guard.findings(rows,added)})


@pytest.mark.parametrize('line',[
    "it.skip('pays', async () => {})","test.only('x', () => {})","describe.skip('suite', () => {})",
    "xit('legacy', () => {})","@pytest.mark.skip(reason='flaky')","@pytest.mark.xfail",
    "pytest.skip('later')","@unittest.skip('no')","test.fixme('broken')",'"test": "jest --passWithNoTests"',
])
def test_skip_and_focus_markers_force_critical(line):
    assert rules([('M','apps/libreria/frontends/literaria/src/x.test.ts')],{'apps/libreria/frontends/literaria/src/x.test.ts':[line]})==['skip-marker']


def test_ordinary_lines_and_words_do_not_trigger():
    lines=["const skipped = items.filter(Boolean)","it('renders', () => {})","// we only test the happy path here","SELECT * FROM books"]
    assert rules([('M','apps/catalogo-libros/src/a.mjs')],{'apps/catalogo-libros/src/a.mjs':lines})==[]


@pytest.mark.parametrize('path',['apps/libreria/frontends/literaria/test/cart.test.mjs','apps/enriquecimiento-editorial/tests/test_extract.py',
                                 'apps/catalogo-libros/src/__tests__/a.spec.ts'])
def test_deleted_tests_force_critical(path):
    assert rules([('D',path)],{})==['deleted-test']


def test_test_moved_out_of_a_test_path_counts_as_deleted():
    output='R100\0apps/x/tests/test_a.py\0apps/x/legacy/a.py\0'
    assert rules(guard.parse_name_status(output),{})==['deleted-test']


@pytest.mark.parametrize('path',['apps/libreria/frontends/literaria/eslint.config.mjs','apps/libreria/frontends/literaria/tsconfig.json',
                                 'apps/libreria/backend/jest.config.js','test/quality/budgets.json','test/quality/baselines/home-390x844.png',
                                 'apps/enriquecimiento-editorial/pyproject.toml'])
def test_check_configuration_changes_force_critical(path):
    assert rules([('M',path)],{})==['check-config']


@pytest.mark.parametrize('line',['DROP TABLE wishlist;','ALTER TABLE book DROP COLUMN isbn;','TRUNCATE orders;',
                                 'ALTER TABLE book RENAME COLUMN a TO b;','ALTER COLUMN price SET NOT NULL',"this.addSql('drop table if exists x')".upper()])
def test_destructive_ddl_forces_critical(line):
    assert rules([('M','apps/catalogo-libros/schema/x.sql')],{'apps/catalogo-libros/schema/x.sql':[line]})==['destructive-ddl']


def test_added_lines_parser_reads_new_paths_only():
    patch='diff --git a/a.ts b/a.ts\n--- a/a.ts\n+++ b/a.ts\n@@ -1 +1 @@\n-it.skip(1)\n+it.only(2)\n--- a/gone.ts\n+++ /dev/null\n'
    assert guard.added_lines(patch)=={'a.ts':['it.only(2)']}


def test_diff_guard_on_a_real_repository(tmp_path):
    run=lambda *a:subprocess.run(['git','-C',str(tmp_path),*a],check=True,capture_output=True,text=True)
    run('init','-q','-b','main');run('config','user.email','t@example.com');run('config','user.name','t')
    (tmp_path/'tests').mkdir();(tmp_path/'tests/test_a.py').write_text('def test_a():\n    assert 1\n')
    run('add','.');run('commit','-qm','base')
    (tmp_path/'tests/test_a.py').write_text('import pytest\n@pytest.mark.skip\ndef test_a():\n    assert 1\n')
    run('checkout','-qb','change');run('commit','-qam','skip')
    found=guard.collect(str(tmp_path),'main','change')
    assert [f['rule'] for f in found]==['skip-marker']
    assert guard.collect(str(tmp_path),'main','main')==[]


# ---- wait_check --------------------------------------------------------------------

wait=load('wait_check','.agent-workflow/wait_check.py')


def test_wait_check_decisions():
    assert wait.decide([])[0]=='wait'
    assert wait.decide([{'status':'in_progress'}])[0]=='wait'
    assert wait.decide([{'status':'completed','conclusion':'success'}])[0]=='pass'
    for conclusion in ('failure','cancelled','timed_out','skipped','neutral','action_required'):
        assert wait.decide([{'status':'completed','conclusion':conclusion}])[0]=='fail'
    rerun=[{'id':1,'started_at':'2026-11-07T10:00:00Z','status':'completed','conclusion':'failure'},
           {'id':2,'started_at':'2026-11-07T11:00:00Z','status':'completed','conclusion':'success'}]
    assert wait.decide(rerun)[0]=='pass'


def test_wait_check_polls_until_success_and_times_out(monkeypatch,capsys):
    monkeypatch.setenv('GITHUB_TOKEN','t')
    answers=iter([[],[{'status':'queued'}],[{'status':'completed','conclusion':'success'}]])
    assert wait.main(['--sha','abc1234','--repo','o/r','--interval','0'],sleep=lambda s:None,fetcher=lambda *a:next(answers))==0
    clock=iter(range(0,10**6,1000))
    assert wait.main(['--sha','abc1234','--repo','o/r','--timeout-minutes','1'],sleep=lambda s:None,now=lambda:next(clock),fetcher=lambda *a:[])==1
    assert 'VERIFY_FAIL' in capsys.readouterr().out


def test_wait_check_without_token_is_verify_env(monkeypatch,capsys):
    monkeypatch.delenv('GITHUB_TOKEN',raising=False);monkeypatch.delenv('GH_TOKEN',raising=False)
    assert wait.main(['--sha','abc','--repo','o/r'])==1
    assert capsys.readouterr().out.startswith('VERIFY_ENV')
