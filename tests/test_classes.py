<<<<<<< HEAD
"""Classes, rosters and quizzes: a student's ID decides their class; each class has its own quizzes."""
import json

from tests.test_app import all_correct
from tests.test_attacks import H, c  # noqa: F401  (fixture re-export)


def _start(c, name="Asha", uid="S1001"):
    return c.post("/api/learner/start", json={"learner_alias": name, "student_uid": uid})


def _submit(c, uid, quiz_id="", name="Asha"):
    return c.post("/api/assessments", data={"answers": json.dumps(all_correct()), "learner_alias": name,
                                            "student_uid": uid, "quiz_id": quiz_id})


def _new_class(c, name="8B Fractions", roster="S1001\nS1002"):
    r = c.post("/api/instructor/classes", json={"name": name, "roster": roster}, headers=H)
    assert r.status_code == 200, r.text
    return r.json()


def test_fresh_install_has_one_open_class_with_the_default_quiz(c):
    rows = c.get("/api/instructor/classes", headers=H).json()
    assert len(rows) == 1 and rows[0]["name"] == "My class" and rows[0]["open"] and rows[0]["quiz_count"] == 1
    start = _start(c).json()
    assert start["classes"][0]["quizzes"][0]["id"] == "QZ-DEFAULT"
    assert _submit(c, "ANYONE1").status_code == 200   # open class: any ID may join


def test_class_endpoints_need_the_pin(c):
    assert c.get("/api/instructor/classes").status_code == 401
    assert c.post("/api/instructor/classes", json={"name": "x"}).status_code == 401
    assert c.get("/api/instructor/classes/C-DEFAULT").status_code == 401


def test_roster_decides_the_class_and_unknown_ids_are_refused(c):
    c.put("/api/instructor/classes/C-DEFAULT", json={"roster": "student_id\nS2001\nS2002"}, headers=H)
    cls = _new_class(c)
    assert cls["roster_size"] == 2
    r = _start(c, uid="s1001").json()
    assert [k["name"] for k in r["classes"]] == ["8B Fractions"]
    bad = _start(c, uid="S9999")
    assert bad.status_code == 400 and "isn't on any class list" in bad.json()["detail"]
    assert _submit(c, "S9999").status_code == 400
    aid = _submit(c, "S1001").json()["id"]
    a = c.get(f"/api/instructor/assessments/{aid}", headers=H).json()
    assert a["class_name"] == "8B Fractions" and a["quiz_title"] == "Fractions quiz" and a["skill_tree"]


def test_roster_parsing_reports_bad_entries(c):
    r = _new_class(c, roster="S1, S2; S2\n not valid!\n\"S3\"")
    assert r["roster_size"] == 3 and r["rejected"] == ["not valid!"]
    for header in ("student_id", "Student ID", "UID", "roll_no"):
        assert _new_class(c, roster=f"{header}\nS7")["roster_size"] == 1, header


def test_class_needs_a_name_and_bad_ids_are_404(c):
    assert c.post("/api/instructor/classes", json={"name": "<>"}, headers=H).status_code == 400
    assert c.get("/api/instructor/classes/C-NOPE", headers=H).status_code == 404
    assert c.get("/api/instructor/classes/..%2Fx", headers=H).status_code == 404


def test_quiz_added_to_one_class_is_only_open_to_that_class(c):
    c.put("/api/instructor/classes/C-DEFAULT", json={"roster": "S2001"}, headers=H)
    cls = _new_class(c)
    q = c.post(f"/api/instructor/classes/{cls['id']}/quizzes", data={"title": "Fractions test 2", "use_default": "true"}, headers=H)
    assert q.status_code == 200, q.text
    qid = q.json()["id"]
    titles = [x["title"] for x in _start(c, uid="S1001").json()["classes"][0]["quizzes"]]
    assert titles == ["Fractions quiz", "Fractions test 2"]
    assert c.get(f"/api/quiz?quiz_id={qid}").json()["title"] == "Fractions test 2"
    # a student in another class can't take it
    r = _submit(c, "S2001", qid)
    assert r.status_code == 400 and "isn't set for your class" in r.json()["detail"]
    aid = _submit(c, "S1001", qid).json()["id"]
    detail = c.get(f"/api/instructor/classes/{cls['id']}", headers=H).json()
    stats = {x["id"]: x for x in detail["quizzes"]}
    assert stats[qid]["submitted"] == 1 and stats[qid]["average"] == 10.0
    rows = c.get(f"/api/instructor/assessments?quiz_id={qid}", headers=H).json()
    assert [x["id"] for x in rows] == [aid] and rows[0]["quiz_title"] == "Fractions test 2"
    assert c.get(f"/api/instructor/assessments?class_id={cls['id']}", headers=H).json()[0]["class_name"] == "8B Fractions"


