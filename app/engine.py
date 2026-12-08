"""Deterministic fraction engine.

Everything here is plain application code (no AI): safe expression evaluation,
grading against the answer key, rule-based misconception detection and
verification of AI-generated practice answers.
"""
from __future__ import annotations

import ast
import math
import unicodedata
import re
from fractions import Fraction

MAX_EXPR_LEN = 80

_MIXED = re.compile(r"(?<![\d/])(\d+)\s+(\d+)/(\d+)")
_FRAC = re.compile(r"(?<![\d/])(\d+)/(\d+)(?![\d/])")
_ANSWER = re.compile(r"^\s*(-?)\s*(?:(\d+)\s+)?(\d+)(?:\s*/\s*(\d+))?\s*$")


class ExprError(ValueError):
    pass


def normalise_expression(expr: str) -> str:
    """Turn '1 1/2 + 3/4 ÷ 1/2' into '(1+(1/2)) + (3/4) / (1/2)' so each
    fraction literal is atomic and division between fractions is unambiguous."""
    if not isinstance(expr, str) or not expr.strip():
        raise ExprError("empty expression")
    if len(expr) > MAX_EXPR_LEN:
        raise ExprError("expression too long")
    s = expr.replace("÷", "/").replace("×", "*").replace("−", "-")
    s = re.sub(r"(?<=[\d\s)])[xX](?=[\s\d(])", "*", s)
    s = re.sub(r"\bof\b", "*", s)
    s = _MIXED.sub(lambda m: f"({m.group(1)}+{m.group(2)}/{m.group(3)})", s)
    s = _FRAC.sub(lambda m: f"({m.group(1)}/{m.group(2)})", s)
    return s


_ALLOWED_FUNCS = {"max": max, "min": min}


def _eval(node, depth=0):
    if depth > 30:
        raise ExprError("expression too deep")
    if isinstance(node, ast.Expression):
        return _eval(node.body, depth + 1)
    if isinstance(node, ast.Constant) and isinstance(node.value, int) and not isinstance(node.value, bool):
        if node.value > 10**6:
            raise ExprError("number too large")
        return Fraction(node.value)
    if isinstance(node, ast.UnaryOp) and isinstance(node.op, (ast.USub, ast.UAdd)):
        v = _eval(node.operand, depth + 1)
        return -v if isinstance(node.op, ast.USub) else v
    if isinstance(node, ast.BinOp) and isinstance(node.op, (ast.Add, ast.Sub, ast.Mult, ast.Div)):
        a, b = _eval(node.left, depth + 1), _eval(node.right, depth + 1)
        if isinstance(node.op, ast.Add):
            return a + b
        if isinstance(node.op, ast.Sub):
            return a - b
        if isinstance(node.op, ast.Mult):
            return a * b
        if b == 0:
            raise ExprError("division by zero")
        return a / b
    if (isinstance(node, ast.Call) and isinstance(node.func, ast.Name)
            and node.func.id in _ALLOWED_FUNCS and not node.keywords and 2 <= len(node.args) <= 4):
        return _ALLOWED_FUNCS[node.func.id](_eval(a, depth + 1) for a in node.args)
    raise ExprError(f"unsupported syntax: {type(node).__name__}")


def evaluate(expr: str) -> Fraction:
    try:
        tree = ast.parse(normalise_expression(expr), mode="eval")
    except SyntaxError as e:
        raise ExprError("invalid expression") from e
    return _eval(tree)


def expression_ops(expr: str) -> set[str]:
    """Operators that appear *between operands* (fraction-literal slashes don't count)."""
    tree = ast.parse(normalise_expression(expr), mode="eval")
    ops: set[str] = set()
    for n in ast.walk(tree):
        if isinstance(n, ast.BinOp):
            is_literal = (isinstance(n.op, ast.Div) and isinstance(n.left, ast.Constant)
                          and isinstance(n.right, ast.Constant))
            if not is_literal:
                ops.add({ast.Add: "+", ast.Sub: "-", ast.Mult: "*", ast.Div: "/"}[type(n.op)])
        elif isinstance(n, ast.Call) and isinstance(n.func, ast.Name):
            ops.add(n.func.id)
    return ops


