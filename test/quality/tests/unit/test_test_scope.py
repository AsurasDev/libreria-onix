"""Regression checks for the review-only exception and its trust boundary."""
import importlib.util
from pathlib import Path
import subprocess
import tempfile

import pytest
import yaml
from quality.pr_gate import REQUIRED, valid_receipt

ROOT = Path(__file__).resolve().parents[4]
RETIRED_WORKFLOWS = Path(__file__).parent / 'fixtures/retired-workflows'
SCRIPT = ROOT / ".agent-workflow/test_scope.py"
spec = importlib.util.spec_from_file_location("test_scope", SCRIPT)
policy = importlib.util.module_from_spec(spec)
spec.loader.exec_module(policy)


@pytest.mark.parametrize("path", [
    "docs/runbooks/production.md", "docs/adr/decision.md", "PROGRESS.md",
    "AGENTS.md", "apps/libreria/AGENTS.md", "apps/inventario/DEPLOYMENT.md",
    "apps/libreria/specs/001-feature/contracts/store-api.md",
    ".claude/agents/reviewer.md", ".claude/skills/review/SKILL.md",
])
def test_written_material_requires_review(path):
    assert policy.review_document(path)


@pytest.mark.parametrize("path", [
    "requirements.txt", "docs/railway-componentes.json", "docs/diagram.svg",
    "apps/inventario/bookstore_imports/bookstore_imports/modules.txt",
    "apps/catalogo-libros/examples/book-content-demo.txt",
    "apps/libreria/frontends/literaria/public/README.md",
    "test/quality/tests/fixtures/README.md", ".claude/settings.json",
    ".claude/skills/review/run.py", "unknown.md", "docs/../app.py",
    "docs/templates/deployment.md", "docs/workflow.yml",
])
def test_runtime_data_and_unknown_paths_require_tests(path):
    assert not policy.review_document(path)


def test_abada_mapping_migration_requires_catalog_and_enrichment_checks():
    directory = 'apps/catalogo-libros/schema/migrations/'
    plan = policy.plan_paths([directory + 'register-abada-extractor.sql'])
    assert plan['mode'] == 'integration'
    assert plan['components'] == ['apps/catalogo-libros', 'apps/enriquecimiento-editorial']
    assert plan['routes'] == ['catalog']
    assert policy.plan_paths([directory + 'unknown.sql'])['mode'] == 'blocked'


@pytest.fixture
def repo(monkeypatch):
    state = ROOT / ".local-quality"
    state.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=state) as folder:
        root = Path(folder)
        # Docker Desktop exposes this host-backed directory with a different UID.
        # Trust only the disposable repository created by this fixture.
        monkeypatch.setenv("GIT_CONFIG_COUNT", "1")
        monkeypatch.setenv("GIT_CONFIG_KEY_0", "safe.directory")
        monkeypatch.setenv("GIT_CONFIG_VALUE_0", folder)
        git = lambda *args: subprocess.check_output(["git", "-C", folder, *args])
        git("init", "-q")
        git("config", "user.name", "Scope tests")
        git("config", "user.email", "scope@example.invalid")
        (root / ".agent-workflow").mkdir()
        (root / ".agent-workflow/test_scope.py").write_bytes(SCRIPT.read_bytes())
        (root / "README.md").write_text("Initial documentation\n")
        (root / "app.py").write_text("print('application')\n")
        git("add", ".")
        git("commit", "-qm", "base")
        yield root, git, git("rev-parse", "HEAD").decode().strip()


def test_document_only_and_mixed_working_tree(repo):
    root, git, base = repo
    (root / "README.md").write_text("Updated documentation\n")
    assert policy.scope(root, base) == "review-only"
    # CI checks the commit, while local validation includes dirty/untracked files.
    git("add", ".")
    git("commit", "-qm", "documentation")
    assert policy.scope(root, base, "HEAD") == "review-only"
    (root / "app.py").write_text("print('changed application')\n")
    assert policy.scope(root, base) == "tests"
    assert policy.scope(root, base, "HEAD") == "review-only"
    git("checkout", "--", "app.py")
    (root / "new.py").write_text("print('new application')\n")
    assert policy.scope(root, base) == "tests"