def test_quiz_needs_a_title_and_unknown_quiz_is_404(c):
    r = c.post("/api/instructor/classes/C-DEFAULT/quizzes", data={"title": "", "use_default": "true"}, headers=H)
    assert r.status_code == 400
    assert c.get("/api/quiz?quiz_id=QZ-NOPE").status_code == 404
    assert c.get("/api/quiz?quiz_id=../etc").status_code == 404


def test_start_checks_name_and_id(c):
    assert _start(c, name="").status_code == 400
    assert _start(c, uid="S 1").status_code == 400
    assert c.post("/api/learner/start", json={"learner_alias": "A", "student_uid": "S1", "x": 1}).status_code == 422


def test_heatmap_can_show_one_class(c):
    cls = _new_class(c)
    _submit(c, "S1001")
    assert c.get(f"/api/instructor/heatmap?class_id={cls['id']}", headers=H).status_code == 200


def test_replacing_default_content_keeps_what_students_already_answered(c):
    """Audit finding 1: a new default skill tree used to crash released students' results (500)."""
    import io

    from app.config import load_default
    from tests.test_attacks import released
    aid = released(c)
    gaps = {g["skill_id"] for g in c.get(f"/api/instructor/assessments/{aid}", headers=H).json()["gaps"]}
    tree, key = load_default()
    skills = [dict(s, prerequisites=[p for p in s["prerequisites"] if p not in gaps]) for s in tree["skills"] if s["id"] not in gaps]
    key2 = dict(key, questions=[q for q in key["questions"] if q["skill"] not in gaps])
    files = {"skill_tree": ("t.json", io.BytesIO(json.dumps(dict(tree, skills=skills)).encode()), "application/json"),
             "answer_key": ("k.json", io.BytesIO(json.dumps(key2).encode()), "application/json")}
    assert c.post("/api/instructor/config", headers=H, files=files).status_code == 200
    r = c.get(f"/api/learner/assessments/{aid}")
    assert r.status_code == 200 and {g["skill_id"] for g in r.json()["learning_gaps"]} == gaps
    assert len(c.get("/api/quiz?quiz_id=QZ-DEFAULT").json()["questions"]) == len(key["questions"])   # kept its questions
    q = c.post("/api/instructor/classes/C-DEFAULT/quizzes", data={"title": "New default", "use_default": "true"}, headers=H).json()
    assert q["questions"] == len(key["questions"])                                                   # built-in reset content


def test_shared_computer_privacy_and_persistent_deploy_storage():
    """Audit findings 2-4: sign-out leaves nothing in the page; results open only for their own student; Render keeps data."""
    from pathlib import Path
    root = Path(__file__).resolve().parent.parent
    js = (root / "static" / "app.js").read_text(encoding="utf-8")
    assert '$("#signOut").addEventListener("click", () => { PIN = ""; history.replaceState(null, "", `${location.pathname}#/t`); location.reload(); });' in js
    assert 'store.get("sr_last")' not in js.split("const fromUrl")[1]                  # never auto-opened on page load
    assert "saved.uid === LEARNER.student_uid" in js
    render = (root / "render.yaml").read_text(encoding="utf-8")
    assert "mountPath: /var/data" in render and "value: /var/data/runtime" in render and "key: SKILLROUTE_RUNTIME" in render
