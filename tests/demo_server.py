<<<<<<< HEAD
"""DEV/TEST ONLY: run SkillRoute against a stand-in Nexus server for UI testing without an API key.

  python tests/demo_server.py      -> app on http://127.0.0.1:8765, fake Nexus on 127.0.0.1:8799

The fake Nexus returns canned, rule-derived responses over real HTTP so the app's Nexus client,
validation and UI can be exercised end to end. It is NOT an AI model and must never be deployed.
"""
from __future__ import annotations

import io
import json
import math
import os
import re
import struct
import sys
import threading
import wave
from pathlib import Path

import uvicorn
from fastapi import FastAPI, Request, UploadFile
from fastapi.responses import JSONResponse, Response

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

fake = FastAPI()

ITEMS = {
    "S2": [("std", "Fill in: 3/4 = ?/12", "12 * 3/4", "9"), ("mistake", "Kiran wrote 2/3 = 2/9. Find ?: 2/3 = ?/9", "9 * 2/3", "6"),
           ("compare", "Riya says 1/5 = 4/20, Aman says 1/5 = 1/20. Fill in 1/5 = ?/20", "20 * 1/5", "4")],
    "S3": [("std", "Write 10/15 in lowest terms (10/15).", "10/15", "2/3"), ("mistake", "Sam wrote 8/12 = 7/11. Simplify 8/12.", "8/12", "2/3"),
           ("compare", "Riya: 6/8 = 3/4. Aman: 6/8 = 5/7. Simplify 6/8.", "6/8", "3/4")],
    "S5": [("std", "Work out 1/5 + 2/5", "1/5 + 2/5", "3/5"), ("mistake", "Ali wrote 2/9 + 4/9 = 6/18. Work out 2/9 + 4/9", "2/9 + 4/9", "2/3"),
           ("compare", "Riya: 3/8 + 1/8 = 4/16. Aman: 1/2. Work out 3/8 + 1/8", "3/8 + 1/8", "1/2")],
    "S6": [("std", "Asha eats 1/4 of a roti and Ravi eats 1/3. How much is that? (1/4 + 1/3)", "1/4 + 1/3", "7/12"),
           ("mistake", "Ravi wrote 2/5 + 1/2 = 3/7. Work out 2/5 + 1/2 correctly.", "2/5 + 1/2", "9/10"),
           ("compare", "Riya says 1/3 + 1/6 = 2/9. Aman says 1/2. Who is right? Work out 1/3 + 1/6", "1/3 + 1/6", "1/2")],
    "S7": [("std", "Work out 5/6 - 1/3", "5/6 - 1/3", "1/2"), ("mistake", "Neha wrote 3/4 - 1/2 = 2/2. Work out 3/4 - 1/2", "3/4 - 1/2", "1/4"),
           ("compare", "Riya: 2/3 - 1/4 = 1/1. Aman: 5/12. Work out 2/3 - 1/4", "2/3 - 1/4", "5/12")],
    "S8": [("std", "Work out 1 1/4 + 1/2", "1 1/4 + 1/2", "7/4"), ("mistake", "Om wrote 2 1/3 + 1/3 = 2/3. Work out 2 1/3 + 1/3", "2 1/3 + 1/3", "8/3"),
           ("compare", "Riya: 1 1/2 + 1/4 = 3/4. Aman: 7/4. Work out 1 1/2 + 1/4", "1 1/2 + 1/4", "7/4")],
    "S9": [("std", "Work out 3/4 x 2/3", "3/4 * 2/3", "1/2"), ("mistake", "Ali wrote 2/5 x 1/2 = 2/2. Work out 2/5 x 1/2", "2/5 * 1/2", "1/5"),
           ("compare", "Riya: 1/3 x 3/4 = 1/4. Aman: 3/4. Work out 1/3 x 3/4", "1/3 * 3/4", "1/4")],
    "S10": [("std", "Work out 1/2 / 1/4", "1/2 / 1/4", "2"), ("mistake", "Meena wrote 2/3 / 1/3 = 2/9. Work out 2/3 / 1/3", "2/3 / 1/3", "2"),
            ("compare", "Riya: 3/5 / 1/10 = 3/50. Aman: 6. Work out 3/5 / 1/10", "3/5 / 1/10", "6")],
    "S11": [("std", "Which is larger: 2/3 or 3/5? max(2/3, 3/5)", "max(2/3, 3/5)", "2/3"),
            ("mistake", "Tara said 3/8 is larger than 1/2 because 8 is bigger. Which is larger: 3/8 or 1/2?", "max(3/8, 1/2)", "1/2"),
            ("compare", "Riya: 5/6 is larger. Aman: 7/9 is larger. Which is larger: 5/6 or 7/9?", "max(5/6, 7/9)", "5/6")],
    "S12": [("std", "Find 2/3 of 12 ladoos (2/3 x 12)", "2/3 * 12", "8"), ("mistake", "Dev said 3/4 of 8 is 2. Find 3/4 of 8", "3/4 * 8", "6"),
            ("compare", "Riya: 2/5 of 10 is 25. Aman: 4. Find 2/5 of 10", "2/5 * 10", "4")],
}
HINTS = ["Look at the denominators first.", "Make the pieces the same size.", "Write both fractions with the same denominator."]


