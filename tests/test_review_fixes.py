"""Fixes from the December 2026 test pass: one report row per student, unique class names, a student-facing plan
in plain words, new second-attempt gaps reach the teacher, Undo for a removed practice question, the re-check uses
quiz B, and the demo's stand-in AI answers the current diagnosis prompt."""
import json
import re

from fastapi.testclient import TestClient

from app import config, pipeline, prompts
from tests.test_app import all_correct
from tests.test_attacks import H, c, released  # noqa: F401  (fixture re-export)


def _reassess(c, aid, answers):
    return c.post(f"/api/learner/assessments/{aid}/reassess", data={"answers": json.dumps(answers)})


def _new_gap_in_s2(c):
    """Released attempt (gaps S6, S10), then a second attempt that is right everywhere except the S2 question."""
    aid = released(c)
    s2 = next(q["id"] for q in config.load_default_b(config.load_default()[0])["questions"] if q["skill"] == "S2")
    r = _reassess(c, aid, all_correct("B") | {s2: "1/99"})
    assert r.status_code == 200, r.text
    return aid


# ------------------------------------------------------------------ reports: one row per student
def test_heatmap_has_one_row_per_student_not_per_submission(c):
    for _ in range(2):
        c.post("/api/assessments", data={"answers": json.dumps(all_correct() | {"Q1": "2/5"}),
                                         "learner_alias": "Asha", "student_uid": "S1001"})
    c.post("/api/assessments", data={"answers": json.dumps(all_correct() | {"Q1": "2/5"}),
                                     "learner_alias": "Ravi", "student_uid": "S1002"})
    d = c.get("/api/instructor/heatmap", headers=H).json()
    assert sorted(r["student_uid"] for r in d["grid"]) == ["S1001", "S1002"]
    s6 = next(g for g in d["groups"] if g["skill_id"] == "S6")
    assert len(s6["learners"]) == 2


# ------------------------------------------------------------------ classes: names must be unique
def test_class_names_are_unique_ignoring_case_and_spaces(c):
    first = c.post("/api/instructor/classes", json={"name": "8B Fractions", "roster": "S1001"}, headers=H)
    assert first.status_code == 200
    for dup in ("8B Fractions", "8b fractions", "  8B   Fractions "):
        r = c.post("/api/instructor/classes", json={"name": dup, "roster": ""}, headers=H)
        assert r.status_code == 409 and "already exists" in r.json()["detail"], dup
    other = c.post("/api/instructor/classes", json={"name": "8C Fractions", "roster": ""}, headers=H).json()
    clash = c.put(f"/api/instructor/classes/{other['id']}", json={"name": "8b FRACTIONS"}, headers=H)
    assert clash.status_code == 409
    same = c.put(f"/api/instructor/classes/{first.json()['id']}", json={"name": "8B Fractions", "roster": "S1001"}, headers=H)
    assert same.status_code == 200           # saving a class under its own name is fine


# ------------------------------------------------------------------ the student's plan is in plain words
def test_student_plan_has_no_codes_but_the_teacher_plan_keeps_them(c):
    aid = _new_gap_in_s2(c)
    lv = c.get(f"/api/learner/assessments/{aid}").json()
    plan = lv["plan"]
    shown = json.dumps([[r["skill_name"], r["misconception_before"], r["misconception_now"]] for r in plan["skills"]]
                       + plan["next_steps"])                     # everything the page prints (skill_id is a data key)
    assert plan["for_student"] is True
    assert not re.search(r"\bM_[A-Z_]+\b", shown), shown
    assert not re.search(r"\bS\d{1,2}\b", shown), shown
    assert "instructor" not in shown.lower()
    teacher = c.get(f"/api/instructor/assessments/{aid}", headers=H).json()["plan"]
    assert any(r["misconception_before"] == "M_ADD_ACROSS" for r in teacher["skills"])


def test_teacher_alerted_only_shows_while_the_gap_is_open():
    tree = config.load_default()[0]
    plan = {"skills": [{"skill_id": "S6", "skill_name": "x", "status": "resolved", "misconception_before": "M_ADD_ACROSS",
                        "misconception_now": None, "stuck": True},
                       {"skill_id": "S7", "skill_name": "y", "status": "persisting", "misconception_before": None,
                        "misconception_now": None, "stuck": True}],
            "summary": {}, "score_change": "1/10 -> 2/10", "recheck": None}
    rows = pipeline.learner_plan(plan, tree)["skills"]
    assert [r["stuck"] for r in rows] == [False, True]
    assert rows[0]["misconception_before"] and not rows[0]["misconception_before"].startswith("M_")


