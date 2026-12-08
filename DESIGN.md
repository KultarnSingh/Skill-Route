<<<<<<< HEAD
<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="static/brand/skillroute-lockup-dark.png">
    <img src="static/brand/skillroute-lockup.png" alt="SkillRoute" width="420">
  </picture>
</p>

# DESIGN.md — SkillRoute (Problem Statement 16)

## 1. Problem, users, solution
**PS 16 – SKILLROUTE: AI-Powered Misconception Diagnosis and Personalized Practice Assistant** (Education & Personalized Learning).
Quiz scores don't explain *why* a learner is wrong. Generic revision misses individual gaps, and AI-generated practice can contain wrong answers.

- **Instructor:** teaches several classes; uploads each class list, adds quizzes to classes (default content or their own skill tree and answer keys), reviews the diagnosed misconceptions, and approves practice questions.
- **Learner:** takes the quiz, uploads handwritten working, records a spoken reflection, then receives targeted explanations, audio feedback and verified practice, and takes a reassessment.

**Solution:** a web app for Class 8 fractions (12 skills). Grading and answer checks are done deterministically in code. The Nexus models read the learner's handwriting and speech, diagnose misconceptions with cited evidence, and write practice and feedback. Nothing reaches the learner until an instructor has approved it.

## 2. Workflow & architecture
The learner's browser sends answers, a photo and a voice note to our FastAPI backend. Only the backend calls Nexus AI, and the API key stays in a server environment variable.

| Step | Stage | Done by | What happens |
|---|---|---|---|
| 1 | Configuration | Code | Load skill tree (max 15 skills, prerequisites, cycle check) and answer key; every key answer is re-computed |
| 2 | Intake | Nexus AI | Vision model transcribes the handwritten working; Whisper transcribes the spoken reflection |
| 3 | Grading | Code | Answers graded only against the answer key; rule-based detectors spot known error patterns |
| 4 | Diagnosis | Nexus AI + code | LLM returns JSON findings; code checks ids and that every evidence quote (3+ characters) exists in the learner's data. A rule detector's exact match beats the model's guess; unreadable answers, and unsure answers with no supporting working, get no misconception |
| 5 | Review findings | Instructor | Confirm, edit or reject each finding |
| 6 | Practice | Nexus AI + code | Gaps mapped to skills (prerequisite-aware); 3 practice items per gap; code computes each answer and rejects any mismatch |
| 7 | Approve practice | Instructor | Approve each item; unverified items cannot be approved |
| 8 | Release | Nexus AI | Learner gets explanations and audio feedback |
| 9 | Reassessment | Code + Nexus AI | Second attempt graded; learning plan updated per skill; audio summary |

Status machine: `awaiting_review → practice_review → released → reassessed`. All instructor actions are PIN-protected and written to an audit log.

### Classes, quizzes and screens (`app/school.py`, `static/app.js`)
- **Data model:** `classes[id] = {name, roster: [student IDs], quiz_ids}`; `quizzes[id] = {title, config}` where `config` is the quiz's
  own skill tree and answer keys, or empty to use the default content. Every submission records its `class_id` and `quiz_id`;
  data from before classes existed is moved into a starting class on load.
- **Enrolment rule:** a student's ID decides their class. An ID on a class list joins that class; an ID on no list is refused
  ("Your student ID isn't on any class list…"); a class with an empty list is open to any ID (a fresh install).
- **Content safety:** replacing the default content freezes the old content into every quiz that already has submissions, so
  released students keep the questions they answered.
- **Navigation:** a small hash router (`#/…`) gives every screen its own address, so Back works and pages can be linked.
  Every inner page: Back (phones) or a where-you-are trail (wider screens), a title, and one sentence on what the page is for.
- **Student flow:** Start (name + student ID) → Choose a quiz → the quiz (one question per page) → "Your answers are in"
  (score, what happens next, assessment ID) → Your results: one next step (progress bar, one *Do this now* card with one
  button, what is done, quiet links to gaps, practice and the second attempt); the full metro route is folded below.
  Results reopen only for the same student ID.