=======
"""Classes, rosters and quizzes: a student's ID decides their class; each class has its own quizzes."""
import json

from tests.test_app import all_correct
from tests.test_attacks import H, c  # noqa: F401  (fixture re-export)


def _start(c, name="Asha", uid="S1001"):
    return c.post("/api/learner/start", json={"learner_alias": name, "student_uid": uid})


def _submit(c, uid, quiz_id="", name="Asha"):
    return c.post("/api/assessments", data={"answers": json.dumps(all_correct()), "learner_alias": name,
                                            "student_uid": uid, "quiz_id": quiz_id})


def _new_class(c, name="8B Fractions", roster="S1001\nS1002"):
    r = c.post("/api/instructor/classes", json={"name": name, "roster": roster}, headers=H)
    assert r.status_code == 200, r.text
    return r.json()


def test_fresh_install_has_one_open_class_with_the_default_quiz(c):
    rows = c.get("/api/instructor/classes", headers=H).json()
    assert len(rows) == 1 and rows[0]["name"] == "My class" and rows[0]["open"] and rows[0]["quiz_count"] == 1
    start = _start(c).json()
    assert start["classes"][0]["quizzes"][0]["id"] == "QZ-DEFAULT"
    assert _submit(c, "ANYONE1").status_code == 200   # open class: any ID may join


def test_class_endpoints_need_the_pin(c):
    assert c.get("/api/instructor/classes").status_code == 401
    assert c.post("/api/instructor/classes", json={"name": "x"}).status_code == 401
    assert c.get("/api/instructor/classes/C-DEFAULT").status_code == 401


def test_roster_decides_the_class_and_unknown_ids_are_refused(c):
    c.put("/api/instructor/classes/C-DEFAULT", json={"roster": "student_id\nS2001\nS2002"}, headers=H)
    cls = _new_class(c)
    assert cls["roster_size"] == 2
    r = _start(c, uid="s1001").json()
    assert [k["name"] for k in r["classes"]] == ["8B Fractions"]
    bad = _start(c, uid="S9999")
    assert bad.status_code == 400 and "isn't on any class list" in bad.json()["detail"]
    assert _submit(c, "S9999").status_code == 400
    aid = _submit(c, "S1001").json()["id"]
    a = c.get(f"/api/instructor/assessments/{aid}", headers=H).json()
    assert a["class_name"] == "8B Fractions" and a["quiz_title"] == "Fractions quiz" and a["skill_tree"]


def test_roster_parsing_reports_bad_entries(c):
    r = _new_class(c, roster="S1, S2; S2\n not valid!\n\"S3\"")
    assert r["roster_size"] == 3 and r["rejected"] == ["not valid!"]
    for header in ("student_id", "Student ID", "UID", "roll_no"):      # class names must be unique, so one per header
        assert _new_class(c, name=f"Class {header}", roster=f"{header}\nS7")["roster_size"] == 1, header


def test_class_needs_a_name_and_bad_ids_are_404(c):
    assert c.post("/api/instructor/classes", json={"name": "<>"}, headers=H).status_code == 400
    assert c.get("/api/instructor/classes/C-NOPE", headers=H).status_code == 404
    assert c.get("/api/instructor/classes/..%2Fx", headers=H).status_code == 404


def test_quiz_added_to_one_class_is_only_open_to_that_class(c):
    c.put("/api/instructor/classes/C-DEFAULT", json={"roster": "S2001"}, headers=H)
    cls = _new_class(c)
    q = c.post(f"/api/instructor/classes/{cls['id']}/quizzes", data={"title": "Fractions test 2", "use_default": "true"}, headers=H)
    assert q.status_code == 200, q.text
    qid = q.json()["id"]
    titles = [x["title"] for x in _start(c, uid="S1001").json()["classes"][0]["quizzes"]]
    assert titles == ["Fractions quiz", "Fractions test 2"]
    assert c.get(f"/api/quiz?quiz_id={qid}").json()["title"] == "Fractions test 2"
    # a student in another class can't take it
    r = _submit(c, "S2001", qid)
    assert r.status_code == 400 and "isn't set for your class" in r.json()["detail"]
    aid = _submit(c, "S1001", qid).json()["id"]
    detail = c.get(f"/api/instructor/classes/{cls['id']}", headers=H).json()
    stats = {x["id"]: x for x in detail["quizzes"]}
    assert stats[qid]["submitted"] == 1 and stats[qid]["average"] == 10.0
    rows = c.get(f"/api/instructor/assessments?quiz_id={qid}", headers=H).json()
    assert [x["id"] for x in rows] == [aid] and rows[0]["quiz_title"] == "Fractions test 2"
    assert c.get(f"/api/instructor/assessments?class_id={cls['id']}", headers=H).json()[0]["class_name"] == "8B Fractions"


