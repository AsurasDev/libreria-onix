"""Local mutation testing of the harness: inject faults into apps and require their checks to fail.

Manual and local only. It is never called from verify-*, the PR gate, hooks or CI.
"""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
STATE = ROOT / '.local-quality' / 'mutation'
PACKAGE = '.agent-workflow/mutation/'