# ------------------------------------------------------------------ a new gap from the second attempt
def test_new_gap_waits_for_the_teacher_instead_of_an_empty_practice_page(c):
    aid = _new_gap_in_s2(c)
    route = {r["skill_id"]: r for r in c.get(f"/api/learner/assessments/{aid}").json()["route"]}
    assert route["S2"]["state"] == "waiting" and route["S2"]["fresh_items"] == 0
    full = c.get(f"/api/instructor/assessments/{aid}", headers=H).json()
    assert "S2" in full["needs_practice"]
    fixed = {r["skill_id"] for r in full["plan"]["skills"] if r["status"] == "resolved"}
    assert fixed and not fixed & set(full["needs_practice"])     # a skill fixed on the second attempt needs nothing
    row = next(r for r in c.get("/api/instructor/assessments", headers=H).json() if r["id"] == aid)
    assert "S2" in row["needs_practice"]
    # the teacher can now write questions for the new gap, approve them, and the student can practise
    c.fake.practice_reply = {"items": [
        {"s": "S2", "k": "std", "t": "Fill in: 3/4 = ?/12", "x": "12 * 3/4", "a": "9", "h": "multiply top and bottom by 3"},
        {"s": "S2", "k": "mistake", "t": "Kiran wrote 2/3 = 2/9. Find ?: 2/3 = ?/9", "x": "9 * 2/3", "a": "6", "h": "times 3"},
        {"s": "S2", "k": "compare", "t": "Riya says 1/5 = 4/20, Aman says 1/20. Fill in 1/5 = ?/20", "x": "20 * 1/5", "a": "4",
         "h": "times 4"}]}
    r = c.post(f"/api/instructor/assessments/{aid}/practice/regenerate", json={"skill_id": "S2"}, headers=H)
    assert r.status_code == 200, r.text
    new = [p for p in r.json()["practice"] if p["skill_id"] == "S2" and p["verified"]]
    assert new
    c.post(f"/api/instructor/assessments/{aid}/practice", headers=H,
           json={"decisions": [{"id": p["id"], "action": "approve"} for p in new]})
    route = {r["skill_id"]: r for r in c.get(f"/api/learner/assessments/{aid}").json()["route"]}
    assert route["S2"]["state"] == "detour" and route["S2"]["fresh_items"] == len(new)
    assert "S2" not in c.get(f"/api/instructor/assessments/{aid}", headers=H).json()["needs_practice"]


# ------------------------------------------------------------------ Undo for a removed practice question
def test_removed_practice_question_can_be_put_back(c):
    aid = c.post("/api/assessments", data={"answers": json.dumps(all_correct() | {"Q1": "2/5"}),
                                           "learner_alias": "Asha", "student_uid": "S1001"}).json()["id"]
    full = c.get(f"/api/instructor/assessments/{aid}", headers=H).json()
    c.post(f"/api/instructor/assessments/{aid}/findings", headers=H,
           json={"decisions": [{"id": f["id"], "action": "confirm"} for f in full["attempt1"]["findings"]]})
    p = next(x for x in c.get(f"/api/instructor/assessments/{aid}", headers=H).json()["practice"] if x["verified"])
    url = f"/api/instructor/assessments/{aid}/practice"
    assert c.post(url, headers=H, json={"decisions": [{"id": p["id"], "action": "restore"}]}).status_code == 409  # not removed
    c.post(url, headers=H, json={"decisions": [{"id": p["id"], "action": "reject"}]})
    r = c.post(url, headers=H, json={"decisions": [{"id": p["id"], "action": "restore"}]})
    assert r.status_code == 200
    back = next(x for x in r.json()["practice"] if x["id"] == p["id"])
    assert back["status"] == "pending"
    assert any(e["action"] == "practice_restored" for e in r.json()["audit"])


