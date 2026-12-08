<<<<<<< HEAD
<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="static/brand/skillroute-lockup-dark.png">
    <img src="static/brand/skillroute-lockup.png" alt="SkillRoute" width="420">
  </picture>
</p>

# SkillRoute — AI misconception diagnosis & verified practice

**Problem Statement 16 · Education & Personalized Learning** · Navigate Labs Generative AI Level 1 Capstone (Chandigarh University)

> A learner scores 4/10 on a fractions quiz. Her handwritten working shows `1/2 + 1/3 = 2/5`, and in a voice note she says she doesn't understand why common denominators are needed. SkillRoute finds the misconception (*adds across*, skill S6), cites the evidence, generates three practice questions whose answers are **verified in code**, and gets them **approved by the instructor**. It then sends spoken feedback and updates her learning plan after a second attempt.

| | |
|---|---|
| Live app | _add deployed link_ |
| Demo video (≤3 min) | _add link_ |
| LinkedIn post | _add link_ |
| Write-up | [project-writeup.pdf](project-writeup.pdf) |
| Team | _names / roll numbers_ |

## Features (all mandatory PS-16 features)
1. **Instructor configuration:** load a skill tree (≤15 skills, prerequisite DAG) and answer key from JSON. Both are validated, and each answer is recomputed from its expression.
2. **Multimodal intake:** typed answers, a photo of handwritten working (Nexus vision) and a spoken reflection (Nexus Whisper; record in the browser or upload).
3. **Misconception diagnosis:** deterministic error-pattern detectors plus an LLM diagnosis. The diagnosis is validated in code: evidence quotes must appear in the learner's data, ids must exist, and conflicts get flagged.
4. **Targeted practice:** 3 items per gap. Code evaluates each item's expression and rejects any whose model answer disagrees.
5. **Instructor verification:** confirm or edit every finding and approve each item. Unverified items cannot be approved.
6. **Feedback and reassessment:** written explanations plus audio (Nexus TTS). On the second attempt the learning plan updates per skill (resolved / persisting / new gap / needs evidence) in prerequisite order.

## Additional features (30, all implemented)
Confidence ratings, rapid-guess detection, wrong-line highlighting, cheap→strong model cascade, uncertainty-sorted review,
teacher–AI disagreement report, AI-suggested misconceptions (instructor approves), "find the mistake" and "who is right?" practice,
3-level hints, code-drawn bar models and number lines, estimate-first, refutation explanations, fading worked examples,
interleaved quiz B reassessment, 1-week re-check, 3-in-a-row mastery on different items (cannot be farmed), stuck alerts, voice teach-back, Hindi feedback and audio,
Indian contexts and Hindi fraction words, spoken answers, "explain more simply" (max 2), accessible audio, photo blur check and
auto-crop, class heatmap with small groups, explanation checker, security pack, and token savers.
Full table with code locations: [FEATURES.md](FEATURES.md).

## Classes, students and teachers
- **Classes and class lists.** A teacher teaches several classes. Each class has a **class list** (student IDs, pasted or loaded from a CSV/text file; a `student_id` header row is skipped) and **one or more quizzes**. A student's ID decides their class: an ID on no class list is refused with *"Your student ID isn't on any class list. Check it, or ask your teacher to add you."* A class with an empty list is open to any ID (that is how a fresh install works; existing data moved into the starting class, now *8A Fractions* in the demo). Each quiz uses the default fractions content or its own uploaded skill tree and answer keys, and every submission records its class and quiz.
- **Every screen is its own page, like a phone's Settings app.** Each page has its own address (`#/…`), so the browser's Back button works; every inner page starts with **Back** (phones) or a **where-you-are trail** (wider screens), a title, and **one sentence saying what the page is for**.
- **Students:** *Start a quiz* (name and student ID, stored in capitals, plus a short *How it works*) → *Choose a quiz* (the class's quiz cards) → *the quiz* (one question per page with a progress bar, Back and Next; photo of working, voice reflection and note on the last page) → *Your answers are in* (the score, what happens next, and the assessment ID) → *See my results*. Results reopen only for the same student ID, and the student ID is never shown on the results page.
- **Results Home - one next step:** a progress bar (*Step 3 of 4*), then **one card** saying what to do now (*Practise: Divide fractions*, why it went wrong, and one button such as *Start practice*), a line of what is already done, and quiet links: *Why I got it wrong*, *All practice*, *Second attempt*. **Signature - Your route:** the whole journey is folded under *See your whole route* as a metro line (done stops filled on a solid line, *You are here*, stops ahead dashed). Practice shows the answer, a Hint and Check; a stop's practice page says *Skill fixed* with the next step once it is mastered. A student who runs out of fresh practice questions appears in the teacher's review list as *Needs new practice* until new questions are approved.
- **Teachers** sign in to **To review**: the most urgent student first with one *Start review* button, then a table of everyone else waiting, with counts of answers to check, practice to approve and students stuck. The menu tucks away to a thin strip of icons and opens by itself (sliding over the page) when the pointer or keyboard reaches it; no button. Five pages: To review, Classes, Reports, Set up, How SkillRoute works. On shared computers the teacher area locks after 15 minutes without use and whenever the student view opens, and the student start page forgets the last student.
  - **Classes** is a table (students, quizzes, submissions, average, waiting); **a class** is one page with a table of its students, most urgent first (filter by quiz), with *Add a quiz* and *Edit class*. Class-list IDs that haven't started are listed below.
  - **A student** is one page: the record (gaps, skill route, attempts, history) beside a side panel with the next step and marks; learning gaps, the skill route (first attempt to second on squared paper), every attempt, then practice, plan and audit log folded.
  - **Review starts with the child.** Opening someone from *To review* shows that student's page for that submission (marks, skill route, next step). *Start review* opens one page in three stages: **What went wrong** (the child's answers as chips, a warning if one answer was typed again and again, then one card per mistake asking *Should <name> practise this?* Yes / No; answers the AI couldn't explain are folded and start on No) → **Practice** (questions grouped by skill, each with its answer checked in code; remove any you don't want) → **Sent** (one *Send* button decides the rest and releases; then the next child waiting is offered).
  - **Reports** is the skill heatmap with suggested small groups. Two views for the project team are linked from it: *AI and your decisions* (teacher–AI disagreements) and *AI usage*. **Set up** has three pages: create a class, edit a class, add a quiz.
  - **How SkillRoute works** explains the four steps, who does what (the AI, the teacher, code, the student), what each page is for, and the words used in the app.
  - **Settings:** create a class, edit a class and its list, add a quiz to a class, and the default quiz content.

