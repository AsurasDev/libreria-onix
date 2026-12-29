import importlib.util, json, sys
from types import SimpleNamespace
from pathlib import Path
import pytest
from PIL import Image

ROOT=next(p for p in Path(__file__).resolve().parents if (p/'projects.json').is_file())
RETIRED_WORKFLOWS = Path(__file__).parent / 'fixtures/retired-workflows'
sys.path.insert(0,str(ROOT/'test'))
from quality.visual import compare


def test_visual_comparison_rejects_a_real_difference_and_missing_baseline(tmp_path):
    a,b=tmp_path/'actual.png',tmp_path/'expected.png'
    Image.new('RGB',(100,100),'white').save(a)
    with pytest.raises(AssertionError,match='Falta referencia'):compare(a,b,tmp_path/'diff.png')
    Image.new('RGB',(100,100),'black').save(b)
    with pytest.raises(AssertionError,match='Regresión visual'):compare(a,b,tmp_path/'diff.png')
    assert (tmp_path/'diff.png').exists()
    Image.new('RGB',(100,100),'white').save(b)
    assert compare(a,b,tmp_path/'diff.png')==0
    assert not (tmp_path/'diff.png').exists()

from quality.pr_gate import valid_receipt, REQUIRED


def test_pr_receipt_requires_all_suites_exact_sources_scope_and_freshness():
    receipt={'source_hash':'abc','path':'core','passed':REQUIRED,'finished_at':100}
    assert valid_receipt(receipt,'abc','core',now=101)
    assert not valid_receipt(receipt,'changed','core',now=101)
    assert not valid_receipt(receipt,'abc','catalog',now=101)
    assert not valid_receipt(receipt,'abc','core',now=100+86401)
    assert not valid_receipt({**receipt,'passed':['e2e']},'abc','core',now=101)
    assert valid_receipt({**receipt,'path':'full'},'abc','catalog',now=101)


def test_changed_application_boundaries_select_observable_scenarios(monkeypatch):
    monkeypatch.syspath_prepend(str(ROOT/'.agent-workflow'))
    from test_scope import plan_paths, working_tree_reader
    read = working_tree_reader(ROOT)
    for path, mode, routes in (
        ('apps/libreria/frontends/literaria/src/app/page.tsx', 'integration', ['store-api']),
        ('apps/libreria/backend/src/workflows/inventory-book/sources.ts', 'integration', ['erp-channel']),
        ('apps/integraciones/n8n/workflows/01-onix-a-akeneo.json', 'integration', ['onix-event']),
        ('apps/inventario/scripts/commerce_bridge.py', 'integration', ['celesa-intake','erp-channel','erp-inventory-event']),
        ('test/quality/tests/integration/test_erp.py', 'integration', ['erp-channel','erp-inventory-event']),
        ('.github/workflows/quality.yml', 'component', []),
        ('apps/catalogo-libros/src/catalog-fixtures.mjs', 'integration', ['onix-event']),
    ):
        plan = plan_paths([path], read=read)
        assert plan['mode'] == mode
        assert plan.get('routes', []) == routes


