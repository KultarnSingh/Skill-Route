"""Tiny JSON-file store (enough for a demo; swap for a database in production)."""
from __future__ import annotations

import json
import threading

from .nexus import RUNTIME
from .school import ensure_school

_PATH = RUNTIME / "state.json"
_lock = threading.RLock()


def load() -> dict:
    with _lock:
        if _PATH.exists():
            try:
                return ensure_school(json.loads(_PATH.read_text(encoding="utf-8")))
            except ValueError:
                pass
        return ensure_school({"config": None, "assessments": {}})


def save(state: dict) -> None:
    with _lock:
        RUNTIME.mkdir(parents=True, exist_ok=True)
        tmp = _PATH.with_suffix(".tmp")
        tmp.write_text(json.dumps(state, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")   # compact: smaller, faster
        tmp.replace(_PATH)


def lock():
    return _lock