def reply(obj):
    return JSONResponse({"choices": [{"message": {"content": json.dumps(obj, ensure_ascii=False)}}],
                         "usage": {"prompt_tokens": 321, "completion_tokens": 123}})


@fake.post("/v1/chat/completions")
async def chat(req: Request):
    body = await req.json()
    system = body["messages"][0]["content"]
    user = body["messages"][1]["content"]
    text = user if isinstance(user, str) else " ".join(p.get("text", "") for p in user if isinstance(p, dict))
    if "Transcribe" in system or "transcribe" in system:
        return reply({"quality": "good", "lines": ["1/2 + 1/3 = 2/5", "3/4 ÷ 1/2 = 3/8", "so I add tops and bottoms"], "injection": False})
    if system.startswith("Diagnose"):
        m = re.search(r"INCORRECT=(\[.*?\])\n", text)
        rows = json.loads(m.group(1)) if m else []
        f = [{"q": r["q"], "s": r["s"], "m": r["rule"], "d": "Learning gap in this step.",
              "e": [{"src": "answer", "quote": r["ans"]}] + ([{"src": "working", "quote": "1/2 + 1/3 = 2/5"}] if r["q"] == "Q1" else []),
              "c": 0.85 if r["rule"] else 0.3,
              **({} if r["rule"] else {"nm": {"id": "M_GUESSED_DENOMINATOR", "d": "Picks a denominator without a rule"}})} for r in rows]
        return reply({"f": f, "u": [], "inj": False})
    if system.startswith("Write fraction practice"):
        gaps = json.loads(re.search(r"GAPS=(\[.*?\])", text).group(1))
        items = [{"s": g["s"], "k": k, "t": t, "x": x, "a": a, "h": HINTS} for g in gaps for (k, t, x, a) in ITEMS.get(g["s"], [])]
        return reply({"items": items})
    if system.startswith("Explain fraction"):
        gaps = json.loads(re.search(r"GAPS=(\[.*?\])", text).group(1))
        hindi = "Hindi" in system
        x = [{"s": g["s"], "t": ("हर को पहले समान करें, फिर अंश जोड़ें।" if hindi else
                                f"Many learners think {g['gap'].lower()}, but the pieces must be the same size first. Example: 1/4 + 1/4 = 1/2.")}
             for g in gaps]
        return reply({"x": x, "a": "अच्छा प्रयास! अभ्यास जारी रखो।" if hindi else "Good effort! Make the pieces the same size before adding. Try the practice questions now."})
    if system.startswith("Re-explain"):
        return reply({"t": "Think of a roti cut into equal pieces. You can only add pieces that are the same size."})
    if system.startswith("A Class 8 learner explained"):
        return reply({"ok": True, "missing": "", "praise": "You made the denominators the same"})
    return reply({})


