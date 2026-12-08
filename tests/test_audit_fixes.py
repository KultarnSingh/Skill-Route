"""Regression tests for the deep-audit findings (AUDIT.md), so each fix stays fixed."""
import inspect
import json

import pytest

from app import engine, main, pipeline, store
from app.config import load_default
from app.security import AUDIO_MAX, IMAGE_MAX
from tests.test_attacks import H, c  # noqa: F401  (fixture re-export)

ROOT = main.ROOT


# M1 ---------------------------------------------------------------- slow AI work never runs on the event loop
@pytest.mark.parametrize("endpoint,worker", [(main.submit, main._submit_work), (main.practice_by_voice, main._voice_work),
                                             (main.teach_back, main._teachback_work), (main.reassess, main._reassess_work)])
def test_ai_endpoints_hand_their_work_to_a_thread(endpoint, worker):
    src = inspect.getsource(inspect.unwrap(endpoint))
    assert f"await run_in_threadpool({worker.__name__}" in src
    assert not inspect.iscoroutinefunction(worker)                       # the worker itself is plain, blocking code
    assert "pipeline." not in src.split("run_in_threadpool")[0].split("read_uploads")[-1]


def test_gateway_forwards_to_nexus_in_a_thread():
    src = (ROOT / "gateway" / "gateway.py").read_text(encoding="utf-8")
    assert src.count("await run_in_threadpool(_forward,") == 3 and "r = _forward(" not in src


# S1 ---------------------------------------------------------------- reading never rewrites the data file
def test_reads_do_not_rewrite_the_data_file(c, monkeypatch):
    c.get("/api/quiz")                                                    # first run creates the default content
    saves = []
    monkeypatch.setattr(store, "save", lambda state: saves.append(1))
    c.get("/api/quiz")
    c.get("/api/quiz?quiz_id=QZ-DEFAULT")
    c.post("/api/learner/start", json={"learner_alias": "Asha", "student_uid": "S1001"})
    c.get("/api/instructor/config", headers=H)
    assert saves == []


# S2 ---------------------------------------------------------------- a trivial AI quote is not evidence
def test_one_character_quote_does_not_mark_correct_working():
    tree, key = load_default()
    q = key["questions"][0]
    graded = engine.grade_attempt(key, {q["id"]: "2/5"})
    working = ["1/2 + 1/3", "= 3/6 + 2/6", "= 5/6", "check: 1 whole is 6/6"]
    raw = {"findings": [{"question_id": q["id"], "skill_id": q["skill"], "misconception_id": "", "description": "x",
                         "confidence": 0.9, "evidence": [{"source": "working", "quote": "6"}]}]}
    f = pipeline.validate_findings(raw, graded, tree, working, "")[0]
    assert f["working_line_refs"] == [] and "model evidence could not be traced to learner data" in f["flags"]
    raw["findings"][0]["evidence"] = [{"source": "working", "quote": "= 3/6 + 2/6"}]
    assert pipeline.validate_findings(raw, graded, tree, working, "")[0]["working_line_refs"] == [1]


# S5 ---------------------------------------------------------------- the form's own limits fit in one request
def test_request_cap_fits_a_full_photo_and_recording():
    assert main.MAX_BODY >= IMAGE_MAX + AUDIO_MAX + 64 * 1024


# S8 ---------------------------------------------------------------- every rule-detector family, on classic mistakes
_KEYS = {q["id"]: q for f in ("fractions_answer_key.json", "fractions_answer_key_b.json")
         for q in json.loads((ROOT / "data" / f).read_text(encoding="utf-8"))["questions"]}