_VULGAR = re.compile(r"(\d)([¼-¾⅐-⅞])")      # "1½" -> "1 ½" before NFKC turns ½ into 1⁄2


def normalise_answer(text) -> str:
    """Postel's law: accept answers the way students type them - ½, 1½, 3÷4, the fraction slash ⁄, full-width digits -
    and turn them into the plain form the grader reads. Anything still unclear is rejected as before."""
    t = _VULGAR.sub(r"\1 \2", str(text).strip())
    t = unicodedata.normalize("NFKC", t)
    return re.sub(r"\s*[⁄∕÷]\s*", "/", t).strip()


def parse_answer(text: str):
    """Parse a learner answer: integer, a/b, mixed 'w a/b', or a short decimal.
    Returns (Fraction|None, is_simplest: bool)."""
    if text is None:
        return None, False
    t = normalise_answer(text)
    if not t or len(t) > 20:
        return None, False
    m = _ANSWER.match(t)
    if m:
        neg, whole, num, den = m.groups()
        num_i = int(num)
        if den is None:
            if whole:  # "1 2" is not a number
                return None, False
            v = Fraction(num_i)
            return (-v if neg else v), True
        den_i = int(den)
        if den_i == 0:
            return None, False
        v = Fraction(num_i, den_i) + (int(whole) if whole else 0)
        simplest = math.gcd(num_i, den_i) == 1 and (not whole or num_i < den_i)
        return (-v if neg else v), simplest
    if re.fullmatch(r"-?\d+\.\d{1,6}", t):
        return Fraction(t), True
    return None, False


def fmt(v: Fraction) -> str:
    return str(v.numerator) if v.denominator == 1 else f"{v.numerator}/{v.denominator}"


# ---------------------------------------------------------------- grading
def grade_attempt(answer_key: dict, answers: dict, meta: dict | None = None, rapid_ms: int = 0) -> list[dict]:
    """Grade strictly against the supplied answer key.

    meta (optional) = {qid: {"conf": "sure"|"unsure", "ms": time spent in milliseconds}}.
    A wrong answer given faster than `rapid_ms` is marked 'rapid_guess' (no evidence, feature #2)."""
    results = []
    meta = meta or {}
    for q in answer_key["questions"]:
        raw = (answers or {}).get(q["id"], "")
        raw = "" if raw is None else str(raw).strip()
        correct = Fraction(q["answer"])
        value, simplest = parse_answer(raw)
        m = meta.get(q["id"]) or {}
        conf = m.get("conf") if m.get("conf") in ("sure", "unsure") else None
        try:
            ms = int(m["ms"]) if m.get("ms") is not None else None
            if ms is not None and not 0 <= ms <= 3_600_000:   # negative or absurd timings are ignored
                ms = None
        except (TypeError, ValueError):
            ms = None
        if not raw:
            status = "missing"
        elif value is None:
            status = "unparseable"
        elif value == correct and (simplest or not q.get("require_simplest")):
            status = "correct"
        elif rapid_ms and ms is not None and 0 <= ms < rapid_ms:
            status = "rapid_guess"
        else:
            status = "incorrect"
        results.append({"question_id": q["id"], "skill": q["skill"], "expression": q["expression"],
                        "expected": q["answer"], "given": raw, "status": status, "confidence": conf, "ms": ms,
                        "rule_misconception": detect_misconception(q, raw, value, simplest) if status == "incorrect" else None})
    return results