@pytest.mark.parametrize('mode', ['monorepo', 'assembled', 'pinned'])
def test_pr_is_not_created_when_validation_fails(monkeypatch, tmp_path, mode):
    import quality.pr_gate as gate

    if mode != 'monorepo':
        manifest = tmp_path / 'test/quality/multirepo.json'
        manifest.parent.mkdir(parents=True)
        manifest.write_text('{}')
    monkeypatch.setattr(gate, 'ROOT', tmp_path)
    monkeypatch.setattr(sys, 'argv', ['pr_gate.py', 'create-pr'])
    monkeypatch.setattr(gate, 'clean', lambda repo: None)
    monkeypatch.setattr(gate, 'impact_plan', lambda base: {'version': 2, 'mode': 'integration'})

    def tracked_package(repo, *args):
        assert repo == tmp_path
        assert args == ('ls-files', '--', 'apps/libreria/backend/package.json')
        return '' if mode == 'pinned' else args[-1]

    calls = []
    commands = []
    monkeypatch.setattr(gate.subprocess, 'run', lambda *args, **kwargs: commands.append(args))

    def fail_standard(*args, **kwargs):
        calls.append('standard')
        raise RuntimeError('E2E falló')

    def fail_pinned(*args, **kwargs):
        calls.append('pinned')
        raise RuntimeError('E2E falló')

    monkeypatch.setattr(gate, 'git', tracked_package)
    monkeypatch.setattr(gate, 'validate_or_run', fail_standard)
    monkeypatch.setattr(gate, 'pinned_command', fail_pinned)
    with pytest.raises(RuntimeError, match='E2E falló'):
        gate.main()
    assert calls == ['pinned' if mode == 'pinned' else 'standard']
    assert not commands


def test_ci_excludes_release_branches_and_keeps_all_checks_for_other_prs():
    import yaml
    workflow=yaml.safe_load((RETIRED_WORKFLOWS / 'quality.yml').read_text())
    assert 'pull_request' in workflow['on']
    assert not workflow['on']['pull_request']
    job=workflow['jobs']['quality-gate']
    assert job['name']=='quality-gate'
    assert not job.get('continue-on-error')
    assert any('make qa-pr-check' in step.get('run','') for step in job['steps'])
    assert all(not step.get('continue-on-error') for step in job['steps'])
    # All five global thresholds remain mandatory on an explicit full run.
    for family in ('contract','integration','e2e','visual','performance'):
        assert family+'-coverage' in REQUIRED
        assert family+'_coverage.py' in (ROOT/'test/quality/pr_gate.py').read_text()
    makefile=(ROOT/'Makefile').read_text()
    assert 'test --suite performance --path $(QA_PATH)' in makefile
    runner=(ROOT/'test/quality/run.py').read_text()
    assert "suite not in ('contracts','integration','e2e','performance')" in runner
    for step in job['steps']:
        assert not step.get('continue-on-error')


@pytest.mark.parametrize('case', ['approved', 'old-comment', 'old-head', 'missing-label', 'bot', 'other-user'])
def test_visual_approval_requires_the_owner_and_current_sha_from_live_github_data(tmp_path, case):
    import os
    import subprocess
    import yaml
    checker = yaml.safe_load((RETIRED_WORKFLOWS / 'baseline-approval.yml').read_text())
    script = checker['jobs']['require-owner-approval']['steps'][0]['run']
    sha, old = 'a' * 40, 'b' * 40
    pr = {'state': 'open', 'head': {'sha': old if case == 'old-head' else sha},
          'labels': [] if case == 'missing-label' else [{'name': 'referencias-aprobadas'}]}
    comment = {'body': '/referencias-aprobadas ' + (old if case == 'old-comment' else sha),
               'author_association': 'OWNER',
               'user': {'id': 99 if case == 'other-user' else 42,
                        'type': 'Bot' if case == 'bot' else 'User'}}
    gh = tmp_path / 'gh'
    gh.write_text('#!/bin/sh\ncase "$*" in *issues/*) printf "%s" "$COMMENTS";;'
                  ' *pulls/*) printf "%s" "$PR";; *) exit 1;; esac\n')
    gh.chmod(0o755)
    env = {**os.environ, 'PATH': str(tmp_path) + os.pathsep + os.environ['PATH'],
           'PR': json.dumps(pr), 'COMMENTS': json.dumps([[], [comment]]),
           'GITHUB_REPOSITORY': 'example/books', 'PR_NUMBER': '101', 'PR_HEAD': sha, 'OWNER_ID': '42'}
    result = subprocess.run(['bash', '-c', script], env=env, capture_output=True, text=True)
    assert (result.returncode == 0) == (case == 'approved'), result.stdout + result.stderr