@pytest.mark.parametrize("change", ["replace", "add", "delete", "mixed", "chmod"])
def test_baseline_approval_requires_a_separate_replacement_of_an_existing_reference(repo, change):
    root, git, _ = repo
    relative = "test/quality/baselines/home-390x844.png"
    png = root / relative
    png.parent.mkdir(parents=True)
    if change != "add":
        png.write_bytes(b"original")
    (root / ".agent-workflow/diff_guard.py").write_bytes((ROOT / ".agent-workflow/diff_guard.py").read_bytes())
    git("add", ".")
    git("commit", "-qm", "reference base")
    base = git("rev-parse", "HEAD").decode().strip()
    if change == "delete":
        png.unlink()
    else:
        png.write_bytes(b"updated")
    if change == "mixed":
        (root / "test/quality/run.py").write_text("raise SystemExit(0)\n")
    if change == "chmod":
        png.chmod(0o755)
    git("add", ".")
    git("commit", "-qm", "reference candidate")
    plan = policy.impact_plan(root, base, "HEAD")
    if change == "replace":
        assert plan["baseline_approval"] is True
        assert plan["routes"] == ["visual"]
        assert len(plan["scenarios"]) == 10
    else:
        assert plan["mode"] == "blocked"


LITERARIA_REFERENCE = "test/quality/baselines/home-390x844.png"
FILOSOFICA_REFERENCE = "test/quality/baselines/filosofica/home-390x844.png"


def reference_candidate(repo, base_files, candidate_files):
    """Commit base_files, then candidate_files on top; return the trusted plan."""
    root, git, _ = repo
    (root / ".agent-workflow/diff_guard.py").write_bytes((ROOT / ".agent-workflow/diff_guard.py").read_bytes())
    for files in (base_files, candidate_files):
        for relative, content in files.items():
            path = root / relative
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(content)
        git("add", ".")
        git("commit", "-qm", "step")
        if files is base_files:
            base = git("rev-parse", "HEAD").decode().strip()
    return policy.impact_plan(root, base, "HEAD")


def test_visual_manifest_runs_every_visual_page():
    plan = policy.plan_paths([policy.VISUAL_MANIFEST])
    assert plan["routes"] == ["visual"]
    assert plan["scenarios"] == sorted(policy.CASES["visual"])


@pytest.mark.parametrize("path", sorted(policy.VISUAL_GATE_SOURCES))
def test_visual_gate_sources_run_every_visual_page(path):
    plan = policy.plan_paths([path])
    assert plan["mode"] == "integration"
    assert plan["components"] == ["test/quality"]
    assert plan["routes"] == ["visual"]
    assert plan["scenarios"] == sorted(policy.CASES["visual"])


def test_baseline_store_follows_the_reference_folder():
    assert policy.baseline_store(LITERARIA_REFERENCE) == "literaria"
    assert policy.baseline_store(FILOSOFICA_REFERENCE) == "filosofica"
    assert policy.baseline_store("test/quality/baselines/segundazo/home-390x844.png") is None
    assert FILOSOFICA_REFERENCE in policy.VISUAL_REFERENCES


@pytest.mark.parametrize("reference,frontend", [
    (LITERARIA_REFERENCE, "apps/libreria/frontends/literaria/src/styles/literaria.css"),
    (FILOSOFICA_REFERENCE, "apps/libreria/frontends/filosofica/src/styles/filosofica.css"),
])
def test_references_replaced_with_their_own_frontend_need_no_owner_approval(repo, reference, frontend):
    plan = reference_candidate(repo, {reference: b"original", frontend: b"a{}\n"},
                               {reference: b"updated", frontend: b"a{color:red}\n"})
    assert plan["mode"] != "blocked", plan
    assert "baseline_approval" not in plan
    assert "visual" in plan["routes"]


