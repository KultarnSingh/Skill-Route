"""SkillRoute Nexus Gateway - the ONLY place that holds the Nexus API key.

SkillRoute (app server) --(gateway token, HTTPS)--> this gateway --(Nexus key)--> Nexus AI

What it enforces (in code):
  * token auth: only callers with a valid gateway token (the gateway stores just its SHA-256 hash)
  * optional IP allow-list
  * only three operations: chat, transcription, speech - nothing else is reachable
  * model allow-list, max_tokens cap, message/body size caps, unknown request fields dropped
  * per-minute rate limit, daily request cap, daily token cap  (-> HTTP 429)
  * kill switch: GATEWAY_DISABLED=1 or a file named KILL in the data folder  (-> HTTP 503)
  * Nexus key only in the outgoing Authorization header; HTTPS required; redirects refused
  * every error and log line redacted; any response containing the key is blocked
  * call log without bodies or secrets (data/calls-YYYY-MM-DD.jsonl)

Run:  uvicorn gateway:app --host 127.0.0.1 --port 8800      (put HTTPS in front - see DEPLOY.md)
"""
from __future__ import annotations

import hashlib
import hmac
import json
import logging
import os
import re
import threading
import time
from collections import defaultdict, deque
from contextlib import asynccontextmanager
from pathlib import Path
from urllib.parse import urlparse

import httpx
from starlette.concurrency import run_in_threadpool
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse, Response

log = logging.getLogger("gateway")
_lock = threading.Lock()


# ------------------------------------------------------------------ configuration (environment only)
def cfg(name: str, default: str = "") -> str:
    return os.getenv(name, default).strip()


def cfg_int(name: str, default: int) -> int:
    try:
        return int(cfg(name, str(default)))
    except ValueError:
        return default


def data_dir() -> Path:
    p = Path(cfg("GATEWAY_DATA_DIR") or Path(__file__).resolve().parent / "data")
    p.mkdir(parents=True, exist_ok=True)
    return p


def allowed_models() -> set[str]:
    return {m.strip() for m in cfg("GATEWAY_ALLOWED_MODELS",
            "gemma-4-e2b,nova-micro,whisper-1,polly-standard").split(",") if m.strip()}


def token_hashes() -> list[str]:
    return [h.strip().lower() for h in cfg("GATEWAY_TOKEN_SHA256").split(",") if h.strip()]


# ------------------------------------------------------------------ redaction
_GENERIC = [re.compile(r"(?i)\b(bearer)\s+[A-Za-z0-9._~+/=\-]{8,}"),
            re.compile(r"(?i)\b(api[_-]?key|authorization|token|secret)\b\s*[:=]\s*['\"]?[^\s'\",;&]{6,}")]


def redact(text) -> str:
    s = str(text or "")
    for name in ("NEXUS_API_KEY",):
        v = cfg(name)
        if len(v) >= 6:
            s = s.replace(v, "[REDACTED]")
    for p in _GENERIC:
        s = p.sub(lambda m: m.group(1) + " [REDACTED]", s)
    return s


class _Redact(logging.Filter):
    def filter(self, record):
        try:
            msg = record.getMessage()
        except (TypeError, ValueError):
            msg = str(record.msg)
        record.msg, record.args = redact(msg), ()
        record.exc_info = record.exc_text = None
        return True


for _n in ("", "uvicorn", "uvicorn.error", "uvicorn.access", "gateway", "httpx"):
    logging.getLogger(_n).addFilter(_Redact())
logging.getLogger("httpx").setLevel(logging.WARNING)