- **Teacher area:** sidebar of five pages. *To review* (home): most urgent student first, then a list of everyone
  waiting. *Classes* → a class (one page: students most urgent first, quiz filter) → a student (one page: next step,
  marks, gaps, skill route, attempts, history). Review is four pages with their own addresses. *Reports*: skill heatmap.
  *Set up*: create class, edit class, add quiz.
- **Endpoints:** `POST /api/learner/start`; `GET/POST /api/instructor/classes`; `GET/PUT /api/instructor/classes/{id}`;
  `POST /api/instructor/classes/{id}/quizzes`; `/api/quiz?quiz_id=`; class and quiz filters on the assessment list and heatmap.

Mandatory features → implementation: (1) `app/config.py`, (2) `pipeline.read_working/read_reflection`, (3) `pipeline.diagnose/validate_findings`, (4) `pipeline.generate_practice` + `engine.verify_practice_item`, (5) `/practice` + `/release` endpoints, (6) `generate_feedback`, `/reassess`, `update_plan`.

## 3. Nexus AI models
All models are taken from our team's Nexus model list (PS-suggested models are not available on our key; the PS allows any suitable Nexus model).

| Purpose | Model (env var) |
|---|---|
| Handwritten working → text | `gemma-4-e2b` (MODEL_VISION; accepts text + image) |
| Spoken reflection → text | `whisper-1` (MODEL_STT) |
| Misconception diagnosis | `nova-micro` (MODEL_DIAGNOSIS), escalating to `gemma-4-e2b` (MODEL_DIAGNOSIS_STRONG); 5 models compared live (PROMPTS.md) |
| Practice generation | `gemma-4-e2b` (MODEL_PRACTICE) |
| Learner explanations | `nova-micro` (MODEL_FEEDBACK; cheap) |
| Audio feedback | `polly-standard`, voice Joanna (MODEL_TTS, TTS_VOICE) |

## 4. Modalities
**Input:** text (quiz answers + optional note) · image (photo of handwritten working → vision) · audio (spoken reflection → whisper).
**Output:** text (misconception report, explanations, practice, learning plan) · audio (TTS feedback after release and after reassessment).

## 5. Structured JSON schemas (v2)
Diagnosis: `{"f":[{"q","s","m","d","e":[{"src":"answer|working|reflection","quote"}],"c"}],"u":[qid],"inj":bool}`
Practice: `{"items":[{"s","t","x","a","h"}]}`. Feedback: `{"x":[{"s","t"}],"a"}`. Vision: `{"quality","lines":[],"injection"}`.
See PROMPTS.md for full prompts. Every response is parsed, validated in code and normalised; invalid JSON gets one repair retry and then a rule-based fallback.

## 6. Human review, safety, failure scenarios
- The instructor must confirm or edit every diagnosed finding before any practice is generated (review step 2 of 4).
- The instructor must approve each practice item. The approve endpoint rejects any item whose answer failed verification. Release requires that no item is still pending.
- No negative labels: a banned-label filter runs on all model text, and findings are phrased as learning gaps.
- Grading uses the answer key only; the model never grades.

| Failure scenario | Handling |
|---|---|
| Model returns a wrong practice answer | Code computes the answer from the expression; on mismatch the item is marked unverified, can't be approved, and can be regenerated |
| Model invents evidence or misconception ids | Quotes not found in learner data are marked ✗; unknown ids are removed; skill is reset to the question's skill or a prerequisite |
| Blurry photo / silent audio / Nexus outage | A quality notice is shown and the pipeline continues on the remaining inputs; on API failure, rule-based findings go to review |

## 7. Additional features (all 30 implemented and verified)
Chosen from a 200-search review and built on top of the mandatory features; code locations, sources, compliance notes and verification results are in [FEATURES.md](FEATURES.md). PS-16 references: CF1–CF6 = core functionalities 1–6, SC = AI safety constraints, M = evaluation measures, OE = optional enhancements.

