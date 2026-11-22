"""Deterministic helpers for the additional features (no AI here).

Feature numbers refer to FEATURES.md.
"""
from __future__ import annotations

import ast
import hashlib
import math
import re
from fractions import Fraction

from .engine import ExprError, _lit, evaluate, fmt, normalise_expression, parse_answer

# ------------------------------------------------------------------ #11 visuals (bar model / number line)
def visual_for(expression: str) -> dict | None:
    """Data the browser needs to draw bar models / a number line for an expression.
    Returns fractions as [num, den] pairs as written, plus the computed result."""
    try:
        tree = ast.parse(normalise_expression(expression), mode="eval").body
        result = evaluate(expression)
    except (ExprError, SyntaxError):
        return None
    parts, op = [], None
    if isinstance(tree, ast.Call):
        op = tree.func.id
        nodes = tree.args
    elif isinstance(tree, ast.BinOp) and not (isinstance(tree.left, ast.Constant) and isinstance(tree.right, ast.Constant)):
        op = {ast.Add: "+", ast.Sub: "-", ast.Mult: "×", ast.Div: "÷"}[type(tree.op)]
        nodes = [tree.left, tree.right]
    else:
        nodes = [tree]
    for n in nodes:
        lit = _lit(n)
        if lit:
            parts.append(list(lit))
        else:
            try:
                v = Fraction(compile_eval(n))
                parts.append([v.numerator, v.denominator])
            except Exception:
                return None
    common = math.lcm(*[p[1] for p in parts], result.denominator) if parts else result.denominator
    return {"parts": parts, "op": op, "result": [result.numerator, result.denominator],
            "common_denominator": common if common <= 60 else None}


def compile_eval(node) -> Fraction:
    from .engine import _eval
    return _eval(node)


# ------------------------------------------------------------------ #14 worked steps + fading
def worked_steps(expression: str) -> list[str]:
    """Step-by-step working for simple binary fraction expressions."""
    try:
        tree = ast.parse(normalise_expression(expression), mode="eval").body
        result = evaluate(expression)
    except (ExprError, SyntaxError):
        return []
    if not isinstance(tree, ast.BinOp):
        if isinstance(tree, ast.Call):
            a, b = (compile_eval(x) for x in tree.args[:2])
            l = math.lcm(a.denominator, b.denominator)
            return [f"Write both with denominator {l}: {a.numerator * l // a.denominator}/{l} and {b.numerator * l // b.denominator}/{l}",
                    f"Compare the numerators: the larger fraction is {fmt(max(a, b))}"]
        return [f"Simplify: answer {fmt(result)}"]
    a, b = compile_eval(tree.left), compile_eval(tree.right)
    if isinstance(tree.op, (ast.Add, ast.Sub)):
        sign = "+" if isinstance(tree.op, ast.Add) else "-"
        l = math.lcm(a.denominator, b.denominator)
        na, nb = a.numerator * l // a.denominator, b.numerator * l // b.denominator
        top = na + nb if sign == "+" else na - nb
        steps = [f"Find a common denominator: LCM of {a.denominator} and {b.denominator} is {l}",
                 f"Rewrite: {fmt(a)} = {na}/{l} and {fmt(b)} = {nb}/{l}",
                 f"{'Add' if sign == '+' else 'Subtract'} only the numerators: {na} {sign} {nb} = {top}, so {top}/{l}"]
        if Fraction(top, l) != Fraction(top, l).limit_denominator(l) or math.gcd(abs(top), l) > 1:
            steps.append(f"Simplify: {top}/{l} = {fmt(result)}")
        return steps
    if isinstance(tree.op, ast.Mult):
        return [f"Multiply the numerators: {a.numerator} × {b.numerator} = {a.numerator * b.numerator}",
                f"Multiply the denominators: {a.denominator} × {b.denominator} = {a.denominator * b.denominator}",
                f"Simplify: {a.numerator * b.numerator}/{a.denominator * b.denominator} = {fmt(result)}"]
    if isinstance(tree.op, ast.Div):
        return [f"Keep the first fraction: {fmt(a)}",
                f"Flip the divisor: {fmt(b)} becomes {fmt(1 / b) if b else '?'}",
                f"Multiply: {fmt(a)} × {fmt(1 / b) if b else '?'} = {fmt(result)}"]
    return []


