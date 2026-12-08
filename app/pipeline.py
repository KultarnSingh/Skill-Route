<<<<<<< HEAD
"""SkillRoute workflow: intake -> grading -> diagnosis -> gap mapping -> practice -> feedback -> reassessment.

Feature numbers (#n) refer to FEATURES.md.
"""
from __future__ import annotations

import hashlib
import logging
import os
import re
import secrets
import time
import uuid
from pathlib import Path

from . import extras, nexus, prompts
from .config import ancestors, skill_map, topo_order
from .engine import evaluate, fmt, grade_attempt, parse_answer, verify_practice_item
from .security import clean_text, detect_injection, leaked, scrub_labels

log = logging.getLogger("skillroute")
AUDIO_DIR = nexus.RUNTIME / "audio"
UPLOAD_DIR: Path | None = None
_MID = re.compile(r"^M_[A-Z0-9_]{2,38}$")
_SAFE_AUDIO_EXT = {"mp3", "wav", "m4a", "webm", "ogg", "mp4", "mpeg"}


def upload_dir() -> Path:
    return UPLOAD_DIR or (AUDIO_DIR.parent / "uploads")


def _save_upload(prefix: str, ext: str, data: bytes) -> str:
    d = upload_dir()
    d.mkdir(parents=True, exist_ok=True)
    name = f"{prefix}_{secrets.token_hex(12)}.{ext}"
    (d / name).write_bytes(data)
    return name


def _env_int(name: str, default: int) -> int:
    try:
        return int(os.getenv(name, str(default)))
    except ValueError:
        return default


class AIOutputError(RuntimeError):
    pass


def ai_json(op: str, mdl: str, system: str, user, max_tokens: int) -> dict:
    """Call Nexus, enforce no prompt leakage, parse JSON; one repair retry on invalid JSON."""
    text, _ = nexus.chat(op, mdl, system, user, max_tokens)
    for attempt in range(2):
        if leaked(text, system):          # canary or any 8-word sequence copied from the system prompt
            raise AIOutputError(f"{op}: model output leaked protected instructions; discarded")
        try:
            return nexus.parse_json(text)
        except ValueError:
            if attempt == 1:
                break
            text, _ = nexus.chat(op + "_repair", mdl, system + " Reply with ONLY the JSON object.",
                                 user, max_tokens)
    raise AIOutputError(f"{op}: model returned invalid JSON twice")


# ------------------------------------------------------------------ intake
def read_working(image: tuple[bytes, str] | None, save: bool = False) -> dict:
    if not image:
        return {"provided": False, "quality": None, "lines": [], "injection": False, "error": None}
    data, mime = image[0], image[1]          # already re-encoded by security.sanitize_image
    info = image[2] if len(image) > 2 else None
    image_file = _save_upload("img", "png", data) if save else None
    system, user_text, max_tok = prompts.vision_prompt()
    content = [{"type": "text", "text": user_text}, nexus.image_part(data, mime)]
    try:
        obj = prompts.normalise_vision(ai_json("vision", nexus.model("VISION"), system, content, max_tok))
    except (nexus.NexusError, AIOutputError) as e:
        return {"provided": True, "quality": None, "lines": [], "injection": False, "error": str(e),
                "image_info": info, **({"image_file": image_file} if image_file else {})}
    lines = [clean_text(str(x), 200) for x in obj["lines"] if str(x).strip()][:40]
    quality = obj["quality"] if obj["quality"] in ("good", "poor", "unreadable") else "unreadable"
    inj = obj["injection"] or bool(detect_injection("\n".join(lines)))
    return {"provided": True, "quality": quality, "lines": lines, "injection": inj, "error": None, "image_info": info,
            **({"image_file": image_file} if image_file else {})}


def read_reflection(audio: tuple[bytes, str, str] | None, save: bool = False) -> dict:
    if not audio:
        return {"provided": False, "text": "", "error": None, "injection": []}
    data, filename, mime = audio
    ext = (filename or "").rsplit(".", 1)[-1].lower()
    audio_file = _save_upload("aud", ext if ext in _SAFE_AUDIO_EXT else "webm", data) if save else None
    try:
        text = clean_text(nexus.transcribe(data, filename, mime), 2000)
    except nexus.NexusError as e:
        return {"provided": True, "text": "", "error": str(e), "injection": [],
                **({"audio_file": audio_file, "audio_mime": mime} if audio_file else {})}
    return {"provided": True, "text": text, "error": None, "injection": detect_injection(text),
            **({"audio_file": audio_file, "audio_mime": mime} if audio_file else {})}


# ------------------------------------------------------------------ diagnosis validation
def _norm(s: str) -> str:
    s = (s or "").lower().replace("÷", "/").replace("×", "x")
    return re.sub(r"\s+", "", s)


WRONG = ("incorrect", "unparseable")
MIN_QUOTE = 3      # shortest working/reflection quote that counts as evidence


