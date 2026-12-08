"""Compare two Nexus models on the misconception-diagnosis operation.

  python -m eval.compare_models --models gpt-4.1-nano gpt-oss-20b

For each model: misconception accuracy on labelled cases, mean input/output tokens, mean latency.
Writes eval/results/model_comparison_<ts>.json and prints a markdown table for PROMPTS.md / evidence.
"""
from __future__ import annotations

import argparse
import json
import os
import statistics
import sys
import time
from pathlib import Path


ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from app.envfile import load_secrets  # noqa: E402

load_secrets()   # secrets file lives outside the project

from app import nexus, pipeline, prompts  # noqa: E402
from app.config import load_default  # noqa: E402
from app.engine import grade_attempt  # noqa: E402
from eval.run_eval import full_answers  # noqa: E402

EVAL = Path(__file__).resolve().parent


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--models", nargs="+", default=["gpt-4.1-nano", "gpt-oss-20b"])
    args = ap.parse_args()
    tree, key = load_default()
    cases = [c for c in json.loads((EVAL / "cases.json").read_text(encoding="utf-8"))["cases"] if c["expected"]]
    report = {}
    for mdl in args.models:
        ok = total = 0
        tin, tout, lat, fails = [], [], [], 0
        for c in cases:
            graded = grade_attempt(key, full_answers(key, c["answers"]))
            lines = [l for l in c.get("working_text", "").splitlines() if l.strip()]
            system, user, max_tok = prompts.diagnosis_prompt(tree, key, graded, lines, c.get("reflection_text", ""), c.get("note", ""))
            try:
                text, usage = nexus.chat("compare_diagnosis", mdl, system, user, max_tok)
                raw = prompts.normalise_diagnosis(nexus.parse_json(text))
            except Exception as e:  # count invalid JSON / API errors as failures
                fails += 1
                print(f"{mdl} {c['id']}: failed ({e})")
                raw = {"findings": []}
                usage = None
            if usage:
                tin.append(usage["input_tokens"]); tout.append(usage["output_tokens"]); lat.append(usage["latency_ms"])
            # score the raw model answer (no rule fallback) so the comparison reflects the model itself
            by_q = {f["question_id"]: f for f in raw["findings"]}
            for qid, (s, m) in c["expected"].items():
                total += 1
                f = by_q.get(qid, {})
                ok += f.get("skill_id") == s and (f.get("misconception_id") or None) == m
        report[mdl] = {"accuracy_pct": round(100 * ok / total, 1), "failures": fails, "cases": len(cases),
                       "mean_input_tokens": round(statistics.mean(tin)) if tin else None,
                       "mean_output_tokens": round(statistics.mean(tout)) if tout else None,
                       "mean_latency_ms": round(statistics.mean(lat)) if lat else None}
    print("\n| Model | Accuracy | Mean in tok | Mean out tok | Mean latency ms | Failures |\n|---|---|---|---|---|---|")
    for mdl, r in report.items():
        print(f"| {mdl} | {r['accuracy_pct']}% | {r['mean_input_tokens']} | {r['mean_output_tokens']} | {r['mean_latency_ms']} | {r['failures']} |")
    out = EVAL / "results" / f"model_comparison_{prompts.version()}_{time.strftime('%Y%m%d-%H%M%S')}.json"
    out.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print("saved", out.relative_to(ROOT))


if __name__ == "__main__":
    main()