def faded(steps: list[str], mastery_streak: int) -> list[dict]:
    """Hide the last 0/1/2 steps as the learner's correct streak grows."""
    hide = min(len(steps) - 1, max(0, mastery_streak)) if steps else 0
    hide = min(hide, 2)
    return [{"text": s, "hidden": i >= len(steps) - hide} for i, s in enumerate(steps)]


# ------------------------------------------------------------------ #12 estimate band
BANDS = ("less_than_half", "half_to_one", "more_than_one")


def estimate_band(value: Fraction) -> str:
    if value < Fraction(1, 2):
        return "less_than_half"
    if value <= 1:
        return "half_to_one"
    return "more_than_one"


# ------------------------------------------------------------------ #22/#23 spoken answers
_UNITS = {"zero": 0, "one": 1, "a": 1, "an": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7,
          "eight": 8, "nine": 9, "ten": 10, "eleven": 11, "twelve": 12, "thirteen": 13, "fourteen": 14,
          "fifteen": 15, "sixteen": 16, "seventeen": 17, "eighteen": 18, "nineteen": 19, "twenty": 20,
          "thirty": 30, "forty": 40, "fifty": 50, "hundred": 100}
_ORD = {"half": 2, "halves": 2, "third": 3, "thirds": 3, "fourth": 4, "fourths": 4, "quarter": 4, "quarters": 4,
        "fifth": 5, "fifths": 5, "sixth": 6, "sixths": 6, "seventh": 7, "sevenths": 7, "eighth": 8, "eighths": 8,
        "ninth": 9, "ninths": 9, "tenth": 10, "tenths": 10, "twelfth": 12, "twelfths": 12, "fifteenth": 15,
        "fifteenths": 15, "twentieth": 20, "twentieths": 20}
HINDI_FRACTIONS = {"aadha": Fraction(1, 2), "adha": Fraction(1, 2), "aadhi": Fraction(1, 2), "pav": Fraction(1, 4),
                   "paav": Fraction(1, 4), "paun": Fraction(3, 4), "pauna": Fraction(3, 4), "sawa": Fraction(5, 4),
                   "sava": Fraction(5, 4), "dedh": Fraction(3, 2), "derh": Fraction(3, 2), "dhai": Fraction(5, 2),
                   "dhaai": Fraction(5, 2)}
HINDI_GLOSSARY = [("aadha", "1/2"), ("pav", "1/4"), ("paun", "3/4"), ("sawa", "1 1/4"), ("dedh", "1 1/2"), ("dhai", "2 1/2")]


def _num(tokens: list[str]) -> int | None:
    if not tokens:
        return None
    total = 0
    for t in tokens:
        if t.isdigit():
            total += int(t)
        elif t in _UNITS:
            total += _UNITS[t]
        else:
            return None
    return total


def parse_spoken(text: str) -> Fraction | None:
    """'three by four', 'three over four', 'three fourths', 'one and a half', 'dedh' -> Fraction."""
    if not text:
        return None
    t = text.lower().strip()
    t = re.sub(r"[^a-z0-9/ \-]", " ", t).replace("-", " ")
    t = re.sub(r"\b(the|answer|is|my|it|its|equals|equal|to|um|uh)\b", " ", t)
    t = re.sub(r"\s+", " ", t).strip()
    if not t:
        return None
    v, _ = parse_answer(t)
    if v is not None:
        return v
    if t in HINDI_FRACTIONS:
        return HINDI_FRACTIONS[t]
    words = t.split()
    # "<whole> and <fraction>"
    if "and" in words:
        k = words.index("and")
        whole = _num(words[:k])
        rest = parse_spoken(" ".join(words[k + 1:]))
        if whole is not None and rest is not None and rest < 1:
            return whole + rest
    for sep in ("by", "over", "upon", "divided"):
        if sep in words:
            k = words.index(sep)
            right = [w for w in words[k + 1:] if w != "by"]
            n, d = _num(words[:k]), _num(right)
            if n is not None and d:
                return Fraction(n, d)
    if words[-1] in _ORD:
        n = _num(words[:-1]) if len(words) > 1 else 1
        if n is not None:
            return Fraction(n, _ORD[words[-1]])
    n = _num(words)
    return Fraction(n) if n is not None else None


