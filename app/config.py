"""Instructor configuration: load and validate skill tree + answer key (application-level, no AI)."""
from __future__ import annotations

import json
import re
from fractions import Fraction
from pathlib import Path

from .engine import ExprError, evaluate
from .security import detect_injection

DATA_DIR = Path(__file__).resolve().parent.parent / "data"
MAX_SKILLS = 15
_ID = re.compile(r"^[A-Za-z0-9_]{1,40}$")
_MARKUP = re.compile(r"[<>\x00-\x08\x0b\x0c\x0e-\x1f]")


class ConfigError(ValueError):
    pass


def _no_instructions(where: str, text) -> None:
    """Configuration text is shown to models and people: it must not carry instruction-like language."""
    hits = detect_injection(str(text or ""))
    if hits:
        raise ConfigError(f"{where} contains instruction-like text ({hits[0]!r})")


def validate_skill_tree(tree: dict) -> dict:
    if not isinstance(tree, dict) or not isinstance(tree.get("skills"), list):
        raise ConfigError("skill tree must be an object with a 'skills' list")
    _no_instructions("topic", tree.get("topic"))
    skills = tree["skills"]
    if not 1 <= len(skills) <= MAX_SKILLS:
        raise ConfigError(f"skill tree must contain 1-{MAX_SKILLS} skills (got {len(skills)})")
    ids = set()
    for s in skills:
        sid = s.get("id")
        if not isinstance(sid, str) or not _ID.match(sid):
            raise ConfigError(f"invalid skill id: {sid!r}")
        if sid in ids:
            raise ConfigError(f"duplicate skill id {sid}")
        ids.add(sid)
        if not isinstance(s.get("name"), str) or not s["name"].strip() or len(s["name"]) > 120:
            raise ConfigError(f"skill {sid} needs a name (max 120 characters)")
        if _MARKUP.search(s["name"]) or _MARKUP.search(str(tree.get("topic", ""))):
            raise ConfigError(f"skill {sid}: names must not contain < > or control characters")
        _no_instructions(f"skill {sid} name", s["name"])
        s.setdefault("prerequisites", [])
        s.setdefault("ops", [])
        s.setdefault("misconceptions", [])
        for m in s["misconceptions"]:
            if not _ID.match(str(m.get("id", ""))):
                raise ConfigError(f"invalid misconception id in {sid}")
            if _MARKUP.search(str(m.get("description", ""))) or len(str(m.get("description", ""))) > 300:
                raise ConfigError(f"misconception {m['id']}: description must not contain < > and max 300 chars")
            _no_instructions(f"misconception {m['id']}", m.get("description"))
    for s in skills:
        for p in s["prerequisites"]:
            if p not in ids:
                raise ConfigError(f"skill {s['id']} has unknown prerequisite {p}")
    # cycle check (DFS)
    graph = {s["id"]: s["prerequisites"] for s in skills}
    state: dict[str, int] = {}

    def visit(n):
        if state.get(n) == 1:
            raise ConfigError(f"prerequisite cycle involving {n}")
        if state.get(n) == 2:
            return
        state[n] = 1
        for p in graph[n]:
            visit(p)
        state[n] = 2

    for n in graph:
        visit(n)
    return tree


def validate_answer_key(key: dict, tree: dict) -> dict:
    if not isinstance(key, dict) or not isinstance(key.get("questions"), list) or not key["questions"]:
        raise ConfigError("answer key must contain a non-empty 'questions' list")
    if len(key["questions"]) > 30:
        raise ConfigError("answer key may contain at most 30 questions")
    skill_ids = {s["id"] for s in tree["skills"]}
    seen = set()
    for q in key["questions"]:
        qid = q.get("id")
        if not isinstance(qid, str) or not _ID.match(qid) or qid in seen:
            raise ConfigError(f"invalid or duplicate question id {qid!r}")
        seen.add(qid)
        if q.get("skill") not in skill_ids:
            raise ConfigError(f"question {qid} references unknown skill {q.get('skill')}")
        try:
            computed = evaluate(q["expression"])
            stated = Fraction(str(q["answer"]))
        except (ExprError, KeyError, ValueError, ZeroDivisionError) as e:
            raise ConfigError(f"question {qid}: {e}") from e
        if computed != stated:
            raise ConfigError(f"question {qid}: answer key says {q['answer']} but expression evaluates to {computed}")
        if "<" in str(q.get("text", "")) or ">" in str(q.get("text", "")):
            raise ConfigError(f"question {qid}: text must not contain < or >")
        _no_instructions(f"question {qid}", q.get("text"))
        q.setdefault("text", q["expression"])
        q.setdefault("require_simplest", False)
    return key


def load_default() -> tuple[dict, dict]:
    tree = json.loads((DATA_DIR / "fractions_skilltree.json").read_text(encoding="utf-8"))
    key = json.loads((DATA_DIR / "fractions_answer_key.json").read_text(encoding="utf-8"))
    validate_skill_tree(tree)
    validate_answer_key(key, tree)
    return tree, key


def load_default_b(tree: dict) -> dict:
    """Instructor-supplied parallel form B used for reassessment (feature #16)."""
    key = json.loads((DATA_DIR / "fractions_answer_key_b.json").read_text(encoding="utf-8"))
    return validate_answer_key(key, tree)


def add_misconception(tree: dict, skill_id: str, mid: str, description: str) -> dict:
    """Instructor-approved new misconception (feature #7). Validated in code."""
    skills = skill_map(tree)
    if skill_id not in skills:
        raise ConfigError(f"unknown skill {skill_id}")
    if not _ID.match(mid or "") or not mid.startswith("M_"):
        raise ConfigError("misconception id must look like M_SOMETHING (letters, digits, _)")
    if any(m["id"] == mid for s in tree["skills"] for m in s["misconceptions"] if s["id"] == skill_id):
        raise ConfigError(f"{mid} already exists for {skill_id}")
    description = (description or "").strip()
    if not 5 <= len(description) <= 200:
        raise ConfigError("description must be 5-200 characters")
    if _MARKUP.search(description):
        raise ConfigError("description must not contain < or >")
    _no_instructions("description", description)
    skills[skill_id]["misconceptions"].append({"id": mid, "description": description, "added_by": "instructor"})
    return tree


def skill_map(tree: dict) -> dict:
    return {s["id"]: s for s in tree["skills"]}


def topo_order(tree: dict) -> list[str]:
    graph = {s["id"]: s["prerequisites"] for s in tree["skills"]}
    out, seen = [], set()

    def visit(n):
        if n in seen:
            return
        seen.add(n)
        for p in graph[n]:
            visit(p)
        out.append(n)

    for s in tree["skills"]:
        visit(s["id"])
    return out


def ancestors(tree: dict, sid: str) -> set[str]:
    graph = {s["id"]: s["prerequisites"] for s in tree["skills"]}
    out, stack = set(), list(graph.get(sid, []))
    while stack:
        n = stack.pop()
        if n not in out:
            out.add(n)
            stack.extend(graph.get(n, []))
    return out
