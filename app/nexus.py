<<<<<<< HEAD
"""Nexus AI client. Every AI call in the app goes through this module (server-side only).

The API key is read from the environment and never sent to the browser.
Every call is logged with input/output tokens and latency to data/runtime/usage.jsonl
so baseline vs optimised runs can be compared.

Endpoint shapes assume an OpenAI-compatible gateway; adjust the three paths in .env if
your Nexus deployment differs.
"""
from __future__ import annotations

import base64
import json
import os
import re
import threading
import time
from collections import deque
from pathlib import Path

import httpx

from .secrets_guard import check_base_url, redact

RUNTIME = Path(os.getenv("SKILLROUTE_RUNTIME") or Path(__file__).resolve().parent.parent / "data" / "runtime")
_lock = threading.Lock()


class NexusError(RuntimeError):
    """Error text is always redacted, so it is safe to store, log or show to the instructor."""

    def __init__(self, msg: str):
        super().__init__(redact(msg))


def _cfg(name: str, default: str = "") -> str:
    return os.getenv(name, default).strip()


def model(role: str) -> str:
    defaults = {
        "VISION": "gemma-4-e2b",
        "DIAGNOSIS": "nova-micro",
        "DIAGNOSIS_STRONG": "gemma-4-e2b",
        "PRACTICE": "gemma-4-e2b",
        "FEEDBACK": "nova-micro",
        "STT": "whisper-1",
        "TTS": "polly-standard",
    }
    return _cfg(f"MODEL_{role}", defaults[role])


def gateway_mode() -> bool:
    """GATEWAY_URL set -> every AI call goes to our own gateway; the Nexus key is NOT on this server."""
    return bool(_cfg("GATEWAY_URL"))


def _base() -> str:
    if gateway_mode():
        base = _cfg("GATEWAY_URL").rstrip("/")
        try:
            check_base_url(base, "GATEWAY_URL")
        except RuntimeError as e:
            raise NexusError(str(e))
        return base + "/v1"
    base = _cfg("NEXUS_BASE_URL").rstrip("/")
    if not base:
        raise NexusError("NEXUS_BASE_URL is not configured")
    try:
        check_base_url(base)          # key only over HTTPS (or to this machine)
    except RuntimeError as e:
        raise NexusError(str(e))
    return base


def _path(name: str, default: str) -> str:
    """The gateway exposes fixed OpenAI-style paths; custom Nexus paths are configured on the gateway."""
    return default if gateway_mode() else _cfg(name, default)


def _headers() -> dict:
    if gateway_mode():
        token = _cfg("GATEWAY_TOKEN")
        if not token:
            raise NexusError("GATEWAY_TOKEN is not configured")
        return {"Authorization": f"Bearer {token}"}
    key = _cfg("NEXUS_API_KEY")
    if not key:
        raise NexusError("NEXUS_API_KEY is not configured")
    return {"Authorization": f"Bearer {key}"}


def configured() -> bool:
    if gateway_mode():
        return bool(_cfg("GATEWAY_TOKEN"))
    return bool(_cfg("NEXUS_API_KEY") and _cfg("NEXUS_BASE_URL"))


def _log(rec: dict) -> None:
    if rec.get("error"):
        rec["error"] = redact(rec["error"])
    rec["ts"] = time.time()
    rec["prompt_version"] = _cfg("PROMPT_VERSION", "v2")
    RUNTIME.mkdir(parents=True, exist_ok=True)
    with _lock, open(RUNTIME / "usage.jsonl", "a", encoding="utf-8") as f:
        f.write(json.dumps(rec) + "\n")


def _daily_cap_reached() -> bool:
    """App-side budget (on top of the gateway's): at most NEXUS_DAILY_CALL_CAP AI calls per UTC day."""
    cap = int(_cfg("NEXUS_DAILY_CALL_CAP", "1500") or 1500)
    f = RUNTIME / f"calls-{time.strftime('%Y-%m-%d', time.gmtime())}.count"
    with _lock:
        RUNTIME.mkdir(parents=True, exist_ok=True)
        try:
            n = int(f.read_text(encoding="utf-8") or 0)
        except (OSError, ValueError):
            n = 0
        if n >= cap:
            return True
        f.write_text(str(n + 1), encoding="utf-8")
    return False