@pytest.mark.parametrize("qid,answer,expected", [
    ("Q1", "2/5", "M_ADD_ACROSS"), ("Q1", "2/6", "M_NUMERATORS_NOT_SCALED"),
    ("Q4", "10/16", "M_SIMPLIFY_SUBTRACT"), ("Q4", "6/9", "M_NOT_SIMPLIFIED"), ("Q4", "12/18", "M_NOT_SIMPLIFIED"),
    ("Q8", "7/6", "M_MIXED_WHOLE_DROPPED"), ("Q8", "1 3/5", "M_ADD_ACROSS"),
    ("Q7", "4/7", "M_COMPARE_BY_DENOMINATOR"),
    ("Q5", "6/5", "M_MULT_KEEP_DENOMINATOR"),
    ("Q6", "3/8", "M_DIV_NO_RECIPROCAL"), ("Q6", "2/3", "M_RECIPROCAL_WRONG_OPERAND"),
    ("Q9", "5", "M_OF_ONLY_DIVIDES"), ("Q10", "2", "M_EQUIV_NUMERATOR_UNCHANGED"),
])
def test_rule_detectors_find_classic_mistakes(qid, answer, expected):
    value, simplest = engine.parse_answer(answer)
    assert engine.detect_misconception(_KEYS[qid], answer, value, simplest) == expected


@pytest.mark.parametrize("qid,answer", [("Q1", "5/6"), ("Q4", "2/3"), ("Q7", "3/5"), ("Q6", "3/2"), ("Q9", "15")])
def test_correct_answers_are_never_labelled_with_a_misconception(qid, answer):
    """Detectors only run on answers graded wrong (3/4 / 1/2 divided straight across really is 3/2)."""
    q = _KEYS[qid]
    g = engine.grade_attempt({"questions": [q]}, {qid: answer})[0]
    assert g["status"] == "correct" and g["rule_misconception"] is None


# S4 ---------------------------------------------------------------- a stuck student reaches the teacher, then clears
def test_stuck_student_is_listed_until_new_questions_are_approved(c):
    from tests.test_attacks import released
    aid = released(c)
    a = c.get(f"/api/instructor/assessments/{aid}", headers=H).json()
    items = [p for p in a["practice"] if p["status"] == "approved"]
    c.post(f"/api/learner/assessments/{aid}/practice", json={"responses": {p["id"]: "999" for p in items}})
    row = next(r for r in c.get("/api/instructor/assessments", headers=H).json() if r["id"] == aid)
    assert row["needs_practice"], "every item answered wrong: the student is out of fresh questions"
    assert sum(k["needs_practice"] for k in c.get("/api/instructor/classes", headers=H).json()) == 1
    for sid in row["needs_practice"]:
        new = c.post(f"/api/instructor/assessments/{aid}/practice/regenerate", json={"skill_id": sid}, headers=H).json()
        fresh = [p for p in new["practice"] if p["status"] == "pending" and p["verified"]]
        c.post(f"/api/instructor/assessments/{aid}/practice", headers=H,
               json={"decisions": [{"id": p["id"], "action": "approve"} for p in fresh]})
    row = next(r for r in c.get("/api/instructor/assessments", headers=H).json() if r["id"] == aid)
    assert row["needs_practice"] == [] and row["stuck"]          # history kept, live list cleared


# Live finding ------------------------------------------------------ stay under the key's requests-per-minute limit
def test_ai_calls_are_paced_under_the_rpm_limit(monkeypatch):
    from app import nexus
    clock = {"t": 1000.0}
    slept = []
    monkeypatch.setattr(nexus.time, "monotonic", lambda: clock["t"])
    monkeypatch.setattr(nexus.time, "sleep", lambda s: (slept.append(s), clock.__setitem__("t", clock["t"] + s)))
    monkeypatch.setenv("NEXUS_MAX_RPM", "3")
    nexus._recent_calls.clear()
    for _ in range(3):
        nexus._pace()                       # first 3 calls in the minute go straight through
    assert slept == []
    clock["t"] += 50                        # 50 s later the 4th call must wait for the window (~10 s), not fail
    nexus._pace()
    assert 9 <= sum(slept) <= 11
    nexus._recent_calls.clear()