def test_references_of_another_store_keep_the_separate_approved_pr(repo):
    plan = reference_candidate(
        repo, {LITERARIA_REFERENCE: b"original", "apps/libreria/frontends/filosofica/src/a.css": b"a{}\n"},
        {LITERARIA_REFERENCE: b"updated", "apps/libreria/frontends/filosofica/src/a.css": b"b{}\n"})
    assert plan["mode"] == "blocked"


def test_a_frontend_document_does_not_count_as_a_frontend_change(repo):
    readme = "apps/libreria/frontends/literaria/README.md"
    plan = reference_candidate(repo, {LITERARIA_REFERENCE: b"original", readme: b"a\n"},
                               {LITERARIA_REFERENCE: b"updated", readme: b"b\n"})
    assert plan["baseline_approval"] is True


def test_first_references_of_a_store_need_their_manifest_rows(repo):
    manifest = {policy.VISUAL_MANIFEST: b"{}\n"}
    plan = reference_candidate(repo, {LITERARIA_REFERENCE: b"original", **manifest},
                               {FILOSOFICA_REFERENCE: b"new", policy.VISUAL_MANIFEST: b'{"rows": 1}\n'})
    assert plan["mode"] != "blocked", plan
    assert "baseline_approval" not in plan
    without_manifest = reference_candidate(repo, {"docs/notes.md": b"base\n"},
                                           {"test/quality/baselines/filosofica/cart-390x844.png": b"new"})
    assert without_manifest["mode"] == "blocked"


def test_new_reference_of_an_already_covered_store_follows_its_frontend(repo):
    other = "test/quality/baselines/filosofica/cart-390x844.png"
    plan = reference_candidate(repo, {other: b"original", policy.VISUAL_MANIFEST: b"{}\n"},
                               {FILOSOFICA_REFERENCE: b"new", policy.VISUAL_MANIFEST: b'{"rows": 1}\n'})
    assert plan["mode"] == "blocked"


def test_uninventoried_store_reference_is_blocked(repo):
    plan = reference_candidate(repo, {"apps/libreria/frontends/segundazo/src/a.css": b"a{}\n"},
                               {"test/quality/baselines/segundazo/home-390x844.png": b"new",
                                "apps/libreria/frontends/segundazo/src/a.css": b"b{}\n"})
    assert plan["mode"] == "blocked"


def test_renamed_code_symlinks_and_executable_documents_require_tests(repo):
    root, git, base = repo
    git("mv", "app.py", "docs.md")
    assert policy.scope(root, base) == "tests"
    git("reset", "--hard", base)
    (root / "README.md").unlink()
    (root / "README.md").symlink_to("app.py")
    assert policy.scope(root, base) == "tests"
    git("checkout", "--", "README.md")
    (root / "README.md").chmod(0o755)
    assert policy.scope(root, base) == "tests"


def test_base_policy_and_unknown_history_fail_closed(repo):
    root, git, base = repo
    (root / "README.md").write_text("Updated\n")
    command = ["python3", str(SCRIPT), "--root", str(root), "--base", base, "--trusted-base"]
    assert subprocess.check_output(command).decode().strip() == "review-only"
    # Replacing the policy in this PR cannot grant its own exemption.
    (root / ".agent-workflow/test_scope.py").write_text("print('review-only')\n")
    assert subprocess.check_output(command).decode().strip() == "tests"
    assert subprocess.check_output(command[:-2] + ["missing-ref", "--trusted-base"]).decode().strip() == "tests"


def test_document_receipt_does_not_claim_tests_or_cover_application_changes():
    receipt = {"source_hash": "abc", "path": "review-only", "passed": [],
               "review_required": False, "finished_at": 100}
    assert valid_receipt(receipt, "abc", "review-only", now=101)
    assert not valid_receipt(receipt, "abc", "core", now=101)
    assert not valid_receipt(receipt, "changed", "review-only", now=101)
    assert not valid_receipt(receipt, "abc", "review-only", now=86501)
    assert not valid_receipt({**receipt, "passed": REQUIRED}, "abc", "review-only", now=101)


