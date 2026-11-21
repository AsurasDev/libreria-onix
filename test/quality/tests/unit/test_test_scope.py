"""Regression checks for the review-only exception and its trust boundary."""
import importlib.util
from pathlib import Path
import subprocess
import tempfile

import pytest
import yaml
from quality.pr_gate import REQUIRED, valid_receipt

ROOT = Path(__file__).resolve().parents[4]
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


@pytest.fixture
def repo():
    state = ROOT / ".local-quality"
    state.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=state) as folder:
        root = Path(folder)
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


def test_review_receipt_does_not_claim_tests_or_cover_application_changes():
    receipt = {"source_hash": "abc", "path": "review-only", "passed": [],
               "review_required": True, "finished_at": 100}
    assert valid_receipt(receipt, "abc", "review-only", now=101)
    assert not valid_receipt(receipt, "abc", "core", now=101)
    assert not valid_receipt(receipt, "changed", "review-only", now=101)
    assert not valid_receipt(receipt, "abc", "review-only", now=86501)
    assert not valid_receipt({**receipt, "passed": REQUIRED}, "abc", "review-only", now=101)


@pytest.mark.parametrize("filename,job", [
    ("quality.yml", "quality-gate"), ("verify.yml", "verify-pr"),
    ("verify-full.yml", "verify-full"),
])
def test_ci_uses_base_policy_before_test_steps_and_retains_review(filename, job):
    workflow = yaml.safe_load((ROOT / ".github/workflows" / filename).read_text())
    steps = workflow["jobs"][job]["steps"]
    selector = next(i for i, step in enumerate(steps) if step.get("id") == "applicability")
    assert 'git show "$SCOPE_BASE:.agent-workflow/test_scope.py"' in steps[selector]["run"]
    for step in steps[selector + 1:]:
        assert "steps.applicability.outputs.scope" in step["if"]
        assert not step.get("continue-on-error")
        condition = step["if"]
        assert ("== 'tests'" in condition or "== 'component'" in condition or "== 'harness'" in condition
                or "!= 'review-only'" in condition)
    if filename == "quality.yml":
        harness = next(step for step in steps if step.get("name") == "Run harness unit tests")
        assert harness["if"] == "steps.applicability.outputs.scope == 'harness'"
        assert harness["run"] == "python3 test/quality/run.py unit"
        component = next(step for step in steps if step.get("name") == "Verify isolated components")
        assert component["if"] == "steps.applicability.outputs.scope == 'component'"
        assert "--install" in component["run"]
        pact = next(step for step in steps if step.get("name") == "Verify selected Pact consumers and providers")
        assert pact["if"] == "steps.applicability.outputs.scope == 'tests'"
        assert 'pr_gate.py pacts --base "$BASE" --head "$HEAD" --path "$QA_PATH"' in pact["run"]
    if filename == "verify-full.yml":
        assert "HAS_READY_LABEL" in steps[0]["run"]


def test_document_gate_records_review_without_running_suites(repo, monkeypatch):
    import quality.pr_gate as gate
    root, _, _ = repo
    state = root / ".local-quality"
    receipt = state / "pr-receipt.json"
    monkeypatch.setattr(gate, "STATE", state)
    monkeypatch.setattr(gate, "RECEIPT", receipt)
    monkeypatch.setattr(gate, "fingerprint", lambda: "exact-sources")

    def unexpected_command(*args, **kwargs):
        pytest.fail("Document-only validation launched a test process")

    monkeypatch.setattr(gate.subprocess, "run", unexpected_command)
    gate.validate_or_run("review-only")
    import json
    evidence = json.loads(receipt.read_text())
    assert evidence["passed"] == [] and evidence["review_required"] is True
    assert gate.valid_receipt(evidence, "exact-sources", "review-only")
    assert not gate.valid_receipt(evidence, "exact-sources", "full")


@pytest.mark.parametrize("target", ["verify-quick", "verify-pr", "verify-full"])
def test_local_entry_points_do_not_launch_tests_for_documents(repo, target):
    root, _, base = repo
    (root / "README.md").write_text("Reviewed documentation\n")
    result = subprocess.run(
        ["make", "-f", str(ROOT / "Makefile"), target, "BASE=" + base],
        cwd=root, text=True, capture_output=True, check=True,
    )
    assert "pruebas no aplicables" in result.stdout
    assert "==>" not in result.stdout


def test_untracked_executable_document_requires_tests(repo):
    root, _, base = repo
    (root / "docs").mkdir()
    document = root / "docs/new.md"
    document.write_text("Documentation\n")
    assert policy.scope(root, base) == "review-only"
    document.chmod(0o755)
    assert policy.scope(root, base) == "tests"
    assert policy.impact_plan(root, base)["mode"] == "full"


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


def test_harness_route_uses_trusted_committed_diff_and_preserves_existing_checks(repo):
    root, git, _ = repo
    guard = '.agent-workflow/diff_guard.py'
    (root / guard).write_bytes((ROOT / guard).read_bytes())
    test = root / 'test/quality/tests/unit/test_dora.py'
    test.parent.mkdir(parents=True)
    original = 'def test_existing():\n    assert 2 + 2 == 4\n'
    test.write_text(original)
    git('add', '.')
    git('commit', '-qm', 'base with known harness test')
    base = git('rev-parse', 'HEAD').decode().strip()
    test.write_text(original + '\ndef test_extra():\n    assert 3 + 2 == 5\n')
    assert policy.impact_plan(root, base)['mode'] == 'harness'
    git('add', '.')
    git('commit', '-qm', 'extend coverage')
    assert policy.impact_plan(root, base, 'HEAD')['mode'] == 'harness'
    test.write_text(original.replace('assert 2 + 2 == 4', 'pass'))
    assert policy.impact_plan(root, base)['mode'] == 'full'
    test.write_text(original + '\ndef test_extra():\n    pytest.skip("disabled")\n')
    assert policy.impact_plan(root, base)['mode'] == 'full'
    test.unlink()
    assert policy.impact_plan(root, base)['mode'] == 'full'


@pytest.mark.parametrize("target", ["verify-quick", "verify-normal", "verify-pr", "verify-full"])
def test_local_harness_targets_call_only_the_unit_runner(repo, target):
    root, git, _ = repo
    guard = '.agent-workflow/diff_guard.py'
    (root / guard).write_bytes((ROOT / guard).read_bytes())
    helper = root / '.agent-workflow/dora.py'
    helper.write_text('value = 1\n')
    runner = root / 'test/quality/run.py'
    runner.parent.mkdir(parents=True)
    runner.write_text('import sys\nassert sys.argv[1:] == ["unit"]\nprint("harness unit invoked")\n')
    git('add', '.')
    git('commit', '-qm', 'base with metrics helper and runner probe')
    base = git('rev-parse', 'HEAD').decode().strip()
    helper.write_text('value = 2\n')
    result = subprocess.run(['make', '-f', str(ROOT / 'Makefile'), target, 'BASE=' + base],
                            cwd=root, text=True, capture_output=True, check=True)
    assert result.stdout.strip() == 'harness unit invoked'