_recent_calls: deque = deque()
_pace_lock = threading.Lock()
MAX_WAIT = 30.0          # never hold a request longer than this waiting for the provider's rate window


def _pace() -> None:
    """Stay under the key's requests-per-minute limit (NEXUS_MAX_RPM, e.g. 10) by queueing instead of failing.
    Unset or 0 = no pacing. Threads wait in turn; nobody waits longer than MAX_WAIT."""
    try:
        rpm = int(_cfg("NEXUS_MAX_RPM", "0") or 0)
    except ValueError:
        rpm = 0
    if rpm <= 0:
        return
    try:
        max_wait = float(_cfg("NEXUS_MAX_WAIT", str(MAX_WAIT)))      # batch jobs (evals) may wait longer
    except ValueError:
        max_wait = MAX_WAIT
    deadline = time.monotonic() + max_wait
    while True:
        with _pace_lock:
            now = time.monotonic()
            while _recent_calls and now - _recent_calls[0] >= 60:
                _recent_calls.popleft()
            if len(_recent_calls) < rpm:
                _recent_calls.append(now)
                return
            wait = 60 - (now - _recent_calls[0]) + 0.05
        if time.monotonic() + wait > deadline:
            raise NexusError("the AI service is busy right now - please try again in a minute")
        time.sleep(min(wait, 1.0))


def _request_ms(r: httpx.Response) -> int:
    """How long the request itself took - not the time spent waiting for the rate limit."""
    try:
        return round(r.elapsed.total_seconds() * 1000)
    except (RuntimeError, AttributeError):       # mocked transports have no timing
        return 0


def _retry_after(r: httpx.Response, attempt: int) -> float:
    """Seconds to wait before retrying: the provider's Retry-After hint if it gives one, else a short backoff."""
    try:
        hinted = float(r.headers.get("retry-after", ""))
    except ValueError:
        hinted = 0.0
    return min(MAX_WAIT, hinted) if hinted > 0 else 1.5 * (attempt + 1) * (4 if r.status_code == 429 else 1)


def _post(path: str, op: str, mdl: str, **kw) -> httpx.Response:
    if _daily_cap_reached():
        _log({"op": op, "model": mdl, "ok": False, "error": "daily AI call cap reached"})
        raise NexusError(f"daily AI call limit reached for {op} - try again tomorrow")
    url = _base() + path
    timeout = float(_cfg("NEXUS_TIMEOUT", "60"))
    last = None
    for attempt in range(3):
        _pace()
        wait = 1.5 * (attempt + 1)
        try:
            # follow_redirects=False: the Authorization header is never forwarded to another host
            r = httpx.post(url, headers=_headers(), timeout=timeout, follow_redirects=False, **kw)
        except httpx.HTTPError as e:
            last = f"network error: {type(e).__name__}"
        else:
            if r.status_code < 300:
                return r
            if 300 <= r.status_code < 400:
                last = f"HTTP {r.status_code}: redirect refused (the API key is never sent to another URL)"
                break
            last = redact(f"HTTP {r.status_code}: {r.text[:200]}")
            if r.status_code not in (408, 429, 500, 502, 503, 504):
                break
            wait = _retry_after(r, attempt)
        time.sleep(wait)
    _log({"op": op, "model": mdl, "ok": False, "error": last})
    raise NexusError(f"Nexus call failed for {op}: {last}")


def chat(op: str, mdl: str, system: str, user: str | list, max_tokens: int,
         temperature: float = 0.2) -> tuple[str, dict]:
    """Chat completion. `user` may be a string or an OpenAI-style content list (for images)."""
    body = {
        "model": mdl,
        "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
        "max_tokens": max_tokens,
        "temperature": temperature,
    }
    r = _post(_path("NEXUS_CHAT_PATH", "/chat/completions"), op, mdl, json=body)
    ms = _request_ms(r)
    try:
        data = r.json()
        text = data["choices"][0]["message"]["content"] or ""
        if isinstance(text, list):  # some gateways return content parts
            text = "".join(p.get("text", "") for p in text if isinstance(p, dict))
    except (ValueError, KeyError, IndexError, TypeError) as e:
        _log({"op": op, "model": mdl, "ok": False, "error": "malformed response"})
        raise NexusError(f"malformed Nexus response for {op}") from e
    u = data.get("usage") or {}
    usage = {"op": op, "model": mdl, "ok": True, "latency_ms": ms,
             "input_tokens": u.get("prompt_tokens", u.get("input_tokens", 0)),
             "output_tokens": u.get("completion_tokens", u.get("output_tokens", 0))}
    _log(usage)
    return text, usage