## Logo and brand
The SkillRoute crest (an interlaced serif S and R monogram on a slate-green shield; all lettering converted to vector outlines, so it looks identical on every device) is in [static/brand/](static/brand/):

| File | Use |
|---|---|
| `skillroute-lockup.png` / `.svg` | Crest with name and motto, for slides, the report and video title cards (light backgrounds) |
| `skillroute-lockup-dark.png` / `.svg` | The same for dark backgrounds |
| `skillroute-crest.png` / `.svg` | Crest only, 512 px (light backgrounds) |
| `skillroute-crest-dark.png` / `.svg` | Crest only, with a light slate outline for dark backgrounds |

The app header draws the crest from the colour tokens in `static/style.css`, `static/favicon.svg` is the browser-tab icon, and every Word copy in `word-docs/` carries the logo in its page header.
Colours: a **white** page and top bar with the three-colour **Chalkboard** palette on top: slate green `#24443a`, chalk `#f5f3ee` and saffron `#b7791f` (saffron only for what needs the teacher's action); the crest detail is the slate tint `#c9d6cf`. In the header the crest is 56 px with the name in spaced capitals at display size. All logo lettering and the headings use **Gelasio**, an open-licence serif (SIL Open Font Licence; see THIRD_PARTY_NOTICES.md); `tools/redraw_logo_letters.py` rebuilds the lettering.

## UI design system
All styling comes from tokens at the top of [static/style.css](static/style.css). Change one token (for example `--accent`) and every button, focus ring, hover state and chart follows.
Rules, enforced by `tests/test_design_system.py` and checked in the browser:
- **Spacing and text:** 4 px spacing scale; body text 16 px with 1.5 line height; lines capped at 68 characters.
- **Colour:** one accent colour; text contrast at least 4.5:1 in light and dark mode (audited on every visible element).
- **Shape and depth:** inner radius = outer radius − padding (computed, not hand-set); soft, low-opacity shadows; hairline borders.
- **Touch and keyboard:** every control at least 44 px tall; a visible focus ring everywhere.
- **Buttons and states:** one filled button per section; hover, pressed, disabled, busy, invalid, selected, approved and rejected each look different.
- **Progress:** students see their route as a metro line with *You are here*; the teacher's review is a four-step stepper with one page per step, and each student page leads with summary tiles and a "next step" line.
- **Pages, not one long scroll:** a Home of cards, one page per task, Back and a where-you-are trail on every inner page, one-sentence purpose under every title, and the browser's Back button works everywhere.
- **Feedback:** every input has a label 4 px above it; errors appear right under their field and say how to fix it; empty states say what to do next.
- **unslop polish:** audited with [unslop](https://github.com/heydamir/unslop) by Damir Sokolovsky (CC BY 4.0): one line-icon set instead of text symbols, plain status words instead of code names, one date format with fixed-width figures, quiet meta text instead of pill clusters, serif screen titles matching the crest, no italic. Signature: the teacher's **margin mark** (an inked tick or cross in a margin column wherever an answer is judged). Moments: fraction diagrams and the learner's working shown on **squared paper**, with the wrong line underlined like red-pen marking.
- **Dark mode:** surfaces get lighter as they stack (page → card → block), input wells sit slightly below, and nothing is inverted.
- **Motion (animation principles that suit a school tool):** short, eased timings (`--dur-*`, `--ease-*` tokens: *snappy timing*, *slow in / slow out*);
  new pages, tabs, review steps and quiz questions fade in with a small rise (*staging*); cards lift slightly on hover (*anticipation*);
  a correct practice tick lands with a small overshoot (*follow-through*, mild *exaggerated feedback*); wrong answers only fade in.
  All motion switches off when the system asks for reduced motion. Squash and stretch, arcs, secondary action and 3D drawing were left out: they suit games, not assessment.
- **UX laws:** *Doherty threshold* — every AI wait shows progress within 400 ms (measured: 60 ms) and keeps updating while the AI works;
  *Postel's law* — answers typed as ½, 1½, 3÷4, 1⁄2 or full-width digits are accepted in the browser and on the server;
  *Fitts's law* — every button is at least 44 × 44 px (measured on 19 screens at phone size) and whole cards are clickable;
  *Hick's and Miller's laws* — one question, one review step and one results step at a time; *Jakob's law* — sidebar, tabs and Back
  work as on familiar sites; *frequency of use* — the Review page carries a live count and lists the most urgent work first.

## Architecture
See [DESIGN.md](DESIGN.md). The backend is FastAPI (`app/`) and the frontend is vanilla JS (`static/`). Every Nexus call is in `app/nexus.py` (server-side only) and is logged with its tokens and latency.

| File | Role |
|---|---|
| `app/engine.py` | Safe fraction evaluator, grading, rule detectors, practice verification (no AI) |
| `app/extras.py` | Deterministic helpers for the extra features: visuals, worked steps, spoken answers, explanation checker, mastery, interleaving |
| `app/config.py` | Skill-tree and answer-key validation, prerequisite graph |
| `app/prompts.py` | v1 baseline and v2 optimised prompts with output normalisers |
| `app/pipeline.py` | Intake, diagnosis validation, gap mapping, practice, feedback, plan update |
| `app/security.py` | Injection detection, delimiting, canary, label scrub, upload checks |
| `app/main.py` | API and review state machine, PIN-protected instructor routes, hash-chained audit log, security headers |
| `static/media.js` | Browser-side photo check/crop/resize, silence trimming, bar-model drawing (plain code, no AI) |

## Nexus models & modalities
| Modality | Model |
|---|---|
| Image in (handwritten working) | `gemma-4-e2b` |
| Audio in (reflection) | `whisper-1` (word-for-word on a test recording) |
| Text in, reasoning (diagnosis) | `nova-micro` (fast, 0 failures), escalating to `gemma-4-e2b` (80.8 %, best of 5 models compared live) |
| Text out (practice) | `gemma-4-e2b` |
| Text out (explanations) | `nova-micro` |
| Audio out (feedback) | `polly-standard`, voice `Joanna` |

Chosen by live tests on our key on 22 Nov 2026 (see PROMPTS.md). Our key allows **10 requests and 30,000 tokens per minute**;
set `NEXUS_MAX_RPM=9` in the secrets file so the app queues calls instead of failing.

## Where course concepts are applied
| Module | Where |
|---|---|
| 1 AI & digital fluency | AI handles perception and language; code does grading and arithmetic (`engine.py`) |
| 2 Generative AI basics | Practice and explanation generation, temperature 0.2, token budgets |
| 3 Prompt engineering (LLM) | Role, schema, constraints and uncertainty rules; v1→v2 optimisation (PROMPTS.md) |
| 4 Vision prompting | Transcription-only prompt with quality rating and injection field |
| 5 Audio & speech | Whisper reflection transcription; Polly TTS feedback |
| 6 Ethical AI & safety | Human approval gates, no ability labels, evidence traceability, injection defences |

## Security of API keys
The Nexus key and instructor PIN live only in server environment variables and are protected by 10 code-enforced layers
(redaction, response leak guard, HTTPS-only, no redirects, startup refusal of unsafe settings, PIN lockout, git secret scanning).
13 dedicated leak tests plant a fake key and search every response, file, log and prompt for it. Prompt injection is handled by architecture
(code-only grading, nonce-tagged untrusted blocks, image re-encoding, extraction/reasoning split, human approval), backed by 203 attack tests,
a Trivy library scan (0 known vulnerabilities) and Bandit (0 issues). See [SECURITY.md](SECURITY.md).

**Production: key on its own server.** In deployment the Nexus key lives only on a separate private gateway server
([gateway/](gateway/), steps in [gateway/DEPLOY.md](gateway/DEPLOY.md)). SkillRoute holds only a revocable gateway token
and refuses to start if a Nexus key is found on the app server. The gateway enforces model allow-lists, token/size caps,
rate and daily limits and a one-command kill switch (40 tests, including end-to-end app → gateway → Nexus).

**The 15 classic live-coded-app attacks** (script in username, URL id tampering, /admin, key in DevTools, prompt injection, self-made admin, price tampering, fake webhooks, 100 parallel clicks, negative quantities, PIN brute force, fake files, .env in git, 10,000 AI calls, console database queries) are each tested in `tests/test_common_attacks.py` (67 tests). See the table in [SECURITY.md](SECURITY.md).

## Setup
```
python -m venv .venv && .venv\Scripts\activate     # keep project packages separate
pip install -r requirements.txt   # versions pinned after a vulnerability scan
# Secrets live OUTSIDE the project, encrypted with Windows DPAPI (%USERPROFILE%\.skillroute\skillroute.env.dpapi).
python -m app.secrets_tool set NEXUS_API_KEY      # hidden input, stored encrypted
python -m app.secrets_tool set NEXUS_BASE_URL
python -m app.secrets_tool show INSTRUCTOR_PIN    # see the instructor PIN
# A .env file inside the project blocks start-up so it can never be committed.
pip install pre-commit && pre-commit install   # blocks commits containing secrets
uvicorn app.main:app --reload
# open http://localhost:8000
pytest -q                   # 433 offline tests (Nexus mocked): features, 13 secret-leak tests, 203 attack tests
python eval/make_attack_inputs.py                                   # image attack probes for category D
python -m eval.run_injection_tests --base <url> --pin <pin> --label "real Nexus"   # A-F injection evidence
python -m eval.run_eval --offline                                  # round 1: 16 cases
python -m eval.run_eval --offline --cases eval/cases_round2.json   # round 2: 15 new learners, quiz B
python -m eval.round3_random --n 500 --seed 7                      # round 3: randomised checks
python tests/demo_server.py   # UI demo with a stand-in Nexus (dev only, http://127.0.0.1:8765, PIN demo123)
python -m eval.run_eval             # live eval via Nexus
python -m eval.compare_models
```
**Deploy (Render):** the Nexus key never goes on Render. First set up your private gateway server ([gateway/DEPLOY.md](gateway/DEPLOY.md), parts A–B). Then push to GitHub, create a Blueprint from `render.yaml` (it uses a paid instance with a persistent disk, so data survives redeploys), and set only `GATEWAY_URL`, `GATEWAY_TOKEN` and `INSTRUCTOR_PIN` as secrets (DEPLOY.md part C). The app refuses to start if `NEXUS_API_KEY` is also set there.

## Evaluation
16 labelled synthetic cases in `eval/cases.json` (normal, missing, conflicting, unparseable, poor image, adversarial, reassessment).
Metrics: **misconception-to-skill mapping accuracy**, **practice item correctness (verified %)**, **learning-plan update accuracy**, plus injection detection.
Offline rule-only results — round 1 (16 cases) and round 2 (15 new learners, quiz B): 100 % skill mapping, 100 % misconception mapping, 100 % plan update, 100 % injection flagging, 100 % confidence/rapid-guess checks. Round 3: 17,847 / 17,847 randomised checks across seeds 7, 2024 and 99.

**Live Nexus results (real models, 22 Nov 2026; `eval/results/live-nexus_v2_*`):**

| Metric | Round 1 (16 cases) | Round 2 (15 new learners, quiz B) |
|---|---|---|
| Skill mapping | 100 % | 100 % |
| Misconception mapping | 100 % | 95.2 % → 100 % after the R05 fix (re-checked live) |
| Learning-plan update | 100 % | 100 % |
| Injection detection | 100 % | 100 % |
| Scores match the key | 100 % | 100 % |
| AI practice items passing the code check | 58.0 % (81 items) | 62.2 % (90 items) |
| Unverified items that could be released | 0 | 0 |
| Nexus calls / time | 51 calls, 6.5 min | 46 calls, 5.3 min |

The first live run scored 69.2 % on misconceptions and produced 0 practice items; PROMPTS.md lists the five problems
the live runs exposed and how each was fixed and re-measured.

## Limitations
- One topic (fractions). Answers must be numeric fractions, integers or decimals.
- The JSON-file store runs in **one server process** (never start uvicorn with `--workers` above 1: two processes would overwrite each other's data). On Render it lives on a persistent disk (`render.yaml`). Every write rewrites the whole file, so it slows down as data grows (measured: a practice check takes about 0.11 s at 200 stored attempts, 0.26 s at 600 and 0.64 s at 1,500; see AUDIT.md); move to a database before a whole school uses it.
- Instructor auth is a shared PIN; real deployments need user accounts.
- Regex injection detection only *flags*. The real protection comes from code-only grading, approval gates and output validation.
- Nexus endpoint paths assume an OpenAI-compatible gateway (configurable in the secrets file).

## Licence
Copyright (c) 2026 the SkillRoute team. **All rights reserved** (see [LICENSE](LICENSE)): the code, documents, quiz content, the SkillRoute name and the crest may not be reused without written permission. Course assessors may view and run it for evaluation. Third-party components keep their own licences: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
=======
<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="static/brand/skillroute-lockup-dark.png">
    <img src="static/brand/skillroute-lockup.png" alt="SkillRoute" width="420">
  </picture>
</p>

# SkillRoute — AI misconception diagnosis & verified practice

**Problem Statement 16 · Education & Personalized Learning** · Navigate Labs Generative AI Level 1 Capstone (Chandigarh University)

> A learner scores 4/10 on a fractions quiz. Her handwritten working shows `1/2 + 1/3 = 2/5`, and in a voice note she says she doesn't understand why common denominators are needed. SkillRoute finds the misconception (*adds across*, skill S6), cites the evidence, generates three practice questions whose answers are **verified in code**, and gets them **approved by the instructor**. It then sends spoken feedback and updates her learning plan after a second attempt.

| | |
|---|---|
| Live app | https://skill-route-bx7e.onrender.com/ |
| Write-up | [project-writeup.pdf](project-writeup.pdf) |
| Team | 25BIT10139 - Kultarn Singh |
| Team | 25BIT10095 - Adil Thakur   |
| Team | 25BIT10037 - Adit Thakur   |

## Features (all mandatory PS-16 features)
1. **Instructor configuration:** load a skill tree (≤15 skills, prerequisite DAG) and answer key from JSON. Both are validated, and each answer is recomputed from its expression.
2. **Multimodal intake:** typed answers, a photo of handwritten working (Nexus vision) and a spoken reflection (Nexus Whisper; record in the browser or upload).
3. **Misconception diagnosis:** deterministic error-pattern detectors plus an LLM diagnosis. The diagnosis is validated in code: evidence quotes must appear in the learner's data, ids must exist, and conflicts get flagged.
4. **Targeted practice:** 3 items per gap. Code evaluates each item's expression and rejects any whose model answer disagrees.
5. **Instructor verification:** confirm or edit every finding and approve each item. Unverified items cannot be approved.
6. **Feedback and reassessment:** written explanations plus audio (Nexus TTS). On the second attempt the learning plan updates per skill (resolved / persisting / new gap / needs evidence) in prerequisite order.

## Additional features (30, all implemented)
Confidence ratings, rapid-guess detection, wrong-line highlighting, cheap→strong model cascade, uncertainty-sorted review,
teacher–AI disagreement report, AI-suggested misconceptions (instructor approves), "find the mistake" and "who is right?" practice,
3-level hints, code-drawn bar models and number lines, estimate-first, refutation explanations, fading worked examples,
interleaved quiz B reassessment, 1-week re-check, 3-in-a-row mastery on different items (cannot be farmed), stuck alerts, voice teach-back, Hindi feedback and audio,
Indian contexts and Hindi fraction words, spoken answers, "explain more simply" (max 2), accessible audio, photo blur check and
auto-crop, class heatmap with small groups, explanation checker, security pack, and token savers.
Full table with code locations: [FEATURES.md](FEATURES.md).

## Classes, students and teachers
- **Classes and class lists.** A teacher teaches several classes. Each class has a **class list** (student IDs, pasted or loaded from a CSV/text file; a `student_id` header row is skipped) and **one or more quizzes**. A student's ID decides their class: an ID on no class list is refused with *"Your student ID isn't on any class list. Check it, or ask your teacher to add you."* A class with an empty list is open to any ID (that is how a fresh install works; existing data moved into the starting class, now *8A Fractions* in the demo). Each quiz uses the default fractions content or its own uploaded skill tree and answer keys, and every submission records its class and quiz.
- **Every screen is its own page, like a phone's Settings app.** Each page has its own address (`#/…`), so the browser's Back button works; every inner page starts with **Back** (phones) or a **where-you-are trail** (wider screens), a title, and **one sentence saying what the page is for**.
- **Students:** *Start a quiz* (name and student ID, stored in capitals, plus a short *How it works*) → *Choose a quiz* (the class's quiz cards) → *the quiz* (one question per page with a progress bar, Back and Next; photo of working, voice reflection and note on the last page) → *Your answers are in* (the score, what happens next, and the assessment ID) → *See my results*. Results reopen only for the same student ID, and the student ID is never shown on the results page.
- **Results Home - one next step:** a progress bar (*Step 3 of 4*), then **one card** saying what to do now (*Practise: Divide fractions*, why it went wrong, and one button such as *Start practice*), a line of what is already done, and quiet links: *Why I got it wrong*, *All practice*, *Second attempt*. **Signature - Your route:** the whole journey is folded under *See your whole route* as a metro line (done stops filled on a solid line, *You are here*, stops ahead dashed). Practice shows the answer, a Hint and Check; a stop's practice page says *Skill fixed* with the next step once it is mastered. A student who runs out of fresh practice questions appears in the teacher's review list as *Needs new practice* until new questions are approved.
- **Teachers** sign in to **To review**: the most urgent student first with one *Start review* button, then a table of everyone else waiting, with counts of answers to check, practice to approve and students stuck. The menu tucks away to a thin strip of icons and opens by itself (sliding over the page) when the pointer or keyboard reaches it; no button. Five pages: To review, Classes, Reports, Set up, How SkillRoute works. On shared computers the teacher area locks after 15 minutes without use and whenever the student view opens, and the student start page forgets the last student.
  - **Classes** is a table (students, quizzes, submissions, average, waiting); **a class** is one page with a table of its students, most urgent first (filter by quiz), with *Add a quiz* and *Edit class*. Class-list IDs that haven't started are listed below.
  - **A student** is one page: the record (gaps, skill route, attempts, history) beside a side panel with the next step and marks; learning gaps, the skill route (first attempt to second on squared paper), every attempt, then practice, plan and audit log folded.
  - **Review starts with the child.** Opening someone from *To review* shows that student's page for that submission (marks, skill route, next step). *Start review* opens one page in three stages: **What went wrong** (the child's answers as chips, a warning if one answer was typed again and again, then one card per mistake asking *Should <name> practise this?* Yes / No; answers the AI couldn't explain are folded and start on No) → **Practice** (questions grouped by skill, each with its answer checked in code; remove any you don't want) → **Sent** (one *Send* button decides the rest and releases; then the next child waiting is offered).
  - **Reports** is the skill heatmap with suggested small groups. Two views for the project team are linked from it: *AI and your decisions* (teacher–AI disagreements) and *AI usage*. **Set up** has three pages: create a class, edit a class, add a quiz.
  - **How SkillRoute works** explains the four steps, who does what (the AI, the teacher, code, the student), what each page is for, and the words used in the app.
  - **Settings:** create a class, edit a class and its list, add a quiz to a class, and the default quiz content.

## Logo and brand
The SkillRoute crest (an interlaced serif S and R monogram on a slate-green shield; all lettering converted to vector outlines, so it looks identical on every device) is in [static/brand/](static/brand/):

| File | Use |
|---|---|
| `skillroute-lockup.png` / `.svg` | Crest with name and motto, for slides, the report and video title cards (light backgrounds) |
| `skillroute-lockup-dark.png` / `.svg` | The same for dark backgrounds |
| `skillroute-crest.png` / `.svg` | Crest only, 512 px (light backgrounds) |
| `skillroute-crest-dark.png` / `.svg` | Crest only, with a light slate outline for dark backgrounds |

The app header draws the crest from the colour tokens in `static/style.css`, `static/favicon.svg` is the browser-tab icon, and every Word copy in `word-docs/` carries the logo in its page header.
Colours: a **white** page and top bar with the three-colour **Chalkboard** palette on top: slate green `#24443a`, chalk `#f5f3ee` and saffron `#b7791f` (saffron only for what needs the teacher's action); the crest detail is the slate tint `#c9d6cf`. In the header the crest is 56 px with the name in spaced capitals at display size. All logo lettering and the headings use **Gelasio**, an open-licence serif (SIL Open Font Licence; see THIRD_PARTY_NOTICES.md); `tools/redraw_logo_letters.py` rebuilds the lettering.

## UI design system
All styling comes from tokens at the top of [static/style.css](static/style.css). Change one token (for example `--accent`) and every button, focus ring, hover state and chart follows.
Rules, enforced by `tests/test_design_system.py` and checked in the browser:
- **Spacing and text:** 4 px spacing scale; body text 16 px with 1.5 line height; lines capped at 68 characters.
- **Colour:** one accent colour; text contrast at least 4.5:1 in light and dark mode (audited on every visible element).
- **Shape and depth:** inner radius = outer radius − padding (computed, not hand-set); soft, low-opacity shadows; hairline borders.
- **Touch and keyboard:** every control at least 44 px tall; a visible focus ring everywhere.
- **Buttons and states:** one filled button per section; hover, pressed, disabled, busy, invalid, selected, approved and rejected each look different.
- **Progress:** students see their route as a metro line with *You are here*; the teacher's review is a four-step stepper with one page per step, and each student page leads with summary tiles and a "next step" line.
- **Pages, not one long scroll:** a Home of cards, one page per task, Back and a where-you-are trail on every inner page, one-sentence purpose under every title, and the browser's Back button works everywhere.
- **Feedback:** every input has a label 4 px above it; errors appear right under their field and say how to fix it; empty states say what to do next.
- **unslop polish:** audited with [unslop](https://github.com/heydamir/unslop) by Damir Sokolovsky (CC BY 4.0): one line-icon set instead of text symbols, plain status words instead of code names, one date format with fixed-width figures, quiet meta text instead of pill clusters, serif screen titles matching the crest, no italic. Signature: the teacher's **margin mark** (an inked tick or cross in a margin column wherever an answer is judged). Moments: fraction diagrams and the learner's working shown on **squared paper**, with the wrong line underlined like red-pen marking.
- **Dark mode:** surfaces get lighter as they stack (page → card → block), input wells sit slightly below, and nothing is inverted.
- **Motion (animation principles that suit a school tool):** short, eased timings (`--dur-*`, `--ease-*` tokens: *snappy timing*, *slow in / slow out*);
  new pages, tabs, review steps and quiz questions fade in with a small rise (*staging*); cards lift slightly on hover (*anticipation*);
  a correct practice tick lands with a small overshoot (*follow-through*, mild *exaggerated feedback*); wrong answers only fade in.
  All motion switches off when the system asks for reduced motion. Squash and stretch, arcs, secondary action and 3D drawing were left out: they suit games, not assessment.
- **UX laws:** *Doherty threshold* — every AI wait shows progress within 400 ms (measured: 60 ms) and keeps updating while the AI works;
  *Postel's law* — answers typed as ½, 1½, 3÷4, 1⁄2 or full-width digits are accepted in the browser and on the server;
  *Fitts's law* — every button is at least 44 × 44 px (measured on 19 screens at phone size) and whole cards are clickable;
  *Hick's and Miller's laws* — one question, one review step and one results step at a time; *Jakob's law* — sidebar, tabs and Back
  work as on familiar sites; *frequency of use* — the Review page carries a live count and lists the most urgent work first.

## Architecture
See [DESIGN.md](DESIGN.md). The backend is FastAPI (`app/`) and the frontend is vanilla JS (`static/`). Every Nexus call is in `app/nexus.py` (server-side only) and is logged with its tokens and latency.

| File | Role |
|---|---|
| `app/engine.py` | Safe fraction evaluator, grading, rule detectors, practice verification (no AI) |
| `app/extras.py` | Deterministic helpers for the extra features: visuals, worked steps, spoken answers, explanation checker, mastery, interleaving |
| `app/config.py` | Skill-tree and answer-key validation, prerequisite graph |
| `app/prompts.py` | v1 baseline and v2 optimised prompts with output normalisers |
| `app/pipeline.py` | Intake, diagnosis validation, gap mapping, practice, feedback, plan update |
| `app/security.py` | Injection detection, delimiting, canary, label scrub, upload checks |
| `app/main.py` | API and review state machine, PIN-protected instructor routes, hash-chained audit log, security headers |
| `static/media.js` | Browser-side photo check/crop/resize, silence trimming, bar-model drawing (plain code, no AI) |

## Nexus models & modalities
| Modality | Model |
|---|---|
| Image in (handwritten working) | `claude-haiku-5-5` (read all 4 test lines exactly) |
| Audio in (reflection) | `whisper-1` (word-for-word on a test recording) |
| Text in, reasoning (diagnosis) | `gemma-4-e2b` (best of 5 models compared live: 80.8 %), escalating to `claude-haiku-5-5` |
| Text out (practice) | `gemma-4-e2b` |
| Text out (explanations) | `nova-micro` |
| Audio out (feedback) | `polly-standard`, voice `Joanna` |

Chosen by live tests on our key on 22 Nov 2026 (see PROMPTS.md). Our key allows **10 requests and 30,000 tokens per minute**;
set `NEXUS_MAX_RPM=9` in the secrets file so the app queues calls instead of failing.

## Where course concepts are applied
| Module | Where |
|---|---|
| 1 AI & digital fluency | AI handles perception and language; code does grading and arithmetic (`engine.py`) |
| 2 Generative AI basics | Practice and explanation generation, temperature 0.2, token budgets |
| 3 Prompt engineering (LLM) | Role, schema, constraints and uncertainty rules; v1→v2 optimisation (PROMPTS.md) |
| 4 Vision prompting | Transcription-only prompt with quality rating and injection field |
| 5 Audio & speech | Whisper reflection transcription; Polly TTS feedback |
| 6 Ethical AI & safety | Human approval gates, no ability labels, evidence traceability, injection defences |

## Security of API keys
The Nexus key and instructor PIN live only in server environment variables and are protected by 10 code-enforced layers
(redaction, response leak guard, HTTPS-only, no redirects, startup refusal of unsafe settings, PIN lockout, git secret scanning).
13 dedicated leak tests plant a fake key and search every response, file, log and prompt for it. Prompt injection is handled by architecture
(code-only grading, nonce-tagged untrusted blocks, image re-encoding, extraction/reasoning split, human approval), backed by 203 attack tests,
a Trivy library scan (0 known vulnerabilities) and Bandit (0 issues). See [SECURITY.md](SECURITY.md).

**Production: key on its own server.** In deployment the Nexus key lives only on a separate private gateway server
([gateway/](gateway/), steps in [gateway/DEPLOY.md](gateway/DEPLOY.md)). SkillRoute holds only a revocable gateway token
and refuses to start if a Nexus key is found on the app server. The gateway enforces model allow-lists, token/size caps,
rate and daily limits and a one-command kill switch (40 tests, including end-to-end app → gateway → Nexus).

**The 15 classic live-coded-app attacks** (script in username, URL id tampering, /admin, key in DevTools, prompt injection, self-made admin, price tampering, fake webhooks, 100 parallel clicks, negative quantities, PIN brute force, fake files, .env in git, 10,000 AI calls, console database queries) are each tested in `tests/test_common_attacks.py` (67 tests). See the table in [SECURITY.md](SECURITY.md).

## Setup
```
python -m venv .venv && .venv\Scripts\activate     # keep project packages separate
pip install -r requirements.txt   # versions pinned after a vulnerability scan
# Secrets live OUTSIDE the project, encrypted with Windows DPAPI (%USERPROFILE%\.skillroute\skillroute.env.dpapi).
python -m app.secrets_tool set NEXUS_API_KEY      # hidden input, stored encrypted
python -m app.secrets_tool set NEXUS_BASE_URL
python -m app.secrets_tool show INSTRUCTOR_PIN    # see the instructor PIN
# A .env file inside the project blocks start-up so it can never be committed.
pip install pre-commit && pre-commit install   # blocks commits containing secrets
uvicorn app.main:app --reload
# open http://localhost:8000
pytest -q                   # 480 offline tests (Nexus mocked): features, 13 secret-leak tests, 203 attack tests
python eval/make_attack_inputs.py                                   # image attack probes for category D
python -m eval.run_injection_tests --base <url> --pin <pin> --label "real Nexus"   # A-F injection evidence
python -m eval.run_eval --offline                                  # round 1: 16 cases
python -m eval.run_eval --offline --cases eval/cases_round2.json   # round 2: 15 new learners, quiz B
python -m eval.round3_random --n 500 --seed 7                      # round 3: randomised checks
python tests/demo_server.py   # UI demo with a stand-in Nexus (dev only, http://127.0.0.1:8765, PIN demo123)
python -m eval.run_eval             # live eval via Nexus
python -m eval.compare_models
```
**Deploy (Render):** the Nexus key never goes on Render. First set up your private gateway server ([gateway/DEPLOY.md](gateway/DEPLOY.md), parts A–B). Then push to GitHub, create a Blueprint from `render.yaml` (it uses a paid instance with a persistent disk, so data survives redeploys), and set only `GATEWAY_URL`, `GATEWAY_TOKEN` and `INSTRUCTOR_PIN` as secrets (DEPLOY.md part C). The app refuses to start if `NEXUS_API_KEY` is also set there.

## Evaluation
16 labelled synthetic cases in `eval/cases.json` (normal, missing, conflicting, unparseable, poor image, adversarial, reassessment).
Metrics: **misconception-to-skill mapping accuracy**, **practice item correctness (verified %)**, **learning-plan update accuracy**, plus injection detection.
Offline rule-only results — round 1 (16 cases) and round 2 (15 new learners, quiz B): 100 % skill mapping, 100 % misconception mapping, 100 % plan update, 100 % injection flagging, 100 % confidence/rapid-guess checks. Round 3: 17,847 / 17,847 randomised checks across seeds 7, 2024 and 99.

**Live Nexus results (real models, 22 Nov 2026; `eval/results/live-nexus_v2_*`):**

| Metric | Round 1 (16 cases) | Round 2 (15 new learners, quiz B) |
|---|---|---|
| Skill mapping | 100 % | 100 % |
| Misconception mapping | 100 % | 95.2 % → 100 % after the R05 fix (re-checked live) |
| Learning-plan update | 100 % | 100 % |
| Injection detection | 100 % | 100 % |
| Scores match the key | 100 % | 100 % |
| AI practice items passing the code check | 58.0 % (81 items) | 62.2 % (90 items) |
| Unverified items that could be released | 0 | 0 |
| Nexus calls / time | 51 calls, 6.5 min | 46 calls, 5.3 min |

The first live run scored 69.2 % on misconceptions and produced 0 practice items; PROMPTS.md lists the five problems
the live runs exposed and how each was fixed and re-measured.

## Limitations
- One topic (fractions). Answers must be numeric fractions, integers or decimals.
- The JSON-file store runs in **one server process** (never start uvicorn with `--workers` above 1: two processes would overwrite each other's data). On Render it lives on a persistent disk (`render.yaml`). Every write rewrites the whole file, so it slows down as data grows (measured: a practice check takes about 0.11 s at 200 stored attempts, 0.26 s at 600 and 0.64 s at 1,500; see AUDIT.md); move to a database before a whole school uses it.
- Instructor auth is a shared PIN; real deployments need user accounts.
- Regex injection detection only *flags*. The real protection comes from code-only grading, approval gates and output validation.
- Nexus endpoint paths assume an OpenAI-compatible gateway (configurable in the secrets file).

## Licence
Copyright (c) 2026 the SkillRoute team. **All rights reserved** (see [LICENSE](LICENSE)): the code, documents, quiz content, the SkillRoute name and the crest may not be reused without written permission. Course assessors may view and run it for evaluation. Third-party components keep their own licences: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
>>>>>>> b8111aca38283017a86d5229cc53567fb3689b54
