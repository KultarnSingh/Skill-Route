"""Secret protection: redaction, leak detection and startup checks.

Layers (see SECURITY.md):
  1. Secrets live only in server environment variables; never in prompts, browser code, files or git.
  2. Every error/log/notice/response body passes through `redact()`.
  3. A response middleware blocks any response that still contains a real secret value.
  4. Startup refuses insecure settings (weak PIN, key sent over plain HTTP to a remote host).
"""
from __future__ import annotations

import logging
import os
import re
from urllib.parse import urlparse

# Environment variable names that hold secrets. Values are read live so rotation takes effect.
SECRET_ENV_NAMES = ("NEXUS_API_KEY", "INSTRUCTOR_PIN", "GATEWAY_TOKEN")
_SECRET_NAME_RE = re.compile(r"(KEY|SECRET|TOKEN|PASSWORD|PASSWD|PIN)$", re.I)
_MIN_SECRET_LEN = 6

# Generic shapes of credentials, redacted even if they are not ours (e.g. echoed by an upstream error).
_GENERIC = [
    re.compile(r"(?i)\b(bearer|basic)\s+[A-Za-z0-9._~+/=\-]{8,}"),
    re.compile(r"(?i)\b(api[_-]?key|x-api-key|authorization|access[_-]?token|client[_-]?secret|secret|password|x-instructor-pin)\b\s*[:=]\s*['\"]?[^\s'\",;&]{6,}"),
    re.compile(r"\bsk-[A-Za-z0-9_\-]{12,}\b"),
    re.compile(r"\bAKIA[0-9A-Z]{16}\b"),
    re.compile(r"\bAIza[0-9A-Za-z_\-]{30,}\b"),
    re.compile(r"\bgh[pousr]_[A-Za-z0-9]{30,}\b"),
    re.compile(r"\beyJ[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}\b"),  # JWT
]
REDACTED = "[REDACTED]"


def secret_values() -> list[str]:
    """Current values of every secret-looking environment variable, longest first."""
    vals = set()
    for name, value in os.environ.items():
        if name in SECRET_ENV_NAMES or _SECRET_NAME_RE.search(name):
            v = (value or "").strip()
            if len(v) >= _MIN_SECRET_LEN:
                vals.add(v)
    return sorted(vals, key=len, reverse=True)


def redact(text) -> str:
    """Remove real secret values and anything shaped like a credential."""
    if text is None:
        return ""
    s = str(text)
    for v in secret_values():
        if v in s:
            s = s.replace(v, REDACTED)
    for pat in _GENERIC:
        s = pat.sub(lambda m: (m.group(1) + " " if m.re.groups and m.group(1) else "") + REDACTED, s)
    return s


def contains_secret(data: bytes | str) -> bool:
    """True if a real secret value appears verbatim (used to block responses)."""
    if isinstance(data, bytes):
        try:
            data = data.decode("utf-8", errors="ignore")
        except Exception:
            return False
    return any(v in data for v in secret_values())


class RedactingFilter(logging.Filter):
    """Logging filter: secrets never reach log files or the console."""

    def filter(self, record: logging.LogRecord) -> bool:
        try:
            msg = record.getMessage()
        except Exception:
            return True
        clean = redact(msg)
        if record.exc_info:
            import traceback
            clean += "\n" + redact("".join(traceback.format_exception(*record.exc_info)))
            record.exc_info = None
            record.exc_text = None
        record.msg, record.args = clean, ()
        return True


def install_log_redaction() -> None:
    f = RedactingFilter()
    for name in ("", "uvicorn", "uvicorn.error", "uvicorn.access", "fastapi", "httpx", "httpcore", "skillroute"):
        lg = logging.getLogger(name)
        if not any(isinstance(x, RedactingFilter) for x in lg.filters):
            lg.addFilter(f)
        for h in lg.handlers:
            if not any(isinstance(x, RedactingFilter) for x in h.filters):
                h.addFilter(f)
    # never log request headers / bodies from the HTTP client
    logging.getLogger("httpx").setLevel(logging.WARNING)
    logging.getLogger("httpcore").setLevel(logging.WARNING)


# ------------------------------------------------------------------ startup checks
WEAK_PINS = {"", "change-me", "changeme", "1234", "12345", "123456", "0000", "password", "admin", "pin", "demo123", "test"}


def is_local_host(host: str | None) -> bool:
    return (host or "").lower() in ("localhost", "127.0.0.1", "::1") or (host or "").endswith(".localhost")


def check_base_url(url: str, name: str = "NEXUS_BASE_URL") -> None:
    """The key/token travels in a header: it must only go over HTTPS (or to this machine for local testing)."""
    if not url:
        return
    p = urlparse(url)
    if p.scheme not in ("http", "https") or not p.hostname:
        raise RuntimeError(f"{name} must be a full http(s) URL")
    if p.username or p.password:
        raise RuntimeError(f"{name} must not contain credentials")
    if p.scheme != "https" and not is_local_host(p.hostname):
        raise RuntimeError(f"{name} must use https:// so the key/token is encrypted in transit")


def startup_problems() -> list[str]:
    """Insecure configuration that should stop the server from starting."""
    problems = []
    dev = os.getenv("SKILLROUTE_DEV_MODE") == "1"
    pin = os.getenv("INSTRUCTOR_PIN", "")
    if not dev and (pin.lower() in WEAK_PINS or len(pin) < 12 or pin.isdigit()):
        problems.append("INSTRUCTOR_PIN is missing, a placeholder, all digits, or shorter than 12 characters "
                        "(use: python -m app.secrets_tool new-pin)")
    key = os.getenv("NEXUS_API_KEY", "")
    if key and not dev and key.lower().startswith(("replace", "your", "fake", "test")):
        problems.append("NEXUS_API_KEY looks like a placeholder")
    try:
        check_base_url(os.getenv("NEXUS_BASE_URL", ""))
    except RuntimeError as e:
        problems.append(str(e))
    if key and pin and key == pin:
        problems.append("INSTRUCTOR_PIN must not equal NEXUS_API_KEY")
    gw, token = os.getenv("GATEWAY_URL", "").strip(), os.getenv("GATEWAY_TOKEN", "").strip()
    if gw:
        try:
            check_base_url(gw, "GATEWAY_URL")
        except RuntimeError as e:
            problems.append(str(e))
        if key:
            problems.append("gateway mode: NEXUS_API_KEY must NOT be on the app server - remove it "
                            "(the key lives only on the gateway server)")
        if len(token) < 32:
            problems.append("GATEWAY_TOKEN is missing or shorter than 32 characters (use gateway/make_token.py)")
        if token and pin and token == pin:
            problems.append("INSTRUCTOR_PIN must not equal GATEWAY_TOKEN")
    elif token:
        problems.append("GATEWAY_TOKEN is set but GATEWAY_URL is not")
    from .envfile import inside_project, secrets_files_in_project, secrets_path
    stray = secrets_files_in_project()
    if stray:
        problems.append(f"secrets file(s) inside the project folder: {', '.join(stray)} - move them to "
                        f"{secrets_path()} and delete them here")
    if os.getenv("SKILLROUTE_ENV_FILE") and inside_project(secrets_path()):
        problems.append("SKILLROUTE_ENV_FILE points inside the project folder - it must be outside")
    from .envfile import plaintext_problem
    plain = plaintext_problem()
    if plain and not dev:
        problems.append(plain)
    return problems
