"""Manage SkillRoute's DPAPI-encrypted secrets file (Windows).

  python -m app.secrets_tool list                 # names only, never values
  python -m app.secrets_tool set NEXUS_API_KEY    # hidden prompt - the value is never echoed
  python -m app.secrets_tool set NEXUS_BASE_URL
  python -m app.secrets_tool set GATEWAY_URL      # gateway mode: then also set GATEWAY_TOKEN and
  python -m app.secrets_tool set GATEWAY_TOKEN    #   remove NEXUS_API_KEY with:  ... unset NEXUS_API_KEY
  python -m app.secrets_tool unset NAME           # delete one entry
  python -m app.secrets_tool show INSTRUCTOR_PIN  # prints ONE value to your own screen
  python -m app.secrets_tool new-pin              # generate a new random instructor PIN
  python -m app.secrets_tool edit                 # opens a temporary decrypted copy in Notepad, re-encrypts, wipes it
  python -m app.secrets_tool encrypt              # convert the plain-text file to encrypted and wipe the plain copy
"""
from __future__ import annotations

import getpass
import os
import re
import secrets
import subprocess  # nosec B404 - only fixed Windows tools with fixed arguments, no shell
import sys
from pathlib import Path

from dotenv import dotenv_values

from . import dpapi
from .envfile import encrypted_path, inside_project, read_values, secrets_path

URL_NAMES = ("NEXUS_BASE_URL", "GATEWAY_URL")
ALLOWED = re.compile(r"^[A-Z][A-Z0-9_]{1,63}$")
_SYS32 = Path(os.environ.get("SystemRoot", r"C:\Windows")) / "System32"
ICACLS, NOTEPAD = str(_SYS32 / "icacls.exe"), str(_SYS32 / "notepad.exe")
HEADER = ("# SkillRoute secrets (decrypted copy - this text exists only while you edit it).\n"
          "# Never paste these values into chat, slides, screenshots or the video.\n")


def _lock(path: Path) -> None:
    """Restrict a file to the current Windows account."""
    user = f"{os.environ.get('USERDOMAIN', '')}\\{os.environ.get('USERNAME', '')}".lstrip("\\")
    subprocess.run([ICACLS, str(path), "/inheritance:r", "/grant:r", f"{user}:(R,W,D)"],  # nosec B603
                   capture_output=True, check=False)


def _wipe(path: Path) -> None:
    """Overwrite a plain-text file with random bytes before deleting it."""
    if not path.exists():
        return
    size = path.stat().st_size
    with open(path, "r+b") as f:
        for _ in range(2):
            f.seek(0)
            f.write(secrets.token_bytes(max(size, 1)))
            f.flush()
            os.fsync(f.fileno())
    path.unlink()


def _serialise(values: dict) -> str:
    lines = [HEADER]
    for k in sorted(values):
        v = values[k] or ""
        if "\n" in v or "\r" in v:
            raise SystemExit(f"{k}: values must be a single line")
        lines.append(f'{k}="{v.replace(chr(92), chr(92) * 2).replace(chr(34), chr(92) + chr(34))}"\n')
    return "".join(lines)


def _write_encrypted(values: dict) -> None:
    enc = encrypted_path()
    if inside_project(enc):
        raise SystemExit("refusing: the secrets file must be outside the project folder")
    enc.parent.mkdir(parents=True, exist_ok=True)
    data = dpapi.protect(_serialise(values).encode("utf-8"))
    tmp = enc.with_name(enc.name + ".tmp")
    tmp.write_bytes(data)
    _lock(tmp)
    os.replace(tmp, enc)
    _lock(enc)
    check = dict(dotenv_values(stream=__import__("io").StringIO(dpapi.unprotect(enc.read_bytes()).decode("utf-8"))))
    if {k: v or "" for k, v in check.items()} != {k: v or "" for k, v in values.items()}:
        raise SystemExit("verification failed - encrypted file does not match")


def _load() -> dict:
    values, source = read_values()
    if source == "plaintext":
        raise SystemExit("A plain-text secrets file exists. Run:  python -m app.secrets_tool encrypt")
    return values


def cmd_encrypt() -> None:
    plain = secrets_path()
    if not plain.is_file():
        raise SystemExit(f"no plain-text file to encrypt (encrypted file: {'present' if encrypted_path().is_file() else 'missing'})")
    values = dict(dotenv_values(plain, encoding="utf-8"))
    _write_encrypted(values)
    _wipe(plain)
    print(f"Encrypted {len(values)} entries with Windows DPAPI -> {encrypted_path().name}; plain-text copy wiped.")


def cmd_list() -> None:
    values = _load()
    for k in sorted(values):
        print(f"{k:20} {'set' if values[k] else 'EMPTY'}")
    print(f"(encrypted file: {encrypted_path()})")


def cmd_set(name: str) -> None:
    if not ALLOWED.match(name):
        raise SystemExit("name must be UPPER_CASE letters, digits and _")
    values = _load()
    v1 = getpass.getpass(f"{name} (input hidden): ").strip()
    if name not in URL_NAMES:
        v2 = getpass.getpass("type it again: ").strip()
        if v1 != v2:
            raise SystemExit("values did not match - nothing changed")
    if name in URL_NAMES and v1 and not v1.startswith("https://"):
        raise SystemExit(f"{name} must start with https://")
    values[name] = v1
    _write_encrypted(values)
    print(f"{name} saved (encrypted).")


def cmd_unset(name: str) -> None:
    values = _load()
    if values.pop(name, None) is None:
        raise SystemExit(f"{name} is not set")
    _write_encrypted(values)
    print(f"{name} removed.")


def cmd_show(name: str) -> None:
    values = _load()
    if name not in values:
        raise SystemExit(f"{name} is not set")
    print(values[name])


def cmd_new_pin() -> None:
    values = _load()
    values["INSTRUCTOR_PIN"] = secrets.token_urlsafe(12)
    _write_encrypted(values)
    print("New INSTRUCTOR_PIN saved. See it with:  python -m app.secrets_tool show INSTRUCTOR_PIN")


def cmd_edit() -> None:
    values = _load()
    tmp = encrypted_path().with_name("skillroute.edit.env")
    tmp.write_text(_serialise(values), encoding="utf-8")
    _lock(tmp)
    try:
        print("Opening Notepad - save and close it to re-encrypt.")
        subprocess.run([NOTEPAD, str(tmp)], check=False)  # nosec B603 - fixed exe path, no shell
        _write_encrypted(dict(dotenv_values(tmp, encoding="utf-8")))
        print("Saved (encrypted).")
    finally:
        _wipe(tmp)


def main(argv: list[str]) -> None:
    if not dpapi.available():
        raise SystemExit("DPAPI encryption is Windows-only. On other systems use environment variables.")
    if not argv:
        print(__doc__)
        return
    cmd, *rest = argv
    if cmd == "encrypt":
        cmd_encrypt()
    elif cmd == "list":
        cmd_list()
    elif cmd == "set" and rest:
        cmd_set(rest[0])
    elif cmd == "unset" and rest:
        cmd_unset(rest[0])
    elif cmd == "show" and rest:
        cmd_show(rest[0])
    elif cmd == "new-pin":
        cmd_new_pin()
    elif cmd == "edit":
        cmd_edit()
    else:
        print(__doc__)


if __name__ == "__main__":
    main(sys.argv[1:])