# ------------------------------------------------------------------ the re-check uses quiz B
def test_recheck_asks_quiz_b_questions_not_the_quiz_a_ones_whose_answers_were_shown(c):
    aid = released(c)
    _reassess(c, aid, all_correct("B"))
    lv = c.get(f"/api/learner/assessments/{aid}").json()
    ids = [q["id"] for q in lv["recheck"]["questions"]]
    assert ids and all(i.startswith("B") for i in ids), ids
    assert lv["recheck"]["names"] and not any(re.fullmatch(r"S\d+", n) for n in lv["recheck"]["names"])
    r = c.post(f"/api/learner/assessments/{aid}/recheck",
               json={"responses": {q: all_correct("B")[q] for q in ids}})
    assert r.status_code == 200 and set(r.json()["results"].values()) == {"retained"}


# ------------------------------------------------------------------ the demo's stand-in AI
def test_demo_stand_in_answers_the_current_diagnosis_prompt():
    import tests.demo_server as demo
    tree, key = config.load_default()
    graded = [{"question_id": "Q1", "status": "incorrect", "skill": "S6", "expression": "1/2 + 1/3", "expected": "5/6",
               "given": "2/5", "rule_misconception": "M_ADD_ACROSS", "confidence": "sure"}]
    system, user, _ = prompts.diagnosis_prompt(tree, key, graded, [], "", "")
    body = {"messages": [{"role": "system", "content": system}, {"role": "user", "content": user}]}
    out = TestClient(demo.fake).post("/v1/chat/completions", json=body).json()
    found = json.loads(out["choices"][0]["message"]["content"])
    assert found.get("f") and found["f"][0]["q"] == "Q1", found


# ------------------------------------------------------------------ live practice: long replies were cut off
def test_a_cut_off_practice_reply_keeps_its_complete_items():
    from app import nexus
    cut = '```json\n{"items":[{"s":"S6","t":"a","x":"1/2","a":"1/2","h":["x"]},\n {"s":"S6","t":"b","x":"1/3","a":"1/3","h":[]},{"s":"S7","t":"c","x":"1/'
    assert [i["t"] for i in nexus.salvage_list(cut, "items")] == ["a", "b"]
    assert nexus.salvage_list('{"other": 1', "items") == []


def test_practice_for_many_skills_is_asked_in_small_batches(monkeypatch):
    tree = config.load_default()[0]
    asked = []

    def fake_ai_json(op, mdl, system, user, max_tokens, salvage=None):
        sids = [g["s"] for g in json.loads(user.split("\n")[0][len("GAPS="):])]
        asked.append(sids)
        if "S10" in sids:
            raise pipeline.AIOutputError("practice: model returned invalid JSON twice")
        return {"items": []}

    monkeypatch.setattr(pipeline, "ai_json", fake_ai_json)
    gaps = [{"skill_id": s} for s in ("S3", "S6", "S7", "S10", "S11")]
    _, notices = pipeline.generate_practice(gaps, tree)
    assert all(len(b) <= pipeline.PRACTICE_BATCH for b in asked)
    assert {s for b in asked for s in b} == {"S3", "S6", "S7", "S10", "S11"}
    assert any("S7, S10" in n for n in notices) and ["S11"] in asked   # one failed batch does not stop the others


def test_skills_left_short_are_retried_on_the_stronger_model(monkeypatch):
    from app import nexus
    tree = config.load_default()[0]
    calls = []

    def fake_ai_json(op, mdl, system, user, max_tokens, salvage=None):
        calls.append((op, mdl))
        return {"items": []}                   # nothing usable: every skill stays short

    monkeypatch.setattr(pipeline, "ai_json", fake_ai_json)
    pipeline.generate_practice([{"skill_id": "S6"}], tree)
    assert calls == [("practice", nexus.model("PRACTICE")), ("practice_escalated", nexus.model("PRACTICE_STRONG"))]


def test_if_the_stronger_model_is_refused_the_second_try_uses_the_usual_one(monkeypatch):
    from app import nexus
    tree = config.load_default()[0]
    calls = []
    monkeypatch.setenv("MODEL_PRACTICE_STRONG", "other-strong-model")

    def fake_ai_json(op, mdl, system, user, max_tokens, salvage=None):
        calls.append(op)
        if op == "practice_escalated":
            raise nexus.NexusError("Nexus call failed for practice_escalated: HTTP 401: the AI service refused model x")
        return {"items": []}

    monkeypatch.setattr(pipeline, "ai_json", fake_ai_json)
    _, notices = pipeline.generate_practice([{"skill_id": "S6"}], tree)
    assert calls == ["practice", "practice_escalated", "practice"]
    assert not any("failed" in n for n in notices)
