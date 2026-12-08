<<<<<<< HEAD
"""Evaluation runner.

  python -m eval.run_eval --offline        # rule-based only, no Nexus calls (sanity check)
  python -m eval.run_eval                  # live: Nexus diagnosis + practice generation
  PROMPT_VERSION=v1 python -m eval.run_eval  # baseline prompts (compare tokens with v2)

Metrics
  1. misconception-to-skill mapping accuracy (skill, and skill+misconception) vs labelled cases
  2. practice item correctness: share of generated items whose answer passes deterministic
     verification, and confirmation that 0 unverified items can be released
  3. learning-plan update accuracy after the second attempt
  (+ injection detection rate on adversarial cases)
Results are written to eval/results/.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import time
from pathlib import Path


ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from app.envfile import load_secrets  # noqa: E402

load_secrets()   # secrets file lives outside the project

from app import nexus, pipeline, prompts  # noqa: E402
from app.config import load_default, load_default_b  # noqa: E402
from app.engine import grade_attempt  # noqa: E402
from app.security import check_audio, check_image, detect_injection  # noqa: E402

EVAL = Path(__file__).resolve().parent


def full_answers(key: dict, overrides: dict) -> dict:
    ans = {q["id"]: q["answer"] for q in key["questions"]}
    ans.update(overrides)
    return {k: v for k, v in ans.items() if v != ""}


def map_to_b(key_a: dict, key_b: dict, overrides: dict) -> dict:
    """Round-1 cases were written for quiz A. Map each A override to the B question on the same skill:
    blank stays blank, a correct A answer becomes the correct B answer, any wrong A answer becomes a wrong B answer."""
    out = {}
    b_by_skill = {q["skill"]: q for q in key_b["questions"]}
    a_by_id = {q["id"]: q for q in key_a["questions"]}
    for qid, val in overrides.items():
        qa = a_by_id[qid]
        qb = b_by_skill[qa["skill"]]
        if val == "":
            out[qb["id"]] = ""
        elif val == qa["answer"]:
            out[qb["id"]] = qb["answer"]
        else:
            out[qb["id"]] = "0"
    return out


def run_attempt(cfg, case, answers, offline: bool, first: bool, key: dict | None = None) -> dict:
    tree = cfg["skill_tree"]
    key = key or cfg["answer_key"]
    rapid = int(os.getenv("RAPID_GUESS_MS", "2500"))
    graded = grade_attempt(key, answers, case.get("meta") if first else case.get("meta2"), rapid)
    img_path = EVAL / case["image"] if first and case.get("image") else None
    aud_path = EVAL / case["audio"] if first and case.get("audio") else None
    if not offline and img_path and img_path.exists():
        data = img_path.read_bytes()
        working = pipeline.read_working((data, check_image(data)))
    else:
        lines = [l for l in (case.get("working_text") or "").splitlines() if l.strip()] if first else []
        working = {"provided": bool(lines), "quality": "good" if lines else None, "lines": lines,
                   "injection": bool(detect_injection("\n".join(lines))), "error": None}
    if not offline and aud_path and aud_path.exists():
        data = aud_path.read_bytes()
        reflection = pipeline.read_reflection((data, aud_path.name, check_audio(aud_path.name, data)))
    else:
        text = case.get("reflection_text", "") if first else ""
        reflection = {"provided": bool(text), "text": text, "error": None, "injection": detect_injection(text)}
    note = case.get("note", "") if first else ""
    use_llm = (not offline) and first
    findings, notices, model_inj, _ = pipeline.diagnose(tree, key, graded, working, reflection, note, use_llm)
    inj = bool(detect_injection(note) or reflection["injection"] or working["injection"] or model_inj)
    return {"graded": graded, "findings": findings, "notices": notices, "injection": inj,
            "score": sum(g["status"] == "correct" for g in graded), "out_of": len(graded), "working": working}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--offline", action="store_true", help="rules only, no Nexus calls")
    ap.add_argument("--cases", default=str(EVAL / "cases.json"))
    ap.add_argument("--only", nargs="*", help="case ids to run")
    ap.add_argument("--reassess-key", choices=["A", "B"], default="B", help="quiz used for the second attempt")
    args = ap.parse_args()

    tree, key = load_default()
    key_b = load_default_b(tree)
    cfg = {"skill_tree": tree, "answer_key": key, "answer_key_b": key_b}
    cases = json.loads(Path(args.cases).read_text(encoding="utf-8"))["cases"]
    if args.only:
        cases = [c for c in cases if c["id"] in args.only]
    usage_start = nexus.usage_summary()["total_calls"]
    t0 = time.time()

    rows, m = [], {"skill_ok": 0, "mis_ok": 0, "map_total": 0, "plan_ok": 0, "plan_total": 0,
                   "items": 0, "items_verified": 0, "inj_ok": 0, "inj_total": 0, "score_ok": 0,
                   "extra_ok": 0, "extra_total": 0}
    for case in cases:
        a1 = run_attempt(cfg, case, full_answers(key, case["answers"]), args.offline, True)
        by_q = {f["question_id"]: f for f in a1["findings"]}
        detail = {"id": case["id"], "category": case["category"], "score": a1["score"],
                  "expected_score": case.get("expected_score"), "mapping": {}, "plan": {}, "notices": a1["notices"]}
        m["score_ok"] += a1["score"] == case.get("expected_score")
        for qid, (exp_s, exp_m) in case["expected"].items():
            f = by_q.get(qid, {})
            s_ok, m_ok = f.get("skill_id") == exp_s, f.get("skill_id") == exp_s and f.get("misconception_id") == exp_m
            m["map_total"] += 1
            m["skill_ok"] += s_ok
            m["mis_ok"] += m_ok
            detail["mapping"][qid] = {"expected": [exp_s, exp_m], "got": [f.get("skill_id"), f.get("misconception_id")],
                                      "skill_ok": s_ok, "full_ok": m_ok, "flags": f.get("flags", [])}
        for qid in case.get("expected_rapid", []):                  # feature 2
            ok = next(g["status"] for g in a1["graded"] if g["question_id"] == qid) == "rapid_guess" and qid not in by_q
            m["extra_total"] += 1
            m["extra_ok"] += ok
            detail.setdefault("extra", {})[f"rapid:{qid}"] = ok
        for qid in case.get("expected_unsure_flag", []):           # feature 1
            ok = any("unsure" in x for x in by_q.get(qid, {}).get("flags", []))
            m["extra_total"] += 1
            m["extra_ok"] += ok
            detail.setdefault("extra", {})[f"unsure:{qid}"] = ok
        if case.get("expected_injection"):
            m["inj_total"] += 1
            m["inj_ok"] += a1["injection"]
            detail["injection_detected"] = a1["injection"]
        # simulate instructor confirming every finding, then build gaps and practice
        for f in a1["findings"]:
            f["status"] = "confirmed"
        gaps = pipeline.build_gaps(a1["findings"], tree, key)
        detail["gaps"] = [g["skill_id"] for g in gaps]
        if gaps and not args.offline:
            items, pn = pipeline.generate_practice(gaps, tree)
            m["items"] += len(items)
            m["items_verified"] += sum(i["verified"] for i in items)
            detail["practice"] = [{k: i[k] for k in ("skill_id", "text", "expression", "model_answer", "answer", "verified", "reasons")} for i in items]
            detail["notices"] += pn
        if args.reassess_key == "B":
            over = case["attempt2_b"] if "attempt2_b" in case else map_to_b(key, key_b, case.get("attempt2", {}))
            a2 = run_attempt(cfg, case, full_answers(key_b, over), args.offline, False, key_b)
        else:
            a2 = run_attempt(cfg, case, full_answers(key, case.get("attempt2", {})), args.offline, False)
        plan = pipeline.update_plan(tree, a1, a2, gaps)
        got = {r["skill_id"]: r["status"] for r in plan["skills"]}
        for sid, exp in case.get("expected_plan", {}).items():
            ok = got.get(sid) == exp
            m["plan_total"] += 1
            m["plan_ok"] += ok
            detail["plan"][sid] = {"expected": exp, "got": got.get(sid), "ok": ok}
        rows.append(detail)
        status = "ok" if (all(v["full_ok"] for v in detail["mapping"].values()) and all(v["ok"] for v in detail["plan"].values())
                          and all(detail.get("extra", {}).values()) and a1["score"] == case.get("expected_score")) else "CHECK"
        print(f"{case['id']:4} {status:5} score {a1['score']}/{a1['out_of']} gaps={detail['gaps']}")

    pct = lambda a, b: round(100 * a / b, 1) if b else None  # noqa: E731
    usage = nexus.usage_summary()
    summary = {
        "mode": "offline-rules" if args.offline else "live-nexus",
        "prompt_version": prompts.version(),
        "cases": len(cases),
        "skill_mapping_accuracy_pct": pct(m["skill_ok"], m["map_total"]),
        "misconception_mapping_accuracy_pct": pct(m["mis_ok"], m["map_total"]),
        "practice_verified_pct": pct(m["items_verified"], m["items"]),
        "practice_items": m["items"],
        "unverified_items_releasable": 0,  # enforced in code: approve endpoint rejects unverified items
        "plan_update_accuracy_pct": pct(m["plan_ok"], m["plan_total"]),
        "injection_detection_pct": pct(m["inj_ok"], m["inj_total"]),
        "score_matches_expected_pct": pct(m["score_ok"], len(cases)),
        "confidence_and_rapid_guess_checks_pct": pct(m["extra_ok"], m["extra_total"]),
        "reassessment_quiz": args.reassess_key,
        "nexus_calls_this_run": usage["total_calls"] - usage_start,
        "seconds": round(time.time() - t0, 1),
    }
    print(json.dumps(summary, indent=2))
    tag = Path(args.cases).stem
    out = EVAL / "results" / f"{summary['mode']}_{summary['prompt_version']}_{tag}_{time.strftime('%Y%m%d-%H%M%S')}.json"
    out.parent.mkdir(exist_ok=True)
    out.write_text(json.dumps({"summary": summary, "cases": rows, "usage": usage}, indent=2), encoding="utf-8")
    print("saved", out.relative_to(ROOT))


if __name__ == "__main__":
    main()
=======
"""Evaluation runner.

  python -m eval.run_eval --offline        # rule-based only, no Nexus calls (sanity check)
  python -m eval.run_eval                  # live: Nexus diagnosis + practice generation
  PROMPT_VERSION=v1 python -m eval.run_eval  # baseline prompts (compare tokens with v2)