@fake.post("/v1/audio/transcriptions")
async def stt(file: UploadFile):
    await file.read()
    return JSONResponse({"text": "I added the tops and the bottoms. I do not understand why the bottoms must match."})


def tone_wav(seconds=1.2, rate=16000):
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(rate)
        w.writeframes(b"".join(struct.pack("<h", int(3000 * math.sin(2 * math.pi * 440 * i / rate))) for i in range(int(seconds * rate))))
    return buf.getvalue()


@fake.post("/v1/audio/speech")
async def tts(req: Request):
    body = await req.json()
    assert body.get("model") and body.get("input")
    return Response(tone_wav(), media_type="audio/wav")


def run_fake():
    uvicorn.run(fake, host="127.0.0.1", port=8799, log_level="warning")


if __name__ == "__main__":
    os.environ.setdefault("NEXUS_BASE_URL", "http://127.0.0.1:8799/v1")
    os.environ.setdefault("NEXUS_API_KEY", "fake-key-for-local-testing")
    os.environ.setdefault("INSTRUCTOR_PIN", "demo123")
    os.environ.setdefault("RECHECK_DAYS", "0")
    os.environ["SKILLROUTE_NO_ENV_FILE"] = "1"  # the demo never reads your real secrets file
    os.environ["SKILLROUTE_DEV_MODE"] = "1"   # allows the weak demo PIN and fake key; never set this in production
    os.environ["SKILLROUTE_RUNTIME"] = str(ROOT / "data" / "runtime_demo")
    threading.Thread(target=run_fake, daemon=True).start()
    from app.main import app  # noqa: E402
    uvicorn.run(app, host="127.0.0.1", port=int(os.getenv("PORT", "8765")), log_level="warning")
=======
"""DEV/TEST ONLY: run SkillRoute against a stand-in Nexus server for UI testing without an API key.

  python tests/demo_server.py      -> app on http://127.0.0.1:8765, fake Nexus on 127.0.0.1:8799

The fake Nexus returns canned, rule-derived responses over real HTTP so the app's Nexus client,
validation and UI can be exercised end to end. It is NOT an AI model and must never be deployed.
"""
from __future__ import annotations

import io
import json
import math
import os
import re
import struct
import sys
import threading
import wave
from pathlib import Path

import uvicorn
from fastapi import FastAPI, Request, UploadFile
from fastapi.responses import JSONResponse, Response

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

fake = FastAPI()