def validate_findings(raw: dict, graded: list[dict], tree: dict, working: list[str], reflection: str) -> list[dict]:
    """Code-enforced checks on the model's diagnosis. Returns one finding per incorrect question."""
    skills = skill_map(tree)
    existing = {m["id"] for s in tree["skills"] for m in s["misconceptions"]}
    wrong = {g["question_id"]: g for g in graded if g["status"] in WRONG}
    work_n, refl_n = _norm("\n".join(working)), _norm(reflection)
    by_q: dict[str, dict] = {}
    for f in raw.get("findings", []):
        qid = f["question_id"]
        if qid not in wrong or qid in by_q:
            continue  # model cannot add findings for correct/unknown questions
        g = wrong[qid]
        flags = []
        sid = f["skill_id"]
        ai_sid, ai_mid = f["skill_id"], f["misconception_id"]
        allowed = {g["skill"]} | ancestors(tree, g["skill"])
        if sid not in allowed:
            flags.append(f"model skill {sid or '-'} not valid for {qid}; reset to {g['skill']}")
            sid = g["skill"]
        mid = f["misconception_id"] if f["misconception_id"] not in ("", "null", "None") else None
        catalog = {m["id"]: m["description"] for m in skills[sid]["misconceptions"]}
        if mid and mid not in catalog:
            own = {m["id"]: m["description"] for m in skills[g["skill"]]["misconceptions"]}
            if mid in own:
                sid, catalog = g["skill"], own
            else:
                flags.append(f"unknown misconception id {mid} removed")
                mid = None
        evidence = []
        for e in f["evidence"]:
            src, q = e["source"], e["quote"]
            if src == "answer":
                ok = (bool(q) and _norm(q) in _norm(g["given"])) or _norm(g["given"]) == _norm(q)
            elif src == "working":      # 3+ characters: a lone "6" matches almost any working and proves nothing
                ok = len(_norm(q)) >= MIN_QUOTE and _norm(q) in work_n
            elif src == "reflection":
                ok = len(_norm(q)) >= MIN_QUOTE and _norm(q) in refl_n
            else:
                ok = False
            evidence.append({"source": src, "quote": q, "verified": ok})
        if not any(e["verified"] for e in evidence):
            evidence.insert(0, {"source": "answer", "quote": g["given"], "verified": True})
            flags.append("model evidence could not be traced to learner data")
        try:
            conf = max(0.0, min(1.0, float(f["confidence"])))
        except (TypeError, ValueError):
            conf = 0.5
        rule = g.get("rule_misconception")
        model_mid = mid                         # what the model itself said, before any rule override
        rule_wins = bool(rule) and rule != mid
        if rule_wins:
            # code first: the detector proved this answer is exactly what the error pattern produces, so it wins;
            # the model's different guess stays visible to the teacher (live eval: nova-micro mislabelled 6 of 8 such cases)
            if mid:
                flags.append(f"conflict: model suggested {mid}; the rule detector's exact match {rule} is used")
            for cand in [g["skill"]] + [s for s in reversed(topo_order(tree)) if s in ancestors(tree, g["skill"])]:
                own = {m["id"]: m["description"] for m in skills[cand]["misconceptions"]}
                if rule in own:
                    sid, catalog, mid = cand, own, rule
                    conf = max(conf, 0.8)
                    break
        if g["status"] == "unparseable" and mid:
            flags.append("answer could not be read - no misconception assigned (insufficient evidence)")
            mid, conf = None, min(conf, 0.3)
        desc, hit = scrub_labels(clean_text(f["description"], 400))
        if hit:
            flags.append("negative learner label removed from description")
        if detect_injection(desc):
            desc = catalog.get(mid) or "Unclear - instructor to review."
            flags.append("instruction-like text removed from model output")
        # feature #7: suggested new misconception (instructor must approve before it is added)
        suggestion = None
        nm = f.get("new_misconception")
        if not model_mid and isinstance(nm, dict):     # the model saw an unlisted pattern: the teacher decides
            nid = str(nm.get("id") or "").strip().upper()
            nd, bad = scrub_labels(clean_text(str(nm.get("d") or ""), 150))
            if _MID.match(nid) and nid not in existing and len(nd) >= 5 and not bad and not detect_injection(nd):
                suggestion = {"id": nid, "description": nd, "skill_id": sid}
        by_q[qid] = {"question_id": qid, "skill_id": sid, "misconception_id": mid,
                     "misconception_desc": catalog.get(mid) if mid else None,
                     "description": desc, "evidence": evidence, "confidence": round(conf, 2),
                     "source": "rule" if rule_wins else "ai+rule" if rule and rule == mid else "ai", "flags": flags,
                     "ai_skill_id": ai_sid, "ai_misconception_id": ai_mid,
                     "suggested_misconception": suggestion}
    # every incorrect question gets a finding: fall back to the deterministic detector
    for qid, g in wrong.items():
        if qid in by_q:
            continue
        rule = g.get("rule_misconception")
        sid = g["skill"]
        if rule:  # the rule's misconception may live on a prerequisite skill (e.g. M_ADD_ACROSS on S8 -> S6)
            for cand in [g["skill"]] + [s for s in reversed(topo_order(tree)) if s in ancestors(tree, g["skill"])]:
                if any(m["id"] == rule for m in skills[cand]["misconceptions"]):
                    sid = cand
                    break
        cat = {m["id"]: m["description"] for m in skills[sid]["misconceptions"]}
        by_q[qid] = {"question_id": qid, "skill_id": sid, "misconception_id": rule,
                     "misconception_desc": cat.get(rule) if rule else None,
                     "description": cat.get(rule, "Unclear - insufficient evidence; instructor to decide."),
                     "evidence": [{"source": "answer", "quote": g["given"], "verified": True}],
                     "confidence": 0.8 if rule else 0.2, "source": "rule" if rule else "none",
                     "flags": [] if rule else ["insufficient evidence - not guessed"],
                     "ai_skill_id": None, "ai_misconception_id": None, "suggested_misconception": None}
    # learner confidence (#1), wrong-line references (#3), review priority (#5)
    for qid, f in by_q.items():
        g = wrong[qid]
        f["learner_confidence"] = g.get("confidence")
        if g.get("confidence") == "unsure":
            if g.get("rule_misconception"):
                f["flags"].append("learner was unsure (answer still matches a known error pattern)")
            else:
                f["flags"].append("learner was unsure - possibly a guess")
                f["confidence"] = min(f["confidence"], 0.4)
                # live eval (R05): an unsure 3/5 for 1/2 + 1/3 matches no rule, yet the model labelled it ADD_ACROSS.
                # Without supporting working or reflection that is a guess, not evidence: leave it to the teacher.
                backed = any(e["verified"] and e["source"] in ("working", "reflection") for e in f["evidence"])
                if f["misconception_id"] and not backed:
                    f["flags"].append(f"unsure answer with no supporting working or reflection - "
                                      f"{f['misconception_id']} not assigned; the teacher decides")
                    f["misconception_id"], f["misconception_desc"] = None, None
        elif g.get("confidence") == "sure":
            f["held_confidently"] = True
        f["working_line_refs"] = sorted({i for e in f["evidence"] if e["source"] == "working" and e["verified"]
                                         for i, line in enumerate(working) if _norm(e["quote"]) in _norm(line)})
        f["priority"] = round((1 - f["confidence"]) + 0.5 * len(f["flags"]) +
                              (0.5 if f.get("suggested_misconception") else 0), 2)
    order = [g["question_id"] for g in graded]
    out = sorted(by_q.values(), key=lambda f: order.index(f["question_id"]))
    for i, f in enumerate(out):
        f["id"] = f"F{i + 1}"
        f["status"] = "pending"
    return out


def _needs_escalation(findings: list[dict]) -> bool:
    """#4: escalate when the cheap model's output is weak (untraceable evidence, invalid ids, conflicts)."""
    ai = [f for f in findings if f.get("ai_skill_id") is not None]     # every finding the model produced, even if a rule overrode it
    if not ai:
        return False
    signals = ("could not be traced", "unknown misconception id", "not valid for")
    weak = sum(1 for f in ai if any(sig in x for x in f["flags"] for sig in signals))
    return weak / len(ai) >= 0.5


def diagnose(tree: dict, key: dict, graded: list[dict], working: dict, reflection: dict, note: str,
             use_llm: bool = True) -> tuple[list[dict], list[str], bool, dict]:
    """Returns (findings, notices, injection_flag, model_info)."""
    notices = []
    wrong = [g for g in graded if g["status"] in WRONG]
    raw, inj = {"findings": []}, False
    info = {"model": None, "escalated": False}
    if wrong and use_llm:
        system, user, max_tok = prompts.diagnosis_prompt(tree, key, graded, working["lines"],
                                                         reflection["text"], note)
        models = [nexus.model("DIAGNOSIS")]
        strong = nexus.model("DIAGNOSIS_STRONG")
        if strong and strong != models[0]:
            models.append(strong)
        last_err = None
        for i, mdl in enumerate(models):
            try:
                cand = prompts.normalise_diagnosis(ai_json("diagnosis" if i == 0 else "diagnosis_escalated",
                                                           mdl, system, user, max_tok * (1 if i == 0 else 3)))
            except (nexus.NexusError, AIOutputError) as e:
                last_err = e
                continue
            raw, inj, info = cand, cand["injection"], {"model": mdl, "escalated": i > 0}
            if i + 1 < len(models) and _needs_escalation(validate_findings(cand, graded, tree, working["lines"],
                                                                            reflection["text"])):
                last_err = None
                continue
            break
        if info["model"] is None:
            notices.append(f"AI diagnosis unavailable ({last_err}); rule-based findings shown for review.")
    findings = validate_findings(raw, graded, tree, working["lines"], reflection["text"])
    return findings, notices, inj, info


def process_attempt(cfg: dict, answers: dict, image=None, audio=None, note: str = "",
                    use_llm_diagnosis: bool = True, key: dict | None = None, meta: dict | None = None) -> dict:
    tree = cfg["skill_tree"]
    key = key or cfg["answer_key"]
    qids = {q["id"] for q in key["questions"]}
    answers = {k: clean_text(str(v), 20) for k, v in (answers or {}).items() if k in qids}
    meta = {k: v for k, v in (meta or {}).items() if k in qids and isinstance(v, dict)}
    note = clean_text(note, 500)
    graded = grade_attempt(key, answers, meta, _env_int("RAPID_GUESS_MS", 2500))
    working = read_working(image, save=True)
    reflection = read_reflection(audio, save=True)
    findings, notices, model_inj, model_info = diagnose(tree, key, graded, working, reflection, note,
                                                        use_llm_diagnosis)

    missing = [g["question_id"] for g in graded if g["status"] == "missing"]
    if missing:
        notices.append(f"No answer given for {', '.join(missing)} - treated as missing evidence, not as a misconception.")
    rapid = [g["question_id"] for g in graded if g["status"] == "rapid_guess"]
    if rapid:
        notices.append(f"Answers to {', '.join(rapid)} were given very quickly - treated as possible guesses, not misconceptions.")
    if working["provided"] and working["error"]:
        notices.append(f"Handwritten working could not be processed: {working['error']}")
    elif working["provided"] and working["quality"] in ("poor", "unreadable"):
        notices.append(f"Handwritten working image quality is {working['quality']}; please upload a clearer photo.")
    if reflection["provided"] and reflection["error"]:
        notices.append(f"Spoken reflection could not be transcribed: {reflection['error']}")
    elif reflection["provided"] and len(reflection["text"]) < 5:
        notices.append("Spoken reflection was empty or inaudible.")

    injection = sorted(set(detect_injection(note) + detect_injection(" ".join(answers.values())) + reflection["injection"] +
                           (["instructions found in image"] if working["injection"] else []) +
                           (["model reported injection attempt"] if model_inj else [])))
    if injection:
        notices.append("Possible prompt-injection content detected in learner input; it was treated as data only.")
    correct = sum(g["status"] == "correct" for g in graded)
    refl_out = {"provided": reflection["provided"], "text": reflection["text"]}
    if reflection.get("audio_file"):
        refl_out["audio_file"] = reflection["audio_file"]
        refl_out["audio_mime"] = reflection.get("audio_mime")
    return {"graded": graded, "score": correct, "out_of": len(graded), "working": working,
            "reflection": refl_out,
            "note": note, "findings": findings, "notices": notices, "injection_flags": injection,
            "quiz_id": key.get("quiz_id"), "diagnosis_model": model_info}