def test_quiz_needs_a_title_and_unknown_quiz_is_404(c):
    r = c.post("/api/instructor/classes/C-DEFAULT/quizzes", data={"title": "", "use_default": "true"}, headers=H)
    assert r.status_code == 400
    assert c.get("/api/quiz?quiz_id=QZ-NOPE").status_code == 404
    assert c.get("/api/quiz?quiz_id=../etc").status_code == 404


def test_start_checks_name_and_id(c):
    assert _start(c, name="").status_code == 400
    assert _start(c, uid="S 1").status_code == 400
    assert c.post("/api/learner/start", json={"learner_alias": "A", "student_uid": "S1", "x": 1}).status_code == 422


def test_heatmap_can_show_one_class(c):
    cls = _new_class(c)
    _submit(c, "S1001")
    assert c.get(f"/api/instructor/heatmap?class_id={cls['id']}", headers=H).status_code == 200


def test_replacing_default_content_keeps_what_students_already_answered(c):
    """Audit finding 1: a new default skill tree used to crash released students' results (500)."""
    import io

    from app.config import load_default
    from tests.test_attacks import released
    aid = released(c)
    gaps = {g["skill_id"] for g in c.get(f"/api/instructor/assessments/{aid}", headers=H).json()["gaps"]}
    tree, key = load_default()
    skills = [dict(s, prerequisites=[p for p in s["prerequisites"] if p not in gaps]) for s in tree["skills"] if s["id"] not in gaps]
    key2 = dict(key, questions=[q for q in key["questions"] if q["skill"] not in gaps])
    files = {"skill_tree": ("t.json", io.BytesIO(json.dumps(dict(tree, skills=skills)).encode()), "application/json"),
             "answer_key": ("k.json", io.BytesIO(json.dumps(key2).encode()), "application/json")}
    assert c.post("/api/instructor/config", headers=H, files=files).status_code == 200
    r = c.get(f"/api/learner/assessments/{aid}")
    assert r.status_code == 200 and {g["skill_id"] for g in r.json()["learning_gaps"]} == gaps
    assert len(c.get("/api/quiz?quiz_id=QZ-DEFAULT").json()["questions"]) == len(key["questions"])   # kept its questions
    q = c.post("/api/instructor/classes/C-DEFAULT/quizzes", data={"title": "New default", "use_default": "true"}, headers=H).json()
    assert q["questions"] == len(key["questions"])                                                   # built-in reset content


def test_shared_computer_privacy_and_persistent_deploy_storage():
    """Audit findings 2-4: sign-out leaves nothing in the page; results open only for their own student; Render keeps data."""
    from pathlib import Path
    root = Path(__file__).resolve().parent.parent
    js = (root / "static" / "app.js").read_text(encoding="utf-8")
    assert '$("#signOut").addEventListener("click", () => { PIN = ""; history.replaceState(null, "", `${location.pathname}#/t`); location.reload(); });' in js
    assert 'store.get("sr_last")' not in js.split("const fromUrl")[1]                  # never auto-opened on page load
    assert "saved.uid === LEARNER.student_uid" in js
    render = (root / "render.yaml").read_text(encoding="utf-8")
    assert "mountPath: /var/data" in render and "value: /var/data/runtime" in render and "key: SKILLROUTE_RUNTIME" in render
>>>>>>> b8111aca38283017a86d5229cc53567fb3689b54
