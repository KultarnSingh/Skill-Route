"""Classes, rosters and quizzes.

state["classes"][id] = {id, name, roster: [STUDENT IDS], quiz_ids: [...], created}
state["quizzes"][id] = {id, title, config: {skill_tree, answer_key, answer_key_b, ...} | None, created}
  config None means "use the default content" (state["config"], managed on the Settings page).

Enrolment rule: a student ID listed on a class roster belongs to that class. A class with an EMPTY roster is
open (anyone may join) - this is how a fresh install works until the teacher uploads a roster.
"""
from __future__ import annotations

import re
import secrets
import time

DEFAULT_CLASS, DEFAULT_QUIZ = "C-DEFAULT", "QZ-DEFAULT"
UID = re.compile(r"^[A-Z0-9][A-Z0-9_\-]{0,19}$")
CLASS_ID = re.compile(r"^C-[A-Z0-9]{1,12}$")
QUIZ_ID = re.compile(r"^QZ-[A-Z0-9]{1,12}$")
MAX_ROSTER = 500
_NAME_BAD = re.compile(r"[^\w .'\-·&()/]")


def new_id(prefix: str) -> str:
    return f"{prefix}-{secrets.token_hex(3).upper()}"


def clean_name(text: str, limit: int = 60) -> str:
    return _NAME_BAD.sub("", str(text or "")).strip()[:limit]


def ensure_school(state: dict) -> dict:
    """Create the starting class and quiz, and give every older submission a class and quiz."""
    quizzes = state.setdefault("quizzes", {})
    classes = state.setdefault("classes", {})
    if DEFAULT_QUIZ not in quizzes:
        quizzes[DEFAULT_QUIZ] = {"id": DEFAULT_QUIZ, "title": "Fractions quiz", "config": None, "created": time.time()}
    if not classes:
        classes[DEFAULT_CLASS] = {"id": DEFAULT_CLASS, "name": "My class", "roster": [], "quiz_ids": [DEFAULT_QUIZ],
                                  "created": time.time()}
    first = DEFAULT_CLASS if DEFAULT_CLASS in classes else next(iter(classes))
    for a in state.get("assessments", {}).values():
        a.setdefault("class_id", first)
        a.setdefault("quiz_id", DEFAULT_QUIZ)
    return state


def parse_roster(text: str) -> tuple[list[str], list[str]]:
    """Student IDs from pasted text or a CSV (one per line, or separated by commas/semicolons/tabs).
    A header such as 'student_id' is skipped. Returns (ids, rejected)."""
    ids, rejected = [], []
    for raw in re.split(r"[\r\n,;\t]+", str(text or "")):
        tok = raw.strip().strip('"').strip("'").upper()
        if not tok or re.fullmatch(r"(STUDENT[ _-]?)?(ID|UID|NUMBER)S?|ROLL([ _-]?NO)?", tok):
            continue                                   # blank, or a header row such as student_id
        if UID.match(tok):
            if tok not in ids:
                ids.append(tok)
        else:
            rejected.append(raw.strip()[:30])
    if len(ids) > MAX_ROSTER:
        raise ValueError(f"a roster can hold at most {MAX_ROSTER} student IDs")
    return ids, rejected[:10]


def classes_for(state: dict, uid: str) -> list[dict]:
    """Classes a student belongs to: rosters that list them, otherwise open classes (empty roster)."""
    classes = list(state.get("classes", {}).values())
    listed = [c for c in classes if uid in c.get("roster", [])]
    return listed or [c for c in classes if not c.get("roster")]


def _avg(scores: list[float]) -> float | None:
    return round(sum(scores) / len(scores), 1) if scores else None


def quiz_stats(state: dict, class_id: str, quiz_id: str) -> dict:
    items = [a for a in state.get("assessments", {}).values() if a.get("class_id") == class_id and a.get("quiz_id") == quiz_id]
    return {"submitted": len(items),
            "waiting": sum(a["status"] in ("awaiting_review", "practice_review") for a in items),
            "average": _avg([10 * a["attempt1"]["score"] / max(1, a["attempt1"]["out_of"]) for a in items])}


def class_summary(state: dict, c: dict) -> dict:
    items = [a for a in state.get("assessments", {}).values() if a.get("class_id") == c["id"]]
    active = {a.get("student_uid") or a.get("learner_alias") for a in items}
    return {"id": c["id"], "name": c["name"], "open": not c.get("roster"), "roster_size": len(c.get("roster", [])),
            "students": len(c.get("roster", [])) or len(active), "active": len(active),
            "quiz_count": len(c.get("quiz_ids", [])), "submitted": len(items),
            "waiting": sum(a["status"] in ("awaiting_review", "practice_review") for a in items),
            "average": _avg([10 * a["attempt1"]["score"] / max(1, a["attempt1"]["out_of"]) for a in items]),
            "created": c.get("created", 0)}