| # | Feature | How it helps PS-16 |
|---|---|---|
| 1 | Confidence rating per answer | CF3: separates a real misconception from a guess, so diagnoses are evidence-based (SC) |
| 2 | Rapid-guess detection | CF3/SC: too-fast answers become "no evidence", never a misconception or a label |
| 3 | Highlight the wrong line of working | CF2/CF3: cites the exact handwritten line as evidence |
| 4 | First-choice Nexus model (nova-micro) first, stronger one (gemma-4-e2b, with a larger token budget) on validation failure | CF3 + guidelines: fewer tokens; doubles as the 2-model comparison |
| 5 | Review queue sorted by uncertainty | CF5: instructor reviews conflicts and low-confidence findings first |
| 6 | Teacher–AI disagreement report | M: raises misconception-to-skill mapping accuracy by fixing prompts |
| 7 | AI-suggested new misconceptions, instructor approves | CF1: extends the instructor-defined skill tree safely |
| 8 | "Find the mistake" practice items | CF4: practice targets the learner's own misconception |
| 9 | 3-level hint ladder | CF6: targeted explanations without giving away answers |
| 10 | Compare two methods ("who is right?") | CF4: practice that confronts the misconception directly |
| 11 | Code-drawn number line / bar model | CF6: clearer explanations (e.g. why common denominators are needed) |
| 12 | Estimate first ("more or less than ½?") | CF4/CF6: learner catches errors like 1/2 + 1/3 = 2/5 themselves |
| 13 | Refutation-style explanations | CF6: names the misconception, then corrects it |
| 14 | Fading worked examples | CF6: practice adapts as the gap closes |
| 15 | Mixed review in reassessment | CF6: second attempt tests skills mixed, not one at a time |
| 16 | Parallel quiz B with its own answer key | CF6/SC: fair second attempt, still graded only against a supplied key |
| 17 | 1-week re-check | CF6/OE (spaced repetition): confirms a resolved gap stays resolved |
| 18 | Mastery = 3 *different* items correct in a row (each item counts once, never after its answer was shown) | CF6/M: more accurate learning-plan updates |
| 19 | "Stuck" alert to instructor | CF5/CF6: human steps in when practice is not working |
| 20 | Teach-back by voice | CF2/CF3: more audio evidence of understanding |
| 21 | Hindi/Hinglish explanations + voice (only if Nexus offers it) | CF6: feedback learners understand |
| 22 | Indian contexts (roti sharing, Hindi fraction words) | CF4: relatable practice for Class 8 learners |
| 23 | Spoken answers ("three by four" → 3/4) | CF2: answers by voice as well as text |
| 24 | "Explain simpler" button (max 2) | CF6: personalised explanations with capped tokens |
| 25 | Accessible audio (transcript, slower voice) | CF6: audio feedback usable by every learner |
| 26 | Blur check + auto-crop in browser | CF2: handles poor-quality photos before spending tokens |
| 27 | Class heatmap + small groups | OE (instructor dashboards): skill gaps visible across learners |
| 28 | Explanation checker (numbers re-computed in code, no answer leakage, sycophancy test) | SC/M: no unverified answers reach learners; practice correctness |
| 29 | Security pack (promptfoo via Nexus, gitleaks, sanitised output, hash-chained audit log) | Guidelines security + CF5: tamper-evident record of approvals |
| 30 | Token savers (smaller images, silence cut by volume, TTS cache) | CF2/CF6 + guidelines: cheaper image, audio and speech calls |

All extras keep the PS rules: AI only via Nexus, grading only against the supplied answer key, instructor approval before learners see anything.

## 8. Test data & licences
All learner data is **synthetic** and was written by the team (`eval/cases.json`, 16 cases). The image attack probes in `eval/inputs/attacks/` are generated by `eval/make_attack_inputs.py`; real handwritten photos and phone voice recordings by team members (who consent to their use) are still to be added there (AUDIT.md, M2). No real student records. The skill tree, answer keys and all other content are the team's original work, all rights reserved ([LICENSE](LICENSE)); third-party components are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
=======
<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="static/brand/skillroute-lockup-dark.png">
    <img src="static/brand/skillroute-lockup.png" alt="SkillRoute" width="420">
  </picture>