def test_ci_enforces_ninety_percent_coverage_for_every_application():
    import yaml
    workflow=yaml.safe_load((RETIRED_WORKFLOWS / 'quality.yml').read_text())
    job=workflow['jobs']['unit-coverage']
    assert job['name']=='unit-coverage-90'
    assert not job.get('if') and not job.get('continue-on-error')
    commands=[step.get('run') for step in job['steps']]
    measure=next(step for step in job['steps'] if step.get('name')=='Measure selected coverage')
    assert 'make coverage-deps' in measure['run']
    assert 'make coverage-unit COVERAGE_APPS=' in measure['run']
    manual=yaml.safe_load((RETIRED_WORKFLOWS / 'verify-full.yml').read_text())
    assert 'make verify-full' in str(manual)
    assert '$(MAKE) coverage-unit COVERAGE_APPS=' in (ROOT/'Makefile').read_text()
    upload=next(step for step in job['steps'] if 'upload-artifact' in step.get('uses',''))
    assert upload['with']['path']=='.local-quality/coverage/summary.json'
    assert upload['with']['if-no-files-found']=='error'
    diagnostics=next(step for step in job['steps'] if step.get('with',{}).get('name')=='unit-coverage-diagnostics')
    assert diagnostics['if']==f"failure() && steps.{measure['id']}.outcome == 'failure'"
    assert diagnostics['with']['include-hidden-files'] is True
    assert diagnostics['with']['path'].splitlines()==[
        '.local-quality/coverage/summary.json', '.local-quality/coverage/*/tests.log',
    ]
    makefile=(ROOT/'Makefile').read_text()
    assert 'test/unit-coverage/run.py --minimum 90 $(COVERAGE_APPS)' in makefile
    runner=(ROOT/'test/unit-coverage/run.py').read_text()
    assert "'function_minimum': args.minimum" in runner
    gate=(ROOT/'test/quality/pr_gate.py').read_text()
    assert "summary.get('function_minimum',0)>=COVERAGE_MINIMUM" in gate
    assert "row['functions']['covered']*100>=COVERAGE_MINIMUM*row['functions']['total']" in gate
    owners=(ROOT/'CODEOWNERS').read_text()
    assert '/test/unit-coverage/' in owners and '/.github/' in owners


def test_quality_runner_includes_make_for_entry_point_contracts():
    runner=(ROOT/'test/quality/docker/runner.Dockerfile').read_text()
    assert 'apt-get install -y --no-install-recommends make' in runner


def test_catalog_path_keeps_core_browser_and_contract_suites_selected():
    import subprocess
    paths=json.loads((ROOT/'test/quality/paths.json').read_text())
    result=subprocess.run([sys.executable,'-m','pytest','-c','test/quality/pytest.ini','test/quality/tests',
        '--collect-only','-q','--integration-path','catalog','-m',paths['catalog']['markers']],
        cwd=ROOT,check=True,capture_output=True,text=True)
    assert 'test_visual_page' in result.stdout
    assert 'test_book_content_json_contract' in result.stdout
    assert 'test_new_book_crosses_directus_akeneo_native_inventory_medusa_and_storefront' in result.stdout
    assert 'test_full_chain_to_purchase' not in result.stdout


@pytest.mark.parametrize('attributes',[
    'tests="0"', 'tests="1" skipped="1"', 'tests="1" failures="1"', 'tests="1" errors="1"',
])
def test_junit_gate_rejects_empty_skipped_or_failed_selected_tests(tmp_path,attributes):
    from quality.results import require_executed
    report=tmp_path/'result.xml'
    report.write_text(f'<testsuites><testsuite {attributes}/></testsuites>')
    with pytest.raises(RuntimeError,match='incompletos'):require_executed(report)


def test_junit_gate_accepts_executed_tests(tmp_path):
    from quality.results import require_executed
    report=tmp_path/'result.xml'
    report.write_text('<testsuites><testsuite tests="2" failures="0" errors="0" skipped="0"/></testsuites>')
    assert require_executed(report)['tests']==2