def test_pacing_gives_up_with_a_clear_message_instead_of_hanging(monkeypatch):
    from app import nexus
    clock = {"t": 0.0}
    monkeypatch.setattr(nexus.time, "monotonic", lambda: clock["t"])
    monkeypatch.setattr(nexus.time, "sleep", lambda s: clock.__setitem__("t", clock["t"] + s))
    monkeypatch.setenv("NEXUS_MAX_RPM", "1")
    nexus._recent_calls.clear()
    nexus._pace()
    with pytest.raises(nexus.NexusError, match="busy right now"):
        nexus._pace()                       # would need ~60 s: more than MAX_WAIT, so it refuses politely
    nexus._recent_calls.clear()


# Live finding ------------------------------------------------------ a proven rule match beats a model guess
def _finding(answer, model_mid, qid="Q1"):
    tree, key = load_default()
    q = next(x for x in key["questions"] if x["id"] == qid)
    graded = engine.grade_attempt(key, {qid: answer})
    raw = {"findings": [{"question_id": qid, "skill_id": q["skill"], "misconception_id": model_mid, "description": "x",
                         "confidence": 0.9, "evidence": [{"source": "answer", "quote": answer}]}]}
    return pipeline.validate_findings(raw, graded, tree, [], "")[0]


def test_rule_detector_wins_when_the_model_guesses_differently():
    """Live eval 22 Nov: nova-micro labelled 1/2 + 1/3 = 2/5 as NUMERATORS_NOT_SCALED; it is exactly ADD_ACROSS."""
    f = _finding("2/5", "M_NUMERATORS_NOT_SCALED")
    assert f["misconception_id"] == "M_ADD_ACROSS" and f["source"] == "rule"
    assert f["ai_misconception_id"] == "M_NUMERATORS_NOT_SCALED"                  # the model's guess stays visible
    assert any("rule detector's exact match M_ADD_ACROSS is used" in x for x in f["flags"])


def test_rule_detector_fills_in_when_the_model_names_none():
    f = _finding("2/5", None)
    assert f["misconception_id"] == "M_ADD_ACROSS"


def test_agreeing_model_and_rule_are_marked_as_both():
    f = _finding("2/5", "M_ADD_ACROSS")
    assert f["misconception_id"] == "M_ADD_ACROSS" and f["source"] == "ai+rule" and not any("conflict" in x for x in f["flags"])


def test_unreadable_answer_never_gets_a_misconception():
    f = _finding("two fifths??", "M_ADD_ACROSS")
    assert f["misconception_id"] is None and any("could not be read" in x for x in f["flags"])


# Live finding ------------------------------------------------------ harmless model habits are tolerated, wrong maths is not
@pytest.mark.parametrize("expr,ans,text,ok", [
    ("5/6 - 1/3", "1/2 liter", "A jug had 5/6 litre of water. 1/3 litre was used. How much is left?", True),
    ("2 1/4 + 1 3/4", "4 kg", "Riya has 2 1/4 kg of flour and Aman has 1 3/4 kg. How much in all?", True),
    ("(2/3) * 6 = 4", "4", "Find 2/3 of 6 mangoes.", True),
    ("max(3/4, 5/8)", "15/8", "Who ate more: 3/4 or 5/8 of a plate?", False),                  # wrong maths: refused
    ("1/6 + 1/4", "5/12 liters and more text", "Add 1/6 and 1/4.", False),                    # not just a unit word
    ("3/4 + 1/4", "1", "Fill in: 3/4 = ?/12", False),                                         # numbers / op not from the question
])
def test_practice_verification_tolerates_units_and_equals_but_not_errors(expr, ans, text, ok):
    skill = {"ops": ["+", "-", "*", "/", "max", "min"]}
    assert engine.verify_practice_item({"expr": expr, "ans": ans, "text": text}, skill)["verified"] is ok


