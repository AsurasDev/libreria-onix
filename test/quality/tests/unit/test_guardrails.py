import importlib.util, json, sys
from pathlib import Path
import pytest
from PIL import Image

ROOT=next(p for p in Path(__file__).resolve().parents if (p/'projects.json').is_file())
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

from quality.pr_gate import valid_receipt, classify, REQUIRED


def test_pr_receipt_requires_all_suites_exact_sources_scope_and_freshness():
    receipt={'source_hash':'abc','path':'core','passed':REQUIRED,'finished_at':100}
    assert valid_receipt(receipt,'abc','core',now=101)
    assert not valid_receipt(receipt,'changed','core',now=101)
    assert not valid_receipt(receipt,'abc','catalog',now=101)
    assert not valid_receipt(receipt,'abc','core',now=100+86401)
    assert not valid_receipt({**receipt,'passed':['e2e']},'abc','core',now=101)
    assert valid_receipt({**receipt,'path':'full'},'abc','catalog',now=101)


def test_changed_application_boundaries_expand_the_path():
    assert classify(['apps/libreria/frontends/literaria/src/app/page.tsx'])=='core'
    assert classify(['apps/libreria/backend/src/workflows/inventory-book/sources.ts'])=='catalog'
    assert classify(['apps/integraciones/n8n/workflows/01-onix-a-akeneo.json'])=='full'
    assert classify(['apps/inventario/scripts/commerce_bridge.py'])=='full'
    assert classify(['test/quality/tests/integration/test_erp.py'])=='full'
    assert classify(['.github/workflows/quality.yml'])=='full'
    assert classify(['apps/catalogo-libros/src/catalog-fixtures.mjs'])=='catalog'


def test_pr_is_not_created_when_validation_fails(monkeypatch):
    import quality.pr_gate as gate
    called=[]
    monkeypatch.setattr(sys,'argv',['pr_gate.py','create-pr'])
    monkeypatch.setattr(gate,'clean',lambda repo:None)
    monkeypatch.setattr(gate,'changed_paths',lambda *args:[])
    monkeypatch.setattr(gate,'impact_plan',lambda base:{'mode':'full','integration_path':'full'})
    def fail(*args,**kwargs):raise RuntimeError('E2E falló')
    monkeypatch.setattr(gate,'validate_or_run',fail)
    monkeypatch.setattr(gate.subprocess,'run',lambda *args,**kwargs:called.append(args))
    with pytest.raises(RuntimeError,match='E2E falló'):gate.main()
    assert not called


def test_ci_runs_on_every_pr_without_path_filters_or_silent_test_failure():
    import yaml
    workflow=yaml.safe_load((ROOT/'.github/workflows/quality.yml').read_text())
    assert 'pull_request' in workflow['on']
    assert not workflow['on']['pull_request']
    job=workflow['jobs']['quality-gate']
    assert job['name']=='quality-gate'
    assert not job.get('continue-on-error')
    mandatory=next(s for s in job['steps'] if s.get('name')=='Mandatory fast suite')
    assert mandatory['run']=='make qa-ci'
    assert mandatory['if']=="steps.applicability.outputs.scope == 'tests'"
    integration_coverage=next(
        s for s in job['steps']
        if s.get('name')=='Enforce applicable integration scenario coverage')
    assert '--path "$QA_PATH" --source-hash "$QUALITY_SOURCE_HASH"' in integration_coverage['run']
    assert integration_coverage['env']['QA_PATH']=='${{ steps.sources.outputs.path }}'
    assert 'integration-coverage' in REQUIRED
    e2e_coverage=next(
        s for s in job['steps'] if s.get('name')=='Enforce E2E journey coverage')
    assert '--source-hash "$QUALITY_SOURCE_HASH"' in e2e_coverage['run']
    assert '--base "$BASE_SHA"' in e2e_coverage['run']
    assert 'e2e-coverage' in REQUIRED
    visual_coverage=next(
        s for s in job['steps'] if s.get('name')=='Enforce visual state coverage')
    assert '--source-hash "$QUALITY_SOURCE_HASH"' in visual_coverage['run']
    assert '--base "$BASE_SHA"' in visual_coverage['run']
    assert 'visual-coverage' in REQUIRED
    performance_coverage=next(
        s for s in job['steps'] if s.get('name')=='Enforce performance requirement coverage')
    assert '--path "$QA_PATH" --source-hash "$QUALITY_SOURCE_HASH"' in performance_coverage['run']
    assert '--base "$BASE_SHA"' in performance_coverage['run']
    assert performance_coverage['env']['QA_PATH']=='${{ steps.sources.outputs.path }}'
    assert 'performance-coverage' in REQUIRED
    makefile=(ROOT/'Makefile').read_text()
    assert 'test --suite performance --path $(QA_PATH)' in makefile
    runner=(ROOT/'test/quality/run.py').read_text()
    assert "suite not in ('contracts','integration','e2e','performance')" in runner
    for step in job['steps']:
        assert not step.get('continue-on-error')


def test_ci_enforces_ninety_percent_coverage_for_every_application():
    import yaml
    workflow=yaml.safe_load((ROOT/'.github/workflows/quality.yml').read_text())
    job=workflow['jobs']['unit-coverage']
    assert job['name']=='unit-coverage-90'
    assert not job.get('if') and not job.get('continue-on-error')
    commands=[step.get('run') for step in job['steps']]
    assert 'make coverage-app-deps' in commands
    coverage_install=next(step for step in job['steps'] if step.get('name')=='Install coverage tools')
    assert 'python -m pip install -r test/quality/requirements.lock' in coverage_install['run']
    assert 'make coverage-deps' in coverage_install['run']
    assert 'make coverage-unit' in commands
    upload=next(step for step in job['steps'] if step.get('name')=='Publish coverage reports')
    assert upload['if']=='always()'
    assert upload['with']['path']=='.local-quality/coverage'
    assert upload['with']['if-no-files-found']=='error'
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
    workflow=yaml.safe_load((ROOT/'.github/workflows/quality.yml').read_text())
    assert 'workflow_call' not in workflow['on']
    checkouts=[s for s in workflow['jobs']['quality-gate']['steps'] if s.get('uses','').startswith('actions/checkout@')]
    assert len(checkouts)==1
    assert not {'repository','token','submodules'} & set(checkouts[0].get('with',{}))
    assert 'SUBMODULES_READ_TOKEN' not in (ROOT/'.github/workflows/quality.yml').read_text()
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
