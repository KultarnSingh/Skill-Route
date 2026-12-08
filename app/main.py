<<<<<<< HEAD
"""SkillRoute API. Run: uvicorn app.main:app --reload

Feature numbers (#n) refer to FEATURES.md.
"""
from __future__ import annotations

import functools
import hashlib
import inspect
import threading
from contextlib import contextmanager
from contextlib import asynccontextmanager
import hmac
import json
import os
import re
import time
import uuid
from collections import defaultdict, deque
from pathlib import Path

from .envfile import load_secrets, secrets_files_in_project, inside_project, secrets_path  # noqa: E402

ENV_STATUS = load_secrets()     # secrets come from a file OUTSIDE the project (see app/envfile.py)

from fastapi import FastAPI, File, Form, Header, HTTPException, Request, UploadFile  # noqa: E402
from fastapi.responses import FileResponse, JSONResponse, Response  # noqa: E402
from fastapi.staticfiles import StaticFiles  # noqa: E402
from starlette.concurrency import run_in_threadpool  # noqa: E402
from pydantic import BaseModel, ConfigDict, Field, field_validator  # noqa: E402

from . import engine, extras, nexus, pipeline, prompts, school, store  # noqa: E402
from .config import (ConfigError, add_misconception, load_default, load_default_b, skill_map, topo_order,  # noqa: E402
                     validate_answer_key, validate_skill_tree)
from .security import UploadError, check_audio, check_image, clean_text, detect_injection, sanitize_image, scrub_labels  # noqa: E402
from .secrets_guard import contains_secret, install_log_redaction, startup_problems  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
@asynccontextmanager
async def lifespan(_app):
    refuse_insecure_settings()          # defined below; runs when the server starts
    yield


app = FastAPI(title="SkillRoute", docs_url=None, redoc_url=None, openapi_url=None, lifespan=lifespan)
app.mount("/static", StaticFiles(directory=ROOT / "static"), name="static")
AI_LABEL = "AI-assisted, teacher-reviewed"


# ------------------------------------------------------------------ secret protection (see SECURITY.md)
install_log_redaction()


def refuse_insecure_settings() -> None:
    problems = startup_problems()
    if problems:
        raise RuntimeError("Refusing to start - insecure settings: " + "; ".join(problems))


_pin_fail: dict[str, deque] = defaultdict(deque)
_pin_fail_all: deque = deque()
PIN_MAX_FAILS, PIN_WINDOW = 5, 900   # 5 wrong PINs in 15 minutes -> locked for the rest of the window
PIN_GLOBAL_MAX = 50                  # 50 wrong PINs from ALL addresses in 15 minutes -> instructor area locked
_miss: dict[str, deque] = defaultdict(deque)
MISS_MAX = 20                        # 20 unknown assessment IDs in 15 minutes -> stop guessing
_guard_lock = threading.Lock()


def _client_ip(request: Request) -> str:
    """Real client address. Behind a reverse proxy (Render, Caddy) set SKILLROUTE_TRUSTED_PROXY=1:
    the LAST X-Forwarded-For entry is the one our proxy added; earlier entries can be forged by the client."""
    if os.getenv("SKILLROUTE_TRUSTED_PROXY") == "1":
        hops = [h.strip() for h in request.headers.get("x-forwarded-for", "").split(",") if h.strip()]
        if hops:
            return hops[-1][:64]
    return request.client.host if request.client else "?"


def _recent(q: deque, window: int) -> int:
    now = time.time()
    while q and now - q[0] > window:
        q.popleft()
    return len(q)


MAX_BODY = 16 * 1024 * 1024   # a 5 MB photo + a 10 MB recording + form fields; each file is checked again later


@app.middleware("http")
async def leak_guard(request: Request, call_next):
    """Last line of defence: no response may contain a real secret value."""
    path = request.url.path
    ip = _client_ip(request)
    try:
        length = int(request.headers.get("content-length") or 0)
    except ValueError:
        return JSONResponse({"detail": "bad content-length"}, status_code=400)
    if length > MAX_BODY:
        return JSONResponse({"detail": "request too large"}, status_code=413)
    if path.startswith("/api/learner/"):
        with _guard_lock:
            if _recent(_miss[ip], PIN_WINDOW) >= MISS_MAX:
                return JSONResponse({"detail": "too many unknown assessment IDs - try again later"}, status_code=429)
    if path.startswith("/api/instructor"):
        q, now = _pin_fail[ip], time.time()
        with _guard_lock:
            if _recent(q, PIN_WINDOW) >= PIN_MAX_FAILS:
                return JSONResponse({"detail": "too many wrong PIN attempts - try again in 15 minutes"}, status_code=429)
            wave = _recent(_pin_fail_all, PIN_WINDOW) >= PIN_GLOBAL_MAX
        # check the PIN before routing, so unauthenticated callers learn nothing (no body validation errors)
        expected = os.getenv("INSTRUCTOR_PIN", "")
        given = request.headers.get("x-instructor-pin", "")
        if not expected:
            return JSONResponse({"detail": "INSTRUCTOR_PIN is not configured on the server"}, status_code=503)
        if not (given and hmac.compare_digest(given.encode(), expected.encode())):
            with _guard_lock:
                q.append(now)
                _pin_fail_all.append(now)
            if wave:
                # many addresses guessing at once: refuse and alert, but never lock out the real teacher, who
                # still gets in with the right PIN (12+ characters, so 5 guesses per address cannot find it)
                pipeline.log.critical("PIN guessing wave: %d+ wrong PINs from many addresses in 15 minutes", PIN_GLOBAL_MAX)
                return JSONResponse({"detail": "too many wrong PINs right now - try again later"}, status_code=429)
            return JSONResponse({"detail": "instructor PIN required"}, status_code=401)
    response = await call_next(request)
    if path.startswith("/api/learner/") and response.status_code == 404:
        with _guard_lock:
            _miss[ip].append(time.time())
    if path.startswith("/api/instructor"):
        with _guard_lock:
            if response.status_code == 401:
                _pin_fail[ip].append(time.time())
            elif response.status_code < 400:
                _pin_fail[ip].clear()
    ctype = response.headers.get("content-type", "")
    if path.startswith("/api/audio/") or not any(t in ctype for t in ("json", "text", "javascript")):
        return response
    body = b"".join([chunk async for chunk in response.body_iterator])
    if contains_secret(body):
        pipeline.log.critical("BLOCKED a response that contained a secret value (path %s)", path)
        return JSONResponse({"detail": "response blocked by secret-leak guard"}, status_code=500)
    headers = {k: v for k, v in response.headers.items() if k.lower() != "content-length"}
    return Response(content=body, status_code=response.status_code, headers=headers, media_type=response.media_type)


# ------------------------------------------------------------------ security headers (#29)
@app.middleware("http")
async def security_headers(request: Request, call_next):
    response = await call_next(request)
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
    if request.url.scheme == "https" or request.headers.get("x-forwarded-proto") == "https":
        response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
    response.headers["Content-Security-Policy"] = (
        "default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; "
        "style-src 'self'; script-src 'self'; connect-src 'self'; object-src 'none'; frame-ancestors 'none'")
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["Permissions-Policy"] = "camera=(self), microphone=(self), geolocation=()"
    return response


# ------------------------------------------------------------------ helpers
def require_instructor(pin: str | None) -> None:
    expected = os.getenv("INSTRUCTOR_PIN", "")
    if not expected:
        raise HTTPException(503, "INSTRUCTOR_PIN is not configured on the server")
    if not hmac.compare_digest((pin or "").encode(), expected.encode()) or not pin:
        raise HTTPException(401, "instructor PIN required")


_hits: dict[str, deque] = defaultdict(deque)
_hits_all: deque = deque()


def rate_limit(request: Request, limit: int = 20, window: int = 60) -> None:
    """Per address AND across all addresses (stops one person with many IPs running up the AI bill)."""
    ip, now = _client_ip(request), time.time()
    with _guard_lock:
        if _recent(_hits[ip], window) >= limit:
            raise HTTPException(429, "too many requests - please wait a minute")
        if _recent(_hits_all, window) >= int(os.getenv("AI_GLOBAL_PER_MIN", "120")):
            raise HTTPException(429, "the service is busy - please try again in a minute")
        _hits[ip].append(now)
        _hits_all.append(now)


_inflight: set = set()
_inflight_lock = threading.Lock()


@contextmanager
def one_at_a_time(*key):
    """Race-condition guard: the same action on the same assessment cannot run twice at once
    (e.g. 100 parallel 'explain more simply' clicks would otherwise all pass the 2-per-skill check)."""
    with _inflight_lock:
        if key in _inflight:
            raise HTTPException(409, "already in progress - please wait")
        _inflight.add(key)
    try:
        yield
    finally:
        with _inflight_lock:
            _inflight.discard(key)


def exclusive(op: str):
    def deco(fn):
        if inspect.iscoroutinefunction(fn):
            @functools.wraps(fn)
            async def run_async(*args, **kw):
                with one_at_a_time(kw.get("aid"), op):
                    return await fn(*args, **kw)
            return run_async

        @functools.wraps(fn)
        def run(*args, **kw):
            with one_at_a_time(kw.get("aid"), op):
                return fn(*args, **kw)
        return run
    return deco


# per-assessment caps on AI-backed learner actions
MAX_TEACHBACK_PER_SKILL, MAX_REASSESS, MAX_VOICE = 3, 3, 60
_ALIAS_BAD = re.compile(r"[^\w .'\-]")
_UID = re.compile(r"^[A-Z0-9][A-Z0-9_\-]{0,19}$")     # student ID, stored upper-case
_QID = re.compile(r"^[A-Za-z0-9_\-]{1,20}$")


def check_answers(ans: dict, meta: dict) -> None:
    """Quiz answers: short scalar values for question-id keys only; no nested objects, no huge payloads."""
    if len(ans) > 60 or len(meta) > 60:
        raise HTTPException(400, "too many answers")
    for k, v in ans.items():
        if not _QID.match(str(k)) or not (v is None or (isinstance(v, (str, int, float)) and len(str(v)) <= 30)):
            raise HTTPException(400, "answers must be short values keyed by question id")
    for k, v in meta.items():
        if not _QID.match(str(k)) or not isinstance(v, dict) or len(v) > 4:
            raise HTTPException(400, "bad meta")


def default_config(state: dict) -> dict:
    if not state.get("config"):
        tree, key = load_default()
        state["config"] = {"skill_tree": tree, "answer_key": key, "answer_key_b": load_default_b(tree),
                           "loaded_at": time.time(), "source": "default"}
    return state["config"]


def get_config(state: dict, a: dict | None = None, quiz_id: str | None = None) -> dict:
    """The quiz content for a submission (or a quiz id); the default content when the quiz has none of its own."""
    qid = quiz_id or (a or {}).get("quiz_id")
    q = state.get("quizzes", {}).get(qid) if qid else None
    if q and q.get("config"):
        return q["config"]
    return default_config(state)


def get_assessment(state: dict, aid: str) -> dict:
    if not re.fullmatch(r"[a-f0-9]{32}", aid or "") or aid not in state["assessments"]:
        raise HTTPException(404, "assessment not found")
    return state["assessments"][aid]


