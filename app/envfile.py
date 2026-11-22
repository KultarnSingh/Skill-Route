"""Load secrets from a file OUTSIDE the project folder, encrypted with Windows DPAPI.

Locations (Windows):  %USERPROFILE%\\.skillroute\\skillroute.env.dpapi   <- encrypted (used by the app)
                      %USERPROFILE%\\.skillroute\\skillroute.env         <- plain text (only before encryption)
Override the base path with SKILLROUTE_ENV_FILE=<full path outside the project>.
Manage it with:  python -m app.secrets_tool  (set / show / list / edit / encrypt)

Rules (enforced in code):
  * a secrets file inside the project folder is never loaded and blocks start-up
  * on Windows the secrets must be DPAPI-encrypted; a leftover plain-text copy blocks start-up
  * decrypted values exist only in this process's memory - never written back to disk
  * real environment variables (e.g. Render secrets) always win over the file
"""
from __future__ import annotations

import io
import os
from pathlib import Path

from dotenv import dotenv_values

from . import dpapi

PROJECT_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_FILE = Path.home() / ".skillroute" / "skillroute.env"


def secrets_path() -> Path:
    p = os.getenv("SKILLROUTE_ENV_FILE")
    return Path(p).expanduser().resolve() if p else DEFAULT_FILE


def encrypted_path() -> Path:
    p = secrets_path()
    return p.with_name(p.name + ".dpapi")


def inside_project(p: Path) -> bool:
    try:
        p.resolve().relative_to(PROJECT_ROOT)
        return True
    except ValueError:
        return False


def secrets_files_in_project() -> list[str]:
    """Any .env-style file inside the project (other than the example) is a mistake."""
    found = []
    for pattern in (".env", ".env.*", "*.env", "*.dpapi"):
        for f in PROJECT_ROOT.glob(pattern):
            if f.name != ".env.example" and f.is_file():
                found.append(f.name)
    return sorted(set(found))


def read_values() -> tuple[dict, str]:
    """Return (values, source). Values stay in memory only."""
    enc = encrypted_path()
    if enc.is_file():
        text = dpapi.unprotect(enc.read_bytes()).decode("utf-8")
        return dict(dotenv_values(stream=io.StringIO(text))), "encrypted"
    plain = secrets_path()
    if plain.is_file():
        return dict(dotenv_values(plain, encoding="utf-8")), "plaintext"
    return {}, "none"


def plaintext_problem() -> str | None:
    """On Windows a plain-text secrets file must not exist (encrypt it with the secrets tool)."""
    if os.getenv("SKILLROUTE_NO_ENV_FILE") == "1" or not dpapi.available():
        return None
    if secrets_path().is_file():
        return (f"plain-text secrets file found ({secrets_path().name}) - encrypt it with "
                "'python -m app.secrets_tool encrypt' (Windows DPAPI)")
    return None


def load_secrets() -> dict:
    """Load secrets into os.environ (without overriding real env vars).
    Returns a small status dict that never contains secret values."""
    if os.getenv("SKILLROUTE_NO_ENV_FILE") == "1":          # tests / demo
        return {"loaded": False, "reason": "disabled"}
    path = secrets_path()
    if inside_project(path):
        return {"loaded": False, "reason": "refused: secrets file is inside the project folder"}
    try:
        values, source = read_values()
    except dpapi.DpapiError as e:
        return {"loaded": False, "reason": f"encrypted secrets could not be decrypted: {e}"}
    if source == "none":
        return {"loaded": False, "reason": "no secrets file (using environment variables)"}
    for k, v in values.items():
        if v is not None and k not in os.environ:
            os.environ[k] = v
    return {"loaded": True, "source": source, "keys": sorted(k for k, v in values.items() if v)}