# ------------------------------------------------------------------ #28 explanation checker
_CLAIM = re.compile(r"((?:\d+\s+)?\d+(?:/\d+)?)\s*([+\-×x*÷/])\s*((?:\d+\s+)?\d+(?:/\d+)?)\s*=\s*(\d+(?:\s+\d+/\d+|/\d+)?)")


def check_arithmetic_claims(text: str) -> list[str]:
    """Find statements like '1/2 + 1/3 = 5/6' and verify them in code. Returns wrong claims.
    Claims phrased as the misconception ('think 1/2 + 1/3 = 2/5') are allowed when marked as wrong."""
    bad = []
    for m in _CLAIM.finditer(text or ""):
        a, op, b, c = m.groups()
        # look back to the start of the current sentence for words that mark the claim as the misconception
        start = max(text.rfind(ch, 0, m.start()) for ch in ".!?।\n") + 1
        before = text[start:m.start()].lower()
        if any(w in before for w in ("think", "wrong", "not ", "mistake", "incorrect", "instead of", "believe", "might write")):
            continue
        op = {"x": "*", "×": "*", "÷": "/"}.get(op, op)
        try:
            lhs = evaluate(f"{a} {op} {b}") if op != "/" else evaluate(a) / evaluate(b)
            rhs, _ = parse_answer(c)
        except (ExprError, ZeroDivisionError):
            continue
        if rhs is not None and lhs != rhs:
            bad.append(m.group(0))
    return bad


def leaks_answer(text: str, practice: list[dict]) -> list[str]:
    """Practice items whose expression and computed answer both appear in the text."""
    leaked = []
    norm = re.sub(r"\s+", "", (text or "").replace("×", "*").replace("÷", "/"))
    for p in practice:
        ans = p.get("answer")
        if not ans:
            continue
        nums = re.findall(r"\d+/\d+|\d+", p.get("expression", ""))
        if nums and all(n in norm for n in nums) and f"={ans}" in norm:
            leaked.append(p["id"])
    return leaked


def hint_leaks(hint: str, answer: str | None) -> bool:
    if not answer or not hint:
        return False
    return bool(re.search(rf"(?<![\d/]){re.escape(answer)}(?![\d/])", hint))


# ------------------------------------------------------------------ #15 interleaving
def interleave(questions: list[dict], seed: str) -> list[dict]:
    """Deterministic order where consecutive questions avoid the same skill when possible."""
    key = lambda s: hashlib.sha256(f"{seed}|{s}".encode()).hexdigest()  # noqa: E731
    by_skill: dict[str, list[dict]] = {}
    for q in sorted(questions, key=lambda q: key(q["id"])):
        by_skill.setdefault(q["skill"], []).append(q)
    out: list[dict] = []
    while any(by_skill.values()):
        last = out[-1]["skill"] if out else None
        options = [s for s, qs in by_skill.items() if qs and s != last] or [s for s, qs in by_skill.items() if qs]
        # always take from the skill with most questions left, so equal skills never end up adjacent
        pick = max(options, key=lambda s: (len(by_skill[s]), key(s)))
        out.append(by_skill[pick].pop(0))
    return out


# ------------------------------------------------------------------ #18/#19 mastery + stuck
def mastery_state(history: list[bool], streak_needed: int = 3, stuck_after: int = 10) -> dict:
    """history: chronological list of correct/incorrect practice results for one skill."""
    best = run = 0
    for ok in history:
        run = run + 1 if ok else 0
        best = max(best, run)
    mastered = best >= streak_needed
    return {"attempts": len(history), "current_streak": run, "mastered": mastered,
            "stuck": (not mastered) and len(history) >= stuck_after}