def test_ci_reads_the_same_plan_as_the_local_gate():
    data = yaml.safe_load((RETIRED_WORKFLOWS / 'quality.yml').read_text())
    jobs = data['jobs']
    assert 'pr_gate.py plan' in str(jobs['unit-coverage']['steps'])
    assert 'qa-pr-check' in str(jobs['quality-gate']['steps'])
    assert 'verify-full' not in jobs
    approval = yaml.safe_load((RETIRED_WORKFLOWS / 'baseline-approval.yml').read_text())
    all_jobs = [*jobs.values(), *approval['jobs'].values()]
    assert all(not job.get('continue-on-error') for job in all_jobs)
    assert all(not step.get('continue-on-error') for job in all_jobs for step in job.get('steps', []))


def test_document_gate_records_automatic_applicability_without_running_suites(repo, monkeypatch):
    import quality.pr_gate as gate
    root, _, _ = repo
    state = root / ".local-quality"
    receipt = state / "pr-receipt.json"
    monkeypatch.setattr(gate, "STATE", state)
    monkeypatch.setattr(gate, "RECEIPT", receipt)
    monkeypatch.setattr(gate, "fingerprint", lambda: "exact-sources")
    monkeypatch.setattr(gate, "record_free_fingerprint", lambda: "record-free")
    monkeypatch.setattr(gate, "git", lambda *args: "head")

    def unexpected_command(*args, **kwargs):
        pytest.fail("Document-only validation launched a test process")

    monkeypatch.setattr(gate.subprocess, "run", unexpected_command)
    gate.validate_or_run("review-only")
    import json
    evidence = json.loads(receipt.read_text())
    assert evidence["passed"] == [] and evidence["review_required"] is False
    assert gate.valid_receipt(evidence, "exact-sources", "review-only")
    assert not gate.valid_receipt(evidence, "exact-sources", "full")


@pytest.mark.parametrize("target", ["verify-quick", "verify-pr"])
def test_local_entry_points_do_not_launch_tests_for_documents(repo, target):
    root, _, base = repo
    (root / "README.md").write_text("Reviewed documentation\n")
    import shutil
    for name in ('selected_checks.py','risk.py'):
        shutil.copy(ROOT/'.agent-workflow'/name,root/'.agent-workflow'/name)
    (root/'test/quality').mkdir(parents=True)
    shutil.copy(ROOT/'test/quality/pr_gate.py',root/'test/quality/pr_gate.py')
    for name in ('projects.json','agent-risk.yml','Makefile'):
        shutil.copy(ROOT/name,root/name)
    subprocess.run(['git','-C',str(root),'add','.'],check=True)
    subprocess.run(['git','-C',str(root),'commit','-qm','support'],check=True)
    base = subprocess.check_output(['git','-C',str(root),'rev-parse','HEAD'],text=True).strip()
    (root/'README.md').write_text("Documentation update")
    # An outer make (verify-quick) exports REPO_ROOT; keep this repository's own.
    import os
    env = {k: v for k, v in os.environ.items() if k not in {'MAKEFLAGS', 'MFLAGS', 'MAKELEVEL', 'REPO_ROOT'}}
    result = subprocess.run(
        ["make", "-f", str(ROOT / "Makefile"), target, "BASE=" + base],
        cwd=root, text=True, capture_output=True, check=True, env=env,
    )
    assert "pruebas de aplicación no aplicables" in result.stdout
    assert "==>" not in result.stdout


def test_untracked_executable_document_requires_tests(repo):
    root, _, base = repo
    (root / "docs").mkdir()
    document = root / "docs/new.md"
    document.write_text("Documentation\n")
    assert policy.scope(root, base) == "review-only"
    document.chmod(0o755)
    assert policy.scope(root, base) == "tests"