# Live finding ------------------------------------------------------ prompt examples must not be copyable
def test_practice_prompt_examples_cannot_be_copied_into_real_items():
    """Live run 22 Nov: gemma copied an in-range example ('1/2 + 1/3') and the leak guard discarded the whole reply.
    Examples now use denominators above the allowed 20, so a valid item can never repeat them."""
    from app import prompts
    dens = [int(d) for d in __import__("re").findall(r"/(\d+)", prompts.PRACTICE_V2.split("Format examples")[1].split("Every number")[0])]
    assert dens and min(dens) > 20
    assert "denominators <= 20" in prompts.PRACTICE_V2


# Licences ---------------------------------------------------------- logo lettering from an open-licence font
def test_logo_and_headings_use_the_open_licence_font():
    css = (ROOT / "static" / "style.css").read_text(encoding="utf-8")
    assert "--font-brand: Gelasio," in css and 'src: url("/static/fonts/Gelasio-Bold.woff2")' in css
    for f in ("static/fonts/Gelasio-Regular.woff2", "static/fonts/Gelasio-Bold.woff2", "static/fonts/OFL.txt",
              "tools/fonts/OFL.txt", "tools/redraw_logo_letters.py"):
        assert (ROOT / f).exists(), f
    assert "SIL Open Font License" in (ROOT / "static" / "fonts" / "OFL.txt").read_text(encoding="utf-8")
    assert "Gelasio" in (ROOT / "THIRD_PARTY_NOTICES.md").read_text(encoding="utf-8")


# Live finding (R05) -------------------------------------------- an unsure answer with no evidence is not a diagnosis
def test_unsure_unmatched_answer_gets_no_misconception_without_evidence():
    tree, key = load_default()
    graded = engine.grade_attempt(key, {"Q1": "3/5"}, {"Q1": {"conf": "unsure", "ms": 15000}})
    raw = {"findings": [{"question_id": "Q1", "skill_id": "S6", "misconception_id": "M_ADD_ACROSS", "description": "x",
                         "confidence": 0.9, "evidence": [{"source": "answer", "quote": "3/5"}]}]}
    f = pipeline.validate_findings(raw, graded, tree, [], "I was not sure at all.")[0]
    assert f["misconception_id"] is None and f["ai_misconception_id"] == "M_ADD_ACROSS"
    assert any("the teacher decides" in x for x in f["flags"])
    # the same unsure answer WITH supporting working keeps the model's label
    raw["findings"][0]["evidence"] = [{"source": "working", "quote": "1+2 / 2+3"}]
    f = pipeline.validate_findings(raw, graded, tree, ["1/2 + 1/3 = 1+2 / 2+3 = 3/5"], "")[0]
    assert f["misconception_id"] == "M_ADD_ACROSS"


# UX laws ---------------------------------------------------------- Postel's law: accept how students actually type
@pytest.mark.parametrize("typed,value", [("½", "1/2"), ("1½", "3/2"), ("1 ½", "3/2"), ("¾", "3/4"),
                                         ("3÷4", "3/4"), ("1⁄2", "1/2"), ("３/４", "3/4")])
def test_answers_typed_with_fraction_characters_are_accepted(typed, value):
    from fractions import Fraction
    assert engine.parse_answer(typed)[0] == Fraction(value)


@pytest.mark.parametrize("typed", ["½½", "abc", "1/0", "3//4"])
def test_unclear_answers_are_still_refused(typed):
    assert engine.parse_answer(typed)[0] is None


def test_quiz_marks_a_typed_half_correct(c):
    tree, key = load_default()
    q = next(x for x in key["questions"] if "/" in x["answer"])
    typed = q["answer"].replace("/", " ⁄ ")                     # e.g. "5 ⁄ 6" with the fraction slash
    assert engine.grade_attempt({"questions": [q]}, {q["id"]: typed})[0]["status"] == "correct"