# ------------------------------------------------------------------ gap mapping (rule-based)
def build_gaps(findings: list[dict], tree: dict, key: dict | None = None) -> list[dict]:
    """Group confirmed findings into skill gaps, ordered prerequisites-first."""
    order = topo_order(tree)
    exprs = {q["id"]: q["expression"] for q in (key or {}).get("questions", [])}
    gaps: dict[str, dict] = {}
    for f in findings:
        if f["status"] != "confirmed":
            continue
        g = gaps.setdefault(f["skill_id"], {"skill_id": f["skill_id"], "misconception_id": f["misconception_id"],
                                            "misconception_desc": f["misconception_desc"],
                                            "evidence": [], "questions": []})
        g["questions"].append(f["question_id"])
        g["evidence"] += [e["quote"] for e in f["evidence"] if e["verified"]][:2]
        if not g["misconception_id"] and f["misconception_id"]:
            g["misconception_id"], g["misconception_desc"] = f["misconception_id"], f["misconception_desc"]
    for sid, g in gaps.items():
        g["root_prerequisites"] = sorted(p for p in ancestors(tree, sid) if p in gaps)
        expr = next((exprs[q] for q in g["questions"] if q in exprs), None)
        g["example_expression"] = expr
        g["visual"] = extras.visual_for(expr) if expr else None          # #11
        g["worked_steps"] = extras.worked_steps(expr) if expr else []    # #14
    return sorted(gaps.values(), key=lambda g: order.index(g["skill_id"]))


# ------------------------------------------------------------------ practice
def generate_practice(gaps: list[dict], tree: dict) -> tuple[list[dict], list[str]]:
    skills = skill_map(tree)
    notices: list[str] = []
    items: list[dict] = []
    pending = list(gaps)
    for round_no in range(2):  # one regeneration round for skills lacking 3 verified items
        if not pending:
            break
        avoid = [i["text"] for i in items]
        system, user, max_tok = prompts.practice_prompt(pending, skills, avoid)
        try:
            raw = prompts.normalise_practice(ai_json("practice", nexus.model("PRACTICE"), system, user,
                                                     max_tok + 60 * len(pending)))
        except (nexus.NexusError, AIOutputError) as e:
            notices.append(f"Practice generation failed: {e}")
            break
        wanted = {g["skill_id"] for g in pending}
        for it in raw:
            if it["skill_id"] not in wanted:
                continue
            text, hit = scrub_labels(clean_text(it["text"], 400))
            it["text"] = text
            check = verify_practice_item(it, skills[it["skill_id"]])
            if hit or detect_injection(text):
                check["verified"] = False
                check["reasons"].append("unsafe text")
            hints = []
            for h in it["hints"]:                                    # #9 hint ladder, no answer leakage
                h = scrub_labels(clean_text(h, 150))[0]
                if detect_injection(h):
                    check["reasons"].append("unsafe hint removed")
                    continue
                if extras.hint_leaks(h, check["computed_answer"]):
                    check["reasons"].append("a hint gave away the answer and was removed")
                    continue
                hints.append(h)
            band = None
            if check["computed_answer"]:
                band = extras.estimate_band(evaluate(check["computed_answer"]))   # #12
            items.append({"id": "P" + uuid.uuid4().hex[:6], "skill_id": it["skill_id"], "kind": it["kind"],
                          "text": text, "hints": hints, "expression": it["expr"],
                          "model_answer": it["ans"], "answer": check["computed_answer"], "band": band,
                          "verified": check["verified"], "reasons": check["reasons"],
                          "status": "pending", "round": round_no + 1})
        counts = {sid: sum(1 for i in items if i["skill_id"] == sid and i["verified"]) for sid in wanted}
        pending = [g for g in pending if counts[g["skill_id"]] < 3]
    for g in pending:
        notices.append(f"Fewer than 3 verified items for {g['skill_id']}; instructor may regenerate.")
    return items, notices


def grade_practice(items: list[dict], responses: dict) -> list[dict]:
    """responses: {item_id: "3/4"} or {item_id: {"answer": "...", "estimate": band, "spoken": transcript}}."""
    out = []
    for it in items:
        if it["status"] != "approved" or it["id"] not in responses:
            continue
        r = responses[it["id"]]
        if isinstance(r, dict):
            ans, est, spoken = r.get("answer"), r.get("estimate"), r.get("spoken")
        else:
            ans, est, spoken = r, None, None
        v = None
        if ans not in (None, ""):
            v, _ = parse_answer(clean_text(str(ans), 20))
        if v is None and spoken:                                   # #23 spoken answers
            v = extras.parse_spoken(clean_text(str(spoken), 120))
            if v is None:  # could not understand the speech: no evidence, not a wrong answer
                out.append({"id": it["id"], "skill_id": it["skill_id"], "correct": None, "answer": None, "heard": None,
                            "message": "We could not understand that as a number - please type your answer."})
                continue
        ok = v is not None and it["answer"] is not None and v == evaluate(it["answer"])
        res = {"id": it["id"], "skill_id": it["skill_id"], "correct": ok,
               "answer": it["answer"] if not ok else None, "heard": fmt(v) if (spoken and v is not None) else None}
        if est in extras.BANDS:
            res["estimate_ok"] = est == it.get("band")
        out.append(res)
    return out


def mastery_summary(history: dict[str, list[bool]]) -> dict:
    stuck_after = _env_int("STUCK_ATTEMPTS", 10)
    return {sid: extras.mastery_state(h, 3, stuck_after) for sid, h in history.items()}


# ------------------------------------------------------------------ feedback
def check_explanation(text: str, practice: list[dict]) -> tuple[str, list[str]]:
    """#28: remove sentences with wrong arithmetic or that give away a practice answer."""
    flags = []
    sentences = re.split(r"(?<=[.!?।])\s+", text)
    keep = []
    for s in sentences:
        bad = extras.check_arithmetic_claims(s)
        leak = extras.leaks_answer(s, practice)
        if bad:
            flags.append(f"removed incorrect calculation: {bad[0]}")
        elif leak:
            flags.append("removed a sentence that gave away a practice answer")
        else:
            keep.append(s)
    return " ".join(keep).strip(), flags


def generate_feedback(gaps: list[dict], tree: dict, tag: str, practice: list[dict] | None = None,
                      lang: str = "en") -> dict:
    skills = skill_map(tree)
    practice = [p for p in (practice or []) if p["status"] == "approved"]
    notices = []
    system, user, max_tok = prompts.feedback_prompt(gaps, skills, lang) if prompts.version() == "v2" \
        else prompts.feedback_prompt(gaps, skills)
    try:
        fb = prompts.normalise_feedback(ai_json("feedback", nexus.model("FEEDBACK"), system, user, max_tok))
    except (nexus.NexusError, AIOutputError) as e:
        notices.append(f"Explanation generation failed ({e}); showing skill descriptions instead.")
        fb = {"explanations": [{"skill_id": g["skill_id"], "text": f"Let's practise: {skills[g['skill_id']]['name']}. "
                                + (g.get("misconception_desc") or "")} for g in gaps],
              "audio_script": "You have some fraction skills to practise. Work through the approved questions one step at a time."}
    gap_by = {g["skill_id"]: g for g in gaps}
    exps = []
    for e in fb["explanations"]:
        g = gap_by.get(e["skill_id"])
        if not g:
            continue
        t, _ = scrub_labels(clean_text(e["text"], 700))
        if detect_injection(t):
            t = f"Let's practise: {skills[e['skill_id']]['name']}."
            notices.append("removed instruction-like text from explanation")
        t, flags = check_explanation(t, practice)
        desc = g.get("misconception_desc")
        if lang == "en" and desc and not t.lower().startswith("many learners think"):   # #13 refutation format
            t = f"Many learners think this works: “{desc}”. It does not. {t}".strip()
        exps.append({"skill_id": e["skill_id"], "skill_name": skills[e["skill_id"]]["name"], "text": t,
                     "checks": flags, "visual": g.get("visual"), "worked_steps": g.get("worked_steps", []),
                     "simplified": []})
        notices += flags
    script, _ = scrub_labels(clean_text(fb["audio_script"], 500))
    if detect_injection(script):
        script = "Work through the approved practice questions one step at a time."
        notices.append("removed instruction-like text from audio script")
    script, sflags = check_explanation(script, practice)
    notices += sflags
    audio_file = synthesise(script, notices) if script else None
    return {"lang": lang, "explanations": exps, "audio_script": script, "audio_file": audio_file, "notices": notices}