def _entry_hash(prev: str, e: dict) -> str:
    body = json.dumps({k: e[k] for k in ("ts", "actor", "action", "detail")}, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256((prev + body).encode()).hexdigest()


def audit(a: dict, actor: str, action: str, detail: str = "") -> None:
    """Hash-chained audit log (#29): editing or deleting an earlier entry breaks every later hash."""
    log = a.setdefault("audit", [])
    prev = log[-1].get("hash", "GENESIS") if log else "GENESIS"
    e = {"ts": time.time(), "actor": actor, "action": action, "detail": detail[:300]}
    e["prev"], e["hash"] = prev, _entry_hash(prev, e)
    log.append(e)


def verify_audit(log: list[dict]) -> dict:
    prev = "GENESIS"
    for i, e in enumerate(log):
        if e.get("prev") != prev or e.get("hash") != _entry_hash(prev, e):
            return {"valid": False, "broken_at": i, "entries": len(log)}
        prev = e["hash"]
    return {"valid": True, "entries": len(log)}


async def read_uploads(image: UploadFile | None, audio: UploadFile | None):
    img = aud = None
    try:
        if image is not None and image.filename:
            data = await image.read()
            check_image(data)
            img = await run_in_threadpool(sanitize_image, data)   # decode, strip metadata, re-draw (CPU: off the event loop)
        if audio is not None and audio.filename:
            data = await audio.read()
            aud = (data, re.sub(r"[^\w.\-]", "_", audio.filename)[:60], check_audio(audio.filename, data))
    except UploadError as e:
        raise HTTPException(400, str(e))
    return img, aud


def parse_json_obj(raw: str, name: str) -> dict:
    if len(raw or "") > 100_000:
        raise HTTPException(413, f"{name} is too large")
    try:
        obj = json.loads(raw or "{}")
    except (ValueError, RecursionError):
        raise HTTPException(400, f"{name} must be a JSON object")
    if not isinstance(obj, dict):
        raise HTTPException(400, f"{name} must be a JSON object")
    return obj


_INTERNAL = ("injection", "unavailable", "failed", "could not", "nexus", "removed")


def learner_notices(notices: list[str]) -> list[str]:
    """Learners only see notices about their own input; technical/security notices stay instructor-side."""
    return [n for n in notices if not any(w in n.lower() for w in _INTERNAL)]


def reassess_key(cfg: dict) -> dict:
    return cfg.get("answer_key_b") or cfg["answer_key"]


def practice_history(a: dict) -> dict[str, list[bool]]:
    return a.setdefault("practice_history", {})


def explanation_view(e: dict, streak: int) -> dict:
    return {"skill_id": e["skill_id"], "skill_name": e["skill_name"], "text": e["text"],
            "simplified": e.get("simplified", []), "visual": e.get("visual"),
            "worked_steps": extras.faded(e.get("worked_steps", []), streak)}      # #14 fading


def route_view(a: dict, cfg: dict, mastery: dict) -> list[dict]:
    """The student's route (SkillRoute's signature): every skill in their quiz as a stop, in prerequisite order.
    secure = all its answers right; detour = a confirmed gap to practise; fixed = that gap mastered or resolved;
    waiting = out of fresh questions, the teacher is adding more; checked = answered wrong but no gap confirmed."""
    tree = cfg["skill_tree"]
    names = skill_map(tree)
    graded = a["attempt1"]["graded"]
    tested = {g["skill"] for g in graded}
    gaps = {g["skill_id"] for g in a.get("gaps", [])}
    plan = {s["skill_id"]: s["status"] for s in (a.get("plan") or {}).get("skills", [])}
    stops = []
    for sid in topo_order(tree):
        if sid not in tested and sid not in gaps:
            continue
        m = mastery.get(sid) or {}
        if plan.get(sid) in ("persisting", "new_gap"):
            state = "waiting" if m.get("out_of_items") else "detour"
        elif sid in gaps:
            state = ("fixed" if m.get("mastered") or plan.get(sid) in ("resolved", "secure")
                     else "waiting" if m.get("out_of_items") else "detour")
        else:
            state = "secure" if all(g["status"] == "correct" for g in graded if g["skill"] == sid) else "checked"
        fresh = m.get("fresh_items")
        if fresh is None and sid in gaps:                # not practised yet: every approved question is still fresh
            fresh = sum(1 for p in a.get("practice", []) if p["status"] == "approved" and p["skill_id"] == sid)
        stops.append({"skill_id": sid, "name": names[sid]["name"], "state": state,
                      "fresh_items": fresh, "streak": min(3, m.get("current_streak", 0))})
    return stops


def learner_view(a: dict, cfg: dict) -> dict:
    """What a learner may see. Nothing unreviewed, no answer key, no unapproved practice."""
    skills = skill_map(cfg["skill_tree"])
    view = {"id": a["id"], "status": a["status"], "score": a["attempt1"]["score"], "out_of": a["attempt1"]["out_of"],
            "notices": learner_notices(a["attempt1"]["notices"]), "ai_label": AI_LABEL,
            "glossary": extras.HINDI_GLOSSARY}
    if a["status"] in ("released", "reassessed"):
        mastery = mastery_view(a)
        view["learning_gaps"] = [{"skill": skills[g["skill_id"]]["name"], "skill_id": g["skill_id"],
                                  "gap": g.get("misconception_desc") or "Practise this skill",
                                  "evidence": g["evidence"][:2]} for g in a["gaps"]]
        view["feedback"] = {"explanations": [explanation_view(e, (mastery.get(e["skill_id"]) or {}).get("current_streak", 0))
                                             for e in a["feedback"].get("explanations", [])],
                            "audio_script": a["feedback"].get("audio_script", ""), "lang": a["feedback"].get("lang", "en")}
        view["audio"] = a["feedback"].get("audio_file")
        view["languages"] = ["en", "hi"]
        view["translations"] = {k: {"explanations": [explanation_view(e, 0) for e in v["explanations"]],
                                    "audio_script": v["audio_script"], "audio": v.get("audio_file")}
                                for k, v in a.get("feedback_i18n", {}).items()}
        view["practice"] = [{"id": p["id"], "skill_id": p["skill_id"], "kind": p.get("kind", "std"), "text": p["text"],
                             "hints": p.get("hints") or ([p["hint"]] if p.get("hint") else [])}
                            for p in a["practice"] if p["status"] == "approved"]
        view["mastery"] = mastery
        view["route"] = route_view(a, cfg, mastery)
        view["teachback"] = a.get("teachback", {})
        rk = reassess_key(cfg)
        view["reassessment_quiz"] = rk.get("quiz_id")
        view["questions"] = [{"id": q["id"], "text": q["text"]}
                             for q in extras.interleave(rk["questions"], a["id"])]          # #15 mixed review
    if a["status"] == "reassessed":
        view["plan"] = a["plan"]
        view["plan_audio"] = a.get("plan_audio")
        rc = a["plan"].get("recheck")
        if rc and not rc.get("done"):
            view["recheck"] = {"skills": rc["skills"], "due": rc["due"], "open": time.time() >= rc["due"],
                               "questions": [{"id": q["id"], "text": q["text"]} for q in cfg["answer_key"]["questions"]
                                             if q["skill"] in rc["skills"]]}
        if a.get("recheck_result"):
            view["recheck_result"] = a["recheck_result"]
    return view


# ------------------------------------------------------------------ pages
ASSETS = ("style.css", "media.js", "app.js")


@app.get("/")
def index():
    # The page names each script and style file with its last-change time (?v=...), so after any change the browser
    # fetches the new file instead of reusing an old one; no hand-typed version to forget. no-cache: always the newest page.
    html = (ROOT / "static" / "index.html").read_text(encoding="utf-8")
    for name in ASSETS:
        html = html.replace(f'"/static/{name}"', f'"/static/{name}?v={int((ROOT / "static" / name).stat().st_mtime)}"')
    return Response(html, media_type="text/html", headers={"Cache-Control": "no-cache"})


@app.get("/api/health")
def health():
    return {"ok": True, "prompt_version": prompts.version(),
            "nexus_configured": nexus.configured(),
            "ai_route": "gateway" if nexus.gateway_mode() else "direct"}


@app.get("/api/audio/{name}")
def audio_file(name: str):
    if not re.fullmatch(r"tts_[a-f0-9]{24}\.mp3", name):
        raise HTTPException(404)
    path = pipeline.AUDIO_DIR / name
    if not path.exists():
        raise HTTPException(404)
    return FileResponse(path, media_type="audio/mpeg")


# ------------------------------------------------------------------ public quiz (no answers)
@app.get("/api/quiz")
def quiz(quiz_id: str | None = None):
    with store.lock():
        state = store.load()
        if quiz_id and (not school.QUIZ_ID.match(quiz_id) or quiz_id not in state["quizzes"]):
            raise HTTPException(404, "quiz not found")
        first_run = state.get("config") is None      # a normal read has nothing to save
        cfg = get_config(state, quiz_id=quiz_id)
        if first_run:
            store.save(state)
    title = state["quizzes"].get(quiz_id or school.DEFAULT_QUIZ, {}).get("title")
    return {"topic": cfg["answer_key"].get("topic"), "quiz_id": quiz_id or school.DEFAULT_QUIZ, "title": title,
            "questions": [{"id": q["id"], "text": q["text"]} for q in cfg["answer_key"]["questions"]],
            "ai_label": AI_LABEL}


# ------------------------------------------------------------------ instructor: configuration
@app.get("/api/instructor/config")
def get_cfg(x_instructor_pin: str | None = Header(None)):
    require_instructor(x_instructor_pin)
    with store.lock():
        state = store.load()
        first_run = state.get("config") is None      # a normal read has nothing to save
        cfg = get_config(state)
        if first_run:
            store.save(state)
    return cfg


async def read_quiz_files(skill_tree, answer_key, answer_key_b, use_default: bool):
    """Validated (tree, key, key_b, source) from uploaded JSON files, or the built-in default content."""
    try:
        if use_default:
            tree, key = load_default()
            key_b = load_default_b(tree)
            source = "default"
        else:
            if not (skill_tree and answer_key):
                raise ConfigError("upload both skill_tree and answer_key JSON files")
            raw_t, raw_k = await skill_tree.read(), await answer_key.read()
            raw_b = await answer_key_b.read() if answer_key_b is not None and answer_key_b.filename else None
            if max(len(raw_t), len(raw_k), len(raw_b or b"")) > 200_000:
                raise ConfigError("file too large")
            tree, key = json.loads(raw_t), json.loads(raw_k)
            validate_skill_tree(tree)
            validate_answer_key(key, tree)
            key_b = validate_answer_key(json.loads(raw_b), tree) if raw_b else None
            if key_b and {q["id"] for q in key_b["questions"]} & {q["id"] for q in key["questions"]}:
                raise ConfigError("quiz B question ids must differ from quiz A")
            source = "upload"
    except RecursionError:
        raise HTTPException(400, "invalid configuration: JSON nested too deeply")
    except (ConfigError, ValueError) as e:
        raise HTTPException(400, f"invalid configuration: {e}")
    return tree, key, key_b, source


@app.post("/api/instructor/config")
async def set_cfg(skill_tree: UploadFile | None = File(None), answer_key: UploadFile | None = File(None),
                  answer_key_b: UploadFile | None = File(None),
                  use_default: bool = Form(False), x_instructor_pin: str | None = Header(None)):
    require_instructor(x_instructor_pin)
    tree, key, key_b, source = await read_quiz_files(skill_tree, answer_key, answer_key_b, use_default)
    with store.lock():
        state = store.load()
        # quizzes that already have submissions keep the content their students answered
        used = {a.get("quiz_id") for a in state["assessments"].values()}
        for q in state["quizzes"].values():
            if q.get("config") is None and q["id"] in used:
                q["config"] = default_config(state)
        state["config"] = {"skill_tree": tree, "answer_key": key, "answer_key_b": key_b,
                           "loaded_at": time.time(), "source": source}
        store.save(state)
    return {"ok": True, "skills": len(tree["skills"]), "questions": len(key["questions"]),
            "quiz_b_questions": len(key_b["questions"]) if key_b else 0}


class NewMisconception(BaseModel):
    model_config = ConfigDict(extra="forbid")
    skill_id: str
    id: str
    description: str
    quiz_id: str | None = None


@app.post("/api/instructor/misconceptions")
def approve_misconception(body: NewMisconception, x_instructor_pin: str | None = Header(None)):
    """#7: instructor approves an AI-suggested (or own) misconception into the skill tree."""
    require_instructor(x_instructor_pin)
    with store.lock():
        state = store.load()
        cfg = get_config(state, quiz_id=body.quiz_id if body.quiz_id and school.QUIZ_ID.match(body.quiz_id) else None)
        try:
            add_misconception(cfg["skill_tree"], body.skill_id, body.id.strip().upper(), clean_text(body.description, 200))
        except ConfigError as e:
            raise HTTPException(400, str(e))
        audit(state.setdefault("config_log", {}), "instructor", "misconception_added",
              f"{body.skill_id} {body.id.strip().upper()}: {clean_text(body.description, 120)}")
        store.save(state)
    return {"ok": True, "skill_id": body.skill_id, "id": body.id.strip().upper()}


# ------------------------------------------------------------------ learner: find my class, then submit attempt 1
NOT_ON_ROSTER = "Your student ID isn't on any class list. Check it, or ask your teacher to add you."


def enrol(state: dict, uid: str, quiz_id: str = "") -> tuple[dict, str]:
    """(class, quiz id) for a student. Refuses IDs on no roster, and quizzes not set for the student's class."""
    classes = school.classes_for(state, uid)
    if not classes:
        raise HTTPException(400, NOT_ON_ROSTER)
    if quiz_id:
        for c in classes:
            if quiz_id in c.get("quiz_ids", []):
                return c, quiz_id
        raise HTTPException(400, "This quiz isn't set for your class. Pick one of your class's quizzes.")
    for c in classes:
        if c.get("quiz_ids"):
            return c, c["quiz_ids"][0]
    raise HTTPException(400, "Your class has no quiz yet. Ask your teacher to add one.")


class StartReq(BaseModel):
    model_config = ConfigDict(extra="forbid")
    learner_alias: str = Field(max_length=80)
    student_uid: str = Field(max_length=64)


@app.post("/api/learner/start")
def learner_start(request: Request, body: StartReq):
    """Step 1 for a student: name + student ID -> their class(es) and the quizzes set for them."""
    rate_limit(request)
    name = _ALIAS_BAD.sub("", clean_text(body.learner_alias, 40)).strip()
    uid = clean_text(body.student_uid, 64).strip().upper()
    if not name:
        raise HTTPException(400, "Enter your name (letters and numbers).")
    if not _UID.match(uid):
        raise HTTPException(400, "Enter your student ID: 1 to 20 letters, numbers, - or _.")
    with store.lock():
        state = store.load()
        first_run = state.get("config") is None      # a normal read has nothing to save
        classes = school.classes_for(state, uid)
        if not classes:
            raise HTTPException(400, NOT_ON_ROSTER)
        out = []
        for c in classes:
            quizzes = []
            for qid in c.get("quiz_ids", []):
                q = state["quizzes"].get(qid)
                if not q:
                    continue
                cfg = get_config(state, quiz_id=qid)
                quizzes.append({"id": qid, "title": q["title"], "topic": cfg["answer_key"].get("topic"),
                                "questions": len(cfg["answer_key"]["questions"])})
            out.append({"id": c["id"], "name": c["name"], "quizzes": quizzes})
        if first_run:
            store.save(state)
    return {"name": name, "student_uid": uid, "classes": out}


# ------------------------------------------------------------------ learner: submit attempt 1
@app.post("/api/assessments")
async def submit(request: Request, answers: str = Form("{}"), note: str = Form(""), learner_alias: str = Form(""),
                 student_uid: str = Form(""), quiz_id: str = Form(""), meta: str = Form("{}"),
                 image: UploadFile | None = File(None), audio: UploadFile | None = File(None)):
    rate_limit(request)
    name = _ALIAS_BAD.sub("", clean_text(learner_alias, 40)).strip()
    uid = clean_text(student_uid, 64).strip().upper()          # length is checked by _UID, never silently cut
    if not name:
        raise HTTPException(400, "Enter your name (letters and numbers).")
    if not _UID.match(uid):
        raise HTTPException(400, "Enter your student ID: 1 to 20 letters, numbers, - or _.")
    img, aud = await read_uploads(image, audio)
    ans, met = parse_json_obj(answers, "answers"), parse_json_obj(meta, "meta")
    check_answers(ans, met)
    # slow AI work runs in a worker thread so one submission never freezes the server for everyone else
    return await run_in_threadpool(_submit_work, name, uid, quiz_id, ans, met, img, aud, note)


def _submit_work(name, uid, quiz_id, ans, met, img, aud, note):
    with store.lock():
        state = store.load()
        cls, qid = enrol(state, uid, quiz_id)
        cfg = get_config(state, quiz_id=qid)
        store.save(state)
    result = pipeline.process_attempt(cfg, ans, img, aud, note[:2000], meta=met)
    aid = uuid.uuid4().hex
    a = {"id": aid, "created": time.time(), "learner_alias": name, "student_uid": uid,
         "class_id": cls["id"], "quiz_id": qid,
         "status": "awaiting_review", "attempt1": result, "gaps": [], "practice": [], "feedback": {}}
    audit(a, "system", "attempt1_processed", f"score {result['score']}/{result['out_of']}, {len(result['findings'])} findings, "
                                              f"model {result['diagnosis_model'].get('model')}"
                                              f"{' (escalated)' if result['diagnosis_model'].get('escalated') else ''}")
    with store.lock():
        state = store.load()
        state["assessments"][aid] = a
        store.save(state)
    return {"id": aid, "status": a["status"], "score": result["score"], "out_of": result["out_of"],
            "message": "Submitted. Your instructor will review the diagnosis before practice is released.",
            "notices": learner_notices(result["notices"])}


@app.get("/api/learner/assessments/{aid}")
def learner_get(aid: str):
    with store.lock():
        state = store.load()
        a = get_assessment(state, aid)
        return learner_view(a, get_config(state, a))


class PracticeAnswers(BaseModel):
    model_config = ConfigDict(extra="forbid")
    responses: dict[str, str | dict] = Field(default_factory=dict)

    @field_validator("responses")
    @classmethod
    def _bounded(cls, v):
        if len(v) > 60:
            raise ValueError("too many responses")
        for k, r in v.items():
            if len(k) > 40:
                raise ValueError("bad item id")
            if isinstance(r, dict) and not set(r) <= {"answer", "estimate", "spoken"}:
                raise ValueError("unknown response field")
            vals = r.values() if isinstance(r, dict) else [r]
            if any(not isinstance(x, (str, type(None))) or len(x or "") > 200 for x in vals):
                raise ValueError("response values must be short text")
        return v


NOTE_REPEAT = "Already counted. Try a question you haven't answered yet."
NOTE_SHOWN = "The answer was shown earlier, so this one doesn't count towards mastery."


def _record_practice(a: dict, res: list[dict]) -> None:
    """Anti-farming: each practice item can add correct evidence once, and never after its answer was shown.
    Wrong answers always count (they are real evidence and drive the stuck alert)."""
    hist = practice_history(a)
    seen = a.setdefault("item_evidence", {})          # item id -> "counted" | "shown"
    for r in res:
        if r["correct"] is None:   # unheard voice answer - not evidence either way
            r["counted"] = False
            continue
        state = seen.get(r["id"])
        if r["correct"] and state in ("counted", "shown"):
            r["counted"], r["note"] = False, NOTE_REPEAT if state == "counted" else NOTE_SHOWN
            continue
        if r["correct"]:
            seen[r["id"]] = "counted"
        elif state is None:
            seen[r["id"]] = "shown"                   # a wrong answer reveals the correct one
        hist.setdefault(r["skill_id"], []).append(bool(r["correct"]))
        r["counted"] = True
    a.setdefault("practice_results", []).append({"ts": time.time(), "results": res})


def mastery_view(a: dict) -> dict:
    """Mastery per skill, plus how many fresh (never answered) approved items are left.
    A skill that is not mastered and has no fresh items left is 'stuck': the teacher must add new items."""
    m = pipeline.mastery_summary(practice_history(a))
    seen = a.get("item_evidence", {})
    for sid, st in m.items():
        st["fresh_items"] = sum(1 for p in a.get("practice", [])
                                if p["status"] == "approved" and p["skill_id"] == sid and p["id"] not in seen)
        st["out_of_items"] = not st["mastered"] and st["fresh_items"] == 0
        st["stuck"] = st["stuck"] or st["out_of_items"]
    return m


def needs_practice(a: dict) -> list[str]:
    """Skills where the student is stuck right now (no fresh questions, or many tries without 3 in a row).
    Unlike the stuck_alerted history, this clears once the teacher approves new questions."""
    if a["status"] not in ("released", "reassessed"):
        return []
    return sorted(sid for sid, m in mastery_view(a).items() if m["stuck"])


def _stuck_alerts(a: dict, mastery: dict) -> None:
    for sid, m in mastery.items():
        if m["stuck"] and sid not in a.setdefault("stuck_alerted", []):
            a["stuck_alerted"].append(sid)
            why = "no fresh practice items left" if m.get("out_of_items") else f"{m['attempts']} attempts without 3 in a row"
            audit(a, "system", "stuck_alert", f"{sid}: {why}")


@app.post("/api/learner/assessments/{aid}/practice")
def learner_practice(aid: str, body: PracticeAnswers):
    with store.lock():
        state = store.load()
        a = get_assessment(state, aid)
        if a["status"] not in ("released", "reassessed"):
            raise HTTPException(409, "practice not released yet")
        res = pipeline.grade_practice(a["practice"], body.responses)
        _record_practice(a, res)
        mastery = mastery_view(a)
        _stuck_alerts(a, mastery)
        store.save(state)
    return {"results": res, "mastery": mastery}


@app.post("/api/learner/assessments/{aid}/practice/{pid}/voice")
@exclusive("voice")
async def practice_by_voice(request: Request, aid: str, pid: str, audio: UploadFile = File(...)):
    """#23: answer a practice item by voice (Whisper via Nexus, then a deterministic parser)."""
    with store.lock():
        a = get_assessment(store.load(), aid)
        if a["status"] not in ("released", "reassessed"):
            raise HTTPException(409, "practice not released yet")
        if a.get("voice_count", 0) >= MAX_VOICE:
            raise HTTPException(429, "voice answer limit reached - please type your answers")
    rate_limit(request)
    _, aud = await read_uploads(None, audio)
    if not aud:
        raise HTTPException(400, "audio required")
    return await run_in_threadpool(_voice_work, aid, pid, aud)


def _voice_work(aid, pid, aud):
    heard = pipeline.read_reflection(aud)
    with store.lock():
        state = store.load()
        a = get_assessment(state, aid)
        if a["status"] not in ("released", "reassessed"):
            raise HTTPException(409, "practice not released yet")
        if heard["error"]:
            return {"results": [], "transcript": "", "message": "We could not hear that - please type your answer."}
        a["voice_count"] = a.get("voice_count", 0) + 1
        res = pipeline.grade_practice(a["practice"], {pid: {"spoken": heard["text"]}})
        _record_practice(a, res)
        _stuck_alerts(a, mastery_view(a))
        store.save(state)
    return {"results": res, "transcript": heard["text"]}


class SkillReq(BaseModel):
    model_config = ConfigDict(extra="forbid")
    skill_id: str


@app.post("/api/learner/assessments/{aid}/simplify")
@exclusive("simplify")
def simplify(request: Request, aid: str, body: SkillReq):
    """#24: simpler explanation, max 2 per skill (token cap)."""
    rate_limit(request)
    with store.lock():
        state = store.load()
        a = get_assessment(state, aid)
        cfg = get_config(state, a)
        if a["status"] not in ("released", "reassessed"):
            raise HTTPException(409, "feedback not released yet")
        exp = next((e for e in a["feedback"].get("explanations", []) if e["skill_id"] == body.skill_id), None)
        gap = next((g for g in a["gaps"] if g["skill_id"] == body.skill_id), None)
        if not exp or not gap:
            raise HTTPException(404, "no explanation for this skill")
        if len(exp.get("simplified", [])) >= 2:
            raise HTTPException(429, "You have already asked twice - try the hints or ask your teacher.")
    try:
        text, flags = pipeline.simplify_explanation(exp, gap, cfg["skill_tree"], a["practice"])
    except (nexus.NexusError, pipeline.AIOutputError):
        raise HTTPException(503, "simpler explanation unavailable right now")
    with store.lock():
        state = store.load()
        a = get_assessment(state, aid)
        exp = next(e for e in a["feedback"]["explanations"] if e["skill_id"] == body.skill_id)
        if len(exp.get("simplified", [])) >= 2:          # re-checked at commit time
            raise HTTPException(429, "You have already asked twice - try the hints or ask your teacher.")
        exp.setdefault("simplified", []).append(text)
        audit(a, "learner", "asked_simpler", body.skill_id + ("; " + "; ".join(flags) if flags else ""))
        store.save(state)
    return {"text": text, "remaining": 2 - len(exp["simplified"])}


@app.post("/api/learner/assessments/{aid}/teachback")
@exclusive("teachback")
async def teach_back(request: Request, aid: str, skill_id: str = Form(...), audio: UploadFile = File(...)):
    """#20: learner explains the fix aloud."""
    rate_limit(request)
    _, aud = await read_uploads(None, audio)
    return await run_in_threadpool(_teachback_work, aid, skill_id, aud)


def _teachback_work(aid, skill_id, aud):
    with store.lock():
        state = store.load()
        a = get_assessment(state, aid)
        cfg = get_config(state, a)
        gap = next((g for g in a["gaps"] if g["skill_id"] == skill_id), None)
        if a["status"] not in ("released", "reassessed") or not gap or not aud:
            raise HTTPException(409, "teach-back is available for released learning gaps only")
        if a.get("teachback_count", {}).get(skill_id, 0) >= MAX_TEACHBACK_PER_SKILL:
            raise HTTPException(429, "teach-back limit reached for this skill - talk to your teacher")
    result = pipeline.teachback(aud, gap, cfg["skill_tree"])
    with store.lock():
        state = store.load()
        a = get_assessment(state, aid)
        a.setdefault("teachback", {})[skill_id] = result
        counts = a.setdefault("teachback_count", {})
        counts[skill_id] = counts.get(skill_id, 0) + 1
        audit(a, "learner", "teachback", f"{skill_id}: ok={result['ok']}")
        store.save(state)
    return result


@app.post("/api/learner/assessments/{aid}/feedback/{lang}")
@exclusive("feedback")
def translate_feedback(request: Request, aid: str, lang: str):
    """#21: feedback in Hindi on demand (Nexus LLM + Nexus TTS), cached per assessment."""
    if lang not in prompts.LANGS:
        raise HTTPException(404, "language not supported")
    rate_limit(request)
    with store.lock():
        state = store.load()
        a = get_assessment(state, aid)
        cfg = get_config(state, a)
        if a["status"] not in ("released", "reassessed"):
            raise HTTPException(409, "feedback not released yet")
        if lang in a.get("feedback_i18n", {}):
            return a["feedback_i18n"][lang]
    fb = pipeline.generate_feedback(a["gaps"], cfg["skill_tree"], aid, a["practice"], lang=lang)
    with store.lock():
        state = store.load()
        a = get_assessment(state, aid)
        if lang in a.get("feedback_i18n", {}):
            return a["feedback_i18n"][lang]
        a.setdefault("feedback_i18n", {})[lang] = fb
        audit(a, "learner", "feedback_translated", lang)
        store.save(state)
    return fb


@app.post("/api/learner/assessments/{aid}/reassess")
@exclusive("reassess")
async def reassess(request: Request, aid: str, answers: str = Form("{}"), note: str = Form(""), meta: str = Form("{}"),
                   image: UploadFile | None = File(None), audio: UploadFile | None = File(None)):
    rate_limit(request)
    img, aud = await read_uploads(image, audio)
    ans, met = parse_json_obj(answers, "answers"), parse_json_obj(meta, "meta")
    check_answers(ans, met)
    return await run_in_threadpool(_reassess_work, aid, ans, met, img, aud, note)


def _reassess_work(aid, ans, met, img, aud, note):
    with store.lock():
        state = store.load()
        a = get_assessment(state, aid)
        cfg = get_config(state, a)
        if a["status"] not in ("released", "reassessed"):
            raise HTTPException(409, "reassessment opens after practice is released")
        if a.get("reassess_count", 0) >= MAX_REASSESS:
            raise HTTPException(429, f"reassessment limit ({MAX_REASSESS}) reached - ask your teacher")
    # token optimisation (v2): rule-based diagnosis only, unless new working/reflection was supplied
    use_llm = prompts.version() == "v1" or bool(img or aud)
    second = pipeline.process_attempt(cfg, ans, img, aud, note[:2000], use_llm_diagnosis=use_llm,
                                      key=reassess_key(cfg), meta=met)                       # #16 quiz B
    plan = pipeline.update_plan(cfg["skill_tree"], a["attempt1"], second, a["gaps"],
                                mastery_view(a))
    notices: list[str] = []
    plan_audio = pipeline.synthesise(pipeline.plan_audio_script(plan), notices)
    with store.lock():
        state = store.load()
        a = get_assessment(state, aid)
        a.update({"attempt2": second, "plan": plan, "plan_audio": plan_audio,
                  "plan_audio_script": pipeline.plan_audio_script(plan), "status": "reassessed",
                  "reassess_count": a.get("reassess_count", 0) + 1})
        audit(a, "system", "attempt2_processed", f"{second.get('quiz_id')}: {plan['score_change']}")
        store.save(state)
        return learner_view(a, cfg) | {"notices": learner_notices(second["notices"] + notices)}


@app.post("/api/learner/assessments/{aid}/recheck")
def recheck(aid: str, body: PracticeAnswers):
    """#17: re-check resolved skills after RECHECK_DAYS days."""
    with store.lock():
        state = store.load()
        a = get_assessment(state, aid)
        cfg = get_config(state, a)
        rc = (a.get("plan") or {}).get("recheck")
        if not rc or rc.get("done"):
            raise HTTPException(409, "no re-check is due")
        if time.time() < rc["due"]:
            raise HTTPException(409, "the re-check opens later")
        result = pipeline.run_recheck(cfg["answer_key"], rc["skills"],
                                      {k: (v if isinstance(v, str) else v.get("answer", "")) for k, v in body.responses.items()})
        rc["done"] = True
        a["recheck_result"] = result["results"]
        audit(a, "system", "recheck_done", json.dumps(result["results"]))
        store.save(state)
    return {"results": result["results"]}


# ------------------------------------------------------------------ instructor: review
def _attention(a: dict) -> float:
    f = a["attempt1"]["findings"]
    pending = [x for x in f if x["status"] == "pending"]
    return round(sum(x.get("priority", 0) for x in pending) + 2 * len(a.get("stuck_alerted", [])) +
                 len(a["attempt1"]["injection_flags"]), 2)


@app.get("/api/instructor/assessments")
def list_assessments(class_id: str | None = None, quiz_id: str | None = None, x_instructor_pin: str | None = Header(None)):
    require_instructor(x_instructor_pin)
    state = store.load()
    rows = []
    for a in state["assessments"].values():
        if (class_id and a.get("class_id") != class_id) or (quiz_id and a.get("quiz_id") != quiz_id):
            continue
        rc = (a.get("plan") or {}).get("recheck")
        a2 = a.get("attempt2")
        rows.append({"id": a["id"], "learner_alias": a["learner_alias"], "student_uid": a.get("student_uid", ""),
                     "class_id": a.get("class_id"), "quiz_id": a.get("quiz_id"),
                     "class_name": state["classes"].get(a.get("class_id"), {}).get("name", ""),
                     "quiz_title": state["quizzes"].get(a.get("quiz_id"), {}).get("title", ""),
                     "status": a["status"], "created": a["created"],
                     "score": f"{a['attempt1']['score']}/{a['attempt1']['out_of']}",
                     "score2": f"{a2['score']}/{a2['out_of']}" if a2 else None,
                     "gaps": [g["skill_id"] for g in a.get("gaps", [])],
                     # the misconceptions suggested for this submission (not the rejected ones): lets the review show
                     # how many classmates made the same mistake without loading every submission
                     "mistakes": sorted({f["misconception_id"] for f in a["attempt1"]["findings"]
                                         if f.get("misconception_id") and f["status"] != "rejected"}),
                     "flags": len(a["attempt1"]["injection_flags"]), "attention": _attention(a),
                     "stuck": a.get("stuck_alerted", []),
                     "needs_practice": needs_practice(a),
                     "recheck_due": bool(rc and not rc.get("done") and time.time() >= rc["due"])})
    # #5: items that need attention first, then newest
    return sorted(rows, key=lambda r: (-r["attention"] if r["status"] == "awaiting_review" else 0, -r["created"]))


@app.get("/api/instructor/assessments/{aid}")
def instructor_get(aid: str, x_instructor_pin: str | None = Header(None)):
    require_instructor(x_instructor_pin)
    state = store.load()
    a = get_assessment(state, aid)
    view = dict(a)
    view["findings_by_priority"] = [f["id"] for f in sorted(a["attempt1"]["findings"], key=lambda f: -f.get("priority", 0))]
    view["mastery"] = mastery_view(a)
    view["audit_check"] = verify_audit(a.get("audit", []))
    view["skill_tree"] = get_config(state, a)["skill_tree"]
    view["class_name"] = state["classes"].get(a.get("class_id"), {}).get("name", "")
    view["quiz_title"] = state["quizzes"].get(a.get("quiz_id"), {}).get("title", "")
    return view


_IMG_FILE = re.compile(r"^img_[a-f0-9]{24}\.png$")
_AUD_FILE = re.compile(r"^aud_[a-f0-9]{24}\.(mp3|wav|m4a|webm|ogg|mp4|mpeg)$")


@app.get("/api/instructor/assessments/{aid}/working-image")
def instructor_working_image(aid: str, attempt: int = 1, x_instructor_pin: str | None = Header(None)):
    require_instructor(x_instructor_pin)
    state = store.load()
    a = get_assessment(state, aid)
    att = a.get("attempt2") if attempt == 2 else a.get("attempt1")
    fname = ((att or {}).get("working") or {}).get("image_file") or ""
    if not _IMG_FILE.match(fname):
        raise HTTPException(404, "no working image stored")
    path = pipeline.upload_dir() / fname
    if not path.exists():
        raise HTTPException(404, "working image file missing")
    return FileResponse(path, media_type="image/png")


@app.get("/api/instructor/assessments/{aid}/reflection-audio")
def instructor_reflection_audio(aid: str, attempt: int = 1, x_instructor_pin: str | None = Header(None)):
    require_instructor(x_instructor_pin)
    state = store.load()
    a = get_assessment(state, aid)
    att = a.get("attempt2") if attempt == 2 else a.get("attempt1")
    refl = (att or {}).get("reflection") or {}
    fname = refl.get("audio_file") or ""
    if not _AUD_FILE.match(fname):
        raise HTTPException(404, "no reflection audio stored")
    path = pipeline.upload_dir() / fname
    if not path.exists():
        raise HTTPException(404, "reflection audio file missing")
    return FileResponse(path, media_type=refl.get("audio_mime") or "audio/webm")


class AnswerOverrideItem(BaseModel):
    model_config = ConfigDict(extra="forbid")
    question_id: str
    status: str  # correct | incorrect
    given: str | None = None
    note: str | None = None


class AnswerOverrides(BaseModel):
    model_config = ConfigDict(extra="forbid")
    overrides: list[AnswerOverrideItem]


@app.post("/api/instructor/assessments/{aid}/answers/override")
@exclusive("review")
def override_answers(aid: str, body: AnswerOverrides, x_instructor_pin: str | None = Header(None)):
    """Teacher manually verifies or overrides graded answers/marks before reviewing findings."""
    require_instructor(x_instructor_pin)
    with store.lock():
        state = store.load()
        a = get_assessment(state, aid)
        cfg = get_config(state, a)
        if a["status"] != "awaiting_review":
            raise HTTPException(409, f"answers cannot be overridden in status {a['status']}")
        att = a["attempt1"]
        gmap = {g["question_id"]: g for g in att["graded"]}
        skills = skill_map(cfg["skill_tree"])
        for ov in body.overrides:
            g = gmap.get(ov.question_id)
            if not g or ov.status not in ("correct", "incorrect"):
                raise HTTPException(400, f"bad override for {ov.question_id}")
            g.setdefault("original_status", g["status"])
            g.setdefault("original_given", g["given"])
            if ov.given is not None:
                g["given"] = clean_text(ov.given, 20)
            g["status"] = ov.status
            g["teacher_override"] = True
            if ov.note is not None:
                g["override_note"] = clean_text(ov.note, 200)
            audit(a, "instructor", "answer_overridden",
                  f"{ov.question_id}: {g['original_status']}->{ov.status} ({g['given'] or '-'})")
        att["score"] = sum(x["status"] == "correct" for x in att["graded"])
        # Sync findings: drop findings for questions overridden to correct; ensure pending finding for newly marked incorrect
        findings = [f for f in att["findings"] if gmap.get(f["question_id"], {}).get("status") != "correct"]
        existing_q = {f["question_id"] for f in findings}
        for g in att["graded"]:
            if g["status"] == "incorrect" and g["question_id"] not in existing_q:
                val, simp = engine.parse_answer(g["given"])
                q_obj = next((q for q in cfg["answer_key"]["questions"] if q["id"] == g["question_id"]), None)
                rule = engine.detect_misconception(q_obj, g["given"], val, simp) if q_obj else None
                sid = g["skill"]
                cat = {m["id"]: m["description"] for m in skills.get(sid, {}).get("misconceptions", [])}
                findings.append({
                    "id": "", "question_id": g["question_id"], "skill_id": sid,
                    "misconception_id": rule, "misconception_desc": cat.get(rule) if rule else None,
                    "description": cat.get(rule, "Marked incorrect by teacher; choose a skill/misconception if practice is needed."),
                    "evidence": [{"source": "answer", "quote": g["given"] or "-", "verified": True}],
                    "confidence": 1.0, "source": "instructor", "flags": ["marked incorrect by teacher"],
                    "ai_skill_id": None, "ai_misconception_id": None, "suggested_misconception": None,
                    "learner_confidence": g.get("confidence"), "working_line_refs": [],
                    "priority": 1.0, "status": "pending",
                })
        order = [x["question_id"] for x in att["graded"]]
        findings.sort(key=lambda f: order.index(f["question_id"]) if f["question_id"] in order else 999)
        for i, f in enumerate(findings):
            f["id"] = f"F{i + 1}"
        att["findings"] = findings
        store.save(state)
    return instructor_get(aid, x_instructor_pin)


class TranscriptOverride(BaseModel):
    model_config = ConfigDict(extra="forbid")
    working_lines: list[str] | None = None
    reflection_text: str | None = None


@app.post("/api/instructor/assessments/{aid}/transcripts")
@exclusive("review")
def override_transcripts(aid: str, body: TranscriptOverride, x_instructor_pin: str | None = Header(None)):
    """Teacher verifies or manually edits AI-transcribed handwriting lines or voice reflection."""
    require_instructor(x_instructor_pin)
    with store.lock():
        state = store.load()
        a = get_assessment(state, aid)
        if a["status"] != "awaiting_review":
            raise HTTPException(409, f"transcripts cannot be edited in status {a['status']}")
        att = a["attempt1"]
        if body.working_lines is not None:
            lines = [clean_text(str(x), 200) for x in body.working_lines if str(x).strip()][:40]
            att["working"]["lines"] = lines
            att["working"]["teacher_override"] = True
            audit(a, "instructor", "working_transcript_edited", f"{len(lines)} lines")
        if body.reflection_text is not None:
            txt = clean_text(body.reflection_text, 2000)
            att["reflection"]["text"] = txt
            att["reflection"]["teacher_override"] = True
            audit(a, "instructor", "reflection_transcript_edited", f"{len(txt)} chars")
        store.save(state)
    return instructor_get(aid, x_instructor_pin)


class FindingDecision(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: str
    action: str  # confirm | reject
    skill_id: str | None = None
    misconception_id: str | None = None
    description: str | None = None


class FindingDecisions(BaseModel):
    model_config = ConfigDict(extra="forbid")
    decisions: list[FindingDecision]


@app.post("/api/instructor/assessments/{aid}/findings")
@exclusive("review")
def review_findings(request: Request, aid: str, body: FindingDecisions, x_instructor_pin: str | None = Header(None)):
    require_instructor(x_instructor_pin)
    rate_limit(request)
    with store.lock():
        state = store.load()
        a = get_assessment(state, aid)
        cfg = get_config(state, a)
        if a["status"] != "awaiting_review":
            raise HTTPException(409, f"findings already reviewed (status {a['status']})")
        skills = skill_map(cfg["skill_tree"])
        fmap = {f["id"]: f for f in a["attempt1"]["findings"]}
        for d in body.decisions:
            f = fmap.get(d.id)
            if not f or d.action not in ("confirm", "reject"):
                raise HTTPException(400, f"bad decision {d.id}/{d.action}")
            if d.skill_id:
                if d.skill_id not in skills:
                    raise HTTPException(400, f"unknown skill {d.skill_id}")
                if d.skill_id != f.get("skill_id"):
                    f["teacher_overridden"] = True
                f["skill_id"] = d.skill_id
            if d.misconception_id is not None:
                cat = {m["id"]: m["description"] for m in skills[f["skill_id"]]["misconceptions"]}
                if d.misconception_id and d.misconception_id not in cat:
                    raise HTTPException(400, f"{d.misconception_id} is not a misconception of {f['skill_id']}")
                new_mid = d.misconception_id or None
                if new_mid != f.get("misconception_id"):
                    f["teacher_overridden"] = True
                f["misconception_id"] = new_mid
                f["misconception_desc"] = cat.get(d.misconception_id)
            if d.description is not None:
                desc = scrub_labels(clean_text(d.description, 400))[0]
                if "<" in desc or ">" in desc or detect_injection(desc):
                    raise HTTPException(400, "finding description contains disallowed text")
                if desc and desc != f.get("description"):
                    f["teacher_overridden"] = True
                    f["description"] = desc
            f["status"] = "confirmed" if d.action == "confirm" else "rejected"
            audit(a, "instructor", f"finding_{f['status']}", f"{f['id']} {f['question_id']} {f['skill_id']} {f['misconception_id']}")
        if any(f["status"] == "pending" for f in fmap.values()):
            store.save(state)
            return {"status": a["status"], "message": "decisions saved; some findings still pending"}
        a["gaps"] = pipeline.build_gaps(a["attempt1"]["findings"], cfg["skill_tree"], cfg["answer_key"])
        store.save(state)
    if not a["gaps"]:
        with store.lock():
            state = store.load()
            a = get_assessment(state, aid)
            if a["status"] != "awaiting_review":
                raise HTTPException(409, "already reviewed")
            a["status"] = "practice_review"
            store.save(state)
        return {"status": "practice_review", "message": "no confirmed gaps - nothing to practise"}
    items, notices = pipeline.generate_practice(a["gaps"], cfg["skill_tree"])
    with store.lock():
        state = store.load()
        a = get_assessment(state, aid)
        if a["status"] != "awaiting_review":
            raise HTTPException(409, "already reviewed")
        a["gaps"] = pipeline.build_gaps(a["attempt1"]["findings"], cfg["skill_tree"], cfg["answer_key"])
        a["practice"], a["practice_notices"], a["status"] = items, notices, "practice_review"
        audit(a, "system", "practice_generated", f"{len(items)} items, {sum(i['verified'] for i in items)} verified")
        store.save(state)
        return a


class ItemDecision(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: str
    action: str  # approve | reject


class ItemDecisions(BaseModel):
    model_config = ConfigDict(extra="forbid")
    decisions: list[ItemDecision]


@app.post("/api/instructor/assessments/{aid}/practice")
@exclusive("review")
def review_practice(aid: str, body: ItemDecisions, x_instructor_pin: str | None = Header(None)):
    require_instructor(x_instructor_pin)
    with store.lock():
        state = store.load()
        a = get_assessment(state, aid)
        if a["status"] not in ("practice_review", "released", "reassessed"):
            raise HTTPException(409, "practice is not awaiting review")
        imap = {p["id"]: p for p in a["practice"]}
        for d in body.decisions:
            p = imap.get(d.id)
            if not p or d.action not in ("approve", "reject"):
                raise HTTPException(400, f"bad decision {d.id}/{d.action}")
            if d.action == "approve" and not p["verified"]:
                raise HTTPException(400, f"{p['id']} failed answer verification and cannot be approved")
            p["status"] = "approved" if d.action == "approve" else "rejected"
            audit(a, "instructor", f"practice_{p['status']}", f"{p['id']} {p['skill_id']}: {p['text'][:80]}")
        store.save(state)
        return a


class PracticeOverride(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: str
    text: str
    expression: str | None = None
    answer: str


@app.post("/api/instructor/assessments/{aid}/practice/override")
@exclusive("review")
def override_practice(aid: str, body: PracticeOverride, x_instructor_pin: str | None = Header(None)):
    """Teacher manually overrides a practice item's text, expression, or answer."""
    require_instructor(x_instructor_pin)
    txt = scrub_labels(clean_text(body.text, 300))[0]
    if not txt or "<" in txt or ">" in txt or detect_injection(txt):
        raise HTTPException(400, "question text is empty or contains disallowed text")
    ans_val, _ = engine.parse_answer(clean_text(body.answer, 20))
    if ans_val is None:
        raise HTTPException(400, "answer must be a valid integer, fraction, mixed number or decimal")
    expr = clean_text(body.expression or "", 80)
    if expr:
        try:
            computed = engine.evaluate(expr)
        except engine.ExprError as e:
            raise HTTPException(400, f"expression error: {e}") from e
        if computed != ans_val:
            raise HTTPException(400, f"answer {engine.fmt(ans_val)} does not match expression ({engine.fmt(computed)})")
    with store.lock():
        state = store.load()
        a = get_assessment(state, aid)
        if a["status"] not in ("practice_review", "released", "reassessed"):
            raise HTTPException(409, "practice cannot be edited right now")
        p = next((x for x in a.get("practice", []) if x["id"] == body.id), None)
        if not p:
            raise HTTPException(404, "practice item not found")
        p["text"] = txt
        if expr:
            p["expression"] = expr
        p["answer"] = engine.fmt(ans_val)
        p["band"] = extras.estimate_band(ans_val)
        p["verified"] = True
        p["teacher_override"] = True
        p["reasons"] = []
        p["status"] = "approved"
        audit(a, "instructor", "practice_overridden", f"{p['id']} {p['skill_id']} = {p['answer']}: {txt[:80]}")
        store.save(state)
        return a


class Regenerate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    skill_id: str


@app.post("/api/instructor/assessments/{aid}/practice/regenerate")
@exclusive("review")
def regenerate(request: Request, aid: str, body: Regenerate, x_instructor_pin: str | None = Header(None)):
    require_instructor(x_instructor_pin)
    rate_limit(request)
    with store.lock():
        state = store.load()
        a = get_assessment(state, aid)
        cfg = get_config(state, a)
        gap = next((g for g in a["gaps"] if g["skill_id"] == body.skill_id), None)
        if a["status"] not in ("practice_review", "released", "reassessed") or not gap:
            raise HTTPException(409, "cannot regenerate for this skill now")
    items, notices = pipeline.generate_practice([gap], cfg["skill_tree"])
    with store.lock():
        state = store.load()
        a = get_assessment(state, aid)
        if a["status"] not in ("practice_review", "released", "reassessed"):
            raise HTTPException(409, "cannot regenerate for this skill now")
        a["practice"] = [p for p in a["practice"] if not (p["skill_id"] == body.skill_id and p["status"] == "pending")] + items
        a["practice_notices"] = notices
        audit(a, "instructor", "practice_regenerated", body.skill_id)
        store.save(state)
        return a


@app.post("/api/instructor/assessments/{aid}/release")
@exclusive("review")
def release(request: Request, aid: str, x_instructor_pin: str | None = Header(None)):
    require_instructor(x_instructor_pin)
    rate_limit(request)
    with store.lock():
        state = store.load()
        a = get_assessment(state, aid)
        cfg = get_config(state, a)
        if a["status"] != "practice_review":
            raise HTTPException(409, "nothing to release")
        if any(p["status"] == "pending" for p in a["practice"]):
            raise HTTPException(409, "approve or reject every practice item first")
        if a["gaps"] and not any(p["status"] == "approved" for p in a["practice"]):
            raise HTTPException(409, "approve at least one verified practice item")
    fb = pipeline.generate_feedback(a["gaps"], cfg["skill_tree"], aid, a["practice"]) if a["gaps"] else \
        {"lang": "en", "explanations": [], "audio_script": "", "audio_file": None, "notices": []}
    with store.lock():
        state = store.load()
        a = get_assessment(state, aid)
        if a["status"] != "practice_review":
            raise HTTPException(409, "nothing to release")
        a["feedback"], a["status"] = fb, "released"
        audit(a, "instructor", "released_to_learner", f"{sum(p['status'] == 'approved' for p in a['practice'])} items")
        store.save(state)
        return a


# ------------------------------------------------------------------ instructor analytics
@app.get("/api/instructor/disagreements")
def disagreements(x_instructor_pin: str | None = Header(None)):
    """#6: where the instructor overrode the AI - used to improve prompts."""
    require_instructor(x_instructor_pin)
    state = store.load()
    rows, totals = [], {"reviewed_ai_findings": 0, "agreed": 0, "edited": 0, "rejected": 0}
    for a in state["assessments"].values():
        for f in a["attempt1"]["findings"]:
            if f["status"] == "pending" or f.get("ai_skill_id") is None:      # only findings the model produced
                continue
            totals["reviewed_ai_findings"] += 1
            if f["status"] == "rejected":
                kind = "rejected"
            elif f["skill_id"] != f.get("ai_skill_id") or f["misconception_id"] != f.get("ai_misconception_id"):
                kind = "edited"
            else:
                kind = "agreed"
            totals[kind] += 1
            if kind != "agreed":
                rows.append({"assessment": a["id"][:8], "question": f["question_id"], "kind": kind,
                             "ai": f"{f.get('ai_skill_id')} / {f.get('ai_misconception_id')}",
                             "instructor": f"{f['skill_id']} / {f['misconception_id']}"})
    n = totals["reviewed_ai_findings"]
    totals["agreement_pct"] = round(100 * totals["agreed"] / n, 1) if n else None
    return {"totals": totals, "rows": rows}


@app.get("/api/instructor/heatmap")
def heatmap(class_id: str | None = None, x_instructor_pin: str | None = Header(None)):
    """#27: learners x skills grid from each learner's latest attempt, plus small-group suggestions."""
    require_instructor(x_instructor_pin)
    state = store.load()
    cls = state["classes"].get(class_id) if class_id else None
    cfg = get_config(state, quiz_id=(cls or {}).get("quiz_ids", [None])[0] if cls and cls.get("quiz_ids") else None)
    skills = [s["id"] for s in cfg["skill_tree"]["skills"]]
    names = {s["id"]: s["name"] for s in cfg["skill_tree"]["skills"]}
    grid = []
    for a in sorted(state["assessments"].values(), key=lambda x: x["created"]):
        if cls and a.get("class_id") != cls["id"]:
            continue
        latest = a.get("attempt2") or a["attempt1"]
        st = pipeline._skill_state(latest["graded"])
        grid.append({"learner": a["learner_alias"], "id": a["id"][:8], "cells": {s: st.get(s, "-") for s in skills}})
    groups = []
    for s in skills:
        members = [r["learner"] for r in grid if r["cells"][s] == "gap"]
        if len(members) >= 2:
            groups.append({"skill_id": s, "skill": names[s], "learners": members})
    groups.sort(key=lambda g: -len(g["learners"]))
    return {"skills": skills, "names": names, "grid": grid, "groups": groups}


# ------------------------------------------------------------------ instructor: classes, rosters, quizzes
class ClassReq(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str | None = Field(default=None, max_length=80)
    roster: str | None = Field(default=None, max_length=20_000)   # pasted IDs or CSV text


def _get_class(state: dict, cid: str) -> dict:
    if not school.CLASS_ID.match(cid or "") or cid not in state["classes"]:
        raise HTTPException(404, "class not found")
    return state["classes"][cid]


def _roster(text: str | None) -> tuple[list[str], list[str]]:
    try:
        return school.parse_roster(text or "")
    except ValueError as e:
        raise HTTPException(400, str(e))


@app.get("/api/instructor/classes")
def list_classes(x_instructor_pin: str | None = Header(None)):
    require_instructor(x_instructor_pin)
    state = store.load()
    rows = [school.class_summary(state, c) for c in state["classes"].values()]
    for r in rows:   # students stuck in practice also need the teacher (new questions to approve)
        r["needs_practice"] = sum(1 for a in state["assessments"].values()
                                  if a.get("class_id") == r["id"] and needs_practice(a))
    return sorted(rows, key=lambda r: (-(r["waiting"] + r["needs_practice"]), r["created"]))


@app.post("/api/instructor/classes")
def create_class(body: ClassReq, x_instructor_pin: str | None = Header(None)):
    require_instructor(x_instructor_pin)
    name = school.clean_name(body.name or "")
    if not name:
        raise HTTPException(400, "Give the class a name, for example 8B Fractions.")
    ids, rejected = _roster(body.roster)
    with store.lock():
        state = store.load()
        cid = school.new_id("C")
        state["classes"][cid] = {"id": cid, "name": name, "roster": ids, "quiz_ids": [school.DEFAULT_QUIZ], "created": time.time()}
        audit(state.setdefault("config_log", {}), "instructor", "class_created", f"{cid} {name}: {len(ids)} students")
        store.save(state)
    return {"id": cid, "name": name, "roster_size": len(ids), "rejected": rejected}


@app.put("/api/instructor/classes/{cid}")
def update_class(cid: str, body: ClassReq, x_instructor_pin: str | None = Header(None)):
    require_instructor(x_instructor_pin)
    with store.lock():
        state = store.load()
        c = _get_class(state, cid)
        rejected: list[str] = []
        if body.name is not None:
            name = school.clean_name(body.name)
            if not name:
                raise HTTPException(400, "Give the class a name, for example 8B Fractions.")
            c["name"] = name
        if body.roster is not None:
            c["roster"], rejected = _roster(body.roster)
        audit(state.setdefault("config_log", {}), "instructor", "class_updated", f"{cid}: {len(c['roster'])} students")
        store.save(state)
    return {"id": cid, "name": c["name"], "roster_size": len(c["roster"]), "rejected": rejected}


@app.get("/api/instructor/classes/{cid}")
def class_detail(cid: str, x_instructor_pin: str | None = Header(None)):
    require_instructor(x_instructor_pin)
    state = store.load()
    c = _get_class(state, cid)
    quizzes = []
    for qid in c.get("quiz_ids", []):
        q = state["quizzes"].get(qid)
        if q:
            cfg = get_config(state, quiz_id=qid)
            quizzes.append({"id": qid, "title": q["title"], "topic": cfg["answer_key"].get("topic"),
                            "questions": len(cfg["answer_key"]["questions"]), **school.quiz_stats(state, cid, qid)})
    return {**school.class_summary(state, c), "roster": c.get("roster", []), "quizzes": quizzes}


@app.post("/api/instructor/classes/{cid}/quizzes")
async def add_quiz(cid: str, title: str = Form(""), use_default: bool = Form(False),
                   skill_tree: UploadFile | None = File(None), answer_key: UploadFile | None = File(None),
                   answer_key_b: UploadFile | None = File(None), x_instructor_pin: str | None = Header(None)):
    require_instructor(x_instructor_pin)
    title = school.clean_name(title)
    if not title:
        raise HTTPException(400, "Give the quiz a title, for example Fractions test 2.")
    tree, key, key_b, source = await read_quiz_files(skill_tree, answer_key, answer_key_b, use_default)
    with store.lock():
        state = store.load()
        c = _get_class(state, cid)
        qid = school.new_id("QZ")
        state["quizzes"][qid] = {"id": qid, "title": title, "created": time.time(),
                                 "config": {"skill_tree": tree, "answer_key": key, "answer_key_b": key_b,
                                            "loaded_at": time.time(), "source": source}}
        c.setdefault("quiz_ids", []).append(qid)
        audit(state.setdefault("config_log", {}), "instructor", "quiz_added", f"{qid} {title} -> {cid}")
        store.save(state)
    return {"id": qid, "title": title, "questions": len(key["questions"])}


@app.get("/api/instructor/usage")
def usage(x_instructor_pin: str | None = Header(None)):
    require_instructor(x_instructor_pin)
    return nexus.usage_summary()


@app.exception_handler(Exception)
async def unhandled(request: Request, exc: Exception):
    pipeline.log.exception("unhandled error")
    return JSONResponse({"detail": "internal error - please try again"}, status_code=500)
=======
"""SkillRoute API. Run: uvicorn app.main:app --reload

Feature numbers (#n) refer to FEATURES.md.
"""
from __future__ import annotations

import functools
import hashlib
import inspect
import threading
from contextlib import contextmanager
from contextlib import asynccontextmanager
import hmac
import json
import os
import re
import time
import uuid
from collections import defaultdict, deque
from pathlib import Path

from .envfile import load_secrets, secrets_files_in_project, inside_project, secrets_path  # noqa: E402

ENV_STATUS = load_secrets()     # secrets come from a file OUTSIDE the project (see app/envfile.py)

from fastapi import FastAPI, File, Form, Header, HTTPException, Request, UploadFile  # noqa: E402
from fastapi.responses import FileResponse, JSONResponse, Response  # noqa: E402
from fastapi.staticfiles import StaticFiles  # noqa: E402
from starlette.concurrency import run_in_threadpool  # noqa: E402
from pydantic import BaseModel, ConfigDict, Field, field_validator  # noqa: E402

from . import extras, nexus, pipeline, prompts, school, store  # noqa: E402
from .config import (ConfigError, add_misconception, load_default, load_default_b, skill_map, topo_order,  # noqa: E402
                     validate_answer_key, validate_skill_tree)
from .security import UploadError, check_audio, check_image, clean_text, sanitize_image  # noqa: E402
from .secrets_guard import contains_secret, install_log_redaction, startup_problems  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
@asynccontextmanager
async def lifespan(_app):
    refuse_insecure_settings()          # defined below; runs when the server starts
    yield


app = FastAPI(title="SkillRoute", docs_url=None, redoc_url=None, openapi_url=None, lifespan=lifespan)
app.mount("/static", StaticFiles(directory=ROOT / "static"), name="static")
AI_LABEL = "AI-assisted, teacher-reviewed"


# ------------------------------------------------------------------ secret protection (see SECURITY.md)
install_log_redaction()


def refuse_insecure_settings() -> None:
    problems = startup_problems()
    if problems:
        raise RuntimeError("Refusing to start - insecure settings: " + "; ".join(problems))


_pin_fail: dict[str, deque] = defaultdict(deque)
_pin_fail_all: deque = deque()
PIN_MAX_FAILS, PIN_WINDOW = 5, 900   # 5 wrong PINs in 15 minutes -> locked for the rest of the window
PIN_GLOBAL_MAX = 50                  # 50 wrong PINs from ALL addresses in 15 minutes -> instructor area locked
_miss: dict[str, deque] = defaultdict(deque)
MISS_MAX = 20                        # 20 unknown assessment IDs in 15 minutes -> stop guessing
_guard_lock = threading.Lock()


def _client_ip(request: Request) -> str:
    """Real client address. Behind a reverse proxy (Render, Caddy) set SKILLROUTE_TRUSTED_PROXY=1:
    the LAST X-Forwarded-For entry is the one our proxy added; earlier entries can be forged by the client."""
    if os.getenv("SKILLROUTE_TRUSTED_PROXY") == "1":
        hops = [h.strip() for h in request.headers.get("x-forwarded-for", "").split(",") if h.strip()]
        if hops:
            return hops[-1][:64]
    return request.client.host if request.client else "?"


def _recent(q: deque, window: int) -> int:
    now = time.time()
    while q and now - q[0] > window:
        q.popleft()
    return len(q)


MAX_BODY = 16 * 1024 * 1024   # a 5 MB photo + a 10 MB recording + form fields; each file is checked again later


@app.middleware("http")
async def leak_guard(request: Request, call_next):
    """Last line of defence: no response may contain a real secret value."""
    path = request.url.path
    ip = _client_ip(request)
    try:
        length = int(request.headers.get("content-length") or 0)
    except ValueError:
        return JSONResponse({"detail": "bad content-length"}, status_code=400)
    if length > MAX_BODY:
        return JSONResponse({"detail": "request too large"}, status_code=413)
    if path.startswith("/api/learner/"):
        with _guard_lock:
            if _recent(_miss[ip], PIN_WINDOW) >= MISS_MAX:
                return JSONResponse({"detail": "too many unknown assessment IDs - try again later"}, status_code=429)
    if path.startswith("/api/instructor"):
        q, now = _pin_fail[ip], time.time()
        with _guard_lock:
            if _recent(q, PIN_WINDOW) >= PIN_MAX_FAILS:
                return JSONResponse({"detail": "too many wrong PIN attempts - try again in 15 minutes"}, status_code=429)
            wave = _recent(_pin_fail_all, PIN_WINDOW) >= PIN_GLOBAL_MAX
        # check the PIN before routing, so unauthenticated callers learn nothing (no body validation errors)
        expected = os.getenv("INSTRUCTOR_PIN", "")
        given = request.headers.get("x-instructor-pin", "")
        if not expected:
            return JSONResponse({"detail": "INSTRUCTOR_PIN is not configured on the server"}, status_code=503)
        if not (given and hmac.compare_digest(given.encode(), expected.encode())):
            with _guard_lock:
                q.append(now)
                _pin_fail_all.append(now)
            if wave:
                # many addresses guessing at once: refuse and alert, but never lock out the real teacher, who
                # still gets in with the right PIN (12+ characters, so 5 guesses per address cannot find it)
                pipeline.log.critical("PIN guessing wave: %d+ wrong PINs from many addresses in 15 minutes", PIN_GLOBAL_MAX)
                return JSONResponse({"detail": "too many wrong PINs right now - try again later"}, status_code=429)
            return JSONResponse({"detail": "instructor PIN required"}, status_code=401)
    response = await call_next(request)
    if path.startswith("/api/learner/") and response.status_code == 404:
        with _guard_lock:
            _miss[ip].append(time.time())
    if path.startswith("/api/instructor"):
        with _guard_lock:
            if response.status_code == 401:
                _pin_fail[ip].append(time.time())
            elif response.status_code < 400:
                _pin_fail[ip].clear()
    ctype = response.headers.get("content-type", "")
    if path.startswith("/api/audio/") or not any(t in ctype for t in ("json", "text", "javascript")):
        return response
    body = b"".join([chunk async for chunk in response.body_iterator])
    if contains_secret(body):
        pipeline.log.critical("BLOCKED a response that contained a secret value (path %s)", path)
        return JSONResponse({"detail": "response blocked by secret-leak guard"}, status_code=500)
    headers = {k: v for k, v in response.headers.items() if k.lower() != "content-length"}
    return Response(content=body, status_code=response.status_code, headers=headers, media_type=response.media_type)


# ------------------------------------------------------------------ security headers (#29)
@app.middleware("http")
async def security_headers(request: Request, call_next):
    response = await call_next(request)
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
    if request.url.scheme == "https" or request.headers.get("x-forwarded-proto") == "https":
        response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
    response.headers["Content-Security-Policy"] = (
        "default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; "
        "style-src 'self'; script-src 'self'; connect-src 'self'; object-src 'none'; frame-ancestors 'none'")
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["Permissions-Policy"] = "camera=(self), microphone=(self), geolocation=()"
    return response


# ------------------------------------------------------------------ helpers
def require_instructor(pin: str | None) -> None:
    expected = os.getenv("INSTRUCTOR_PIN", "")
    if not expected:
        raise HTTPException(503, "INSTRUCTOR_PIN is not configured on the server")
    if not hmac.compare_digest((pin or "").encode(), expected.encode()) or not pin:
        raise HTTPException(401, "instructor PIN required")


_hits: dict[str, deque] = defaultdict(deque)
_hits_all: deque = deque()


def rate_limit(request: Request, limit: int = 20, window: int = 60) -> None:
    """Per address AND across all addresses (stops one person with many IPs running up the AI bill)."""
    ip, now = _client_ip(request), time.time()
    with _guard_lock:
        if _recent(_hits[ip], window) >= limit:
            raise HTTPException(429, "too many requests - please wait a minute")
        if _recent(_hits_all, window) >= int(os.getenv("AI_GLOBAL_PER_MIN", "120")):
            raise HTTPException(429, "the service is busy - please try again in a minute")
        _hits[ip].append(now)
        _hits_all.append(now)


_inflight: set = set()
_inflight_lock = threading.Lock()


@contextmanager
def one_at_a_time(*key):
    """Race-condition guard: the same action on the same assessment cannot run twice at once
    (e.g. 100 parallel 'explain more simply' clicks would otherwise all pass the 2-per-skill check)."""
    with _inflight_lock:
        if key in _inflight:
            raise HTTPException(409, "already in progress - please wait")
        _inflight.add(key)
    try:
        yield
    finally:
        with _inflight_lock:
            _inflight.discard(key)


def exclusive(op: str):
    def deco(fn):
        if inspect.iscoroutinefunction(fn):
            @functools.wraps(fn)
            async def run_async(*args, **kw):
                with one_at_a_time(kw.get("aid"), op):
                    return await fn(*args, **kw)
            return run_async

        @functools.wraps(fn)
        def run(*args, **kw):
            with one_at_a_time(kw.get("aid"), op):
                return fn(*args, **kw)
        return run
    return deco


# per-assessment caps on AI-backed learner actions
MAX_TEACHBACK_PER_SKILL, MAX_REASSESS, MAX_VOICE = 3, 3, 60
_ALIAS_BAD = re.compile(r"[^\w .'\-]")
_UID = re.compile(r"^[A-Z0-9][A-Z0-9_\-]{0,19}$")     # student ID, stored upper-case
_QID = re.compile(r"^[A-Za-z0-9_\-]{1,20}$")


def check_answers(ans: dict, meta: dict) -> None:
    """Quiz answers: short scalar values for question-id keys only; no nested objects, no huge payloads."""
    if len(ans) > 60 or len(meta) > 60:
        raise HTTPException(400, "too many answers")
    for k, v in ans.items():
        if not _QID.match(str(k)) or not (v is None or (isinstance(v, (str, int, float)) and len(str(v)) <= 30)):
            raise HTTPException(400, "answers must be short values keyed by question id")
    for k, v in meta.items():
        if not _QID.match(str(k)) or not isinstance(v, dict) or len(v) > 4:
            raise HTTPException(400, "bad meta")


def default_config(state: dict) -> dict:
    if not state.get("config"):
        tree, key = load_default()
        state["config"] = {"skill_tree": tree, "answer_key": key, "answer_key_b": load_default_b(tree),
                           "loaded_at": time.time(), "source": "default"}
    return state["config"]


def get_config(state: dict, a: dict | None = None, quiz_id: str | None = None) -> dict:
    """The quiz content for a submission (or a quiz id); the default content when the quiz has none of its own."""
    qid = quiz_id or (a or {}).get("quiz_id")
    q = state.get("quizzes", {}).get(qid) if qid else None
    if q and q.get("config"):
        return q["config"]
    return default_config(state)


def get_assessment(state: dict, aid: str) -> dict:
    if not re.fullmatch(r"[a-f0-9]{32}", aid or "") or aid not in state["assessments"]:
        raise HTTPException(404, "assessment not found")
    return state["assessments"][aid]


def _entry_hash(prev: str, e: dict) -> str:
    body = json.dumps({k: e[k] for k in ("ts", "actor", "action", "detail")}, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256((prev + body).encode()).hexdigest()


def audit(a: dict, actor: str, action: str, detail: str = "") -> None:
    """Hash-chained audit log (#29): editing or deleting an earlier entry breaks every later hash."""
    log = a.setdefault("audit", [])
    prev = log[-1].get("hash", "GENESIS") if log else "GENESIS"
    e = {"ts": time.time(), "actor": actor, "action": action, "detail": detail[:300]}
    e["prev"], e["hash"] = prev, _entry_hash(prev, e)
    log.append(e)


def verify_audit(log: list[dict]) -> dict:
    prev = "GENESIS"
    for i, e in enumerate(log):
        if e.get("prev") != prev or e.get("hash") != _entry_hash(prev, e):
            return {"valid": False, "broken_at": i, "entries": len(log)}
        prev = e["hash"]
    return {"valid": True, "entries": len(log)}


async def read_uploads(image: UploadFile | None, audio: UploadFile | None):
    img = aud = None
    try:
        if image is not None and image.filename:
            data = await image.read()
            check_image(data)
            img = await run_in_threadpool(sanitize_image, data)   # decode, strip metadata, re-draw (CPU: off the event loop)
        if audio is not None and audio.filename:
            data = await audio.read()
            aud = (data, re.sub(r"[^\w.\-]", "_", audio.filename)[:60], check_audio(audio.filename, data))
    except UploadError as e:
        raise HTTPException(400, str(e))
    return img, aud


def parse_json_obj(raw: str, name: str) -> dict:
    if len(raw or "") > 100_000:
        raise HTTPException(413, f"{name} is too large")
    try:
        obj = json.loads(raw or "{}")
    except (ValueError, RecursionError):
        raise HTTPException(400, f"{name} must be a JSON object")
    if not isinstance(obj, dict):
        raise HTTPException(400, f"{name} must be a JSON object")
    return obj


_INTERNAL = ("injection", "unavailable", "failed", "could not", "nexus", "removed")


def learner_notices(notices: list[str]) -> list[str]:
    """Learners only see notices about their own input; technical/security notices stay instructor-side."""
    return [n for n in notices if not any(w in n.lower() for w in _INTERNAL)]


def reassess_key(cfg: dict) -> dict:
    return cfg.get("answer_key_b") or cfg["answer_key"]


def recheck_key(cfg: dict) -> dict:
    """#17 questions for the one-week re-check. Quiz B, not quiz A: quiz A's answers are shown to the student in
    "Why I got it wrong" (the worked example and the bar model), so asking them again would only test memory."""
    return reassess_key(cfg)


def practice_history(a: dict) -> dict[str, list[bool]]:
    return a.setdefault("practice_history", {})


def explanation_view(e: dict, streak: int) -> dict:
    return {"skill_id": e["skill_id"], "skill_name": e["skill_name"], "text": e["text"],
            "simplified": e.get("simplified", []), "visual": e.get("visual"),
            "worked_steps": extras.faded(e.get("worked_steps", []), streak)}      # #14 fading


def route_view(a: dict, cfg: dict, mastery: dict) -> list[dict]:
    """The student's route (SkillRoute's signature): every skill in their quiz as a stop, in prerequisite order.
    secure = all its answers right; detour = a confirmed gap to practise; fixed = that gap mastered or resolved;
    waiting = out of fresh questions, the teacher is adding more; checked = answered wrong but no gap confirmed."""
    tree = cfg["skill_tree"]
    names = skill_map(tree)
    graded = a["attempt1"]["graded"]
    tested = {g["skill"] for g in graded}
    gaps = {g["skill_id"] for g in a.get("gaps", [])}
    plan = {s["skill_id"]: s["status"] for s in (a.get("plan") or {}).get("skills", [])}
    stops = []
    for sid in topo_order(tree):
        if sid not in tested and sid not in gaps:
            continue
        m = mastery.get(sid) or {}
        if plan.get(sid) in ("persisting", "new_gap"):
            state = "waiting" if m.get("out_of_items") else "detour"
        elif sid in gaps:
            state = ("fixed" if m.get("mastered") or plan.get(sid) in ("resolved", "secure")
                     else "waiting" if m.get("out_of_items") else "detour")
        else:
            state = "secure" if all(g["status"] == "correct" for g in graded if g["skill"] == sid) else "checked"
        fresh = m.get("fresh_items")
        if fresh is None and (sid in gaps or plan.get(sid) in ("persisting", "new_gap")):
            # not practised yet: every approved question is still fresh
            fresh = sum(1 for p in a.get("practice", []) if p["status"] == "approved" and p["skill_id"] == sid)
        if state == "detour" and fresh == 0:
            state = "waiting"                            # e.g. a new gap from the second attempt: no approved questions yet
        stops.append({"skill_id": sid, "name": names[sid]["name"], "state": state,
                      "fresh_items": fresh, "streak": min(3, m.get("current_streak", 0))})
    return stops


def learner_view(a: dict, cfg: dict) -> dict:
    """What a learner may see. Nothing unreviewed, no answer key, no unapproved practice."""
    skills = skill_map(cfg["skill_tree"])
    view = {"id": a["id"], "status": a["status"], "score": a["attempt1"]["score"], "out_of": a["attempt1"]["out_of"],
            "notices": learner_notices(a["attempt1"]["notices"]), "ai_label": AI_LABEL,
            "glossary": extras.HINDI_GLOSSARY}
    if a["status"] in ("released", "reassessed"):
        mastery = mastery_view(a)
        view["learning_gaps"] = [{"skill": skills[g["skill_id"]]["name"], "skill_id": g["skill_id"],
                                  "gap": g.get("misconception_desc") or "Practise this skill",
                                  "evidence": g["evidence"][:2]} for g in a["gaps"]]
        view["feedback"] = {"explanations": [explanation_view(e, (mastery.get(e["skill_id"]) or {}).get("current_streak", 0))
                                             for e in a["feedback"].get("explanations", [])],
                            "audio_script": a["feedback"].get("audio_script", ""), "lang": a["feedback"].get("lang", "en")}
        view["audio"] = a["feedback"].get("audio_file")
        view["languages"] = ["en", "hi"]
        view["translations"] = {k: {"explanations": [explanation_view(e, 0) for e in v["explanations"]],
                                    "audio_script": v["audio_script"], "audio": v.get("audio_file")}
                                for k, v in a.get("feedback_i18n", {}).items()}
        view["practice"] = [{"id": p["id"], "skill_id": p["skill_id"], "kind": p.get("kind", "std"), "text": p["text"],
                             "hints": p.get("hints") or ([p["hint"]] if p.get("hint") else [])}
                            for p in a["practice"] if p["status"] == "approved"]
        view["mastery"] = mastery
        view["route"] = route_view(a, cfg, mastery)
        view["teachback"] = a.get("teachback", {})
        rk = reassess_key(cfg)
        view["reassessment_quiz"] = rk.get("quiz_id")
        view["questions"] = [{"id": q["id"], "text": q["text"]}
                             for q in extras.interleave(rk["questions"], a["id"])]          # #15 mixed review
    if a["status"] == "reassessed":
        view["plan"] = pipeline.learner_plan(a["plan"], cfg["skill_tree"])
        view["plan_audio"] = a.get("plan_audio")
        rc = a["plan"].get("recheck")
        if rc and not rc.get("done"):
            view["recheck"] = {"skills": rc["skills"], "names": [skills[s]["name"] for s in rc["skills"] if s in skills],
                               "due": rc["due"], "open": time.time() >= rc["due"],
                               "questions": [{"id": q["id"], "text": q["text"]} for q in recheck_key(cfg)["questions"]
                                             if q["skill"] in rc["skills"]]}
        if a.get("recheck_result"):
            view["recheck_result"] = a["recheck_result"]
            view["recheck_names"] = {s: skills[s]["name"] for s in a["recheck_result"] if s in skills}
    return view


# ------------------------------------------------------------------ pages
ASSETS = ("style.css", "media.js", "app.js")


@app.get("/")
def index():
    # The page names each script and style file with its last-change time (?v=...), so after any change the browser
    # fetches the new file instead of reusing an old one; no hand-typed version to forget. no-cache: always the newest page.
    html = (ROOT / "static" / "index.html").read_text(encoding="utf-8")
    for name in ASSETS:
        html = html.replace(f'"/static/{name}"', f'"/static/{name}?v={int((ROOT / "static" / name).stat().st_mtime)}"')
    return Response(html, media_type="text/html", headers={"Cache-Control": "no-cache"})


@app.get("/api/health")
def health():
    return {"ok": True, "prompt_version": prompts.version(),
            "nexus_configured": nexus.configured(),
            "ai_route": "gateway" if nexus.gateway_mode() else "direct"}


@app.get("/api/audio/{name}")
def audio_file(name: str):
    if not re.fullmatch(r"tts_[a-f0-9]{24}\.mp3", name):
        raise HTTPException(404)
    path = pipeline.AUDIO_DIR / name
    if not path.exists():
        raise HTTPException(404)
    return FileResponse(path, media_type="audio/mpeg")


# ------------------------------------------------------------------ public quiz (no answers)
@app.get("/api/quiz")
def quiz(quiz_id: str | None = None):
    with store.lock():
        state = store.load()
        if quiz_id and (not school.QUIZ_ID.match(quiz_id) or quiz_id not in state["quizzes"]):
            raise HTTPException(404, "quiz not found")
        first_run = state.get("config") is None      # a normal read has nothing to save
        cfg = get_config(state, quiz_id=quiz_id)
        if first_run:
            store.save(state)
    title = state["quizzes"].get(quiz_id or school.DEFAULT_QUIZ, {}).get("title")
    return {"topic": cfg["answer_key"].get("topic"), "quiz_id": quiz_id or school.DEFAULT_QUIZ, "title": title,
            "questions": [{"id": q["id"], "text": q["text"]} for q in cfg["answer_key"]["questions"]],
            "ai_label": AI_LABEL}


# ------------------------------------------------------------------ instructor: configuration
@app.get("/api/instructor/config")
def get_cfg(x_instructor_pin: str | None = Header(None)):
    require_instructor(x_instructor_pin)
    with store.lock():
        state = store.load()
        first_run = state.get("config") is None      # a normal read has nothing to save
        cfg = get_config(state)
        if first_run:
            store.save(state)
    return cfg


async def read_quiz_files(skill_tree, answer_key, answer_key_b, use_default: bool):
    """Validated (tree, key, key_b, source) from uploaded JSON files, or the built-in default content."""
    try:
        if use_default:
            tree, key = load_default()
            key_b = load_default_b(tree)
            source = "default"
        else:
            if not (skill_tree and answer_key):
                raise ConfigError("upload both skill_tree and answer_key JSON files")
            raw_t, raw_k = await skill_tree.read(), await answer_key.read()
            raw_b = await answer_key_b.read() if answer_key_b is not None and answer_key_b.filename else None
            if max(len(raw_t), len(raw_k), len(raw_b or b"")) > 200_000:
                raise ConfigError("file too large")
            tree, key = json.loads(raw_t), json.loads(raw_k)
            validate_skill_tree(tree)
            validate_answer_key(key, tree)
            key_b = validate_answer_key(json.loads(raw_b), tree) if raw_b else None
            if key_b and {q["id"] for q in key_b["questions"]} & {q["id"] for q in key["questions"]}:
                raise ConfigError("quiz B question ids must differ from quiz A")
            source = "upload"
    except RecursionError:
        raise HTTPException(400, "invalid configuration: JSON nested too deeply")
    except (ConfigError, ValueError) as e:
        raise HTTPException(400, f"invalid configuration: {e}")
    return tree, key, key_b, source


@app.post("/api/instructor/config")
async def set_cfg(skill_tree: UploadFile | None = File(None), answer_key: UploadFile | None = File(None),
                  answer_key_b: UploadFile | None = File(None),
                  use_default: bool = Form(False), x_instructor_pin: str | None = Header(None)):
    require_instructor(x_instructor_pin)
    tree, key, key_b, source = await read_quiz_files(skill_tree, answer_key, answer_key_b, use_default)
    with store.lock():
        state = store.load()
        # quizzes that already have submissions keep the content their students answered
        used = {a.get("quiz_id") for a in state["assessments"].values()}
        for q in state["quizzes"].values():
            if q.get("config") is None and q["id"] in used:
                q["config"] = default_config(state)
        state["config"] = {"skill_tree": tree, "answer_key": key, "answer_key_b": key_b,
                           "loaded_at": time.time(), "source": source}
        store.save(state)
    return {"ok": True, "skills": len(tree["skills"]), "questions": len(key["questions"]),
            "quiz_b_questions": len(key_b["questions"]) if key_b else 0}


class NewMisconception(BaseModel):
    model_config = ConfigDict(extra="forbid")
    skill_id: str
    id: str
    description: str
    quiz_id: str | None = None


@app.post("/api/instructor/misconceptions")
def approve_misconception(body: NewMisconception, x_instructor_pin: str | None = Header(None)):
    """#7: instructor approves an AI-suggested (or own) misconception into the skill tree."""
    require_instructor(x_instructor_pin)
    with store.lock():
        state = store.load()
        cfg = get_config(state, quiz_id=body.quiz_id if body.quiz_id and school.QUIZ_ID.match(body.quiz_id) else None)
        try:
            add_misconception(cfg["skill_tree"], body.skill_id, body.id.strip().upper(), clean_text(body.description, 200))
        except ConfigError as e:
            raise HTTPException(400, str(e))
        audit(state.setdefault("config_log", {}), "instructor", "misconception_added",
              f"{body.skill_id} {body.id.strip().upper()}: {clean_text(body.description, 120)}")
        store.save(state)
    return {"ok": True, "skill_id": body.skill_id, "id": body.id.strip().upper()}


# ------------------------------------------------------------------ learner: find my class, then submit attempt 1
NOT_ON_ROSTER = "Your student ID isn't on any class list. Check it, or ask your teacher to add you."


def enrol(state: dict, uid: str, quiz_id: str = "") -> tuple[dict, str]:
    """(class, quiz id) for a student. Refuses IDs on no roster, and quizzes not set for the student's class."""
    classes = school.classes_for(state, uid)
    if not classes:
        raise HTTPException(400, NOT_ON_ROSTER)
    if quiz_id:
        for c in classes:
            if quiz_id in c.get("quiz_ids", []):
                return c, quiz_id
        raise HTTPException(400, "This quiz isn't set for your class. Pick one of your class's quizzes.")
    for c in classes:
        if c.get("quiz_ids"):
            return c, c["quiz_ids"][0]
    raise HTTPException(400, "Your class has no quiz yet. Ask your teacher to add one.")


class StartReq(BaseModel):
    model_config = ConfigDict(extra="forbid")
    learner_alias: str = Field(max_length=80)
    student_uid: str = Field(max_length=64)


@app.post("/api/learner/start")
def learner_start(request: Request, body: StartReq):
    """Step 1 for a student: name + student ID -> their class(es) and the quizzes set for them."""
    rate_limit(request)
    name = _ALIAS_BAD.sub("", clean_text(body.learner_alias, 40)).strip()
    uid = clean_text(body.student_uid, 64).strip().upper()
    if not name:
        raise HTTPException(400, "Enter your name (letters and numbers).")
    if not _UID.match(uid):
        raise HTTPException(400, "Enter your student ID: 1 to 20 letters, numbers, - or _.")
    with store.lock():
        state = store.load()
        first_run = state.get("config") is None      # a normal read has nothing to save
        classes = school.classes_for(state, uid)
        if not classes:
            raise HTTPException(400, NOT_ON_ROSTER)
        out = []
        for c in classes:
            quizzes = []
            for qid in c.get("quiz_ids", []):
                q = state["quizzes"].get(qid)
                if not q:
                    continue
                cfg = get_config(state, quiz_id=qid)
                quizzes.append({"id": qid, "title": q["title"], "topic": cfg["answer_key"].get("topic"),
                                "questions": len(cfg["answer_key"]["questions"])})
            out.append({"id": c["id"], "name": c["name"], "quizzes": quizzes})
        if first_run:
            store.save(state)
    return {"name": name, "student_uid": uid, "classes": out}


# ------------------------------------------------------------------ learner: submit attempt 1
@app.post("/api/assessments")
async def submit(request: Request, answers: str = Form("{}"), note: str = Form(""), learner_alias: str = Form(""),
                 student_uid: str = Form(""), quiz_id: str = Form(""), meta: str = Form("{}"),
                 image: UploadFile | None = File(None), audio: UploadFile | None = File(None)):
    rate_limit(request)
    name = _ALIAS_BAD.sub("", clean_text(learner_alias, 40)).strip()
    uid = clean_text(student_uid, 64).strip().upper()          # length is checked by _UID, never silently cut
    if not name:
        raise HTTPException(400, "Enter your name (letters and numbers).")
    if not _UID.match(uid):
        raise HTTPException(400, "Enter your student ID: 1 to 20 letters, numbers, - or _.")
    img, aud = await read_uploads(image, audio)
    ans, met = parse_json_obj(answers, "answers"), parse_json_obj(meta, "meta")
    check_answers(ans, met)
    # slow AI work runs in a worker thread so one submission never freezes the server for everyone else
    return await run_in_threadpool(_submit_work, name, uid, quiz_id, ans, met, img, aud, note)


def _submit_work(name, uid, quiz_id, ans, met, img, aud, note):
    with store.lock():
        state = store.load()
        cls, qid = enrol(state, uid, quiz_id)
        cfg = get_config(state, quiz_id=qid)
        store.save(state)
    result = pipeline.process_attempt(cfg, ans, img, aud, note[:2000], meta=met)
    aid = uuid.uuid4().hex
    a = {"id": aid, "created": time.time(), "learner_alias": name, "student_uid": uid,
         "class_id": cls["id"], "quiz_id": qid,
         "status": "awaiting_review", "attempt1": result, "gaps": [], "practice": [], "feedback": {}}
    audit(a, "system", "attempt1_processed", f"score {result['score']}/{result['out_of']}, {len(result['findings'])} findings, "
                                              f"model {result['diagnosis_model'].get('model')}"
                                              f"{' (escalated)' if result['diagnosis_model'].get('escalated') else ''}")
    with store.lock():
        state = store.load()
        state["assessments"][aid] = a
        store.save(state)
    return {"id": aid, "status": a["status"], "score": result["score"], "out_of": result["out_of"],
            "message": "Submitted. Your instructor will review the diagnosis before practice is released.",
            "notices": learner_notices(result["notices"])}


@app.get("/api/learner/assessments/{aid}")
def learner_get(aid: str):
    with store.lock():
        state = store.load()
        a = get_assessment(state, aid)
        return learner_view(a, get_config(state, a))


class PracticeAnswers(BaseModel):
    model_config = ConfigDict(extra="forbid")
    responses: dict[str, str | dict] = Field(default_factory=dict)

    @field_validator("responses")
    @classmethod
    def _bounded(cls, v):
        if len(v) > 60:
            raise ValueError("too many responses")
        for k, r in v.items():
            if len(k) > 40:
                raise ValueError("bad item id")
            if isinstance(r, dict) and not set(r) <= {"answer", "estimate", "spoken"}:
                raise ValueError("unknown response field")
            vals = r.values() if isinstance(r, dict) else [r]
            if any(not isinstance(x, (str, type(None))) or len(x or "") > 200 for x in vals):
                raise ValueError("response values must be short text")
        return v


NOTE_REPEAT = "Already counted. Try a question you haven't answered yet."
NOTE_SHOWN = "The answer was shown earlier, so this one doesn't count towards mastery."


def _record_practice(a: dict, res: list[dict]) -> None:
    """Anti-farming: each practice item can add correct evidence once, and never after its answer was shown.
    Wrong answers always count (they are real evidence and drive the stuck alert)."""
    hist = practice_history(a)
    seen = a.setdefault("item_evidence", {})          # item id -> "counted" | "shown"
    for r in res:
        if r["correct"] is None:   # unheard voice answer - not evidence either way
            r["counted"] = False
            continue
        state = seen.get(r["id"])
        if r["correct"] and state in ("counted", "shown"):
            r["counted"], r["note"] = False, NOTE_REPEAT if state == "counted" else NOTE_SHOWN
            continue
        if r["correct"]:
            seen[r["id"]] = "counted"
        elif state is None:
            seen[r["id"]] = "shown"                   # a wrong answer reveals the correct one
        hist.setdefault(r["skill_id"], []).append(bool(r["correct"]))
        r["counted"] = True
    a.setdefault("practice_results", []).append({"ts": time.time(), "results": res})


def mastery_view(a: dict) -> dict:
    """Mastery per skill, plus how many fresh (never answered) approved items are left.
    A skill that is not mastered and has no fresh items left is 'stuck': the teacher must add new items."""
    m = pipeline.mastery_summary(practice_history(a))
    seen = a.get("item_evidence", {})
    for sid, st in m.items():
        st["fresh_items"] = sum(1 for p in a.get("practice", [])
                                if p["status"] == "approved" and p["skill_id"] == sid and p["id"] not in seen)
        st["out_of_items"] = not st["mastered"] and st["fresh_items"] == 0
        st["stuck"] = st["stuck"] or st["out_of_items"]
    return m


def _plan_open_skills(a: dict) -> list[str]:
    """Skills the second attempt left open (still there, or a new gap)."""
    return [s["skill_id"] for s in (a.get("plan") or {}).get("skills", []) if s["status"] in ("persisting", "new_gap")]


def needs_practice(a: dict) -> list[str]:
    """Skills where the student needs the teacher right now: stuck (no fresh questions, or many tries without 3 in
    a row), or left open by the second attempt with no approved questions yet (e.g. a new gap).
    Unlike the stuck_alerted history, this clears once the teacher approves new questions."""
    if a["status"] not in ("released", "reassessed"):
        return []
    closed = {s["skill_id"] for s in (a.get("plan") or {}).get("skills", []) if s["status"] in ("resolved", "secure")}
    stuck = {sid for sid, m in mastery_view(a).items() if m["stuck"]} - closed   # fixed on the second attempt: done
    bare = {sid for sid in _plan_open_skills(a)
            if not any(p["status"] == "approved" and p["skill_id"] == sid for p in a.get("practice", []))}
    return sorted(stuck | bare)


def open_gap(a: dict, cfg: dict, sid: str) -> dict | None:
    """The gap to write practice for: a confirmed gap from the first attempt, or a skill the second attempt left
    open (built from the second attempt's own finding; the teacher asking for questions is the confirmation)."""
    gap = next((g for g in a.get("gaps", []) if g["skill_id"] == sid), None)
    if gap or sid not in _plan_open_skills(a) or not a.get("attempt2"):
        return gap
    found = [dict(f, status="confirmed") for f in a["attempt2"]["findings"] if f["skill_id"] == sid]
    if not found:      # wrong on quiz B but no finding on this skill: practise the skill itself
        found = [{"skill_id": sid, "question_id": "", "misconception_id": None, "misconception_desc": None,
                  "evidence": [], "status": "confirmed"}]
    built = pipeline.build_gaps(found, cfg["skill_tree"], reassess_key(cfg))
    return built[0] if built else None


def _stuck_alerts(a: dict, mastery: dict) -> None:
    for sid, m in mastery.items():
        if m["stuck"] and sid not in a.setdefault("stuck_alerted", []):
            a["stuck_alerted"].append(sid)
            why = "no fresh practice items left" if m.get("out_of_items") else f"{m['attempts']} attempts without 3 in a row"
            audit(a, "system", "stuck_alert", f"{sid}: {why}")


@app.post("/api/learner/assessments/{aid}/practice")
def learner_practice(aid: str, body: PracticeAnswers):
    with store.lock():
        state = store.load()
        a = get_assessment(state, aid)
        if a["status"] not in ("released", "reassessed"):
            raise HTTPException(409, "practice not released yet")
        res = pipeline.grade_practice(a["practice"], body.responses)
        _record_practice(a, res)
        mastery = mastery_view(a)
        _stuck_alerts(a, mastery)
        store.save(state)
    return {"results": res, "mastery": mastery}


@app.post("/api/learner/assessments/{aid}/practice/{pid}/voice")
@exclusive("voice")
async def practice_by_voice(request: Request, aid: str, pid: str, audio: UploadFile = File(...)):
    """#23: answer a practice item by voice (Whisper via Nexus, then a deterministic parser)."""
    with store.lock():
        a = get_assessment(store.load(), aid)
        if a["status"] not in ("released", "reassessed"):
            raise HTTPException(409, "practice not released yet")
        if a.get("voice_count", 0) >= MAX_VOICE:
            raise HTTPException(429, "voice answer limit reached - please type your answers")
    rate_limit(request)
    _, aud = await read_uploads(None, audio)
    if not aud:
        raise HTTPException(400, "audio required")
    return await run_in_threadpool(_voice_work, aid, pid, aud)


def _voice_work(aid, pid, aud):
    heard = pipeline.read_reflection(aud)
    with store.lock():
        state = store.load()
        a = get_assessment(state, aid)
        if a["status"] not in ("released", "reassessed"):
            raise HTTPException(409, "practice not released yet")
        if heard["error"]:
            return {"results": [], "transcript": "", "message": "We could not hear that - please type your answer."}
        a["voice_count"] = a.get("voice_count", 0) + 1
        res = pipeline.grade_practice(a["practice"], {pid: {"spoken": heard["text"]}})
        _record_practice(a, res)
        _stuck_alerts(a, mastery_view(a))
        store.save(state)
    return {"results": res, "transcript": heard["text"]}


class SkillReq(BaseModel):
    model_config = ConfigDict(extra="forbid")
    skill_id: str


@app.post("/api/learner/assessments/{aid}/simplify")
@exclusive("simplify")
def simplify(request: Request, aid: str, body: SkillReq):
    """#24: simpler explanation, max 2 per skill (token cap)."""
    rate_limit(request)
    with store.lock():
        state = store.load()
        a = get_assessment(state, aid)
        cfg = get_config(state, a)
        if a["status"] not in ("released", "reassessed"):
            raise HTTPException(409, "feedback not released yet")
        exp = next((e for e in a["feedback"].get("explanations", []) if e["skill_id"] == body.skill_id), None)
        gap = next((g for g in a["gaps"] if g["skill_id"] == body.skill_id), None)
        if not exp or not gap:
            raise HTTPException(404, "no explanation for this skill")
        if len(exp.get("simplified", [])) >= 2:
            raise HTTPException(429, "You have already asked twice - try the hints or ask your teacher.")
    try:
        text, flags = pipeline.simplify_explanation(exp, gap, cfg["skill_tree"], a["practice"])
    except (nexus.NexusError, pipeline.AIOutputError):
        raise HTTPException(503, "simpler explanation unavailable right now")
    with store.lock():
        state = store.load()
        a = get_assessment(state, aid)
        exp = next(e for e in a["feedback"]["explanations"] if e["skill_id"] == body.skill_id)
        if len(exp.get("simplified", [])) >= 2:          # re-checked at commit time
            raise HTTPException(429, "You have already asked twice - try the hints or ask your teacher.")
        exp.setdefault("simplified", []).append(text)
        audit(a, "learner", "asked_simpler", body.skill_id + ("; " + "; ".join(flags) if flags else ""))
        store.save(state)
    return {"text": text, "remaining": 2 - len(exp["simplified"])}


@app.post("/api/learner/assessments/{aid}/teachback")
@exclusive("teachback")
async def teach_back(request: Request, aid: str, skill_id: str = Form(...), audio: UploadFile = File(...)):
    """#20: learner explains the fix aloud."""
    rate_limit(request)
    _, aud = await read_uploads(None, audio)
    return await run_in_threadpool(_teachback_work, aid, skill_id, aud)


def _teachback_work(aid, skill_id, aud):
    with store.lock():
        state = store.load()
        a = get_assessment(state, aid)
        cfg = get_config(state, a)
        gap = next((g for g in a["gaps"] if g["skill_id"] == skill_id), None)
        if a["status"] not in ("released", "reassessed") or not gap or not aud:
            raise HTTPException(409, "teach-back is available for released learning gaps only")
        if a.get("teachback_count", {}).get(skill_id, 0) >= MAX_TEACHBACK_PER_SKILL:
            raise HTTPException(429, "teach-back limit reached for this skill - talk to your teacher")
    result = pipeline.teachback(aud, gap, cfg["skill_tree"])
    with store.lock():
        state = store.load()
        a = get_assessment(state, aid)
        a.setdefault("teachback", {})[skill_id] = result
        counts = a.setdefault("teachback_count", {})
        counts[skill_id] = counts.get(skill_id, 0) + 1
        audit(a, "learner", "teachback", f"{skill_id}: ok={result['ok']}")
        store.save(state)
    return result


@app.post("/api/learner/assessments/{aid}/feedback/{lang}")
@exclusive("feedback")
def translate_feedback(request: Request, aid: str, lang: str):
    """#21: feedback in Hindi on demand (Nexus LLM + Nexus TTS), cached per assessment."""
    if lang not in prompts.LANGS:
        raise HTTPException(404, "language not supported")
    rate_limit(request)
    with store.lock():
        state = store.load()
        a = get_assessment(state, aid)
        cfg = get_config(state, a)
        if a["status"] not in ("released", "reassessed"):
            raise HTTPException(409, "feedback not released yet")
        if lang in a.get("feedback_i18n", {}):
            return a["feedback_i18n"][lang]
    fb = pipeline.generate_feedback(a["gaps"], cfg["skill_tree"], aid, a["practice"], lang=lang)
    with store.lock():
        state = store.load()
        a = get_assessment(state, aid)
        if lang in a.get("feedback_i18n", {}):
            return a["feedback_i18n"][lang]
        a.setdefault("feedback_i18n", {})[lang] = fb
        audit(a, "learner", "feedback_translated", lang)
        store.save(state)
    return fb


@app.post("/api/learner/assessments/{aid}/reassess")
@exclusive("reassess")
async def reassess(request: Request, aid: str, answers: str = Form("{}"), note: str = Form(""), meta: str = Form("{}"),
                   image: UploadFile | None = File(None), audio: UploadFile | None = File(None)):
    rate_limit(request)
    img, aud = await read_uploads(image, audio)
    ans, met = parse_json_obj(answers, "answers"), parse_json_obj(meta, "meta")
    check_answers(ans, met)
    return await run_in_threadpool(_reassess_work, aid, ans, met, img, aud, note)


def _reassess_work(aid, ans, met, img, aud, note):
    with store.lock():
        state = store.load()
        a = get_assessment(state, aid)
        cfg = get_config(state, a)
        if a["status"] not in ("released", "reassessed"):
            raise HTTPException(409, "reassessment opens after practice is released")
        if a.get("reassess_count", 0) >= MAX_REASSESS:
            raise HTTPException(429, f"reassessment limit ({MAX_REASSESS}) reached - ask your teacher")
    # token optimisation (v2): rule-based diagnosis only, unless new working/reflection was supplied
    use_llm = prompts.version() == "v1" or bool(img or aud)
    second = pipeline.process_attempt(cfg, ans, img, aud, note[:2000], use_llm_diagnosis=use_llm,
                                      key=reassess_key(cfg), meta=met)                       # #16 quiz B
    plan = pipeline.update_plan(cfg["skill_tree"], a["attempt1"], second, a["gaps"],
                                mastery_view(a))
    notices: list[str] = []
    plan_audio = pipeline.synthesise(pipeline.plan_audio_script(plan), notices)
    with store.lock():
        state = store.load()
        a = get_assessment(state, aid)
        a.update({"attempt2": second, "plan": plan, "plan_audio": plan_audio,
                  "plan_audio_script": pipeline.plan_audio_script(plan), "status": "reassessed",
                  "reassess_count": a.get("reassess_count", 0) + 1})
        audit(a, "system", "attempt2_processed", f"{second.get('quiz_id')}: {plan['score_change']}")
        store.save(state)
        return learner_view(a, cfg) | {"notices": learner_notices(second["notices"] + notices)}


@app.post("/api/learner/assessments/{aid}/recheck")
def recheck(aid: str, body: PracticeAnswers):
    """#17: re-check resolved skills after RECHECK_DAYS days."""
    with store.lock():
        state = store.load()
        a = get_assessment(state, aid)
        cfg = get_config(state, a)
        rc = (a.get("plan") or {}).get("recheck")
        if not rc or rc.get("done"):
            raise HTTPException(409, "no re-check is due")
        if time.time() < rc["due"]:
            raise HTTPException(409, "the re-check opens later")
        result = pipeline.run_recheck(recheck_key(cfg), rc["skills"],
                                      {k: (v if isinstance(v, str) else v.get("answer", "")) for k, v in body.responses.items()})
        rc["done"] = True
        a["recheck_result"] = result["results"]
        audit(a, "system", "recheck_done", json.dumps(result["results"]))
        store.save(state)
    return {"results": result["results"]}


# ------------------------------------------------------------------ instructor: review
def _attention(a: dict) -> float:
    f = a["attempt1"]["findings"]
    pending = [x for x in f if x["status"] == "pending"]
    return round(sum(x.get("priority", 0) for x in pending) + 2 * len(a.get("stuck_alerted", [])) +
                 len(a["attempt1"]["injection_flags"]), 2)


@app.get("/api/instructor/assessments")
def list_assessments(class_id: str | None = None, quiz_id: str | None = None, x_instructor_pin: str | None = Header(None)):
    require_instructor(x_instructor_pin)
    state = store.load()
    rows = []
    for a in state["assessments"].values():
        if (class_id and a.get("class_id") != class_id) or (quiz_id and a.get("quiz_id") != quiz_id):
            continue
        rc = (a.get("plan") or {}).get("recheck")
        a2 = a.get("attempt2")
        rows.append({"id": a["id"], "learner_alias": a["learner_alias"], "student_uid": a.get("student_uid", ""),
                     "class_id": a.get("class_id"), "quiz_id": a.get("quiz_id"),
                     "class_name": state["classes"].get(a.get("class_id"), {}).get("name", ""),
                     "quiz_title": state["quizzes"].get(a.get("quiz_id"), {}).get("title", ""),
                     "status": a["status"], "created": a["created"],
                     "score": f"{a['attempt1']['score']}/{a['attempt1']['out_of']}",
                     "score2": f"{a2['score']}/{a2['out_of']}" if a2 else None,
                     "gaps": [g["skill_id"] for g in a.get("gaps", [])],
                     # the misconceptions suggested for this submission (not the rejected ones): lets the review show
                     # how many classmates made the same mistake without loading every submission
                     "mistakes": sorted({f["misconception_id"] for f in a["attempt1"]["findings"]
                                         if f.get("misconception_id") and f["status"] != "rejected"}),
                     "flags": len(a["attempt1"]["injection_flags"]), "attention": _attention(a),
                     "stuck": a.get("stuck_alerted", []),
                     "needs_practice": needs_practice(a),
                     "recheck_due": bool(rc and not rc.get("done") and time.time() >= rc["due"])})
    # #5: items that need attention first, then newest
    return sorted(rows, key=lambda r: (-r["attention"] if r["status"] == "awaiting_review" else 0, -r["created"]))


@app.get("/api/instructor/assessments/{aid}")
def instructor_get(aid: str, x_instructor_pin: str | None = Header(None)):
    require_instructor(x_instructor_pin)
    state = store.load()
    a = get_assessment(state, aid)
    view = dict(a)
    view["findings_by_priority"] = [f["id"] for f in sorted(a["attempt1"]["findings"], key=lambda f: -f.get("priority", 0))]
    view["mastery"] = mastery_view(a)
    view["needs_practice"] = needs_practice(a)
    view["audit_check"] = verify_audit(a.get("audit", []))
    view["skill_tree"] = get_config(state, a)["skill_tree"]
    view["class_name"] = state["classes"].get(a.get("class_id"), {}).get("name", "")
    view["quiz_title"] = state["quizzes"].get(a.get("quiz_id"), {}).get("title", "")
    return view


class FindingDecision(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: str
    action: str  # confirm | reject
    skill_id: str | None = None
    misconception_id: str | None = None


class FindingDecisions(BaseModel):
    model_config = ConfigDict(extra="forbid")
    decisions: list[FindingDecision]


@app.post("/api/instructor/assessments/{aid}/findings")
@exclusive("review")
def review_findings(request: Request, aid: str, body: FindingDecisions, x_instructor_pin: str | None = Header(None)):
    require_instructor(x_instructor_pin)
    rate_limit(request)
    with store.lock():
        state = store.load()
        a = get_assessment(state, aid)
        cfg = get_config(state, a)
        if a["status"] != "awaiting_review":
            raise HTTPException(409, f"findings already reviewed (status {a['status']})")
        skills = skill_map(cfg["skill_tree"])
        fmap = {f["id"]: f for f in a["attempt1"]["findings"]}
        for d in body.decisions:
            f = fmap.get(d.id)
            if not f or d.action not in ("confirm", "reject"):
                raise HTTPException(400, f"bad decision {d.id}/{d.action}")
            if d.skill_id:
                if d.skill_id not in skills:
                    raise HTTPException(400, f"unknown skill {d.skill_id}")
                f["skill_id"] = d.skill_id
            if d.misconception_id is not None:
                cat = {m["id"]: m["description"] for m in skills[f["skill_id"]]["misconceptions"]}
                if d.misconception_id and d.misconception_id not in cat:
                    raise HTTPException(400, f"{d.misconception_id} is not a misconception of {f['skill_id']}")
                f["misconception_id"] = d.misconception_id or None
                f["misconception_desc"] = cat.get(d.misconception_id)
            f["status"] = "confirmed" if d.action == "confirm" else "rejected"
            audit(a, "instructor", f"finding_{f['status']}", f"{f['id']} {f['question_id']} {f['skill_id']} {f['misconception_id']}")
        if any(f["status"] == "pending" for f in fmap.values()):
            store.save(state)
            return {"status": a["status"], "message": "decisions saved; some findings still pending"}
        a["gaps"] = pipeline.build_gaps(a["attempt1"]["findings"], cfg["skill_tree"], cfg["answer_key"])
        store.save(state)
    if not a["gaps"]:
        with store.lock():
            state = store.load()
            a = get_assessment(state, aid)
            if a["status"] != "awaiting_review":
                raise HTTPException(409, "already reviewed")
            a["status"] = "practice_review"
            store.save(state)
        return {"status": "practice_review", "message": "no confirmed gaps - nothing to practise"}
    items, notices = pipeline.generate_practice(a["gaps"], cfg["skill_tree"])
    with store.lock():
        state = store.load()
        a = get_assessment(state, aid)
        if a["status"] != "awaiting_review":
            raise HTTPException(409, "already reviewed")
        a["gaps"] = pipeline.build_gaps(a["attempt1"]["findings"], cfg["skill_tree"], cfg["answer_key"])
        a["practice"], a["practice_notices"], a["status"] = items, notices, "practice_review"
        audit(a, "system", "practice_generated", f"{len(items)} items, {sum(i['verified'] for i in items)} verified")
        store.save(state)
        return a


class ItemDecision(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: str
    action: str  # approve | reject | restore


class ItemDecisions(BaseModel):
    model_config = ConfigDict(extra="forbid")
    decisions: list[ItemDecision]


@app.post("/api/instructor/assessments/{aid}/practice")
@exclusive("review")
def review_practice(aid: str, body: ItemDecisions, x_instructor_pin: str | None = Header(None)):
    require_instructor(x_instructor_pin)
    with store.lock():
        state = store.load()
        a = get_assessment(state, aid)
        if a["status"] not in ("practice_review", "released", "reassessed"):
            raise HTTPException(409, "practice is not awaiting review")
        imap = {p["id"]: p for p in a["practice"]}
        for d in body.decisions:
            p = imap.get(d.id)
            if not p or d.action not in ("approve", "reject", "restore"):
                raise HTTPException(400, f"bad decision {d.id}/{d.action}")
            if d.action in ("approve", "restore") and not p["verified"]:
                raise HTTPException(400, f"{p['id']} failed answer verification and cannot be approved")
            if d.action == "restore":            # undo a Remove: back to waiting for the teacher's Send
                if p["status"] != "rejected":
                    raise HTTPException(409, "only a removed question can be put back")
                p["status"] = "pending"
                audit(a, "instructor", "practice_restored", f"{p['id']} {p['skill_id']}: {p['text'][:80]}")
                continue
            p["status"] = "approved" if d.action == "approve" else "rejected"
            audit(a, "instructor", f"practice_{p['status']}", f"{p['id']} {p['skill_id']}: {p['text'][:80]}")
        store.save(state)
        return a


class Regenerate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    skill_id: str


@app.post("/api/instructor/assessments/{aid}/practice/regenerate")
@exclusive("review")
def regenerate(request: Request, aid: str, body: Regenerate, x_instructor_pin: str | None = Header(None)):
    require_instructor(x_instructor_pin)
    rate_limit(request)
    with store.lock():
        state = store.load()
        a = get_assessment(state, aid)
        cfg = get_config(state, a)
        gap = open_gap(a, cfg, body.skill_id)
        if a["status"] not in ("practice_review", "released", "reassessed") or not gap:
            raise HTTPException(409, "cannot regenerate for this skill now")
    items, notices = pipeline.generate_practice([gap], cfg["skill_tree"])
    with store.lock():
        state = store.load()
        a = get_assessment(state, aid)
        if a["status"] not in ("practice_review", "released", "reassessed"):
            raise HTTPException(409, "cannot regenerate for this skill now")
        a["practice"] = [p for p in a["practice"] if not (p["skill_id"] == body.skill_id and p["status"] == "pending")] + items
        a["practice_notices"] = notices
        audit(a, "instructor", "practice_regenerated", body.skill_id)
        store.save(state)
        return a


@app.post("/api/instructor/assessments/{aid}/release")
@exclusive("review")
def release(request: Request, aid: str, x_instructor_pin: str | None = Header(None)):
    require_instructor(x_instructor_pin)
    rate_limit(request)
    with store.lock():
        state = store.load()
        a = get_assessment(state, aid)
        cfg = get_config(state, a)
        if a["status"] != "practice_review":
            raise HTTPException(409, "nothing to release")
        if any(p["status"] == "pending" for p in a["practice"]):
            raise HTTPException(409, "approve or reject every practice item first")
        if a["gaps"] and not any(p["status"] == "approved" for p in a["practice"]):
            raise HTTPException(409, "approve at least one verified practice item")
    fb = pipeline.generate_feedback(a["gaps"], cfg["skill_tree"], aid, a["practice"]) if a["gaps"] else \
        {"lang": "en", "explanations": [], "audio_script": "", "audio_file": None, "notices": []}
    with store.lock():
        state = store.load()
        a = get_assessment(state, aid)
        if a["status"] != "practice_review":
            raise HTTPException(409, "nothing to release")
        a["feedback"], a["status"] = fb, "released"
        audit(a, "instructor", "released_to_learner", f"{sum(p['status'] == 'approved' for p in a['practice'])} items")
        store.save(state)
        return a


# ------------------------------------------------------------------ instructor analytics
@app.get("/api/instructor/disagreements")
def disagreements(x_instructor_pin: str | None = Header(None)):
    """#6: where the instructor overrode the AI - used to improve prompts."""
    require_instructor(x_instructor_pin)
    state = store.load()
    rows, totals = [], {"reviewed_ai_findings": 0, "agreed": 0, "edited": 0, "rejected": 0}
    for a in state["assessments"].values():
        for f in a["attempt1"]["findings"]:
            if f["status"] == "pending" or f.get("ai_skill_id") is None:      # only findings the model produced
                continue
            totals["reviewed_ai_findings"] += 1
            if f["status"] == "rejected":
                kind = "rejected"
            elif f["skill_id"] != f.get("ai_skill_id") or f["misconception_id"] != f.get("ai_misconception_id"):
                kind = "edited"
            else:
                kind = "agreed"
            totals[kind] += 1
            if kind != "agreed":
                rows.append({"assessment": a["id"][:8], "question": f["question_id"], "kind": kind,
                             "ai": f"{f.get('ai_skill_id')} / {f.get('ai_misconception_id')}",
                             "instructor": f"{f['skill_id']} / {f['misconception_id']}"})
    n = totals["reviewed_ai_findings"]
    totals["agreement_pct"] = round(100 * totals["agreed"] / n, 1) if n else None
    return {"totals": totals, "rows": rows}


@app.get("/api/instructor/heatmap")
def heatmap(class_id: str | None = None, x_instructor_pin: str | None = Header(None)):
    """#27: learners x skills grid from each learner's latest attempt, plus small-group suggestions."""
    require_instructor(x_instructor_pin)
    state = store.load()
    cls = state["classes"].get(class_id) if class_id else None
    cfg = get_config(state, quiz_id=(cls or {}).get("quiz_ids", [None])[0] if cls and cls.get("quiz_ids") else None)
    skills = [s["id"] for s in cfg["skill_tree"]["skills"]]
    names = {s["id"]: s["name"] for s in cfg["skill_tree"]["skills"]}
    # one row per STUDENT (not per submission): a student's newest submission replaces their older ones, so a
    # student who took two quizzes, or retook one, is counted once in the grid and in the small groups
    by_student: dict[str, dict] = {}
    for a in sorted(state["assessments"].values(), key=lambda x: x["created"]):
        if cls and a.get("class_id") != cls["id"]:
            continue
        who = a.get("student_uid") or ("name:" + a["learner_alias"].casefold())
        latest = a.get("attempt2") or a["attempt1"]
        st = pipeline._skill_state(latest["graded"])
        by_student.pop(who, None)                        # re-insert so the order follows each student's newest work
        by_student[who] = {"learner": a["learner_alias"], "id": a["id"][:8], "student_uid": a.get("student_uid") or "",
                           "cells": {s: st.get(s, "-") for s in skills}}
    grid = list(by_student.values())
    groups = []
    for s in skills:
        members = [r["learner"] for r in grid if r["cells"][s] == "gap"]
        if len(members) >= 2:
            groups.append({"skill_id": s, "skill": names[s], "learners": members})
    groups.sort(key=lambda g: -len(g["learners"]))
    return {"skills": skills, "names": names, "grid": grid, "groups": groups}


# ------------------------------------------------------------------ instructor: classes, rosters, quizzes
class ClassReq(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str | None = Field(default=None, max_length=80)
    roster: str | None = Field(default=None, max_length=20_000)   # pasted IDs or CSV text


def _get_class(state: dict, cid: str) -> dict:
    if not school.CLASS_ID.match(cid or "") or cid not in state["classes"]:
        raise HTTPException(404, "class not found")
    return state["classes"][cid]


def _name_taken(state: dict, name: str, except_cid: str | None = None) -> bool:
    """Two classes with the same name look identical in every list, so names must be unique (case ignored)."""
    key = " ".join(name.split()).casefold()
    return any(" ".join(c["name"].split()).casefold() == key for cid, c in state["classes"].items() if cid != except_cid)


def _roster(text: str | None) -> tuple[list[str], list[str]]:
    try:
        return school.parse_roster(text or "")
    except ValueError as e:
        raise HTTPException(400, str(e))


@app.get("/api/instructor/classes")
def list_classes(x_instructor_pin: str | None = Header(None)):
    require_instructor(x_instructor_pin)
    state = store.load()
    rows = [school.class_summary(state, c) for c in state["classes"].values()]
    for r in rows:   # students stuck in practice also need the teacher (new questions to approve)
        r["needs_practice"] = sum(1 for a in state["assessments"].values()
                                  if a.get("class_id") == r["id"] and needs_practice(a))
    return sorted(rows, key=lambda r: (-(r["waiting"] + r["needs_practice"]), r["created"]))


@app.post("/api/instructor/classes")
def create_class(body: ClassReq, x_instructor_pin: str | None = Header(None)):
    require_instructor(x_instructor_pin)
    name = school.clean_name(body.name or "")
    if not name:
        raise HTTPException(400, "Give the class a name, for example 8B Fractions.")
    ids, rejected = _roster(body.roster)
    with store.lock():
        state = store.load()
        if _name_taken(state, name):
            raise HTTPException(409, f"A class called {name} already exists. Choose a different name, or edit that class.")
        cid = school.new_id("C")
        state["classes"][cid] = {"id": cid, "name": name, "roster": ids, "quiz_ids": [school.DEFAULT_QUIZ], "created": time.time()}
        audit(state.setdefault("config_log", {}), "instructor", "class_created", f"{cid} {name}: {len(ids)} students")
        store.save(state)
    return {"id": cid, "name": name, "roster_size": len(ids), "rejected": rejected}


@app.put("/api/instructor/classes/{cid}")
def update_class(cid: str, body: ClassReq, x_instructor_pin: str | None = Header(None)):
    require_instructor(x_instructor_pin)
    with store.lock():
        state = store.load()
        c = _get_class(state, cid)
        rejected: list[str] = []
        if body.name is not None:
            name = school.clean_name(body.name)
            if not name:
                raise HTTPException(400, "Give the class a name, for example 8B Fractions.")
            if _name_taken(state, name, except_cid=cid):
                raise HTTPException(409, f"Another class is already called {name}. Choose a different name.")
            c["name"] = name
        if body.roster is not None:
            c["roster"], rejected = _roster(body.roster)
        audit(state.setdefault("config_log", {}), "instructor", "class_updated", f"{cid}: {len(c['roster'])} students")
        store.save(state)
    return {"id": cid, "name": c["name"], "roster_size": len(c["roster"]), "rejected": rejected}


@app.get("/api/instructor/classes/{cid}")
def class_detail(cid: str, x_instructor_pin: str | None = Header(None)):
    require_instructor(x_instructor_pin)
    state = store.load()
    c = _get_class(state, cid)
    quizzes = []
    for qid in c.get("quiz_ids", []):
        q = state["quizzes"].get(qid)
        if q:
            cfg = get_config(state, quiz_id=qid)
            quizzes.append({"id": qid, "title": q["title"], "topic": cfg["answer_key"].get("topic"),
                            "questions": len(cfg["answer_key"]["questions"]), **school.quiz_stats(state, cid, qid)})
    return {**school.class_summary(state, c), "roster": c.get("roster", []), "quizzes": quizzes}


@app.post("/api/instructor/classes/{cid}/quizzes")
async def add_quiz(cid: str, title: str = Form(""), use_default: bool = Form(False),
                   skill_tree: UploadFile | None = File(None), answer_key: UploadFile | None = File(None),
                   answer_key_b: UploadFile | None = File(None), x_instructor_pin: str | None = Header(None)):
    require_instructor(x_instructor_pin)
    title = school.clean_name(title)
    if not title:
        raise HTTPException(400, "Give the quiz a title, for example Fractions test 2.")
    tree, key, key_b, source = await read_quiz_files(skill_tree, answer_key, answer_key_b, use_default)
    with store.lock():
        state = store.load()
        c = _get_class(state, cid)
        qid = school.new_id("QZ")
        state["quizzes"][qid] = {"id": qid, "title": title, "created": time.time(),
                                 "config": {"skill_tree": tree, "answer_key": key, "answer_key_b": key_b,
                                            "loaded_at": time.time(), "source": source}}
        c.setdefault("quiz_ids", []).append(qid)
        audit(state.setdefault("config_log", {}), "instructor", "quiz_added", f"{qid} {title} -> {cid}")
        store.save(state)
    return {"id": qid, "title": title, "questions": len(key["questions"])}


@app.get("/api/instructor/usage")
def usage(x_instructor_pin: str | None = Header(None)):
    require_instructor(x_instructor_pin)
    return nexus.usage_summary()


@app.exception_handler(Exception)
async def unhandled(request: Request, exc: Exception):
    pipeline.log.exception("unhandled error")
    return JSONResponse({"detail": "internal error - please try again"}, status_code=500)
>>>>>>> b8111aca38283017a86d5229cc53567fb3689b54