def test_pre_push_clears_git_local_environment_before_reading_monorepo(tmp_path):
    import os, subprocess
    repo=tmp_path/'component'
    subprocess.run(['git','init','-q',str(repo)],check=True)
    binaries=tmp_path/'bin';binaries.mkdir()
    python=binaries/'python3'
    python.write_text('#!/bin/sh\nprintf "%s\\n" "${GIT_DIR-unset}" "${GIT_WORK_TREE-unset}" "${GIT_INDEX_FILE-unset}" "$@"\n')
    python.chmod(0o755)
    env={**os.environ,'PATH':str(binaries)+os.pathsep+os.environ['PATH'],
         'GIT_DIR':str(repo/'.git'),'GIT_WORK_TREE':str(repo),'GIT_INDEX_FILE':str(repo/'.git/index')}
    result=subprocess.run([str(ROOT/'.githooks/pre-push')],cwd=repo,env=env,
                          check=True,capture_output=True,text=True)
    assert result.stdout.splitlines()==['unset','unset','unset',str(repo/'test/quality/pr_gate.py'),
                                       'pre-push','--repo',str(repo)]


def test_ci_uses_one_checkout_without_cross_repository_credentials():
    import yaml
    workflow=yaml.safe_load((RETIRED_WORKFLOWS / 'quality.yml').read_text())
    assert 'workflow_call' not in workflow['on']
    checkouts=[s for s in workflow['jobs']['quality-gate']['steps'] if s.get('uses','').startswith('actions/checkout@')]
    assert len(checkouts)==1
    assert not {'repository','token','submodules'} & set(checkouts[0].get('with',{}))
    assert 'SUBMODULES_READ_TOKEN' not in (RETIRED_WORKFLOWS / 'quality.yml').read_text()
    from quality.check_projects import check
    assert len(check())>=5


def test_monorepo_fingerprint_covers_nested_sources_and_ignores_local_credentials(tmp_path):
    import subprocess
    from quality.pr_gate import fingerprint
    def git(*args):return subprocess.check_output(['git','-C',str(tmp_path),*args],text=True).strip()
    git('init','-q');git('config','user.name','Quality');git('config','user.email','quality@example.com')
    (tmp_path/'.gitignore').write_text('.env\n')
    project=tmp_path/'app';project.mkdir();source=project/'file.txt';source.write_text('first')
    git('add','.');git('commit','-qm','initial')
    original=fingerprint(tmp_path)
    (tmp_path/'.env').write_text('LOCAL_ONLY=ignored')
    assert fingerprint(tmp_path)==original
    source.write_text('changed');assert fingerprint(tmp_path)!=original
    source.write_text('first');assert fingerprint(tmp_path)==original
    git('commit','--allow-empty','-qm','new revision')
    assert fingerprint(tmp_path)!=original
    head=git('rev-parse','HEAD')
    git('update-index','--add','--cacheinfo','160000,'+head+',legacy')
    with pytest.raises(RuntimeError,match='submódulos'):fingerprint(tmp_path)


def test_project_check_accepts_only_its_checkout_under_foreign_docker_ownership(tmp_path,monkeypatch):
    import subprocess
    from quality.check_projects import check
    subprocess.run(['git','init','-q',str(tmp_path)],check=True)
    project=tmp_path/'app';project.mkdir();(project/'source.txt').write_text('application source')
    (tmp_path/'projects.json').write_text(json.dumps({'projects':[{'path':'app'}]}))
    # Git's ownership test switch reproduces the Linux runner bind-mount case,
    # without changing the host filesystem's ownership or global Git settings.
    monkeypatch.setenv('GIT_TEST_ASSUME_DIFFERENT_OWNER','1')
    assert check(tmp_path)==[{'path':'app'}]