def simplify_explanation(exp: dict, gap: dict, tree: dict, practice: list[dict]) -> tuple[str, list[str]]:
    """#24: simpler re-explanation (caller enforces max 2)."""
    skills = skill_map(tree)
    previous = exp["simplified"][-1] if exp["simplified"] else exp["text"]
    system, user, max_tok = prompts.simplify_prompt(skills[exp["skill_id"]]["name"], gap.get("misconception_desc") or "-",
                                                    previous, len(exp["simplified"]) + 1)
    obj = ai_json("simplify", nexus.model("FEEDBACK"), system, user, max_tok)
    t, _ = scrub_labels(clean_text(str(obj.get("t") or ""), 400))
    if detect_injection(t):
        t = f"Focus on {skills[exp['skill_id']]['name']} one step at a time."
    return check_explanation(t, [p for p in practice if p["status"] == "approved"])


def teachback(audio: tuple[bytes, str, str], gap: dict, tree: dict) -> dict:
    """#20: learner explains the fix aloud; Whisper transcribes; cheap model checks the key idea."""
    skills = skill_map(tree)
    heard = read_reflection(audio)
    if heard["error"] or len(heard["text"]) < 5:
        return {"transcript": heard["text"], "ok": None, "feedback": "We could not hear that clearly - please try again."}
    key_idea = (gap.get("worked_steps") or [skills[gap["skill_id"]]["name"]])[0]
    system, user, max_tok = prompts.teachback_prompt(skills[gap["skill_id"]]["name"], key_idea, heard["text"])
    try:
        obj = ai_json("teachback", nexus.model("FEEDBACK"), system, user, max_tok)
    except (nexus.NexusError, AIOutputError):
        return {"transcript": heard["text"], "ok": None, "feedback": "Saved for your teacher to listen to."}
    praise = scrub_labels(clean_text(str(obj.get("praise") or ""), 120))[0]
    missing = scrub_labels(clean_text(str(obj.get("missing") or ""), 150))[0]
    if detect_injection(praise):
        praise = ""
    if detect_injection(missing):
        missing = key_idea
    ok = bool(obj.get("ok"))
    return {"transcript": heard["text"], "ok": ok, "injection": heard["injection"],
            "feedback": (praise + " " if praise else "") + ("" if ok else f"Try to include: {missing or key_idea}")}


def synthesise(script: str, notices: list[str]) -> str | None:
    """TTS with a content-hash cache (#30): the same script, voice and model are synthesised once."""
    voice, mdl, speed = os.getenv("TTS_VOICE", "Joanna"), nexus.model("TTS"), os.getenv("TTS_SPEED", "0.9")
    name = "tts_" + hashlib.sha256(f"{mdl}|{voice}|{speed}|{script}".encode()).hexdigest()[:24] + ".mp3"
    path = AUDIO_DIR / name
    if path.exists():
        return name
    try:
        audio = nexus.speak(script)
    except nexus.NexusError as e:
        notices.append(f"Audio feedback unavailable: {e}")
        return None
    AUDIO_DIR.mkdir(parents=True, exist_ok=True)
    path.write_bytes(audio)
    return name


# ------------------------------------------------------------------ reassessment / learning plan
def _skill_state(graded: list[dict]) -> dict[str, str]:
    """Per skill: 'ok', 'gap' or 'no_evidence' (all answers missing or rapid guesses)."""
    state: dict[str, list[str]] = {}
    for g in graded:
        state.setdefault(g["skill"], []).append(g["status"])
    out = {}
    for sid, sts in state.items():
        real = [s for s in sts if s not in ("missing", "rapid_guess")]
        if not real:
            out[sid] = "no_evidence"
        elif all(s == "correct" for s in real):
            out[sid] = "ok"
        else:
            out[sid] = "gap"
    return out


def update_plan(tree: dict, first: dict, second: dict, first_gaps: list[dict],
                mastery: dict | None = None) -> dict:
    """Deterministic learning-plan update from attempt 1 -> attempt 2."""
    skills = skill_map(tree)
    mastery = mastery or {}
    before, after = _skill_state(first["graded"]), _skill_state(second["graded"])
    gap_before = {g["skill_id"] for g in first_gaps} | {s for s, v in before.items() if v == "gap"}
    mis_after = {f["skill_id"]: f.get("misconception_id") for f in second["findings"]}
    mis_before = {g["skill_id"]: g.get("misconception_id") for g in first_gaps}
    rows = []
    for sid in topo_order(tree):
        if sid not in after and sid not in gap_before:
            continue
        a = after.get(sid, "no_evidence")
        was_gap = sid in gap_before
        if a == "no_evidence":
            status = "needs_evidence"
        elif was_gap and a == "ok":
            status = "resolved"
        elif was_gap and a == "gap":
            status = "persisting"
        elif not was_gap and a == "gap":
            status = "new_gap"
        else:
            status = "secure"
        m = mastery.get(sid) or {}
        rows.append({"skill_id": sid, "skill_name": skills[sid]["name"], "status": status,
                     "misconception_before": mis_before.get(sid), "misconception_now": mis_after.get(sid),
                     "practice_mastered": m.get("mastered"), "stuck": m.get("stuck", False)})
    active = {r["skill_id"] for r in rows if r["status"] in ("persisting", "new_gap")}
    next_steps = []
    for r in rows:
        if r["skill_id"] not in active:
            continue
        pre = sorted(p for p in ancestors(tree, r["skill_id"]) if p in active)
        if pre:
            step = f"Revisit prerequisite {', '.join(pre)} before {r['skill_id']} ({r['skill_name']})."
        elif r["status"] == "persisting":
            step = f"Repeat approved practice for {r['skill_id']} ({r['skill_name']}) and review the explanation."
        else:
            step = f"New gap in {r['skill_id']} ({r['skill_name']}): instructor to confirm and generate practice."
        if r["misconception_now"] and r["misconception_before"] and r["misconception_now"] != r["misconception_before"]:
            step += f" Misconception changed from {r['misconception_before']} to {r['misconception_now']}."
        if r["stuck"]:
            step += " Practice is not working yet - instructor to step in."
        next_steps.append(step)
    for r in rows:
        if r["status"] == "needs_evidence":
            next_steps.append(f"No answer for {r['skill_id']} in attempt 2 - reassess before updating.")
    resolved = [r["skill_id"] for r in rows if r["status"] == "resolved"]
    days = _env_int("RECHECK_DAYS", 7)
    recheck = {"skills": resolved, "due": time.time() + days * 86400, "days": days, "done": False} if resolved else None
    if recheck:
        next_steps.append(f"Re-check {', '.join(resolved)} in {days} day(s) to confirm the gap stays closed.")
    summary = {k: sum(1 for r in rows if r["status"] == k)
               for k in ("resolved", "persisting", "new_gap", "secure", "needs_evidence")}
    return {"skills": rows, "next_steps": next_steps, "summary": summary, "recheck": recheck,
            "score_change": f"{first['score']}/{first['out_of']} -> {second['score']}/{second['out_of']}"}


def run_recheck(key: dict, skills_to_check: list[str], answers: dict) -> dict:
    """#17: one-week re-check on quiz A questions for resolved skills (graded against the supplied key)."""
    sub = {"quiz_id": key.get("quiz_id"), "questions": [q for q in key["questions"] if q["skill"] in skills_to_check]}
    graded = grade_attempt(sub, {k: clean_text(str(v), 20) for k, v in (answers or {}).items()})
    state = _skill_state(graded)
    return {"graded": graded, "results": {sid: ("retained" if state.get(sid) == "ok" else
                                                "relapsed" if state.get(sid) == "gap" else "needs_evidence")
                                          for sid in skills_to_check}}


def plan_audio_script(plan: dict) -> str:
    s = plan["summary"]
    parts = [f"Your score changed from {plan['score_change'].replace('->', 'to')}."]
    if s["resolved"]:
        parts.append(f"Well done, you closed {s['resolved']} learning gap{'s' if s['resolved'] > 1 else ''}.")
    if s["persisting"] or s["new_gap"]:
        parts.append("There are still a few fraction skills to practise. Your teacher will share the next steps.")
    else:
        parts.append("Keep practising to stay confident.")
    return " ".join(parts)
=======
"""SkillRoute workflow: intake -> grading -> diagnosis -> gap mapping -> practice -> feedback -> reassessment.

Feature numbers (#n) refer to FEATURES.md.
"""
from __future__ import annotations

import hashlib
import logging
import os
import re
import time
import uuid

from . import extras, nexus, prompts
from .config import ancestors, skill_map, topo_order
from .engine import evaluate, fmt, grade_attempt, parse_answer, verify_practice_item
from .security import clean_text, detect_injection, leaked, scrub_labels

log = logging.getLogger("skillroute")
AUDIO_DIR = nexus.RUNTIME / "audio"
_MID = re.compile(r"^M_[A-Z0-9_]{2,38}$")