# ---------------------------------------------------------------- rule-based detectors
def _operands(expr: str):
    """For simple binary expressions return (op, a, b) as Fractions plus the raw literals."""
    s = normalise_expression(expr)
    tree = ast.parse(s, mode="eval").body
    if isinstance(tree, ast.Call):
        a, b = (_eval(x) for x in tree.args[:2])
        return tree.func.id, a, b, tree.args
    if (isinstance(tree, ast.BinOp) and isinstance(tree.op, ast.Div)
            and isinstance(tree.left, ast.Constant) and isinstance(tree.right, ast.Constant)):
        return None, _eval(tree), None, [tree]  # a single fraction literal, e.g. "12/18"
    if isinstance(tree, ast.BinOp):
        op = {ast.Add: "+", ast.Sub: "-", ast.Mult: "*", ast.Div: "/"}[type(tree.op)]
        return op, _eval(tree.left), _eval(tree.right), [tree.left, tree.right]
    return None, _eval(tree), None, [tree]


def _is_mixed_node(node) -> bool:
    return isinstance(node, ast.BinOp) and isinstance(node.op, ast.Add) and isinstance(node.left, ast.Constant)


def _lit(node):
    """(numerator, denominator) of a literal node as written (unreduced)."""
    if isinstance(node, ast.BinOp) and isinstance(node.op, ast.Div):
        return node.left.value, node.right.value
    if isinstance(node, ast.Constant):
        return node.value, 1
    return None


def _across(op, l1, l2):
    """Value a learner gets by applying op straight across numerators and denominators."""
    (n1, d1), (n2, d2) = l1, l2
    if op == "+":
        return Fraction(n1 + n2, d1 + d2)
    dd = abs(d1 - d2)
    return Fraction(n1 - n2, dd) if dd else None