# Motion and the Doherty threshold --------------------------------- calm, eased, optional; progress during AI work
def test_motion_is_tokenised_eased_and_respects_reduced_motion():
    css = (ROOT / "static" / "style.css").read_text(encoding="utf-8")
    for tok in ("--dur-fast: 120ms", "--dur: 200ms", "--dur-slow: 320ms", "--ease-out: cubic-bezier", "--ease-in-out: cubic-bezier"):
        assert tok in css, tok
    assert "transition: background-color .12s" not in css                      # no hard-coded linear timings left
    reduced = css[css.index("@media (prefers-reduced-motion: reduce)"):][:220]
    assert "animation: none !important" in reduced and "transition: none !important" in reduced and ".tile:hover { transform: none; }" in reduced
    assert "@keyframes enter" in css and "@keyframes tick-pop" in css and ".mark-no { animation: fade-in" in css


def test_every_ai_wait_shows_progress_at_once():
    js = (ROOT / "static" / "app.js").read_text(encoding="utf-8")
    assert js.count("progressNotes($(") == 4                                      # submit, second attempt, save review, release
    assert "setInterval" in js and 'role="status"' in js


# Signature: the student's route ------------------------------------ stops, detours, fixed, waiting
def test_released_student_gets_a_route_in_prerequisite_order(c):
    from tests.test_attacks import released
    aid = released(c)
    v = c.get(f"/api/learner/assessments/{aid}").json()
    stops = {s["skill_id"]: s for s in v["route"]}
    gaps = {g["skill_id"] for g in v["learning_gaps"]}
    assert gaps and all(stops[g]["state"] == "detour" for g in gaps)               # each gap is a detour to practise
    assert any(s["state"] == "secure" for s in v["route"])                          # right answers are secure stops
    tree, _ = load_default()
    from app.config import topo_order
    order = [s for s in topo_order(tree) if s in stops]
    assert [s["skill_id"] for s in v["route"]] == order


def test_route_turns_a_detour_into_waiting_then_reflects_mastery(c):
    from tests.test_attacks import released
    aid = released(c)
    v = c.get(f"/api/learner/assessments/{aid}").json()
    gap = v["learning_gaps"][0]["skill_id"]
    items = [p for p in v["practice"] if p["skill_id"] == gap]
    c.post(f"/api/learner/assessments/{aid}/practice", json={"responses": {p["id"]: "999" for p in items}})
    stop = next(s for s in c.get(f"/api/learner/assessments/{aid}").json()["route"] if s["skill_id"] == gap)
    assert stop["state"] == "waiting" and stop["fresh_items"] == 0                  # out of questions: teacher adds more


def test_route_is_not_shown_before_the_teacher_releases(c):
    import json as _json
    from tests.conftest import STUDENT
    from tests.test_app import all_correct
    aid = c.post("/api/assessments", data={**STUDENT, "answers": _json.dumps(all_correct() | {"Q1": "2/5"})}).json()["id"]
    assert "route" not in c.get(f"/api/learner/assessments/{aid}").json()


def test_route_follows_hicks_law_one_main_action():
    """The route is a metro line: one "You are here" stop and one Continue button; advanced help folded."""
    js = (ROOT / "static" / "app.js").read_text(encoding="utf-8")
    css = (ROOT / "static" / "style.css").read_text(encoding="utf-8")
    assert "function routeHtml(" in js and "function nextStep(" in js and "function updateRoute(" in js and "function journeyStops(" in js
    assert 'const here = stops.find((s) => s.state === "todo");' in js            # exactly one stop is "where you are"
    assert 'aria-current="step"' in js and "You are here" in js
    assert js.count('class="next-cta"') == 1                                     # rule 4/5: one main action, one place
    assert '<details class="more-help"><summary>See a worked example</summary>' in js  # rule 3: extra help folded
    assert ".next-cta { display: flex;" in css and "min-height: calc(var(--tap) + var(--s3))" in css  # rule 2: bigger than its neighbours
    assert ".metro-stop.done .metro-dot" in css and ".metro-stop.just-fixed .metro-dot { animation: stop-pop" in css
    assert ".metro-stop.current:not(:last-child)::before" in css                 # the line ahead of you is dashed