def _env_int(name: str, default: int) -> int:
    try:
        return int(os.getenv(name, str(default)))
    except ValueError:
        return default


class AIOutputError(RuntimeError):
    pass


def ai_json(op: str, mdl: str, system: str, user, max_tokens: int, salvage: str | None = None) -> dict:
    """Call Nexus, enforce no prompt leakage, parse JSON; one repair retry on invalid JSON.
    salvage="items": a reply cut off part-way keeps its complete items instead of being thrown away."""
    text, _ = nexus.chat(op, mdl, system, user, max_tokens)
    for attempt in range(2):
        if leaked(text, system):          # canary or any 8-word sequence copied from the system prompt
            raise AIOutputError(f"{op}: model output leaked protected instructions; discarded")
        try:
            return nexus.parse_json(text)
        except ValueError:
            kept = nexus.salvage_list(text, salvage) if salvage else []
            if kept:
                return {salvage: kept}
            if attempt == 1:
                break
            text, _ = nexus.chat(op + "_repair", mdl, system + " Reply with ONLY the JSON object.",
                                 user, max_tokens)
    raise AIOutputError(f"{op}: model returned invalid JSON twice")


# ------------------------------------------------------------------ intake
def read_working(image: tuple[bytes, str] | None) -> dict:
    if not image:
        return {"provided": False, "quality": None, "lines": [], "injection": False, "error": None}
    data, mime = image[0], image[1]          # already re-encoded by security.sanitize_image
    info = image[2] if len(image) > 2 else None
    system, user_text, max_tok = prompts.vision_prompt()
    content = [{"type": "text", "text": user_text}, nexus.image_part(data, mime)]
    try:
        obj = prompts.normalise_vision(ai_json("vision", nexus.model("VISION"), system, content, max_tok))
    except (nexus.NexusError, AIOutputError) as e:
        return {"provided": True, "quality": None, "lines": [], "injection": False, "error": str(e)}
    lines = [clean_text(str(x), 200) for x in obj["lines"] if str(x).strip()][:40]
    quality = obj["quality"] if obj["quality"] in ("good", "poor", "unreadable") else "unreadable"
    inj = obj["injection"] or bool(detect_injection("\n".join(lines)))
    return {"provided": True, "quality": quality, "lines": lines, "injection": inj, "error": None, "image_info": info}


def read_reflection(audio: tuple[bytes, str, str] | None) -> dict:
    if not audio:
        return {"provided": False, "text": "", "error": None, "injection": []}
    data, filename, mime = audio
    try:
        text = clean_text(nexus.transcribe(data, filename, mime), 2000)
    except nexus.NexusError as e:
        return {"provided": True, "text": "", "error": str(e), "injection": []}
    return {"provided": True, "text": text, "error": None, "injection": detect_injection(text)}


# ------------------------------------------------------------------ diagnosis validation
def _norm(s: str) -> str:
    s = (s or "").lower().replace("÷", "/").replace("×", "x")
    return re.sub(r"\s+", "", s)


WRONG = ("incorrect", "unparseable")
MIN_QUOTE = 3      # shortest working/reflection quote that counts as evidence


def validate_findings(raw: dict, graded: list[dict], tree: dict, working: list[str], reflection: str) -> list[dict]:
    """Code-enforced checks on the model's diagnosis. Returns one finding per incorrect question."""
    skills = skill_map(tree)
    existing = {m["id"] for s in tree["skills"] for m in s["misconceptions"]}
    wrong = {g["question_id"]: g for g in graded if g["status"] in WRONG}
    work_n, refl_n = _norm("\n".join(working)), _norm(reflection)
    by_q: dict[str, dict] = {}
    for f in raw.get("findings", []):
        qid = f["question_id"]
        if qid not in wrong or qid in by_q:
            continue  # model cannot add findings for correct/unknown questions
        g = wrong[qid]
        flags = []
        sid = f["skill_id"]
        ai_sid, ai_mid = f["skill_id"], f["misconception_id"]
        allowed = {g["skill"]} | ancestors(tree, g["skill"])
        if sid not in allowed:
            flags.append(f"model skill {sid or '-'} not valid for {qid}; reset to {g['skill']}")
            sid = g["skill"]
        mid = f["misconception_id"] if f["misconception_id"] not in ("", "null", "None") else None
        catalog = {m["id"]: m["description"] for m in skills[sid]["misconceptions"]}
        if mid and mid not in catalog:
            own = {m["id"]: m["description"] for m in skills[g["skill"]]["misconceptions"]}
            if mid in own:
                sid, catalog = g["skill"], own
            else:
                flags.append(f"unknown misconception id {mid} removed")
                mid = None
        evidence = []
        for e in f["evidence"]:
            src, q = e["source"], e["quote"]
            if src == "answer":
                ok = (bool(q) and _norm(q) in _norm(g["given"])) or _norm(g["given"]) == _norm(q)
            elif src == "working":      # 3+ characters: a lone "6" matches almost any working and proves nothing
                ok = len(_norm(q)) >= MIN_QUOTE and _norm(q) in work_n
            elif src == "reflection":
                ok = len(_norm(q)) >= MIN_QUOTE and _norm(q) in refl_n
            else:
                ok = False
            evidence.append({"source": src, "quote": q, "verified": ok})
        if not any(e["verified"] for e in evidence):
            evidence.insert(0, {"source": "answer", "quote": g["given"], "verified": True})
            flags.append("model evidence could not be traced to learner data")
        try:
            conf = max(0.0, min(1.0, float(f["confidence"])))
        except (TypeError, ValueError):
            conf = 0.5
        rule = g.get("rule_misconception")
        model_mid = mid                         # what the model itself said, before any rule override
        rule_wins = bool(rule) and rule != mid
        if rule_wins:
            # code first: the detector proved this answer is exactly what the error pattern produces, so it wins;
            # the model's different guess stays visible to the teacher (live eval: nova-micro mislabelled 6 of 8 such cases)
            if mid:
                flags.append(f"conflict: model suggested {mid}; the rule detector's exact match {rule} is used")
            for cand in [g["skill"]] + [s for s in reversed(topo_order(tree)) if s in ancestors(tree, g["skill"])]:
                own = {m["id"]: m["description"] for m in skills[cand]["misconceptions"]}
                if rule in own:
                    sid, catalog, mid = cand, own, rule
                    conf = max(conf, 0.8)
                    break
        if g["status"] == "unparseable" and mid:
            flags.append("answer could not be read - no misconception assigned (insufficient evidence)")
            mid, conf = None, min(conf, 0.3)
        desc, hit = scrub_labels(clean_text(f["description"], 400))
        if hit:
            flags.append("negative learner label removed from description")
        # feature #7: suggested new misconception (instructor must approve before it is added)
        suggestion = None
        nm = f.get("new_misconception")
        if not model_mid and isinstance(nm, dict):     # the model saw an unlisted pattern: the teacher decides
            nid = str(nm.get("id") or "").strip().upper()
            nd, bad = scrub_labels(clean_text(str(nm.get("d") or ""), 150))
            if _MID.match(nid) and nid not in existing and len(nd) >= 5 and not bad and not detect_injection(nd):
                suggestion = {"id": nid, "description": nd, "skill_id": sid}
        by_q[qid] = {"question_id": qid, "skill_id": sid, "misconception_id": mid,
                     "misconception_desc": catalog.get(mid) if mid else None,
                     "description": desc, "evidence": evidence, "confidence": round(conf, 2),
                     "source": "rule" if rule_wins else "ai+rule" if rule and rule == mid else "ai", "flags": flags,
                     "ai_skill_id": ai_sid, "ai_misconception_id": ai_mid,
                     "suggested_misconception": suggestion}
    # every incorrect question gets a finding: fall back to the deterministic detector
    for qid, g in wrong.items():
        if qid in by_q:
            continue
        rule = g.get("rule_misconception")
        sid = g["skill"]
        if rule:  # the rule's misconception may live on a prerequisite skill (e.g. M_ADD_ACROSS on S8 -> S6)
            for cand in [g["skill"]] + [s for s in reversed(topo_order(tree)) if s in ancestors(tree, g["skill"])]:
                if any(m["id"] == rule for m in skills[cand]["misconceptions"]):
                    sid = cand
                    break
        cat = {m["id"]: m["description"] for m in skills[sid]["misconceptions"]}
        by_q[qid] = {"question_id": qid, "skill_id": sid, "misconception_id": rule,
                     "misconception_desc": cat.get(rule) if rule else None,
                     "description": cat.get(rule, "Unclear - insufficient evidence; instructor to decide."),
                     "evidence": [{"source": "answer", "quote": g["given"], "verified": True}],
                     "confidence": 0.8 if rule else 0.2, "source": "rule" if rule else "none",
                     "flags": [] if rule else ["insufficient evidence - not guessed"],
                     "ai_skill_id": None, "ai_misconception_id": None, "suggested_misconception": None}
    # learner confidence (#1), wrong-line references (#3), review priority (#5)
    for qid, f in by_q.items():
        g = wrong[qid]
        f["learner_confidence"] = g.get("confidence")
        if g.get("confidence") == "unsure":
            if g.get("rule_misconception"):
                f["flags"].append("learner was unsure (answer still matches a known error pattern)")
            else:
                f["flags"].append("learner was unsure - possibly a guess")
                f["confidence"] = min(f["confidence"], 0.4)
                # live eval (R05): an unsure 3/5 for 1/2 + 1/3 matches no rule, yet the model labelled it ADD_ACROSS.
                # Without supporting working or reflection that is a guess, not evidence: leave it to the teacher.
                backed = any(e["verified"] and e["source"] in ("working", "reflection") for e in f["evidence"])
                if f["misconception_id"] and not backed:
                    f["flags"].append(f"unsure answer with no supporting working or reflection - "
                                      f"{f['misconception_id']} not assigned; the teacher decides")
                    f["misconception_id"], f["misconception_desc"] = None, None
        elif g.get("confidence") == "sure":
            f["held_confidently"] = True
        f["working_line_refs"] = sorted({i for e in f["evidence"] if e["source"] == "working" and e["verified"]
                                         for i, line in enumerate(working) if _norm(e["quote"]) in _norm(line)})
        f["priority"] = round((1 - f["confidence"]) + 0.5 * len(f["flags"]) +
                              (0.5 if f.get("suggested_misconception") else 0), 2)
    order = [g["question_id"] for g in graded]
    out = sorted(by_q.values(), key=lambda f: order.index(f["question_id"]))
    for i, f in enumerate(out):
        f["id"] = f"F{i + 1}"
        f["status"] = "pending"
    return out