@pytest.mark.parametrize('github,runner',[('false',''),('true','self-hosted')])
def test_ci_disk_cleanup_refuses_local_and_self_hosted_machines(tmp_path,github,runner):
    import os,subprocess
    binaries=tmp_path/'bin';binaries.mkdir();marker=tmp_path/'mutation'
    for command in ['sudo','docker']:
        path=binaries/command
        path.write_text('#!/bin/sh\necho forbidden >> "$QUALITY_MUTATION_LOG"\n')
        path.chmod(0o755)
    env={**os.environ,'PATH':str(binaries)+os.pathsep+os.environ['PATH'],
         'GITHUB_ACTIONS':github,'QUALITY_HOSTED_RUNNER':runner,'RUNNER_OS':'Linux',
         'QUALITY_MUTATION_LOG':str(marker)}
    result=subprocess.run(['bash',str(ROOT/'test/quality/scripts/prepare-ci.sh')],env=env,capture_output=True,text=True)
    assert result.returncode==2
    assert 'solo está permitida' in result.stderr
    assert not marker.exists()


def test_deployment_inputs_must_be_tracked_even_when_present_but_ignored(tmp_path):
    import subprocess
    from quality.check_projects import check
    subprocess.run(['git','init','-q',str(tmp_path)],check=True)
    target=tmp_path/'app/telemetry/preload.cjs';target.parent.mkdir(parents=True)
    target.write_text('module.exports = {}')
    (tmp_path/'.gitignore').write_text('telemetry/\n')
    (tmp_path/'projects.json').write_text(json.dumps({'projects':[{'path':'app'}],
        'required_build_inputs':['app/telemetry/preload.cjs']}))
    with pytest.raises(RuntimeError,match='build versionada'):check(tmp_path)
    (tmp_path/'.gitignore').write_text('')
    subprocess.run(['git','-C',str(tmp_path),'add','app/telemetry/preload.cjs'],check=True)
    assert check(tmp_path)==[{'path':'app'}]


@pytest.mark.parametrize('path,record',[
    ('PROGRESS.md',True),('docs/validaciones/informe.md',True),
    ('docs/plantillas/akeneo-railway-template/ESTADO.md',True),
    ('docs/validaciones/sub/informe.md',False),('docs/validaciones/datos.json',False),
    ('apps/libreria/PROGRESS.md',False),('README.md',False),('AGENTS.md',True),
    ('apps/libreria/AGENTS.md',False),
    ('docs/adr/0001-decision.md',False),('docs/runbooks/production.md',False),
])
def test_only_named_record_documents_are_records(path,record):
    from quality.pr_gate import record_document
    assert record_document(path) is record


def test_receipt_survives_record_only_commits_and_nothing_else(tmp_path):
    import subprocess
    from quality import pr_gate as gate
    def git(*args):return subprocess.check_output(['git','-C',str(tmp_path),*args],text=True).strip()
    git('init','-q');git('config','user.name','Quality');git('config','user.email','quality@example.com')
    (tmp_path/'docs/validaciones').mkdir(parents=True)
    for name in ('AGENTS.md','PROGRESS.md','app.py','README.md','docs/validaciones/informe.md'):
        (tmp_path/name).write_text('first\n')
    git('add','.');git('commit','-qm','validated')
    receipt={'head':git('rev-parse','HEAD'),'record_free_hash':gate.record_free_fingerprint(tmp_path)}
    exact=gate.fingerprint(tmp_path)
    assert gate.record_only_update(receipt,tmp_path)

    (tmp_path/'AGENTS.md').write_text('updated instructions\n')
    git('commit','-qam','update repository instructions')
    assert gate.fingerprint(tmp_path)!=exact
    assert gate.record_only_update(receipt,tmp_path)

    (tmp_path/'PROGRESS.md').write_text('progress\n');(tmp_path/'docs/validaciones/informe.md').write_text('report\n')
    git('commit','-qam','record progress')
    assert gate.fingerprint(tmp_path)!=exact
    assert gate.record_only_update(receipt,tmp_path)

    (tmp_path/'docs/validaciones/nuevo.md').write_text('new report\n')
    assert gate.record_only_update(receipt,tmp_path)
    (tmp_path/'README.md').write_text('changed\n')
    assert not gate.record_only_update(receipt,tmp_path)
    git('checkout','--','README.md')
    (tmp_path/'notes.txt').write_text('untracked source\n')
    assert not gate.record_only_update(receipt,tmp_path)
    (tmp_path/'notes.txt').unlink()
    (tmp_path/'app.py').chmod(0o755)
    assert not gate.record_only_update(receipt,tmp_path)
    (tmp_path/'app.py').chmod(0o644)

    (tmp_path/'app.py').write_text('second\n');git('commit','-qam','code')
    assert not gate.record_only_update(receipt,tmp_path)
    git('reset','-q','--hard','HEAD~1')
    assert gate.record_only_update(receipt,tmp_path)

    # Rewritten history: same files, but the validated commit is no longer an ancestor.
    git('checkout','-q','--orphan','rewritten');git('commit','-qm','rewritten')
    assert gate.record_free_fingerprint(tmp_path)==receipt['record_free_hash']
    assert not gate.record_only_update(receipt,tmp_path)
    assert not gate.record_only_update({'head':receipt['head']},tmp_path)
    assert not gate.record_only_update({'record_free_hash':receipt['record_free_hash']},tmp_path)