def image_part(data: bytes, mime: str) -> dict:
    return {"type": "image_url",
            "image_url": {"url": f"data:{mime};base64,{base64.b64encode(data).decode()}"}}


def transcribe(data: bytes, filename: str, mime: str) -> str:
    mdl = model("STT")
    r = _post(_path("NEXUS_STT_PATH", "/audio/transcriptions"), "transcribe", mdl,
              files={"file": (filename, data, mime)}, data={"model": mdl, "language": "en"})
    ms = _request_ms(r)
    try:
        text = r.json().get("text", "")
    except ValueError:
        text = r.text
    _log({"op": "transcribe", "model": mdl, "ok": True, "latency_ms": ms,
          "audio_bytes": len(data), "input_tokens": 0, "output_tokens": 0})
    return text or ""


def speak(text: str) -> bytes:
    mdl = model("TTS")
    r = _post(_path("NEXUS_TTS_PATH", "/audio/speech"), "tts", mdl,
              json={"model": mdl, "input": text, "voice": _cfg("TTS_VOICE", "Joanna"),
                    "response_format": "mp3", "speed": float(_cfg("TTS_SPEED", "0.9") or 0.9)})
    ms = _request_ms(r)
    ctype = r.headers.get("content-type", "")
    audio = r.content
    if "json" in ctype:  # some gateways return base64 audio in JSON
        j = r.json()
        b64 = j.get("audio") or j.get("data") or ""
        audio = base64.b64decode(b64) if b64 else b""
    if not audio:
        raise NexusError("TTS returned no audio")
    _log({"op": "tts", "model": mdl, "ok": True, "latency_ms": ms, "characters": len(text),
          "input_tokens": 0, "output_tokens": 0})
    return audio


_FENCE = re.compile(r"^```(?:json)?\s*|\s*```$", re.MULTILINE)


def parse_json(text: str) -> dict:
    """Extract the first JSON object from a model reply."""
    t = _FENCE.sub("", (text or "").strip())
    start, end = t.find("{"), t.rfind("}")
    if start == -1 or end <= start:
        raise ValueError("no JSON object in model output")
    obj = json.loads(t[start:end + 1])
    if not isinstance(obj, dict):
        raise ValueError("model output is not a JSON object")
    return obj


def usage_summary() -> dict:
    path = RUNTIME / "usage.jsonl"
    rows = []
    if path.exists():
        for line in path.read_text(encoding="utf-8").splitlines():
            try:
                rows.append(json.loads(line))
            except ValueError:
                pass
    out: dict = {}
    for r in rows:
        k = f"{r.get('prompt_version')}|{r.get('op')}|{r.get('model')}"
        a = out.setdefault(k, {"calls": 0, "failed": 0, "input_tokens": 0, "output_tokens": 0, "latency_ms": 0})
        a["calls"] += 1
        a["failed"] += 0 if r.get("ok") else 1
        a["input_tokens"] += r.get("input_tokens") or 0
        a["output_tokens"] += r.get("output_tokens") or 0
        a["latency_ms"] += r.get("latency_ms") or 0
    return {"by_version_op_model": out, "total_calls": len(rows)}
=======
"""Nexus AI client. Every AI call in the app goes through this module (server-side only).

The API key is read from the environment and never sent to the browser.
Every call is logged with input/output tokens and latency to data/runtime/usage.jsonl
so baseline vs optimised runs can be compared.

Endpoint shapes assume an OpenAI-compatible gateway; adjust the three paths in .env if
your Nexus deployment differs.
"""
from __future__ import annotations

import base64
import json
import os
import re
import threading
import time
from collections import deque
from pathlib import Path

import httpx

from .secrets_guard import check_base_url, redact