# ------------------------------------------------------------------ startup checks
def startup_problems() -> list[str]:
    problems = []
    base = cfg("NEXUS_BASE_URL")
    p = urlparse(base)
    if not base or p.scheme != "https" or not p.hostname or p.username or p.password:
        problems.append("NEXUS_BASE_URL must be an https:// URL without credentials")
    key = cfg("NEXUS_API_KEY")
    if len(key) < 12 or key.lower().startswith(("replace", "your", "fake", "test", "<")):
        problems.append("NEXUS_API_KEY is missing or looks like a placeholder")
    hashes = token_hashes()
    if not hashes or not all(re.fullmatch(r"[0-9a-f]{64}", h) for h in hashes):
        problems.append("GATEWAY_TOKEN_SHA256 must be one or more 64-hex SHA-256 hashes (use make_token.py)")
    if not allowed_models():
        problems.append("GATEWAY_ALLOWED_MODELS is empty")
    return problems


@asynccontextmanager
async def lifespan(_app):
    problems = startup_problems()
    if problems and cfg("GATEWAY_DEV_MODE") != "1":
        raise RuntimeError("Gateway refusing to start: " + "; ".join(problems))
    yield


app = FastAPI(title="SkillRoute Nexus Gateway", docs_url=None, redoc_url=None, openapi_url=None, lifespan=lifespan)


# ------------------------------------------------------------------ usage accounting
def _day() -> str:
    return time.strftime("%Y-%m-%d", time.gmtime())


def _usage_file() -> Path:
    return data_dir() / f"usage-{_day()}.json"


def usage_today() -> dict:
    f = _usage_file()
    if f.exists():
        try:
            return json.loads(f.read_text(encoding="utf-8"))
        except ValueError:
            pass
    return {"requests": 0, "tokens": 0, "denied": 0}


def _bump(**inc) -> dict:
    with _lock:
        u = usage_today()
        for k, v in inc.items():
            u[k] = u.get(k, 0) + v
        _usage_file().write_text(json.dumps(u), encoding="utf-8")
        return u


def _call_log(entry: dict) -> None:
    entry["ts"] = round(time.time(), 3)
    with _lock, open(data_dir() / f"calls-{_day()}.jsonl", "a", encoding="utf-8") as f:
        f.write(json.dumps(entry) + "\n")


_rate: dict[str, deque] = defaultdict(deque)
_fails: dict[str, deque] = defaultdict(deque)


# ------------------------------------------------------------------ guard middleware
def _deny(status: int, detail: str, ip: str, reason: str):
    _bump(denied=1)
    _call_log({"ip": ip, "status": status, "denied": reason})
    return JSONResponse({"detail": detail}, status_code=status)


@app.middleware("http")
async def guard(request: Request, call_next):
    ip = request.client.host if request.client else "?"
    path = request.url.path
    if path == "/health":
        return await call_next(request)
    now = time.time()
    # brute-force lockout: 10 bad tokens in 15 minutes
    f = _fails[ip]
    while f and now - f[0] > 900:
        f.popleft()
    if len(f) >= 10:
        return _deny(429, "too many failed attempts", ip, "lockout")
    allow_ips = {x.strip() for x in cfg("GATEWAY_ALLOWED_IPS").split(",") if x.strip()}
    if allow_ips and ip not in allow_ips:
        return _deny(403, "forbidden", ip, "ip")
    auth = request.headers.get("authorization", "")
    token = auth[7:].strip() if auth.lower().startswith("bearer ") else ""
    digest = hashlib.sha256(token.encode()).hexdigest() if token else ""
    if not token or not any(hmac.compare_digest(digest, h) for h in token_hashes()):
        f.append(now)
        return _deny(401, "unauthorized", ip, "token")
    if cfg("GATEWAY_DISABLED") == "1" or (data_dir() / "KILL").exists():
        return _deny(503, "gateway disabled by owner", ip, "kill-switch")
    try:
        length = int(request.headers.get("content-length") or 0)
    except ValueError:
        return _deny(400, "bad request", ip, "length")
    if length > cfg_int("GATEWAY_MAX_BODY", 12 * 1024 * 1024):
        return _deny(413, "request too large", ip, "size")
    q = _rate[ip]
    while q and now - q[0] > 60:
        q.popleft()
    if len(q) >= cfg_int("GATEWAY_RATE_PER_MIN", 60):
        return _deny(429, "rate limit - slow down", ip, "rate")
    u = usage_today()
    if u["requests"] >= cfg_int("GATEWAY_DAILY_REQUESTS", 2000):
        return _deny(429, "daily request limit reached", ip, "daily-requests")
    if u["tokens"] >= cfg_int("GATEWAY_DAILY_TOKENS", 1_500_000):
        return _deny(429, "daily token limit reached", ip, "daily-tokens")
    q.append(now)
    response = await call_next(request)
    response.headers["Cache-Control"] = "no-store"
    response.headers["X-Content-Type-Options"] = "nosniff"
    return response