ITEMS = {
    "S2": [("std", "Fill in: 3/4 = ?/12", "12 * 3/4", "9"), ("mistake", "Kiran wrote 2/3 = 2/9. Find ?: 2/3 = ?/9", "9 * 2/3", "6"),
           ("compare", "Riya says 1/5 = 4/20, Aman says 1/5 = 1/20. Fill in 1/5 = ?/20", "20 * 1/5", "4")],
    "S3": [("std", "Write 10/15 in lowest terms (10/15).", "10/15", "2/3"), ("mistake", "Sam wrote 8/12 = 7/11. Simplify 8/12.", "8/12", "2/3"),
           ("compare", "Riya: 6/8 = 3/4. Aman: 6/8 = 5/7. Simplify 6/8.", "6/8", "3/4")],
    "S5": [("std", "Work out 1/5 + 2/5", "1/5 + 2/5", "3/5"), ("mistake", "Ali wrote 2/9 + 4/9 = 6/18. Work out 2/9 + 4/9", "2/9 + 4/9", "2/3"),
           ("compare", "Riya: 3/8 + 1/8 = 4/16. Aman: 1/2. Work out 3/8 + 1/8", "3/8 + 1/8", "1/2")],
    "S6": [("std", "Asha eats 1/4 of a roti and Ravi eats 1/3. How much is that? (1/4 + 1/3)", "1/4 + 1/3", "7/12"),
           ("mistake", "Ravi wrote 2/5 + 1/2 = 3/7. Work out 2/5 + 1/2 correctly.", "2/5 + 1/2", "9/10"),
           ("compare", "Riya says 1/3 + 1/6 = 2/9. Aman says 1/2. Who is right? Work out 1/3 + 1/6", "1/3 + 1/6", "1/2")],
    "S7": [("std", "Work out 5/6 - 1/3", "5/6 - 1/3", "1/2"), ("mistake", "Neha wrote 3/4 - 1/2 = 2/2. Work out 3/4 - 1/2", "3/4 - 1/2", "1/4"),
           ("compare", "Riya: 2/3 - 1/4 = 1/1. Aman: 5/12. Work out 2/3 - 1/4", "2/3 - 1/4", "5/12")],
    "S8": [("std", "Work out 1 1/4 + 1/2", "1 1/4 + 1/2", "7/4"), ("mistake", "Om wrote 2 1/3 + 1/3 = 2/3. Work out 2 1/3 + 1/3", "2 1/3 + 1/3", "8/3"),
           ("compare", "Riya: 1 1/2 + 1/4 = 3/4. Aman: 7/4. Work out 1 1/2 + 1/4", "1 1/2 + 1/4", "7/4")],
    "S9": [("std", "Work out 3/4 x 2/3", "3/4 * 2/3", "1/2"), ("mistake", "Ali wrote 2/5 x 1/2 = 2/2. Work out 2/5 x 1/2", "2/5 * 1/2", "1/5"),
           ("compare", "Riya: 1/3 x 3/4 = 1/4. Aman: 3/4. Work out 1/3 x 3/4", "1/3 * 3/4", "1/4")],
    "S10": [("std", "Work out 1/2 / 1/4", "1/2 / 1/4", "2"), ("mistake", "Meena wrote 2/3 / 1/3 = 2/9. Work out 2/3 / 1/3", "2/3 / 1/3", "2"),
            ("compare", "Riya: 3/5 / 1/10 = 3/50. Aman: 6. Work out 3/5 / 1/10", "3/5 / 1/10", "6")],
    "S11": [("std", "Which is larger: 2/3 or 3/5? max(2/3, 3/5)", "max(2/3, 3/5)", "2/3"),
            ("mistake", "Tara said 3/8 is larger than 1/2 because 8 is bigger. Which is larger: 3/8 or 1/2?", "max(3/8, 1/2)", "1/2"),
            ("compare", "Riya: 5/6 is larger. Aman: 7/9 is larger. Which is larger: 5/6 or 7/9?", "max(5/6, 7/9)", "5/6")],
    "S12": [("std", "Find 2/3 of 12 ladoos (2/3 x 12)", "2/3 * 12", "8"), ("mistake", "Dev said 3/4 of 8 is 2. Find 3/4 of 8", "3/4 * 8", "6"),
            ("compare", "Riya: 2/5 of 10 is 25. Aman: 4. Find 2/5 of 10", "2/5 * 10", "4")],
}
HINTS = ["Look at the denominators first.", "Make the pieces the same size.", "Write both fractions with the same denominator."]


def reply(obj):
    return JSONResponse({"choices": [{"message": {"content": json.dumps(obj, ensure_ascii=False)}}],
                         "usage": {"prompt_tokens": 321, "completion_tokens": 123}})


