"""Students enter a name and student ID; the teacher list carries both, with marks for both attempts."""
import json

import pytest

from tests.test_app import all_correct
from tests.test_attacks import H, c, released  # noqa: F401  (fixture re-export)


def _submit(c, name, uid, answers=None):
    return c.post("/api/assessments", data={"answers": json.dumps(answers or all_correct()), "learner_alias": name, "student_uid": uid})


@pytest.mark.parametrize("name,uid,msg", [("", "S1001", "Enter your name"), ("<>!!", "S1001", "Enter your name"),
                                          ("Asha", "", "student ID"), ("Asha", "S 1001", "student ID"),
                                          ("Asha", "x" * 21, "student ID"), ("Asha", "-S1", "student ID"),
                                          ("Asha", "S1;DROP", "student ID")])
def test_name_and_student_id_are_required_and_checked(c, name, uid, msg):
    r = _submit(c, name, uid)
    assert r.status_code == 400 and msg in r.json()["detail"]


def test_student_id_is_stored_in_capitals_and_listed_with_marks(c):
    aid = _submit(c, "Asha Verma", "s1001", all_correct() | {"Q1": "2/5"}).json()["id"]
    row = next(r for r in c.get("/api/instructor/assessments", headers=H).json() if r["id"] == aid)
    assert row["student_uid"] == "S1001" and row["learner_alias"] == "Asha Verma"
    assert row["score"] == "9/10" and row["score2"] is None
    a = c.get(f"/api/instructor/assessments/{aid}", headers=H).json()
    assert a["student_uid"] == "S1001"


def test_second_attempt_marks_appear_in_the_list(c):
    aid = released(c)
    c.post(f"/api/learner/assessments/{aid}/reassess", data={"answers": json.dumps(all_correct("B"))})
    row = next(r for r in c.get("/api/instructor/assessments", headers=H).json() if r["id"] == aid)
    assert row["score2"] == "10/10" and row["status"] == "reassessed" and row["gaps"]


def test_list_shows_each_submissions_mistakes_until_the_teacher_rejects_them(c):
    """The review counts classmates with the same mistake from the list, so the list carries each row's mistakes."""
    aid = _submit(c, "Asha Verma", "S1001", all_correct() | {"Q1": "2/5"}).json()["id"]
    row = lambda: next(r for r in c.get("/api/instructor/assessments", headers=H).json() if r["id"] == aid)
    assert row()["mistakes"] == ["M_ADD_ACROSS"]
    a = c.get(f"/api/instructor/assessments/{aid}", headers=H).json()
    decisions = [{"id": f["id"], "action": "reject"} for f in a["attempt1"]["findings"]]
    assert c.post(f"/api/instructor/assessments/{aid}/findings", json={"decisions": decisions}, headers=H).status_code == 200
    assert row()["mistakes"] == []


def test_learner_view_never_exposes_the_student_id(c):
    aid = _submit(c, "Asha", "S1001").json()["id"]
    assert "S1001" not in c.get(f"/api/learner/assessments/{aid}").text