def _needs_escalation(findings: list[dict]) -> bool:
    """#4: escalate when the cheap model's output is weak (untraceable evidence, invalid ids, conflicts)."""
    ai = [f for f in findings if f.get("ai_skill_id") is not None]     # every finding the model produced, even if a rule overrode it
    if not ai:
        return False
    signals = ("could not be traced", "unknown misconception id", "not valid for")
    weak = sum(1 for f in ai if any(sig in x for x in f["flags"] for sig in signals))
    return weak / len(ai) >= 0.5


def diagnose(tree: dict, key: dict, graded: list[dict], working: dict, reflection: dict, note: str,
             use_llm: bool = True) -> tuple[list[dict], list[str], bool, dict]:
    """Returns (findings, notices, injection_flag, model_info)."""
    notices = []
    wrong = [g for g in graded if g["status"] in WRONG]
    raw, inj = {"findings": []}, False
    info = {"model": None, "escalated": False}
    if wrong and use_llm:
        system, user, max_tok = prompts.diagnosis_prompt(tree, key, graded, working["lines"],
                                                         reflection["text"], note)
        models = [nexus.model("DIAGNOSIS")]
        strong = nexus.model("DIAGNOSIS_STRONG")
        if strong and strong != models[0]:
            models.append(strong)
        last_err = None
        for i, mdl in enumerate(models):
            try:
                cand = prompts.normalise_diagnosis(ai_json("diagnosis" if i == 0 else "diagnosis_escalated",
                                                           mdl, system, user, max_tok * (1 if i == 0 else 3)))
            except (nexus.NexusError, AIOutputError) as e:
                last_err = e
                continue
            raw, inj, info = cand, cand["injection"], {"model": mdl, "escalated": i > 0}
            if i + 1 < len(models) and _needs_escalation(validate_findings(cand, graded, tree, working["lines"],
                                                                            reflection["text"])):
                last_err = None
                continue
            break
        if info["model"] is None:
            notices.append(f"AI diagnosis unavailable ({last_err}); rule-based findings shown for review.")
    findings = validate_findings(raw, graded, tree, working["lines"], reflection["text"])
    return findings, notices, inj, info


def process_attempt(cfg: dict, answers: dict, image=None, audio=None, note: str = "",
                    use_llm_diagnosis: bool = True, key: dict | None = None, meta: dict | None = None) -> dict:
    tree = cfg["skill_tree"]
    key = key or cfg["answer_key"]
    qids = {q["id"] for q in key["questions"]}
    answers = {k: clean_text(str(v), 20) for k, v in (answers or {}).items() if k in qids}
    meta = {k: v for k, v in (meta or {}).items() if k in qids and isinstance(v, dict)}
    note = clean_text(note, 500)
    graded = grade_attempt(key, answers, meta, _env_int("RAPID_GUESS_MS", 2500))
    working = read_working(image)
    reflection = read_reflection(audio)
    findings, notices, model_inj, model_info = diagnose(tree, key, graded, working, reflection, note,
                                                        use_llm_diagnosis)

    missing = [g["question_id"] for g in graded if g["status"] == "missing"]
    if missing:
        notices.append(f"No answer given for {', '.join(missing)} - treated as missing evidence, not as a misconception.")
    rapid = [g["question_id"] for g in graded if g["status"] == "rapid_guess"]
    if rapid:
        notices.append(f"Answers to {', '.join(rapid)} were given very quickly - treated as possible guesses, not misconceptions.")
    if working["provided"] and working["error"]:
        notices.append(f"Handwritten working could not be processed: {working['error']}")
    elif working["provided"] and working["quality"] in ("poor", "unreadable"):
        notices.append(f"Handwritten working image quality is {working['quality']}; please upload a clearer photo.")
    if reflection["provided"] and reflection["error"]:
        notices.append(f"Spoken reflection could not be transcribed: {reflection['error']}")
    elif reflection["provided"] and len(reflection["text"]) < 5:
        notices.append("Spoken reflection was empty or inaudible.")

    injection = sorted(set(detect_injection(note) + reflection["injection"] +
                           (["instructions found in image"] if working["injection"] else []) +
                           (["model reported injection attempt"] if model_inj else [])))
    if injection:
        notices.append("Possible prompt-injection content detected in learner input; it was treated as data only.")
    correct = sum(g["status"] == "correct" for g in graded)
    return {"graded": graded, "score": correct, "out_of": len(graded), "working": working,
            "reflection": {"provided": reflection["provided"], "text": reflection["text"]},
            "note": note, "findings": findings, "notices": notices, "injection_flags": injection,
            "quiz_id": key.get("quiz_id"), "diagnosis_model": model_info}


# ------------------------------------------------------------------ gap mapping (rule-based)
def build_gaps(findings: list[dict], tree: dict, key: dict | None = None) -> list[dict]:
    """Group confirmed findings into skill gaps, ordered prerequisites-first."""
    order = topo_order(tree)
    exprs = {q["id"]: q["expression"] for q in (key or {}).get("questions", [])}
    gaps: dict[str, dict] = {}
    for f in findings:
        if f["status"] != "confirmed":
            continue
        g = gaps.setdefault(f["skill_id"], {"skill_id": f["skill_id"], "misconception_id": f["misconception_id"],
                                            "misconception_desc": f["misconception_desc"],
                                            "evidence": [], "questions": []})
        g["questions"].append(f["question_id"])
        g["evidence"] += [e["quote"] for e in f["evidence"] if e["verified"]][:2]
        if not g["misconception_id"] and f["misconception_id"]:
            g["misconception_id"], g["misconception_desc"] = f["misconception_id"], f["misconception_desc"]
    for sid, g in gaps.items():
        g["root_prerequisites"] = sorted(p for p in ancestors(tree, sid) if p in gaps)
        expr = next((exprs[q] for q in g["questions"] if q in exprs), None)
        g["example_expression"] = expr
        g["visual"] = extras.visual_for(expr) if expr else None          # #11
        g["worked_steps"] = extras.worked_steps(expr) if expr else []    # #14
    return sorted(gaps.values(), key=lambda g: order.index(g["skill_id"]))


# ------------------------------------------------------------------ practice
PRACTICE_BATCH = 2   # skills per AI call