def test_plan_comparison_ignores_only_record_paths():
    from quality.pr_gate import valid_receipt, without_records
    plan={'version':2,'mode':'integration','coverage':['backend'],'reasons':['AGENTS.md','PROGRESS.md','apps/x.ts']}
    receipt={'source_hash':'abc','path':'impact','passed':['impact','coverage'],'coverage_summary_sha256':'d',
             'finished_at':100,'plan':{**plan,'reasons':['apps/x.ts']}}
    assert without_records(plan)['reasons']==['apps/x.ts']
    assert valid_receipt(receipt,'abc','impact',now=101,plan=plan)
    assert not valid_receipt(receipt,'abc','impact',now=101,plan={**plan,'reasons':['apps/x.ts','apps/y.ts']})
    assert not valid_receipt(receipt,'abc','impact',now=101,plan={**plan,'coverage':['gate']})
    blocked={'version':2,'mode':'blocked','reasons':['Falta clasificar: PROGRESS.md']}
    assert without_records(blocked)==blocked and without_records(None) is None


@pytest.mark.parametrize('record_only',[True,False])
def test_gate_reuses_a_receipt_only_after_record_only_changes(record_only,tmp_path,monkeypatch,capsys):
    from quality import pr_gate as gate
    receipt=tmp_path/'receipt.json'
    stored={'source_hash':'validated','head':'h','record_free_hash':'r','path':'impact','passed':['impact','coverage'],
            'coverage_summary_sha256':'d','plan':{'version':2,'mode':'component','coverage':['gate'],'reasons':['a.py']},
            'finished_at':__import__('time').time()}
    receipt.write_text(json.dumps(stored))
    monkeypatch.setattr(gate,'RECEIPT',receipt)
    monkeypatch.setattr(gate,'fingerprint',lambda:'after-progress-commit')
    monkeypatch.setattr(gate,'record_only_update',lambda previous:record_only and previous==stored)
    monkeypatch.setitem(sys.modules,'impact_run',SimpleNamespace(execute=lambda *a:None))
    monkeypatch.setattr(gate,'clean',lambda root:pytest.fail('ran the validation again'))
    plan={**stored['plan'],'reasons':['AGENTS.md','PROGRESS.md','a.py']}
    if record_only:
        gate.validate_or_run('impact',plan=plan)
        assert 'solo cambiaron documentos de registro' in capsys.readouterr().out
        assert json.loads(receipt.read_text())==stored
    else:
        with pytest.raises(BaseException,match='ran the validation again'):gate.validate_or_run('impact',plan=plan)
        assert not receipt.exists()