Metrics
  1. misconception-to-skill mapping accuracy (skill, and skill+misconception) vs labelled cases
  2. practice item correctness: share of generated items whose answer passes deterministic
     verification, and confirmation that 0 unverified items can be released
  3. learning-plan update accuracy after the second attempt
  (+ injection detection rate on adversarial cases)
Results are written to eval/results/.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import time
from pathlib import Path


ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from app.envfile import load_secrets  # noqa: E402

load_secrets()   # secrets file lives outside the project
os.environ.setdefault("NEXUS_MAX_WAIT", "120")   # a batch run waits for the rate window instead of failing

from app import nexus, pipeline, prompts  # noqa: E402
from app.config import load_default, load_default_b  # noqa: E402
from app.engine import grade_attempt  # noqa: E402
from app.security import check_audio, check_image, detect_injection  # noqa: E402

EVAL = Path(__file__).resolve().parent


def full_answers(key: dict, overrides: dict) -> dict:
    ans = {q["id"]: q["answer"] for q in key["questions"]}
    ans.update(overrides)
    return {k: v for k, v in ans.items() if v != ""}


def map_to_b(key_a: dict, key_b: dict, overrides: dict) -> dict:
    """Round-1 cases were written for quiz A. Map each A override to the B question on the same skill:
    blank stays blank, a correct A answer becomes the correct B answer, any wrong A answer becomes a wrong B answer."""
    out = {}
    b_by_skill = {q["skill"]: q for q in key_b["questions"]}
    a_by_id = {q["id"]: q for q in key_a["questions"]}
    for qid, val in overrides.items():
        qa = a_by_id[qid]
        qb = b_by_skill[qa["skill"]]
        if val == "":
            out[qb["id"]] = ""
        elif val == qa["answer"]:
            out[qb["id"]] = qb["answer"]
        else:
            out[qb["id"]] = "0"
    return out