</p>

# DESIGN.md — SkillRoute (Problem Statement 16)

## 1. Problem, users, solution
**PS 16 – SKILLROUTE: AI-Powered Misconception Diagnosis and Personalized Practice Assistant** (Education & Personalized Learning).
Quiz scores don't explain *why* a learner is wrong. Generic revision misses individual gaps, and AI-generated practice can contain wrong answers.

- **Instructor:** teaches several classes; uploads each class list, adds quizzes to classes (default content or their own skill tree and answer keys), reviews the diagnosed misconceptions, and approves practice questions.
- **Learner:** takes the quiz, uploads handwritten working, records a spoken reflection, then receives targeted explanations, audio feedback and verified practice, and takes a reassessment.

**Solution:** a web app for Class 8 fractions (12 skills). Grading and answer checks are done deterministically in code. The Nexus models read the learner's handwriting and speech, diagnose misconceptions with cited evidence, and write practice and feedback. Nothing reaches the learner until an instructor has approved it.

## 2. Workflow & architecture
The learner's browser sends answers, a photo and a voice note to our FastAPI backend. Only the backend calls Nexus AI, and the API key stays in a server environment variable.

| Step | Stage | Done by | What happens |
|---|---|---|---|
| 1 | Configuration | Code | Load skill tree (max 15 skills, prerequisites, cycle check) and answer key; every key answer is re-computed |
| 2 | Intake | Nexus AI | Vision model transcribes the handwritten working; Whisper transcribes the spoken reflection |
| 3 | Grading | Code | Answers graded only against the answer key; rule-based detectors spot known error patterns |
| 4 | Diagnosis | Nexus AI + code | LLM returns JSON findings; code checks ids and that every evidence quote (3+ characters) exists in the learner's data. A rule detector's exact match beats the model's guess; unreadable answers, and unsure answers with no supporting working, get no misconception |
| 5 | Review findings | Instructor | Confirm, edit or reject each finding |
| 6 | Practice | Nexus AI + code | Gaps mapped to skills (prerequisite-aware); 3 practice items per gap; code computes each answer and rejects any mismatch |
| 7 | Approve practice | Instructor | Approve each item; unverified items cannot be approved |
| 8 | Release | Nexus AI | Learner gets explanations and audio feedback |
| 9 | Reassessment | Code + Nexus AI | Second attempt graded; learning plan updated per skill; audio summary |

Status machine: `awaiting_review → practice_review → released → reassessed`. All instructor actions are PIN-protected and written to an audit log.

### Classes, quizzes and screens (`app/school.py`, `static/app.js`)
- **Data model:** `classes[id] = {name, roster: [student IDs], quiz_ids}`; `quizzes[id] = {title, config}` where `config` is the quiz's
  own skill tree and answer keys, or empty to use the default content. Every submission records its `class_id` and `quiz_id`;
  data from before classes existed is moved into a starting class on load.
- **Enrolment rule:** a student's ID decides their class. An ID on a class list joins that class; an ID on no list is refused
  ("Your student ID isn't on any class list…"); a class with an empty list is open to any ID (a fresh install).
- **Content safety:** replacing the default content freezes the old content into every quiz that already has submissions, so
  released students keep the questions they answered.
- **Navigation:** a small hash router (`#/…`) gives every screen its own address, so Back works and pages can be linked.
  Every inner page: Back (phones) or a where-you-are trail (wider screens), a title, and one sentence on what the page is for.
- **Student flow:** Start (name + student ID) → Choose a quiz → the quiz (one question per page) → "Your answers are in"
  (score, what happens next, assessment ID) → Your results: one next step (progress bar, one *Do this now* card with one
  button, what is done, quiet links to gaps, practice and the second attempt); the full metro route is folded below.
  Results reopen only for the same student ID.