# ------------------------------------------------------------------ upstream
class Upstream(RuntimeError):
    def __init__(self, status: int, msg: str):
        super().__init__(redact(msg))
        self.status = status


def _forward(path: str, **kw) -> httpx.Response:
    url = cfg("NEXUS_BASE_URL").rstrip("/") + path
    try:
        r = httpx.post(url, headers={"Authorization": f"Bearer {cfg('NEXUS_API_KEY')}"},
                       timeout=float(cfg("GATEWAY_UPSTREAM_TIMEOUT", "90")), follow_redirects=False, **kw)
    except httpx.HTTPError as e:
        raise Upstream(502, f"upstream network error: {type(e).__name__}")
    if 300 <= r.status_code < 400:
        raise Upstream(502, "upstream redirect refused")
    if r.status_code >= 400:
        raise Upstream(r.status_code if r.status_code in (400, 408, 413, 429, 500, 502, 503, 504) else 502,
                       f"upstream HTTP {r.status_code}: {r.text[:200]}")
    return r


def _safe(content: bytes, media_type: str, status: int = 200) -> Response:
    key = cfg("NEXUS_API_KEY")
    if key and key.encode() in content:
        log.critical("blocked an upstream response containing the Nexus key")
        return JSONResponse({"detail": "blocked by gateway leak guard"}, status_code=502)
    return Response(content=content, media_type=media_type, status_code=status)


def _err(e: Upstream, ip: str, op: str, model: str, t0: float) -> JSONResponse:
    _call_log({"ip": ip, "op": op, "model": model, "status": e.status, "error": str(e)[:200],
               "ms": round((time.perf_counter() - t0) * 1000)})
    return JSONResponse({"detail": str(e)}, status_code=e.status)


def _check_model(model) -> str | None:
    return model if isinstance(model, str) and model in allowed_models() else None


# ------------------------------------------------------------------ the three allowed operations
@app.get("/health")
def health():
    return {"ok": True}


@app.post("/v1/chat/completions")
async def chat(request: Request):
    ip, t0 = request.client.host if request.client else "?", time.perf_counter()
    try:
        body = json.loads(await request.body())
    except (ValueError, RecursionError):
        return JSONResponse({"detail": "body must be JSON"}, status_code=400)
    if not isinstance(body, dict):
        return JSONResponse({"detail": "body must be a JSON object"}, status_code=400)
    model = _check_model(body.get("model"))
    if not model:
        return _deny(403, "model not allowed", ip, "model")
    msgs = body.get("messages")
    if not isinstance(msgs, list) or not 1 <= len(msgs) <= 8:
        return JSONResponse({"detail": "messages must be a list of 1-8 items"}, status_code=400)
    if body.get("stream"):
        return JSONResponse({"detail": "streaming is not allowed"}, status_code=400)
    max_tokens = body.get("max_tokens", 512)
    cap = cfg_int("GATEWAY_MAX_TOKENS", 4000)
    if not isinstance(max_tokens, int) or max_tokens < 1:
        return JSONResponse({"detail": "max_tokens must be a positive integer"}, status_code=400)
    clean = {"model": model, "messages": msgs, "max_tokens": min(max_tokens, cap)}
    if isinstance(body.get("temperature"), (int, float)):
        clean["temperature"] = max(0.0, min(1.5, float(body["temperature"])))
    try:
        r = await run_in_threadpool(_forward, cfg("NEXUS_CHAT_PATH", "/chat/completions"), json=clean)
    except Upstream as e:
        return _err(e, ip, "chat", model, t0)
    used = 0
    try:
        u = r.json().get("usage") or {}
        used = int(u.get("prompt_tokens", u.get("input_tokens", 0)) or 0) + \
            int(u.get("completion_tokens", u.get("output_tokens", 0)) or 0)
    except (ValueError, AttributeError, TypeError):
        pass
    _bump(requests=1, tokens=used)
    _call_log({"ip": ip, "op": "chat", "model": model, "status": 200, "tokens": used,
               "ms": round((time.perf_counter() - t0) * 1000)})
    return _safe(r.content, "application/json")


