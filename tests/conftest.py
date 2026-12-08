import os

# Tests must never read the developer's real secrets file.
os.environ["SKILLROUTE_NO_ENV_FILE"] = "1"

# Every quiz submission needs a name and student ID.
STUDENT = {"learner_alias": "Asha", "student_uid": "S1001"}

import sys  # noqa: E402

import pytest  # noqa: E402


@pytest.fixture(autouse=True)
def _reset_abuse_guards():
    """Rate limits, lockouts and in-flight markers are process-wide; start every test clean."""
    def reset():
        m = sys.modules.get("app.main")
        if m:
            for name in ("_hits", "_hits_all", "_pin_fail", "_pin_fail_all", "_miss", "_inflight"):
                getattr(m, name).clear()
    reset()
    yield
    reset()
