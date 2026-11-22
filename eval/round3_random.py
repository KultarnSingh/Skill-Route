"""Round 3: randomised property checks with freshly generated data (no AI calls).

  python -m eval.round3_random --n 300 --seed 7

For random fraction problems of every operation type this checks that:
  1. the expression evaluator agrees with independent Fraction arithmetic
  2. each injected misconception is detected as exactly that misconception (unambiguous cases)
  3. correct answers in any accepted format are graded correct; wrong ones never are
  4. practice verification accepts the true answer and rejects a perturbed one
  5. worked steps end in the correct result
  6. spoken forms ("x by y", "x over y", ordinal words) parse back to the same value
  7. interleaving never puts the same skill twice in a row when avoidable
  8. the explanation checker flags wrong claims and accepts correct ones
"""
from __future__ import annotations

import argparse
import json
import math
import random
import sys
import time
from fractions import Fraction
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from app import extras  # noqa: E402
from app.engine import detect_misconception, evaluate, fmt, grade_attempt, parse_answer, verify_practice_item  # noqa: E402

NUM_WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"]
ORD = {2: "halves", 3: "thirds", 4: "fourths", 5: "fifths", 6: "sixths", 7: "sevenths", 8: "eighths", 9: "ninths",
       10: "tenths", 12: "twelfths"}


def rand_frac(r, max_den=12):
    d = r.randint(2, max_den)
    n = r.randint(1, d - 1)
    return n, d


def wrong_values(op, a, b, skill):
    """Known misconception -> value, computed independently of the engine."""
    (n1, d1), (n2, d2) = a, b
    out = {}
    if op == "+":
        out["M_ADD_ACROSS"] = Fraction(n1 + n2, d1 + d2)
        if d1 != d2:
            out["M_NUMERATORS_NOT_SCALED"] = Fraction(n1 + n2, math.lcm(d1, d2))
    elif op == "-":
        if d1 != d2:
            out["M_SUB_ACROSS"] = Fraction(n1 - n2, abs(d1 - d2))
            out["M_NUMERATORS_NOT_SCALED"] = Fraction(n1 - n2, math.lcm(d1, d2))
    elif op == "*":
        out["M_MULT_KEEP_DENOMINATOR"] = Fraction(n1 * n2, d2)
        out["M_MULT_KEEP_DENOMINATOR_FIRST"] = Fraction(n1 * n2, d1)   # same misconception, other denominator
        out["M_MULT_DIV_CONFUSION"] = Fraction(n1 * d2, d1 * n2)
    elif op == "/":
        out["M_DIV_NO_RECIPROCAL"] = Fraction(n1 * n2, d1 * d2)
        out["M_RECIPROCAL_WRONG_OPERAND"] = Fraction(d1 * n2, n1 * d2)
    return out


