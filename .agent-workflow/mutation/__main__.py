"""Entry point: python3 .agent-workflow/mutation --apps literaria medusa"""
import os
import subprocess
import sys

if __package__ in (None, ''):
    # Run as a directory: make the package importable by its own name.
    sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    __package__ = 'mutation'

from mutation.runner import main  # noqa: E402


def cli(argv=None):
    try:
        return main(argv)
    except (ValueError, RuntimeError, subprocess.CalledProcessError) as error:
        print('VERIFY_ENV: harness-mutation: ' + str(error), file=sys.stderr)
        return 2


if __name__ == '__main__':
    sys.exit(cli())