@fake.post("/v1/chat/completions")
async def chat(req: Request):
    body = await req.json()
    system = body["messages"][0]["content"]
    user = body["messages"][1]["content"]
    text = user if isinstance(user, str) else " ".join(p.get("text", "") for p in user if isinstance(p, dict))
    if "Transcribe" in system or "transcribe" in system:
        return reply({"quality": "good", "lines": ["1/2 + 1/3 = 2/5", "3/4 ÷ 1/2 = 3/8", "so I add tops and bottoms"], "injection": False})
    if "INCORRECT=" in text:      # the diagnosis request (matched on its data, so prompt rewording can't break it)
        m = re.search(r"INCORRECT=(\[.*?\])\n", text)
        rows = json.loads(m.group(1)) if m else []
        f = [{"q": r["q"], "s": r["s"], "m": r["rule"], "d": "Learning gap in this step.",
              "e": [{"src": "answer", "quote": r["ans"]}] + ([{"src": "working", "quote": "1/2 + 1/3 = 2/5"}] if r["q"] == "Q1" else []),
              "c": 0.85 if r["rule"] else 0.3,
              **({} if r["rule"] else {"nm": {"id": "M_GUESSED_DENOMINATOR", "d": "Picks a denominator without a rule"}})} for r in rows]
        return reply({"f": f, "u": [], "inj": False})
    if system.startswith("Write fraction practice"):
        gaps = json.loads(re.search(r"GAPS=(\[.*?\])", text).group(1))
        items = [{"s": g["s"], "k": k, "t": t, "x": x, "a": a, "h": HINTS} for g in gaps for (k, t, x, a) in ITEMS.get(g["s"], [])]
        return reply({"items": items})
    if system.startswith("Explain fraction"):
        gaps = json.loads(re.search(r"GAPS=(\[.*?\])", text).group(1))
        hindi = "Hindi" in system
        x = [{"s": g["s"], "t": ("हर को पहले समान करें, फिर अंश जोड़ें।" if hindi else
                                f"Many learners think {g['gap'].lower()}, but the pieces must be the same size first. Example: 1/4 + 1/4 = 1/2.")}
             for g in gaps]
        return reply({"x": x, "a": "अच्छा प्रयास! अभ्यास जारी रखो।" if hindi else "Good effort! Make the pieces the same size before adding. Try the practice questions now."})
    if system.startswith("Re-explain"):
        return reply({"t": "Think of a roti cut into equal pieces. You can only add pieces that are the same size."})
    if system.startswith("A Class 8 learner explained"):
        return reply({"ok": True, "missing": "", "praise": "You made the denominators the same"})
    return reply({})


@fake.post("/v1/audio/transcriptions")
async def stt(file: UploadFile):
    await file.read()
    return JSONResponse({"text": "I added the tops and the bottoms. I do not understand why the bottoms must match."})


def tone_wav(seconds=1.2, rate=16000):
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(rate)
        w.writeframes(b"".join(struct.pack("<h", int(3000 * math.sin(2 * math.pi * 440 * i / rate))) for i in range(int(seconds * rate))))
    return buf.getvalue()


@fake.post("/v1/audio/speech")
async def tts(req: Request):
    body = await req.json()
    assert body.get("model") and body.get("input")
    return Response(tone_wav(), media_type="audio/wav")


def run_fake():
    uvicorn.run(fake, host="127.0.0.1", port=8799, log_level="warning")


if __name__ == "__main__":
    os.environ.setdefault("NEXUS_BASE_URL", "http://127.0.0.1:8799/v1")
    os.environ.setdefault("NEXUS_API_KEY", "fake-key-for-local-testing")
    os.environ.setdefault("INSTRUCTOR_PIN", "demo123")
    os.environ.setdefault("RECHECK_DAYS", "0")
    os.environ["SKILLROUTE_NO_ENV_FILE"] = "1"  # the demo never reads your real secrets file
    os.environ["SKILLROUTE_DEV_MODE"] = "1"   # allows the weak demo PIN and fake key; never set this in production
    os.environ["SKILLROUTE_RUNTIME"] = str(ROOT / "data" / "runtime_demo")
    threading.Thread(target=run_fake, daemon=True).start()
    from app.main import app  # noqa: E402
    uvicorn.run(app, host="127.0.0.1", port=int(os.getenv("PORT", "8765")), log_level="warning")
>>>>>>> b8111aca38283017a86d5229cc53567fb3689b54