def generate_practice(gaps: list[dict], tree: dict) -> tuple[list[dict], list[str]]:
    skills = skill_map(tree)
    notices: list[str] = []
    items: list[dict] = []
    pending = list(gaps)
    for round_no in range(2):  # one regeneration round for skills lacking 3 verified items
        if not pending:
            break
        raw = []
        for at in range(0, len(pending), PRACTICE_BATCH):
            # small batches: one long reply for 5 skills (~1,800 tokens) was cut off by the small model and lost every item
            batch = pending[at:at + PRACTICE_BATCH]
            avoid = [i["text"] for i in items] + [r["text"] for r in raw]
            system, user, max_tok = prompts.practice_prompt(batch, skills, avoid)
            try:
                # round 2 is only for skills whose questions failed the code check: give them to the stronger model
                op, mdl = ("practice", nexus.model("PRACTICE")) if round_no == 0 else \
                    ("practice_escalated", nexus.model("PRACTICE_STRONG"))
                try:
                    obj = ai_json(op, mdl, system, user, max_tok + 60 * len(batch), salvage="items")
                except nexus.NexusError:
                    if round_no == 0 or mdl == nexus.model("PRACTICE"):
                        raise
                    # the stronger model is unreachable (e.g. refused for this key): retry on the usual one
                    obj = ai_json("practice", nexus.model("PRACTICE"), system, user,
                                  max_tok + 60 * len(batch), salvage="items")
                raw += prompts.normalise_practice(obj)
            except (nexus.NexusError, AIOutputError) as e:
                notices.append(f"Practice generation failed for {', '.join(g['skill_id'] for g in batch)}: {e}")
        wanted = {g["skill_id"] for g in pending}
        for it in raw:
            if it["skill_id"] not in wanted:
                continue
            text, hit = scrub_labels(clean_text(it["text"], 400))
            it["text"] = text
            check = verify_practice_item(it, skills[it["skill_id"]])
            if hit or detect_injection(text):
                check["verified"] = False
                check["reasons"].append("unsafe text")
            hints = []
            for h in it["hints"]:                                    # #9 hint ladder, no answer leakage
                h = scrub_labels(clean_text(h, 150))[0]
                if extras.hint_leaks(h, check["computed_answer"]):
                    check["reasons"].append("a hint gave away the answer and was removed")
                    continue
                hints.append(h)
            band = None
            if check["computed_answer"]:
                band = extras.estimate_band(evaluate(check["computed_answer"]))   # #12
            items.append({"id": "P" + uuid.uuid4().hex[:6], "skill_id": it["skill_id"], "kind": it["kind"],
                          "text": text, "hints": hints, "expression": it["expr"],
                          "model_answer": it["ans"], "answer": check["computed_answer"], "band": band,
                          "verified": check["verified"], "reasons": check["reasons"],
                          "status": "pending", "round": round_no + 1})
        counts = {sid: sum(1 for i in items if i["skill_id"] == sid and i["verified"]) for sid in wanted}
        pending = [g for g in pending if counts[g["skill_id"]] < 3]
    for g in pending:
        notices.append(f"Fewer than 3 verified items for {g['skill_id']}; instructor may regenerate.")
    return items, notices


def grade_practice(items: list[dict], responses: dict) -> list[dict]:
    """responses: {item_id: "3/4"} or {item_id: {"answer": "...", "estimate": band, "spoken": transcript}}."""
    out = []
    for it in items:
        if it["status"] != "approved" or it["id"] not in responses:
            continue
        r = responses[it["id"]]
        if isinstance(r, dict):
            ans, est, spoken = r.get("answer"), r.get("estimate"), r.get("spoken")
        else:
            ans, est, spoken = r, None, None
        v = None
        if ans not in (None, ""):
            v, _ = parse_answer(clean_text(str(ans), 20))
        if v is None and spoken:                                   # #23 spoken answers
            v = extras.parse_spoken(clean_text(str(spoken), 120))
            if v is None:  # could not understand the speech: no evidence, not a wrong answer
                out.append({"id": it["id"], "skill_id": it["skill_id"], "correct": None, "answer": None, "heard": None,
                            "message": "We could not understand that as a number - please type your answer."})
                continue
        ok = v is not None and it["answer"] is not None and v == evaluate(it["answer"])
        res = {"id": it["id"], "skill_id": it["skill_id"], "correct": ok,
               "answer": it["answer"] if not ok else None, "heard": fmt(v) if (spoken and v is not None) else None}
        if est in extras.BANDS:
            res["estimate_ok"] = est == it.get("band")
        out.append(res)
    return out


def mastery_summary(history: dict[str, list[bool]]) -> dict:
    stuck_after = _env_int("STUCK_ATTEMPTS", 10)
    return {sid: extras.mastery_state(h, 3, stuck_after) for sid, h in history.items()}


# ------------------------------------------------------------------ feedback
def check_explanation(text: str, practice: list[dict]) -> tuple[str, list[str]]:
    """#28: remove sentences with wrong arithmetic or that give away a practice answer."""
    flags = []
    sentences = re.split(r"(?<=[.!?।])\s+", text)
    keep = []
    for s in sentences:
        bad = extras.check_arithmetic_claims(s)
        leak = extras.leaks_answer(s, practice)
        if bad:
            flags.append(f"removed incorrect calculation: {bad[0]}")
        elif leak:
            flags.append("removed a sentence that gave away a practice answer")
        else:
            keep.append(s)
    return " ".join(keep).strip(), flags


def generate_feedback(gaps: list[dict], tree: dict, tag: str, practice: list[dict] | None = None,
                      lang: str = "en") -> dict:
    skills = skill_map(tree)
    practice = [p for p in (practice or []) if p["status"] == "approved"]
    notices = []
    system, user, max_tok = prompts.feedback_prompt(gaps, skills, lang) if prompts.version() == "v2" \
        else prompts.feedback_prompt(gaps, skills)
    try:
        fb = prompts.normalise_feedback(ai_json("feedback", nexus.model("FEEDBACK"), system, user, max_tok))
    except (nexus.NexusError, AIOutputError) as e:
        notices.append(f"Explanation generation failed ({e}); showing skill descriptions instead.")
        fb = {"explanations": [{"skill_id": g["skill_id"], "text": f"Let's practise: {skills[g['skill_id']]['name']}. "
                                + (g.get("misconception_desc") or "")} for g in gaps],
              "audio_script": "You have some fraction skills to practise. Work through the approved questions one step at a time."}
    gap_by = {g["skill_id"]: g for g in gaps}
    exps = []
    for e in fb["explanations"]:
        g = gap_by.get(e["skill_id"])
        if not g:
            continue
        t, _ = scrub_labels(clean_text(e["text"], 700))
        t, flags = check_explanation(t, practice)
        desc = g.get("misconception_desc")
        if lang == "en" and desc and not t.lower().startswith("many learners think"):   # #13 refutation format
            t = f"Many learners think this works: “{desc}”. It does not. {t}".strip()
        exps.append({"skill_id": e["skill_id"], "skill_name": skills[e["skill_id"]]["name"], "text": t,
                     "checks": flags, "visual": g.get("visual"), "worked_steps": g.get("worked_steps", []),
                     "simplified": []})
        notices += flags
    script, _ = scrub_labels(clean_text(fb["audio_script"], 500))
    script, sflags = check_explanation(script, practice)
    notices += sflags
    audio_file = synthesise(script, notices) if script else None
    return {"lang": lang, "explanations": exps, "audio_script": script, "audio_file": audio_file, "notices": notices}


def simplify_explanation(exp: dict, gap: dict, tree: dict, practice: list[dict]) -> tuple[str, list[str]]:
    """#24: simpler re-explanation (caller enforces max 2)."""
    skills = skill_map(tree)
    previous = exp["simplified"][-1] if exp["simplified"] else exp["text"]
    system, user, max_tok = prompts.simplify_prompt(skills[exp["skill_id"]]["name"], gap.get("misconception_desc") or "-",
                                                    previous, len(exp["simplified"]) + 1)
    obj = ai_json("simplify", nexus.model("FEEDBACK"), system, user, max_tok)
    t, _ = scrub_labels(clean_text(str(obj.get("t") or ""), 400))
    return check_explanation(t, [p for p in practice if p["status"] == "approved"])


def teachback(audio: tuple[bytes, str, str], gap: dict, tree: dict) -> dict:
    """#20: learner explains the fix aloud; Whisper transcribes; cheap model checks the key idea."""
    skills = skill_map(tree)
    heard = read_reflection(audio)
    if heard["error"] or len(heard["text"]) < 5:
        return {"transcript": heard["text"], "ok": None, "feedback": "We could not hear that clearly - please try again."}
    key_idea = (gap.get("worked_steps") or [skills[gap["skill_id"]]["name"]])[0]
    system, user, max_tok = prompts.teachback_prompt(skills[gap["skill_id"]]["name"], key_idea, heard["text"])
    try:
        obj = ai_json("teachback", nexus.model("FEEDBACK"), system, user, max_tok)
    except (nexus.NexusError, AIOutputError):
        return {"transcript": heard["text"], "ok": None, "feedback": "Saved for your teacher to listen to."}
    praise = scrub_labels(clean_text(str(obj.get("praise") or ""), 120))[0]
    missing = scrub_labels(clean_text(str(obj.get("missing") or ""), 150))[0]
    ok = bool(obj.get("ok"))
    return {"transcript": heard["text"], "ok": ok, "injection": heard["injection"],
            "feedback": (praise + " " if praise else "") + ("" if ok else f"Try to include: {missing or key_idea}")}


