"""Mastery cannot be farmed: each practice item adds correct evidence once, never after its answer was shown,
and a learner who runs out of fresh items is flagged for the teacher, who can add new items after release."""
from tests.test_attacks import H, c, released  # noqa: F401  (fixture re-export)


def _items(c, aid, skill=None):
    full = c.get(f"/api/instructor/assessments/{aid}", headers=H).json()
    return [p for p in full["practice"] if p["status"] == "approved" and (skill is None or p["skill_id"] == skill)]


def _answer(c, aid, pid, value):
    return c.post(f"/api/learner/assessments/{aid}/practice", json={"responses": {pid: value}}).json()


def test_same_correct_item_three_times_is_not_mastery(c):
    aid = released(c)
    p = _items(c, aid)[0]
    for _ in range(3):
        r = _answer(c, aid, p["id"], p["answer"])
    assert r["results"][0]["counted"] is False and "Already counted" in r["results"][0]["note"]
    m = r["mastery"][p["skill_id"]]
    assert m["current_streak"] == 1 and not m["mastered"]


def test_correct_after_the_answer_was_shown_does_not_count(c):
    aid = released(c)
    p = _items(c, aid)[0]
    wrong = _answer(c, aid, p["id"], "999")
    assert wrong["results"][0]["correct"] is False and wrong["results"][0]["answer"] == p["answer"]   # answer revealed
    again = _answer(c, aid, p["id"], p["answer"])
    assert again["results"][0]["counted"] is False and "shown earlier" in again["results"][0]["note"]
    assert again["mastery"][p["skill_id"]]["current_streak"] == 0


def test_three_different_items_correct_is_mastery(c):
    aid = released(c)
    skill = _items(c, aid)[0]["skill_id"]
    items = _items(c, aid, skill)[:3]
    for p in items:
        r = _answer(c, aid, p["id"], p["answer"])
    assert r["mastery"][skill]["mastered"] and all(x["counted"] for x in r["results"])


def test_out_of_fresh_items_alerts_teacher_and_teacher_can_add_more_after_release(c):
    aid = released(c)
    skill = _items(c, aid)[0]["skill_id"]
    for p in _items(c, aid, skill):
        r = _answer(c, aid, p["id"], "999")                      # every item answered wrong: answers now shown
    m = r["mastery"][skill]
    assert m["out_of_items"] and m["stuck"] and m["fresh_items"] == 0
    row = next(x for x in c.get("/api/instructor/assessments", headers=H).json() if x["id"] == aid)
    assert skill in row["stuck"]
    audit = c.get(f"/api/instructor/assessments/{aid}", headers=H).json()["audit"]
    assert any(e["action"] == "stuck_alert" and "no fresh practice items left" in e["detail"] for e in audit)

    # after release the teacher can generate and approve new items for that skill
    a = c.post(f"/api/instructor/assessments/{aid}/practice/regenerate", headers=H, json={"skill_id": skill}).json()
    new = [p for p in a["practice"] if p["skill_id"] == skill and p["status"] == "pending" and p["verified"]]
    assert new
    c.post(f"/api/instructor/assessments/{aid}/practice", headers=H,
           json={"decisions": [{"id": new[0]["id"], "action": "approve"}]})
    lv = c.get(f"/api/learner/assessments/{aid}").json()
    assert any(p["id"] == new[0]["id"] for p in lv["practice"])                 # visible straight away
    assert lv["mastery"][skill]["fresh_items"] == 1 and not lv["mastery"][skill]["out_of_items"]


def test_voice_repeat_of_a_counted_item_does_not_count(c):
    aid = released(c)
    p = _items(c, aid)[0]
    _answer(c, aid, p["id"], p["answer"])
    c.fake.transcript = p["answer"]
    v = c.post(f"/api/learner/assessments/{aid}/practice/{p['id']}/voice",
               files={"audio": ("a.wav", b"RIFFdata", "audio/wav")}).json()
    assert v["results"][0]["correct"] is True and v["results"][0]["counted"] is False
