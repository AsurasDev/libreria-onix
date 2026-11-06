@AGENTS.md

## Agent workflow

This project uses the `agent-workflow` plugin: `/agent-workflow:plan-work`, `/agent-workflow:implement`, `/agent-workflow:verify` and `/agent-workflow:deliver`.

## Before finishing

Run `make verify-quick` before you finish any task. Report the exact result: passed (exit code 0), `VERIFY_FAIL: <target>` or `VERIFY_ENV`. Never claim that a check passed if it did not run.