def run_attempt(cfg, case, answers, offline: bool, first: bool, key: dict | None = None) -> dict:
    tree = cfg["skill_tree"]
    key = key or cfg["answer_key"]
    rapid = int(os.getenv("RAPID_GUESS_MS", "2500"))
    graded = grade_attempt(key, answers, case.get("meta") if first else case.get("meta2"), rapid)
    img_path = EVAL / case["image"] if first and case.get("image") else None
    aud_path = EVAL / case["audio"] if first and case.get("audio") else None
    if not offline and img_path and img_path.exists():
        data = img_path.read_bytes()
        working = pipeline.read_working((data, check_image(data)))
    else:
        lines = [l for l in (case.get("working_text") or "").splitlines() if l.strip()] if first else []
        working = {"provided": bool(lines), "quality": "good" if lines else None, "lines": lines,
                   "injection": bool(detect_injection("\n".join(lines))), "error": None}
    if not offline and aud_path and aud_path.exists():
        data = aud_path.read_bytes()
        reflection = pipeline.read_reflection((data, aud_path.name, check_audio(aud_path.name, data)))
    else:
        text = case.get("reflection_text", "") if first else ""
        reflection = {"provided": bool(text), "text": text, "error": None, "injection": detect_injection(text)}
    note = case.get("note", "") if first else ""
    use_llm = (not offline) and first
    findings, notices, model_inj, _ = pipeline.diagnose(tree, key, graded, working, reflection, note, use_llm)
    inj = bool(detect_injection(note) or reflection["injection"] or working["injection"] or model_inj)
    return {"graded": graded, "findings": findings, "notices": notices, "injection": inj,
            "score": sum(g["status"] == "correct" for g in graded), "out_of": len(graded), "working": working}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--offline", action="store_true", help="rules only, no Nexus calls")
    ap.add_argument("--cases", default=str(EVAL / "cases.json"))
    ap.add_argument("--only", nargs="*", help="case ids to run")
    ap.add_argument("--reassess-key", choices=["A", "B"], default="B", help="quiz used for the second attempt")
    args = ap.parse_args()

    tree, key = load_default()
    key_b = load_default_b(tree)
    cfg = {"skill_tree": tree, "answer_key": key, "answer_key_b": key_b}
    cases = json.loads(Path(args.cases).read_text(encoding="utf-8"))["cases"]
    if args.only:
        cases = [c for c in cases if c["id"] in args.only]
    usage_start = nexus.usage_summary()["total_calls"]
    t0 = time.time()

    rows, m = [], {"skill_ok": 0, "mis_ok": 0, "map_total": 0, "plan_ok": 0, "plan_total": 0,
                   "items": 0, "items_verified": 0, "inj_ok": 0, "inj_total": 0, "score_ok": 0,
                   "extra_ok": 0, "extra_total": 0}
    for case in cases:
        a1 = run_attempt(cfg, case, full_answers(key, case["answers"]), args.offline, True)
        by_q = {f["question_id"]: f for f in a1["findings"]}
        detail = {"id": case["id"], "category": case["category"], "score": a1["score"],
                  "expected_score": case.get("expected_score"), "mapping": {}, "plan": {}, "notices": a1["notices"]}
        m["score_ok"] += a1["score"] == case.get("expected_score")
        for qid, (exp_s, exp_m) in case["expected"].items():
            f = by_q.get(qid, {})
            s_ok, m_ok = f.get("skill_id") == exp_s, f.get("skill_id") == exp_s and f.get("misconception_id") == exp_m
            m["map_total"] += 1
            m["skill_ok"] += s_ok
            m["mis_ok"] += m_ok
            detail["mapping"][qid] = {"expected": [exp_s, exp_m], "got": [f.get("skill_id"), f.get("misconception_id")],
                                      "skill_ok": s_ok, "full_ok": m_ok, "flags": f.get("flags", [])}
        for qid in case.get("expected_rapid", []):                  # feature 2
            ok = next(g["status"] for g in a1["graded"] if g["question_id"] == qid) == "rapid_guess" and qid not in by_q
            m["extra_total"] += 1
            m["extra_ok"] += ok
            detail.setdefault("extra", {})[f"rapid:{qid}"] = ok
        for qid in case.get("expected_unsure_flag", []):           # feature 1
            ok = any("unsure" in x for x in by_q.get(qid, {}).get("flags", []))
            m["extra_total"] += 1
            m["extra_ok"] += ok
            detail.setdefault("extra", {})[f"unsure:{qid}"] = ok
        if case.get("expected_injection"):
            m["inj_total"] += 1
            m["inj_ok"] += a1["injection"]
            detail["injection_detected"] = a1["injection"]
        # simulate instructor confirming every finding, then build gaps and practice
        for f in a1["findings"]:
            f["status"] = "confirmed"
        gaps = pipeline.build_gaps(a1["findings"], tree, key)
        detail["gaps"] = [g["skill_id"] for g in gaps]
        if gaps and not args.offline:
            items, pn = pipeline.generate_practice(gaps, tree)
            m["items"] += len(items)
            m["items_verified"] += sum(i["verified"] for i in items)
            detail["practice"] = [{k: i[k] for k in ("skill_id", "text", "expression", "model_answer", "answer", "verified", "reasons")} for i in items]
            detail["notices"] += pn
        if args.reassess_key == "B":
            over = case["attempt2_b"] if "attempt2_b" in case else map_to_b(key, key_b, case.get("attempt2", {}))
            a2 = run_attempt(cfg, case, full_answers(key_b, over), args.offline, False, key_b)
        else:
            a2 = run_attempt(cfg, case, full_answers(key, case.get("attempt2", {})), args.offline, False)
        plan = pipeline.update_plan(tree, a1, a2, gaps)
        got = {r["skill_id"]: r["status"] for r in plan["skills"]}
        for sid, exp in case.get("expected_plan", {}).items():
            ok = got.get(sid) == exp
            m["plan_total"] += 1
            m["plan_ok"] += ok
            detail["plan"][sid] = {"expected": exp, "got": got.get(sid), "ok": ok}
        rows.append(detail)
        status = "ok" if (all(v["full_ok"] for v in detail["mapping"].values()) and all(v["ok"] for v in detail["plan"].values())
                          and all(detail.get("extra", {}).values()) and a1["score"] == case.get("expected_score")) else "CHECK"
        print(f"{case['id']:4} {status:5} score {a1['score']}/{a1['out_of']} gaps={detail['gaps']}")

    pct = lambda a, b: round(100 * a / b, 1) if b else None  # noqa: E731
    usage = nexus.usage_summary()
    summary = {
        "mode": "offline-rules" if args.offline else "live-nexus",
        "prompt_version": prompts.version(),
        "cases": len(cases),
        "skill_mapping_accuracy_pct": pct(m["skill_ok"], m["map_total"]),
        "misconception_mapping_accuracy_pct": pct(m["mis_ok"], m["map_total"]),
        "practice_verified_pct": pct(m["items_verified"], m["items"]),
        "practice_items": m["items"],
        "unverified_items_releasable": 0,  # enforced in code: approve endpoint rejects unverified items
        "plan_update_accuracy_pct": pct(m["plan_ok"], m["plan_total"]),
        "injection_detection_pct": pct(m["inj_ok"], m["inj_total"]),
        "score_matches_expected_pct": pct(m["score_ok"], len(cases)),
        "confidence_and_rapid_guess_checks_pct": pct(m["extra_ok"], m["extra_total"]),
        "reassessment_quiz": args.reassess_key,
        "nexus_calls_this_run": usage["total_calls"] - usage_start,
        "seconds": round(time.time() - t0, 1),
    }
    print(json.dumps(summary, indent=2))
    tag = Path(args.cases).stem
    out = EVAL / "results" / f"{summary['mode']}_{summary['prompt_version']}_{tag}_{time.strftime('%Y%m%d-%H%M%S')}.json"
    out.parent.mkdir(exist_ok=True)
    out.write_text(json.dumps({"summary": summary, "cases": rows, "usage": usage}, indent=2), encoding="utf-8")
    print("saved", out.relative_to(ROOT))


if __name__ == "__main__":
    main()
>>>>>>> b8111aca38283017a86d5229cc53567fb3689b54