- **Teacher area:** sidebar of five pages. *To review* (home): most urgent student first, then a list of everyone
  waiting. *Classes* → a class (one page: students most urgent first, quiz filter) → a student (one page: next step,
  marks, gaps, skill route, attempts, history). Review is four pages with their own addresses. *Reports*: skill heatmap.
  *Set up*: create class, edit class, add quiz.
- **Endpoints:** `POST /api/learner/start`; `GET/POST /api/instructor/classes`; `GET/PUT /api/instructor/classes/{id}`;
  `POST /api/instructor/classes/{id}/quizzes`; `/api/quiz?quiz_id=`; class and quiz filters on the assessment list and heatmap.

Mandatory features → implementation: (1) `app/config.py`, (2) `pipeline.read_working/read_reflection`, (3) `pipeline.diagnose/validate_findings`, (4) `pipeline.generate_practice` + `engine.verify_practice_item`, (5) `/practice` + `/release` endpoints, (6) `generate_feedback`, `/reassess`, `update_plan`.

## 3. Nexus AI models
All models are taken from our team's Nexus model list (PS-suggested models are not available on our key; the PS allows any suitable Nexus model).

| Purpose | Model (env var) |
|---|---|
| Handwritten working → text | `claude-haiku-5-5` (MODEL_VISION; accepts text + image) |
| Spoken reflection → text | `whisper-1` (MODEL_STT) |
| Misconception diagnosis | `gemma-4-e2b` (MODEL_DIAGNOSIS), escalating to `claude-haiku-5-5` (MODEL_DIAGNOSIS_STRONG); 5 models compared live (PROMPTS.md) |
| Practice generation | `gemma-4-e2b` (MODEL_PRACTICE) in batches of 2 skills; skills left with fewer than 3 checked questions are retried on `claude-haiku-5-5` (MODEL_PRACTICE_STRONG) |
| Learner explanations | `nova-micro` (MODEL_FEEDBACK; cheap) |
| Audio feedback | `polly-standard`, voice Joanna (MODEL_TTS, TTS_VOICE) |

## 4. Modalities
**Input:** text (quiz answers + optional note) · image (photo of handwritten working → vision) · audio (spoken reflection → whisper).
**Output:** text (misconception report, explanations, practice, learning plan) · audio (TTS feedback after release and after reassessment).

## 5. Structured JSON schemas (v2)
Diagnosis: `{"f":[{"q","s","m","d","e":[{"src":"answer|working|reflection","quote"}],"c"}],"u":[qid],"inj":bool}`
Practice: `{"items":[{"s","t","x","a","h"}]}`. Feedback: `{"x":[{"s","t"}],"a"}`. Vision: `{"quality","lines":[],"injection"}`.
See PROMPTS.md for full prompts. Every response is parsed, validated in code and normalised; invalid JSON gets one repair retry and then a rule-based fallback.

## 6. Human review, safety, failure scenarios
- The instructor must confirm or edit every diagnosed finding before any practice is generated (review step 2 of 4).
- The instructor must approve each practice item. The approve endpoint rejects any item whose answer failed verification. Release requires that no item is still pending.
- No negative labels: a banned-label filter runs on all model text, and findings are phrased as learning gaps.
- Grading uses the answer key only; the model never grades.

| Failure scenario | Handling |
|---|---|
| Model returns a wrong practice answer | Code computes the answer from the expression; on mismatch the item is marked unverified, can't be approved, and can be regenerated |
| Model invents evidence or misconception ids | Quotes not found in learner data are marked ✗; unknown ids are removed; skill is reset to the question's skill or a prerequisite |
| Blurry photo / silent audio / Nexus outage | A quality notice is shown and the pipeline continues on the remaining inputs; on API failure, rule-based findings go to review |

## 7. Additional features (all 30 implemented and verified)
Chosen from a 200-search review and built on top of the mandatory features; code locations, sources, compliance notes and verification results are in [FEATURES.md](FEATURES.md). PS-16 references: CF1–CF6 = core functionalities 1–6, SC = AI safety constraints, M = evaluation measures, OE = optional enhancements.