RUNTIME = Path(os.getenv("SKILLROUTE_RUNTIME") or Path(__file__).resolve().parent.parent / "data" / "runtime")
_lock = threading.Lock()


class NexusError(RuntimeError):
    """Error text is always redacted, so it is safe to store, log or show to the instructor."""

    def __init__(self, msg: str):
        super().__init__(redact(msg))


def _cfg(name: str, default: str = "") -> str:
    return os.getenv(name, default).strip()


def model(role: str) -> str:
    defaults = {
        "VISION": "claude-haiku-5-5",
        "DIAGNOSIS": "gemma-4-e2b",
        "DIAGNOSIS_STRONG": "claude-haiku-5-5",
        "PRACTICE": "gemma-4-e2b",
        "PRACTICE_STRONG": "claude-haiku-5-5",   # second try for skills the cheap model left short
        "FEEDBACK": "nova-micro",
        "STT": "whisper-1",
        "TTS": "polly-standard",
    }
    return _cfg(f"MODEL_{role}", defaults[role])


def gateway_mode() -> bool:
    """GATEWAY_URL set -> every AI call goes to our own gateway; the Nexus key is NOT on this server."""
    return bool(_cfg("GATEWAY_URL"))


def _base() -> str:
    if gateway_mode():
        base = _cfg("GATEWAY_URL").rstrip("/")
        try:
            check_base_url(base, "GATEWAY_URL")
        except RuntimeError as e:
            raise NexusError(str(e))
        return base + "/v1"
    base = _cfg("NEXUS_BASE_URL").rstrip("/")
    if not base:
        raise NexusError("NEXUS_BASE_URL is not configured")
    try:
        check_base_url(base)          # key only over HTTPS (or to this machine)
    except RuntimeError as e:
        raise NexusError(str(e))
    return base


def _path(name: str, default: str) -> str:
    """The gateway exposes fixed OpenAI-style paths; custom Nexus paths are configured on the gateway."""
    return default if gateway_mode() else _cfg(name, default)


def _headers() -> dict:
    if gateway_mode():
        token = _cfg("GATEWAY_TOKEN")
        if not token:
            raise NexusError("GATEWAY_TOKEN is not configured")
        return {"Authorization": f"Bearer {token}"}
    key = _cfg("NEXUS_API_KEY")
    if not key:
        raise NexusError("NEXUS_API_KEY is not configured")
    return {"Authorization": f"Bearer {key}"}


def configured() -> bool:
    if gateway_mode():
        return bool(_cfg("GATEWAY_TOKEN"))
    return bool(_cfg("NEXUS_API_KEY") and _cfg("NEXUS_BASE_URL"))


def _log(rec: dict) -> None:
    if rec.get("error"):
        rec["error"] = redact(rec["error"])
    rec["ts"] = time.time()
    rec["prompt_version"] = _cfg("PROMPT_VERSION", "v2")
    RUNTIME.mkdir(parents=True, exist_ok=True)
    with _lock, open(RUNTIME / "usage.jsonl", "a", encoding="utf-8") as f:
        f.write(json.dumps(rec) + "\n")


def _daily_cap_reached() -> bool:
    """App-side budget (on top of the gateway's): at most NEXUS_DAILY_CALL_CAP AI calls per UTC day."""
    cap = int(_cfg("NEXUS_DAILY_CALL_CAP", "1500") or 1500)
    f = RUNTIME / f"calls-{time.strftime('%Y-%m-%d', time.gmtime())}.count"
    with _lock:
        RUNTIME.mkdir(parents=True, exist_ok=True)
        try:
            n = int(f.read_text(encoding="utf-8") or 0)
        except (OSError, ValueError):
            n = 0
        if n >= cap:
            return True
        f.write_text(str(n + 1), encoding="utf-8")
    return False


_recent_calls: deque = deque()
_pace_lock = threading.Lock()
MAX_WAIT = 30.0          # never hold a request longer than this waiting for the provider's rate window


