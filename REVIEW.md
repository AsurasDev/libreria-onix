# REVIEW.md

How changes in this repository are reviewed. Human review is required for every change; agents assist but never approve or merge.

## Before review

- The PR links its issue with `Closes #<n>` and follows the pull request template.
- `verify-pr` passed. The PR lists the commands that ran, their results and what was not verified.
- The risk level comes from `agent-risk.yml`, read from the base branch.

## What reviewers check

1. **Intent**: the change does what the issue's acceptance criteria say, and nothing outside its scope.
2. **Logic**: edge cases, error handling, concurrency and data consistency.
3. **Security**: authentication, authorization, input validation, secrets, injection, dependency changes.
4. **Regressions**: existing behavior, public APIs, schemas and contracts stay compatible or have a migration plan.
5. **Tests**: new behavior is tested; no test, linter or check was weakened, skipped or deleted.
6. **Data**: migrations follow expand and contract; nothing destructive runs before the contract step.
7. **Operations**: feature flags, observability and rollback are in place for risky changes.

Report defects with how to reproduce them. Preferences and hypothetical risks are not blockers.

## By risk level

| Level | Review |
|---|---|
| low | One reviewer. File checks only. |
| normal | One reviewer from the owning team. Lint, types and affected tests. |
| critical | A CODEOWNER of every critical path touched. `verify-full` must pass. |

## Final verification

Only the responsible person adds `ready-to-merge`. That runs `verify-full` on the current commit. A new push removes the label and the person must review again.