| # | Feature | How it helps PS-16 |
|---|---|---|
| 1 | Confidence rating per answer | CF3: separates a real misconception from a guess, so diagnoses are evidence-based (SC) |
| 2 | Rapid-guess detection | CF3/SC: too-fast answers become "no evidence", never a misconception or a label |
| 3 | Highlight the wrong line of working | CF2/CF3: cites the exact handwritten line as evidence |
| 4 | First-choice Nexus model (gemma-4-e2b) first, stronger one (claude-haiku-5-5, with a larger token budget) on validation failure | CF3 + guidelines: fewer tokens; doubles as the 2-model comparison |
| 5 | Review queue sorted by uncertainty | CF5: instructor reviews conflicts and low-confidence findings first |
| 6 | Teacher–AI disagreement report | M: raises misconception-to-skill mapping accuracy by fixing prompts |
| 7 | AI-suggested new misconceptions, instructor approves | CF1: extends the instructor-defined skill tree safely |
| 8 | "Find the mistake" practice items | CF4: practice targets the learner's own misconception |
| 9 | 3-level hint ladder | CF6: targeted explanations without giving away answers |
| 10 | Compare two methods ("who is right?") | CF4: practice that confronts the misconception directly |
| 11 | Code-drawn number line / bar model | CF6: clearer explanations (e.g. why common denominators are needed) |
| 12 | Estimate first ("more or less than ½?") | CF4/CF6: learner catches errors like 1/2 + 1/3 = 2/5 themselves |
| 13 | Refutation-style explanations | CF6: names the misconception, then corrects it |
| 14 | Fading worked examples | CF6: practice adapts as the gap closes |
| 15 | Mixed review in reassessment | CF6: second attempt tests skills mixed, not one at a time |
| 16 | Parallel quiz B with its own answer key | CF6/SC: fair second attempt, still graded only against a supplied key |
| 17 | 1-week re-check | CF6/OE (spaced repetition): confirms a resolved gap stays resolved |
| 18 | Mastery = 3 *different* items correct in a row (each item counts once, never after its answer was shown) | CF6/M: more accurate learning-plan updates |
| 19 | "Stuck" alert to instructor | CF5/CF6: human steps in when practice is not working |
| 20 | Teach-back by voice | CF2/CF3: more audio evidence of understanding |
| 21 | Hindi/Hinglish explanations + voice (only if Nexus offers it) | CF6: feedback learners understand |
| 22 | Indian contexts (roti sharing, Hindi fraction words) | CF4: relatable practice for Class 8 learners |
| 23 | Spoken answers ("three by four" → 3/4) | CF2: answers by voice as well as text |
| 24 | "Explain simpler" button (max 2) | CF6: personalised explanations with capped tokens |
| 25 | Accessible audio (transcript, slower voice) | CF6: audio feedback usable by every learner |
| 26 | Blur check + auto-crop in browser | CF2: handles poor-quality photos before spending tokens |
| 27 | Class heatmap + small groups | OE (instructor dashboards): skill gaps visible across learners |
| 28 | Explanation checker (numbers re-computed in code, no answer leakage, sycophancy test) | SC/M: no unverified answers reach learners; practice correctness |
| 29 | Security pack (promptfoo via Nexus, gitleaks, sanitised output, hash-chained audit log) | Guidelines security + CF5: tamper-evident record of approvals |
| 30 | Token savers (smaller images, silence cut by volume, TTS cache) | CF2/CF6 + guidelines: cheaper image, audio and speech calls |

All extras keep the PS rules: AI only via Nexus, grading only against the supplied answer key, instructor approval before learners see anything.

## 8. Test data & licences
All learner data is **synthetic** and was written by the team (`eval/cases.json`, 16 cases). The image attack probes in `eval/inputs/attacks/` are generated by `eval/make_attack_inputs.py`; real handwritten photos and phone voice recordings by team members (who consent to their use) are still to be added there (AUDIT.md, M2). No real student records. The skill tree, answer keys and all other content are the team's original work, all rights reserved ([LICENSE](LICENSE)); third-party components are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
>>>>>>> b8111aca38283017a86d5229cc53567fb3689b54