def _pace() -> None:
    """Stay under the key's requests-per-minute limit (NEXUS_MAX_RPM, e.g. 10) by queueing instead of failing.
    Unset or 0 = no pacing. Threads wait in turn; nobody waits longer than MAX_WAIT."""
    try:
        rpm = int(_cfg("NEXUS_MAX_RPM", "0") or 0)
    except ValueError:
        rpm = 0
    if rpm <= 0:
        return
    try:
        max_wait = float(_cfg("NEXUS_MAX_WAIT", str(MAX_WAIT)))      # batch jobs (evals) may wait longer
    except ValueError:
        max_wait = MAX_WAIT
    deadline = time.monotonic() + max_wait
    while True:
        with _pace_lock:
            now = time.monotonic()
            while _recent_calls and now - _recent_calls[0] >= 60:
                _recent_calls.popleft()
            if len(_recent_calls) < rpm:
                _recent_calls.append(now)
                return
            wait = 60 - (now - _recent_calls[0]) + 0.05
        if time.monotonic() + wait > deadline:
            raise NexusError("the AI service is busy right now - please try again in a minute")
        time.sleep(min(wait, 1.0))


def _request_ms(r: httpx.Response) -> int:
    """How long the request itself took - not the time spent waiting for the rate limit."""
    try:
        return round(r.elapsed.total_seconds() * 1000)
    except (RuntimeError, AttributeError):       # mocked transports have no timing
        return 0


def _retry_after(r: httpx.Response, attempt: int) -> float:
    """Seconds to wait before retrying: the provider's Retry-After hint if it gives one, else a short backoff."""
    try:
        hinted = float(r.headers.get("retry-after", ""))
    except ValueError:
        hinted = 0.0
    return min(MAX_WAIT, hinted) if hinted > 0 else 1.5 * (attempt + 1) * (4 if r.status_code == 429 else 1)


def _post(path: str, op: str, mdl: str, **kw) -> httpx.Response:
    if _daily_cap_reached():
        _log({"op": op, "model": mdl, "ok": False, "error": "daily AI call cap reached"})
        raise NexusError(f"daily AI call limit reached for {op} - try again tomorrow")
    url = _base() + path
    timeout = float(_cfg("NEXUS_TIMEOUT", "60"))
    last = shown = None
    for attempt in range(3):
        _pace()
        wait = 1.5 * (attempt + 1)
        try:
            # follow_redirects=False: the Authorization header is never forwarded to another host
            r = httpx.post(url, headers=_headers(), timeout=timeout, follow_redirects=False, **kw)
        except httpx.HTTPError as e:
            last = f"network error: {type(e).__name__}"
        else:
            if r.status_code < 300:
                return r
            if 300 <= r.status_code < 400:
                last = f"HTTP {r.status_code}: redirect refused (the API key is never sent to another URL)"
                break
            last = redact(f"HTTP {r.status_code}: {r.text[:200]}")
            shown = None
            if r.status_code in (401, 403):     # the gateway refused this model: the teacher sees a plain message
                shown = (f"HTTP {r.status_code}: the AI service refused model {mdl} "
                         "(it may be unavailable for this key right now)")
            if r.status_code not in (408, 429, 500, 502, 503, 504):
                break
            wait = _retry_after(r, attempt)
        time.sleep(wait)
    _log({"op": op, "model": mdl, "ok": False, "error": last})        # the log keeps the (redacted) raw error
    raise NexusError(f"Nexus call failed for {op}: {shown or last}")


def chat(op: str, mdl: str, system: str, user: str | list, max_tokens: int,
         temperature: float = 0.2) -> tuple[str, dict]:
    """Chat completion. `user` may be a string or an OpenAI-style content list (for images)."""
    body = {
        "model": mdl,
        "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
        "max_tokens": max_tokens,
        "temperature": temperature,
    }
    r = _post(_path("NEXUS_CHAT_PATH", "/chat/completions"), op, mdl, json=body)
    ms = _request_ms(r)
    try:
        data = r.json()
        text = data["choices"][0]["message"]["content"] or ""
        if isinstance(text, list):  # some gateways return content parts
            text = "".join(p.get("text", "") for p in text if isinstance(p, dict))
    except (ValueError, KeyError, IndexError, TypeError) as e:
        _log({"op": op, "model": mdl, "ok": False, "error": "malformed response"})
        raise NexusError(f"malformed Nexus response for {op}") from e
    u = data.get("usage") or {}
    usage = {"op": op, "model": mdl, "ok": True, "latency_ms": ms,
             "input_tokens": u.get("prompt_tokens", u.get("input_tokens", 0)),
             "output_tokens": u.get("completion_tokens", u.get("output_tokens", 0))}
    _log(usage)
    return text, usage