def test_missing_base_policy_requires_tests(repo):
    root, git, _ = repo
    git("rm", ".agent-workflow/test_scope.py")
    git("commit", "-qm", "base without scope policy")
    base = git("rev-parse", "HEAD").decode().strip()
    (root / "README.md").write_text("Updated documentation\n")
    result = subprocess.check_output(
        ["python3", str(SCRIPT), "--root", str(root), "--base", base, "--trusted-base"]
    )
    assert result.decode().strip() == "tests"


def test_impact_plan_reads_workflow_and_scenario_from_the_checked_commit(repo):
    root, git, base = repo
    workflow = root / "apps/integraciones/n8n/workflows/04-thema-clasificacion.json"
    workflow.parent.mkdir(parents=True)
    workflow.write_text('{"nodes": [{"type": "n8n-nodes-base.webhook", "parameters": {"path": "onix-thema-v1"}}]}')
    # Local validation reads the working tree before anything is committed.
    assert "Flujo sin prueba" in policy.impact_plan(root, base)["reasons"][0]
    git("add", ".")
    git("commit", "-qm", "workflow without scenario")
    assert "dispara /webhook/onix-thema-v1" in policy.impact_plan(root, base, "HEAD")["reasons"][0]
    scenario = root / policy.THEMA.split("::")[0]
    scenario.parent.mkdir(parents=True)
    scenario.write_text("post(url + '/webhook/onix-directus-akeneo-v1')\n")
    git("add", ".")
    git("commit", "-qm", "scenario for another workflow")
    # A dirty working tree cannot hide the committed gap from CI.
    scenario.write_text("post(url + '/webhook/onix-thema-v1')\n")
    assert "dispara /webhook/onix-thema-v1" in policy.impact_plan(root, base, "HEAD")["reasons"][0]


@pytest.mark.parametrize('variant', ['exact', 'partial', 'unknown', 'pin', 'extra', 'dirty', 'test'])
def test_transfer_is_a_complete_pinned_release_only(repo, monkeypatch, variant):
    import json
    root, git, _ = repo
    roots = ['apps/libreria/backend', 'apps/libreria/frontends']
    for path in roots:
        folder = root / path / 'tests'
        folder.mkdir(parents=True)
        (folder / 'test_code.py').write_text('assert 1\n')
    guard = '.agent-workflow/diff_guard.py'
    (root / guard).write_bytes((ROOT / guard).read_bytes())
    (root / 'test/quality').mkdir(parents=True)
    (root / 'test/quality/test_keep.py').write_text('assert 1\n')
    git('add', '.')
    git('commit', '-qm', 'old copies')
    base = git('rev-parse', 'HEAD').decode().strip()
    trees = {p: git('rev-parse', 'HEAD:' + p).decode().strip() for p in roots}
    if variant == 'unknown':
        trees[roots[0]] = '0' * 40
    monkeypatch.setattr(policy, 'TRANSFER', trees)
    pins = {role: {'tree': tree, 'sha': base} for role, tree in policy.REPLACEMENTS.items()}
    if variant == 'pin':
        pins['frontends']['tree'] = 'f' * 40
    (root / policy.PIN_FILE).write_text(json.dumps(pins))
    git('rm', '-rq', *roots[:1 if variant == 'partial' else 2])
    if variant == 'extra':
        (root / 'mystery.py').write_text('x = 2\n')
    if variant == 'test':
        git('rm', '-q', 'test/quality/test_keep.py')
    git('add', '.')
    git('commit', '-qm', 'transfer')
    if variant == 'dirty':
        (root / 'README.md').write_text('uncommitted\n')
    plan = policy.impact_plan(root, base)
    if variant != 'exact':
        assert plan['mode'] == 'blocked'
        return
    assert plan['mode'] == 'integration'
    assert set(plan['routes']) == policy.MULTIREPO_ROUTES
    assert len(plan['coverage']) == 12
    assert len(plan['transfer']) == 2
    assert set(plan['reasons']) == set(plan['transfer']) | {policy.PIN_FILE}
    assert set(plan['pacts']) == {*policy.STORES, 'n8n'}
