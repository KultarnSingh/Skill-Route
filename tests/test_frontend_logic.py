"""The front end's decisions, run for real in Node: the shared-computer reset, the default Keep/Reject in review,
the order of the review list and where the student's route says "You are here". Skipped when Node is not installed."""
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent


@pytest.mark.skipif(shutil.which("node") is None, reason="Node is not installed")
def test_front_end_logic_runs_and_passes():
    r = subprocess.run(["node", str(ROOT / "tests" / "frontend_logic.mjs")], capture_output=True, text=True, timeout=60)
    assert r.returncode == 0, r.stderr or r.stdout
    assert "front-end logic: ok" in r.stdout


def test_page_names_each_script_and_style_with_its_change_time():
    """The browser can never reuse an old script with a new page: the page carries each file's last-change time."""
    from fastapi.testclient import TestClient
    from app.main import app
    page = TestClient(app).get("/")
    assert page.headers["cache-control"] == "no-cache"
    for name in ("style.css", "media.js", "app.js"):
        stamp = int((ROOT / "static" / name).stat().st_mtime)
        assert f'/static/{name}?v={stamp}"' in page.text, name