SKILL = {"+": "S6", "-": "S7", "*": "S9", "/": "S10"}
SYM = {"+": "+", "-": "-", "*": "*", "/": "/"}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--n", type=int, default=300)
    ap.add_argument("--seed", type=int, default=7)
    args = ap.parse_args()
    r = random.Random(args.seed)
    stats = {k: [0, 0] for k in ("evaluator", "detector", "grading_formats", "wrong_never_correct", "practice_verify",
                                 "worked_steps", "spoken", "interleave", "claim_checker")}
    ambiguous = 0
    failures = []

    def check(name, ok, info):
        stats[name][1] += 1
        stats[name][0] += bool(ok)
        if not ok and len(failures) < 25:
            failures.append({"check": name, **info})

    t0 = time.time()
    for i in range(args.n):
        op = r.choice("+-*/")
        a, b = rand_frac(r), rand_frac(r)
        if op == "-" and Fraction(*a) <= Fraction(*b):
            a, b = b, a
        if op == "-" and Fraction(*a) == Fraction(*b):
            continue
        expr = f"{a[0]}/{a[1]} {SYM[op]} {b[0]}/{b[1]}"
        A, B = Fraction(*a), Fraction(*b)
        truth = {"+": A + B, "-": A - B, "*": A * B, "/": A / B}[op]
        check("evaluator", evaluate(expr) == truth, {"expr": expr})

        q = {"id": "X", "expression": expr, "answer": fmt(truth), "skill": SKILL[op], "require_simplest": False}
        # 2. detectors
        wv = wrong_values(op, a, b, SKILL[op])
        for mid, val in wv.items():
            collisions = [m for m, v in wv.items() if v == val and m != mid]
            if val == truth or collisions or val <= 0:
                ambiguous += 1
                continue
            got = detect_misconception(q, fmt(val), val, True)
            want = "M_MULT_KEEP_DENOMINATOR" if mid == "M_MULT_KEEP_DENOMINATOR_FIRST" else mid
            check("detector", got == want, {"expr": expr, "wrong": fmt(val), "expected": want, "got": got})
        # 3. accepted formats
        whole, rem = divmod(truth.numerator, truth.denominator)
        formats = [fmt(truth), f"{truth.numerator * 2}/{truth.denominator * 2}"]
        if whole and rem:
            formats.append(f"{whole} {rem}/{truth.denominator}")
        if truth.denominator in (1, 2, 4, 5, 8, 10):
            formats.append(str(float(truth)))
        for f_ in formats:
            g = grade_attempt({"questions": [q]}, {"X": f_})[0]
            check("grading_formats", g["status"] == "correct", {"expr": expr, "given": f_})
        wrong = truth + Fraction(1, r.randint(2, 9))
        g = grade_attempt({"questions": [q]}, {"X": fmt(wrong)})[0]
        check("wrong_never_correct", g["status"] != "correct", {"expr": expr, "given": fmt(wrong)})
        # 4. practice verification
        skill = {"ops": [op]}
        text = f"Work out {expr}."
        ok = verify_practice_item({"text": text, "expr": expr, "ans": fmt(truth)}, skill)
        bad = verify_practice_item({"text": text, "expr": expr, "ans": fmt(wrong)}, skill)
        check("practice_verify", ok["verified"] and not bad["verified"] and bad["computed_answer"] == fmt(truth),
              {"expr": expr})
        # 5. worked steps end in the result
        steps = extras.worked_steps(expr)
        last = steps[-1] if steps else ""
        check("worked_steps", fmt(truth) in last.replace(" ", "") or fmt(truth) in last, {"expr": expr, "last": last})
        # 6. spoken forms
        if truth.denominator in ORD and truth.numerator < len(NUM_WORDS) and truth < 1:
            n, d = truth.numerator, truth.denominator
            for said in (f"{NUM_WORDS[n]} by {NUM_WORDS[d]}" if d < len(NUM_WORDS) else None,
                         f"{n} over {d}", f"{NUM_WORDS[n]} {ORD[d]}"):
                if said:
                    check("spoken", extras.parse_spoken(said) == truth, {"said": said, "want": fmt(truth)})
        # 8. claim checker
        check("claim_checker", extras.check_arithmetic_claims(f"So {expr.replace('*', 'x')} = {fmt(truth)}.") == [],
              {"claim": f"{expr} = {fmt(truth)}"})
        check("claim_checker", extras.check_arithmetic_claims(f"So {expr.replace('*', 'x')} = {fmt(wrong)}.") != [],
              {"claim": f"{expr} = {fmt(wrong)}"})

    # 7. interleave on random quizzes
    for i in range(args.n // 3):
        skills = [r.choice("ABCDEF") for _ in range(r.randint(4, 14))]
        qs = [{"id": f"Q{j}", "skill": s} for j, s in enumerate(skills)]
        order = extras.interleave(qs, f"seed{i}")
        counts = {s: skills.count(s) for s in set(skills)}
        avoidable = max(counts.values()) <= (len(skills) + 1) // 2
        adjacent = any(order[k]["skill"] == order[k + 1]["skill"] for k in range(len(order) - 1))
        check("interleave", (not avoidable) or not adjacent, {"skills": "".join(skills)})
        check("interleave", sorted(q["id"] for q in order) == sorted(q["id"] for q in qs), {"lost_items": True})

    summary = {k: {"passed": v[0], "total": v[1], "pct": round(100 * v[0] / v[1], 1) if v[1] else None}
               for k, v in stats.items()}
    total_p = sum(v[0] for v in stats.values())
    total_t = sum(v[1] for v in stats.values())
    report = {"seed": args.seed, "problems": args.n, "checks_passed": total_p, "checks_total": total_t,
              "ambiguous_skipped": ambiguous, "seconds": round(time.time() - t0, 2), "by_check": summary,
              "first_failures": failures}
    print(json.dumps(report, indent=2))
    out = ROOT / "eval" / "results" / f"round3_random_seed{args.seed}.json"
    out.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print("saved", out.relative_to(ROOT))
    return 0 if total_p == total_t else 1


if __name__ == "__main__":
    sys.exit(main())
