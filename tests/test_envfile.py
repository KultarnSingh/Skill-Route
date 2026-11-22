"""The secrets file must live outside the project and must never be loaded from inside it."""
import os

from app import envfile
from app.secrets_guard import startup_problems


def test_loads_from_outside_without_overriding_real_env(tmp_path, monkeypatch):
    f = tmp_path / "outside.env"
    f.write_text("NEXUS_API_KEY=from-file-123456789\nTTS_VOICE=FileVoice\n", encoding="utf-8")  # gitleaks:allow (fake test value)
    monkeypatch.delenv("SKILLROUTE_NO_ENV_FILE")
    monkeypatch.setenv("SKILLROUTE_ENV_FILE", str(f))
    saved = os.environ.pop("NEXUS_API_KEY", None)
    monkeypatch.setenv("TTS_VOICE", "RealEnvWins")
    try:
        st = envfile.load_secrets()
        assert st["loaded"] and os.environ["NEXUS_API_KEY"] == "from-file-123456789"
        assert os.environ["TTS_VOICE"] == "RealEnvWins"             # real environment variables win
        assert "from-file" not in str(st)                            # status never contains secret values
    finally:                                                         # never let the fake key leak into other tests
        os.environ.pop("NEXUS_API_KEY", None)
        if saved is not None:
            os.environ["NEXUS_API_KEY"] = saved


def test_refuses_a_secrets_file_inside_the_project(monkeypatch):
    inside = envfile.PROJECT_ROOT / "data" / "x.env"
    monkeypatch.delenv("SKILLROUTE_NO_ENV_FILE")
    monkeypatch.setenv("SKILLROUTE_ENV_FILE", str(inside))
    st = envfile.load_secrets()
    assert not st["loaded"] and "inside the project" in st["reason"]
    monkeypatch.setenv("INSTRUCTOR_PIN", "Strong-Pin-8812")
    assert any("inside the project" in p for p in startup_problems())


def test_a_dot_env_in_the_project_blocks_startup(monkeypatch):
    stray = envfile.PROJECT_ROOT / ".env"
    assert not stray.exists()
    stray.write_text("NEXUS_API_KEY=oops\n", encoding="utf-8")
    try:
        monkeypatch.setenv("INSTRUCTOR_PIN", "Strong-Pin-8812")
        monkeypatch.delenv("SKILLROUTE_ENV_FILE", raising=False)
        assert any(".env" in p and "inside the project" in p for p in startup_problems())
    finally:
        stray.unlink()


def test_default_location_is_outside_the_project():
    assert not envfile.inside_project(envfile.DEFAULT_FILE)
    assert envfile.DEFAULT_FILE.name == "skillroute.env"