def detect_misconception(q: dict, raw: str, value, simplest: bool):
    """Return a misconception id if the wrong answer matches a known error pattern."""
    if value is None:
        return None
    correct = Fraction(q["answer"])
    if value == correct and not simplest:
        return "M_NOT_SIMPLIFIED"
    try:
        op, a, b, nodes = _operands(q["expression"])
    except Exception:
        return None
    skill = q["skill"]

    if op is None:  # simplification question like "12/18"
        lit = _lit(nodes[0])
        if lit and value == correct:
            return "M_NOT_SIMPLIFIED"
        if lit:
            n, d = lit
            for k in range(1, min(n, d)):
                if value == Fraction(n - k, d - k):
                    return "M_SIMPLIFY_SUBTRACT"
            if value != correct and value == Fraction(n, d):
                return "M_NOT_SIMPLIFIED"
        return None

    # mixed numbers: check whole part dropped
    if any(_is_mixed_node(n) for n in nodes):
        parts = []
        for n in nodes:
            if _is_mixed_node(n):
                parts.append((n.left.value, _eval(n.right), _lit(n.right)))
            else:
                parts.append((0, _eval(n), _lit(n)))
        frac_only = {"+": parts[0][1] + parts[1][1], "-": parts[0][1] - parts[1][1]}.get(op)
        if frac_only is not None and value == frac_only:
            return "M_MIXED_WHOLE_DROPPED"
        l1, l2 = parts[0][2], parts[1][2]
        if l1 and l2 and op in "+-":
            whole = parts[0][0] + (parts[1][0] if op == "+" else -parts[1][0])
            across = _across(op, l1, l2)
            if across is not None and value == whole + across:
                return "M_ADD_ACROSS"
        return "M_MIXED_CONVERSION" if skill == "S8" else None

    l1, l2 = _lit(nodes[0]), _lit(nodes[1])
    if op in ("max", "min"):
        target = max(a, b) if op == "max" else min(a, b)
        other = b if target == a else a
        lo, lt = (l2, l1) if target == a else (l1, l2)
        if value == other and lo and lt:
            if lo[1] > lt[1]:
                return "M_COMPARE_BY_DENOMINATOR"
            if lo[0] > lt[0]:
                return "M_COMPARE_BY_NUMERATOR"
            return "M_COMPARE_BY_DENOMINATOR"
        return None
    if not (l1 and l2):
        return None
    (n1, d1), (n2, d2) = l1, l2

    if op in "+-":
        sign = 1 if op == "+" else -1
        across = _across(op, l1, l2)
        if across is not None and value == across:
            return "M_ADD_ACROSS" if op == "+" else "M_SUB_ACROSS"
        if d1 != d2:
            l = math.lcm(d1, d2)
            for den in {l, d1 * d2}:
                if value == Fraction(n1 + sign * n2, den):
                    return "M_NUMERATORS_NOT_SCALED"
        return None

    if op == "*":
        if skill in ("S12", "S2") or d2 == 1 or d1 == 1:  # fraction of a quantity / scaling
            frac, qty = ((n1, d1), n2) if d2 == 1 else ((n2, d2), n1)
            if skill == "S2" and value == frac[0]:
                return "M_EQUIV_NUMERATOR_UNCHANGED"
            if skill == "S2" and value == frac[0] + (qty - frac[1]):
                return "M_EQUIV_ADDITIVE"
            if value == Fraction(qty, frac[1]):
                return "M_OF_ONLY_DIVIDES"
            if value == Fraction(qty * frac[1], frac[0]):
                return "M_OF_INVERTED"
            return None
        if value in (Fraction(n1 * n2, d1), Fraction(n1 * n2, d2)):
            return "M_MULT_KEEP_DENOMINATOR"
        if value in (Fraction(n1 * d2, d1 * n2), Fraction(d1 * n2, n1 * d2)):
            return "M_MULT_DIV_CONFUSION"
        return None

    if op == "/":
        if value == Fraction(n1 * n2, d1 * d2) or (n1 % n2 == 0 and d1 % d2 == 0 and value == Fraction(n1 // n2, d1 // d2)):
            return "M_DIV_NO_RECIPROCAL"
        if value == Fraction(d1 * n2, n1 * d2):
            return "M_RECIPROCAL_WRONG_OPERAND"
    return None


# ---------------------------------------------------------------- practice verification
_NUM_TOKEN = re.compile(r"\d+")
# a number at the start of an answer followed only by a short unit word, e.g. "1/2 liter", "2 1/4 kg", "9 ladoos"
_LEAD_NUMBER = re.compile(r"^\s*(-?\s*(?:\d+\s+)?\d+(?:\s*/\s*\d+)?|-?\d+\.\d{1,6})\s+[A-Za-z]{1,12}\.?\s*$")


def verify_practice_item(item: dict, skill: dict) -> dict:
    """Verify an AI-generated practice item. The answer shown to learners is
    always the one computed here, never the model's."""
    reasons = []
    expr, text, claimed = item.get("expr", ""), item.get("text", ""), item.get("ans", "")
    # tolerate two harmless model habits (live eval 22 Nov 2026): "x = y" in the expression (keep the calculation side)
    # and units after the answer ("1/2 liter"). Every check below still runs on what remains.
    if isinstance(expr, str) and expr.count("=") == 1:
        expr = expr.split("=")[0].strip()
    if isinstance(claimed, str) and parse_answer(claimed)[0] is None:
        lead = _LEAD_NUMBER.match(claimed)
        if lead:
            claimed = lead.group(1)
    computed = None
    try:
        computed = evaluate(expr)
    except ExprError as e:
        reasons.append(f"expression not computable: {e}")
    if computed is not None:
        cv, _ = parse_answer(str(claimed))
        if cv is None:
            reasons.append("model answer not parseable")
        elif cv != computed:
            reasons.append(f"model answer {claimed} != computed {fmt(computed)}")
        needed = set(skill.get("ops") or [])
        if needed and not (needed & expression_ops(expr)):
            reasons.append(f"expression does not exercise required operation {sorted(needed)}")
        text_nums = set(_NUM_TOKEN.findall(text))
        missing = [n for n in _NUM_TOKEN.findall(expr) if n not in text_nums]
        if missing:
            reasons.append(f"numbers {missing} in expression are not in the question text")
        if any(int(d) > 100 for d in re.findall(r"/(\d+)", expr)):
            reasons.append("denominator too large for level")
    return {"verified": not reasons, "computed_answer": fmt(computed) if computed is not None else None,
            "reasons": reasons}
