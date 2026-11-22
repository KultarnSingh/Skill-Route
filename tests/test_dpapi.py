"""DPAPI-encrypted secrets file (Windows only). Uses temporary files - never the real secrets file."""
import os

import pytest

from app import dpapi, envfile, secrets_tool
from app.secrets_guard import startup_problems

pytestmark = pytest.mark.skipif(not dpapi.available(), reason="DPAPI is Windows-only")
FAKE = "fake-key-for-dpapi-test-998877"  # gitleaks:allow (fake test value)


def test_round_trip_and_ciphertext_hides_the_value():
    c = dpapi.protect(FAKE.encode())
    assert FAKE.encode() not in c and dpapi.unprotect(c) == FAKE.encode()


def test_other_program_entropy_and_tampering_are_rejected():
    c = dpapi.protect(FAKE.encode())
    with pytest.raises(dpapi.DpapiError):
        dpapi.unprotect(c, b"another-program")
    t = bytearray(c)
    t[-3] ^= 0x55
    with pytest.raises(dpapi.DpapiError):
        dpapi.unprotect(bytes(t))


@pytest.fixture
def secrets_dir(tmp_path, monkeypatch):
    monkeypatch.setenv("SKILLROUTE_ENV_FILE", str(tmp_path / "skillroute.env"))
    monkeypatch.delenv("SKILLROUTE_NO_ENV_FILE")
    saved = {k: os.environ.pop(k, None) for k in ("NEXUS_API_KEY", "NEXUS_BASE_URL", "INSTRUCTOR_PIN")}
    yield tmp_path
    for k, v in saved.items():
        os.environ.pop(k, None)
        if v is not None:
            os.environ[k] = v


def test_encrypt_wipes_plaintext_and_app_loads_encrypted_copy(secrets_dir):
    plain = secrets_dir / "skillroute.env"
    plain.write_text(f"NEXUS_API_KEY={FAKE}\nINSTRUCTOR_PIN=Pin-For-Test-1234\n", encoding="utf-8")
    secrets_tool.cmd_encrypt()
    enc = secrets_dir / "skillroute.env.dpapi"
    assert enc.is_file() and not plain.exists()
    assert FAKE.encode() not in enc.read_bytes()
    st = envfile.load_secrets()
    assert st["loaded"] and st["source"] == "encrypted" and os.environ["NEXUS_API_KEY"] == FAKE
    assert FAKE not in str(st)


def test_plaintext_copy_next_to_encrypted_blocks_startup(secrets_dir, monkeypatch):
    (secrets_dir / "skillroute.env").write_text("X=1\n", encoding="utf-8")
    monkeypatch.setenv("INSTRUCTOR_PIN", "Pin-For-Test-1234")
    monkeypatch.delenv("SKILLROUTE_DEV_MODE", raising=False)
    assert any("plain-text secrets file" in p for p in startup_problems())


def test_corrupted_encrypted_file_is_not_loaded(secrets_dir):
    (secrets_dir / "skillroute.env.dpapi").write_bytes(b"not a dpapi blob")
    st = envfile.load_secrets()
    assert not st["loaded"] and "could not be decrypted" in st["reason"]


def test_values_with_quotes_and_backslashes_survive(secrets_dir):
    tricky = {"NEXUS_API_KEY": 'a"b\\c=d#e f', "INSTRUCTOR_PIN": "Pin-For-Test-1234"}
    secrets_tool._write_encrypted(tricky)
    values, src = envfile.read_values()
    assert src == "encrypted" and values == tricky