def synthesise(script: str, notices: list[str]) -> str | None:
    """TTS with a content-hash cache (#30): the same script, voice and model are synthesised once."""
    voice, mdl, speed = os.getenv("TTS_VOICE", "Joanna"), nexus.model("TTS"), os.getenv("TTS_SPEED", "0.9")
    name = "tts_" + hashlib.sha256(f"{mdl}|{voice}|{speed}|{script}".encode()).hexdigest()[:24] + ".mp3"
    path = AUDIO_DIR / name
    if path.exists():
        return name
    try:
        audio = nexus.speak(script)
    except nexus.NexusError as e:
        notices.append(f"Audio feedback unavailable: {e}")
        return None
    AUDIO_DIR.mkdir(parents=True, exist_ok=True)
    path.write_bytes(audio)
    return name


# ------------------------------------------------------------------ reassessment / learning plan
def _skill_state(graded: list[dict]) -> dict[str, str]:
    """Per skill: 'ok', 'gap' or 'no_evidence' (all answers missing or rapid guesses)."""
    state: dict[str, list[str]] = {}
    for g in graded:
        state.setdefault(g["skill"], []).append(g["status"])
    out = {}
    for sid, sts in state.items():
        real = [s for s in sts if s not in ("missing", "rapid_guess")]
        if not real:
            out[sid] = "no_evidence"
        elif all(s == "correct" for s in real):
            out[sid] = "ok"
        else:
            out[sid] = "gap"
    return out


def update_plan(tree: dict, first: dict, second: dict, first_gaps: list[dict],
                mastery: dict | None = None) -> dict:
    """Deterministic learning-plan update from attempt 1 -> attempt 2."""
    skills = skill_map(tree)
    mastery = mastery or {}
    before, after = _skill_state(first["graded"]), _skill_state(second["graded"])
    gap_before = {g["skill_id"] for g in first_gaps} | {s for s, v in before.items() if v == "gap"}
    mis_after = {f["skill_id"]: f.get("misconception_id") for f in second["findings"]}
    mis_before = {g["skill_id"]: g.get("misconception_id") for g in first_gaps}
    rows = []
    for sid in topo_order(tree):
        if sid not in after and sid not in gap_before:
            continue
        a = after.get(sid, "no_evidence")
        was_gap = sid in gap_before
        if a == "no_evidence":
            status = "needs_evidence"
        elif was_gap and a == "ok":
            status = "resolved"
        elif was_gap and a == "gap":
            status = "persisting"
        elif not was_gap and a == "gap":
            status = "new_gap"
        else:
            status = "secure"
        m = mastery.get(sid) or {}
        rows.append({"skill_id": sid, "skill_name": skills[sid]["name"], "status": status,
                     "misconception_before": mis_before.get(sid), "misconception_now": mis_after.get(sid),
                     "practice_mastered": m.get("mastered"), "stuck": m.get("stuck", False)})
    active = {r["skill_id"] for r in rows if r["status"] in ("persisting", "new_gap")}
    next_steps = []
    for r in rows:
        if r["skill_id"] not in active:
            continue
        pre = sorted(p for p in ancestors(tree, r["skill_id"]) if p in active)
        if pre:
            step = f"Revisit prerequisite {', '.join(pre)} before {r['skill_id']} ({r['skill_name']})."
        elif r["status"] == "persisting":
            step = f"Repeat approved practice for {r['skill_id']} ({r['skill_name']}) and review the explanation."
        else:
            step = f"New gap in {r['skill_id']} ({r['skill_name']}): instructor to confirm and generate practice."
        if r["misconception_now"] and r["misconception_before"] and r["misconception_now"] != r["misconception_before"]:
            step += f" Misconception changed from {r['misconception_before']} to {r['misconception_now']}."
        if r["stuck"]:
            step += " Practice is not working yet - instructor to step in."
        next_steps.append(step)
    for r in rows:
        if r["status"] == "needs_evidence":
            next_steps.append(f"No answer for {r['skill_id']} in attempt 2 - reassess before updating.")
    resolved = [r["skill_id"] for r in rows if r["status"] == "resolved"]
    days = _env_int("RECHECK_DAYS", 7)
    recheck = {"skills": resolved, "due": time.time() + days * 86400, "days": days, "done": False} if resolved else None
    if recheck:
        next_steps.append(f"Re-check {', '.join(resolved)} in {days} day(s) to confirm the gap stays closed.")
    summary = {k: sum(1 for r in rows if r["status"] == k)
               for k in ("resolved", "persisting", "new_gap", "secure", "needs_evidence")}
    return {"skills": rows, "next_steps": next_steps, "summary": summary, "recheck": recheck,
            "score_change": f"{first['score']}/{first['out_of']} -> {second['score']}/{second['out_of']}"}


def run_recheck(key: dict, skills_to_check: list[str], answers: dict) -> dict:
    """#17: one-week re-check for resolved skills, graded against the supplied key (quiz B: see main.recheck_key)."""
    sub = {"quiz_id": key.get("quiz_id"), "questions": [q for q in key["questions"] if q["skill"] in skills_to_check]}
    graded = grade_attempt(sub, {k: clean_text(str(v), 20) for k, v in (answers or {}).items()})
    state = _skill_state(graded)
    return {"graded": graded, "results": {sid: ("retained" if state.get(sid) == "ok" else
                                                "relapsed" if state.get(sid) == "gap" else "needs_evidence")
                                          for sid in skills_to_check}}


def learner_plan(plan: dict, tree: dict) -> dict:
    """The plan as the STUDENT sees it: plain words instead of misconception codes and skill ids, and next steps
    written to the student (the teacher keeps the full plan with codes on the review page)."""
    skills = skill_map(tree)
    say = {m["id"]: m["description"] for s in tree["skills"] for m in s["misconceptions"]}
    name = lambda sid: skills[sid]["name"] if sid in skills else sid
    rows = []
    for r in plan["skills"]:
        active = r["status"] in ("persisting", "new_gap")
        rows.append({"skill_id": r["skill_id"], "skill_name": r["skill_name"], "status": r["status"],
                     "misconception_before": say.get(r["misconception_before"]) if r.get("misconception_before") else None,
                     "misconception_now": say.get(r["misconception_now"]) if r.get("misconception_now") else None,
                     "stuck": bool(r.get("stuck")) and active})       # "teacher alerted" only while the gap is still open
    active = {r["skill_id"] for r in plan["skills"] if r["status"] in ("persisting", "new_gap")}
    steps = []
    for r in plan["skills"]:
        sid = r["skill_id"]
        if sid not in active:
            continue
        pre = sorted(x for x in ancestors(tree, sid) if x in active)
        if pre:
            steps.append(f"Work on {', '.join(name(x) for x in pre)} first: it helps with {r['skill_name']}.")
        elif r["status"] == "persisting":
            steps.append(f"Keep going with {r['skill_name']}: read the explanation again, then try the practice questions.")
        else:
            steps.append(f"{r['skill_name']} is new on your route. Your teacher will add practice questions for it.")
    for r in plan["skills"]:
        if r["status"] == "needs_evidence":
            steps.append(f"You didn't answer the {r['skill_name']} question. Your teacher may ask you to try it.")
    rc = plan.get("recheck")
    if rc:
        names = ", ".join(name(x) for x in rc["skills"])
        steps.append(f"A short re-check of {names} is open now: it makes sure they stay fixed." if not rc.get("days")
                     else f"In {rc['days']} days, a short re-check of {names} makes sure they stay fixed.")
    return {"skills": rows, "next_steps": steps, "summary": plan["summary"], "score_change": plan["score_change"],
            "recheck": plan.get("recheck"), "for_student": True}


def plan_audio_script(plan: dict) -> str:
    s = plan["summary"]
    parts = [f"Your score changed from {plan['score_change'].replace('->', 'to')}."]
    if s["resolved"]:
        parts.append(f"Well done, you closed {s['resolved']} learning gap{'s' if s['resolved'] > 1 else ''}.")
    if s["persisting"] or s["new_gap"]:
        parts.append("There are still a few fraction skills to practise. Your teacher will share the next steps.")
    else:
        parts.append("Keep practising to stay confident.")
    return " ".join(parts)
>>>>>>> b8111aca38283017a86d5229cc53567fb3689b54
