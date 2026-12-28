"""The container's server: uvicorn, but a requested stop ends with exit code 0.

uvicorn shuts down cleanly on SIGTERM and then sends itself the same signal
again, so the process dies of it: exit code 143. The Home Assistant Supervisor
takes that for an app that does not handle SIGTERM and warns at every stop.
uvicorn puts back the handler that was there before it, so with the one below
the repeated signal ends the process normally. It also covers a stop before
uvicorn listens to signals (while the app is being imported).

Other endings keep their codes, e.g. an error when the port is taken. The arguments
and UVICORN_* variables are those of the uvicorn command:

    python -m backend.serve --host 0.0.0.0 --port 8467
"""
from __future__ import annotations

import signal
import sys


def _stop(signum, frame) -> None:
    sys.exit(0)


def main() -> None:
    signal.signal(signal.SIGTERM, _stop)
    import uvicorn

    uvicorn.main(["backend.main:app", *sys.argv[1:]], prog_name="lunetka")


if __name__ == "__main__":
    main()