def image_part(data: bytes, mime: str) -> dict:
    return {"type": "image_url",
            "image_url": {"url": f"data:{mime};base64,{base64.b64encode(data).decode()}"}}


def transcribe(data: bytes, filename: str, mime: str) -> str:
    mdl = model("STT")
    r = _post(_path("NEXUS_STT_PATH", "/audio/transcriptions"), "transcribe", mdl,
              files={"file": (filename, data, mime)}, data={"model": mdl, "language": "en"})
    ms = _request_ms(r)
    try:
        text = r.json().get("text", "")
    except ValueError:
        text = r.text
    _log({"op": "transcribe", "model": mdl, "ok": True, "latency_ms": ms,
          "audio_bytes": len(data), "input_tokens": 0, "output_tokens": 0})
    return text or ""


def speak(text: str) -> bytes:
    mdl = model("TTS")
    r = _post(_path("NEXUS_TTS_PATH", "/audio/speech"), "tts", mdl,
              json={"model": mdl, "input": text, "voice": _cfg("TTS_VOICE", "Joanna"),
                    "response_format": "mp3", "speed": float(_cfg("TTS_SPEED", "0.9") or 0.9)})
    ms = _request_ms(r)
    ctype = r.headers.get("content-type", "")
    audio = r.content
    if "json" in ctype:  # some gateways return base64 audio in JSON
        j = r.json()
        b64 = j.get("audio") or j.get("data") or ""
        audio = base64.b64decode(b64) if b64 else b""
    if not audio:
        raise NexusError("TTS returned no audio")
    _log({"op": "tts", "model": mdl, "ok": True, "latency_ms": ms, "characters": len(text),
          "input_tokens": 0, "output_tokens": 0})
    return audio


_FENCE = re.compile(r"^```(?:json)?\s*|\s*```$", re.MULTILINE)


def parse_json(text: str) -> dict:
    """Extract the first JSON object from a model reply."""
    t = _FENCE.sub("", (text or "").strip())
    start, end = t.find("{"), t.rfind("}")
    if start == -1 or end <= start:
        raise ValueError("no JSON object in model output")
    obj = json.loads(t[start:end + 1])
    if not isinstance(obj, dict):
        raise ValueError("model output is not a JSON object")
    return obj


def salvage_list(text: str, key: str) -> list[dict]:
    """Complete objects from a reply cut off inside `"key": [ {...}, {...}, {...` (the last, partial one is dropped)."""
    t = _FENCE.sub("", (text or "").strip())
    i = t.find(f'"{key}"')
    j = t.find("[", i) if i != -1 else -1
    if j == -1:
        return []
    dec, pos, out = json.JSONDecoder(), j + 1, []
    while pos < len(t):
        while pos < len(t) and t[pos] in " \t\r\n,":
            pos += 1
        if pos >= len(t) or t[pos] != "{":
            break
        try:
            obj, pos = dec.raw_decode(t, pos)
        except ValueError:
            break
        if isinstance(obj, dict):
            out.append(obj)
    return out


def usage_summary() -> dict:
    path = RUNTIME / "usage.jsonl"
    rows = []
    if path.exists():
        for line in path.read_text(encoding="utf-8").splitlines():
            try:
                rows.append(json.loads(line))
            except ValueError:
                pass
    out: dict = {}
    for r in rows:
        k = f"{r.get('prompt_version')}|{r.get('op')}|{r.get('model')}"
        a = out.setdefault(k, {"calls": 0, "failed": 0, "input_tokens": 0, "output_tokens": 0, "latency_ms": 0})
        a["calls"] += 1
        a["failed"] += 0 if r.get("ok") else 1
        a["input_tokens"] += r.get("input_tokens") or 0
        a["output_tokens"] += r.get("output_tokens") or 0
        a["latency_ms"] += r.get("latency_ms") or 0
    return {"by_version_op_model": out, "total_calls": len(rows)}
>>>>>>> b8111aca38283017a86d5229cc53567fb3689b54