@app.post("/v1/audio/transcriptions")
async def transcribe(request: Request):
    ip, t0 = request.client.host if request.client else "?", time.perf_counter()
    form = await request.form(max_files=1, max_fields=4)
    model = _check_model(form.get("model"))
    if not model:
        return _deny(403, "model not allowed", ip, "model")
    upload = form.get("file")
    if upload is None or not hasattr(upload, "read"):
        return JSONResponse({"detail": "file required"}, status_code=400)
    data = await upload.read()
    if not data or len(data) > 10 * 1024 * 1024:
        return JSONResponse({"detail": "audio must be 1 byte - 10 MB"}, status_code=413)
    extra = {"language": form.get("language")} if form.get("language") in ("en", "hi") else {}
    try:
        r = await run_in_threadpool(_forward, cfg("NEXUS_STT_PATH", "/audio/transcriptions"),
                     files={"file": (re.sub(r"[^\w.\-]", "_", upload.filename or "audio")[:60], data,
                                     upload.content_type or "application/octet-stream")},
                     data={"model": model, **extra})
    except Upstream as e:
        return _err(e, ip, "transcribe", model, t0)
    _bump(requests=1)
    _call_log({"ip": ip, "op": "transcribe", "model": model, "status": 200, "bytes": len(data),
               "ms": round((time.perf_counter() - t0) * 1000)})
    return _safe(r.content, r.headers.get("content-type", "application/json").split(";")[0])


@app.post("/v1/audio/speech")
async def speech(request: Request):
    ip, t0 = request.client.host if request.client else "?", time.perf_counter()
    try:
        body = json.loads(await request.body())
    except (ValueError, RecursionError):
        return JSONResponse({"detail": "body must be JSON"}, status_code=400)
    if not isinstance(body, dict):
        return JSONResponse({"detail": "body must be a JSON object"}, status_code=400)
    model = _check_model(body.get("model"))
    if not model:
        return _deny(403, "model not allowed", ip, "model")
    text = body.get("input")
    if not isinstance(text, str) or not 1 <= len(text) <= cfg_int("GATEWAY_MAX_TTS_CHARS", 1200):
        return JSONResponse({"detail": "input must be 1-1200 characters"}, status_code=400)
    clean = {"model": model, "input": text}
    for k in ("voice", "response_format"):
        if isinstance(body.get(k), str) and len(body[k]) <= 40:
            clean[k] = body[k]
    if isinstance(body.get("speed"), (int, float)):
        clean["speed"] = max(0.5, min(1.5, float(body["speed"])))
    try:
        r = await run_in_threadpool(_forward, cfg("NEXUS_TTS_PATH", "/audio/speech"), json=clean)
    except Upstream as e:
        return _err(e, ip, "speech", model, t0)
    _bump(requests=1)
    _call_log({"ip": ip, "op": "speech", "model": model, "status": 200, "chars": len(text),
               "ms": round((time.perf_counter() - t0) * 1000)})
    return _safe(r.content, r.headers.get("content-type", "audio/mpeg").split(";")[0])


@app.exception_handler(Exception)
async def unhandled(request: Request, exc: Exception):
    log.error("gateway error: %s", type(exc).__name__)
    return JSONResponse({"detail": "gateway error"}, status_code=500)
