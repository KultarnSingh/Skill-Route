# SkillRoute — deep audit (22 Nov 2026)

Everything below was measured on this codebase today: real scans, real timings, real reproductions.
Nothing is estimated unless it says so. No code was changed by the audit
(one eval result file was overwritten by a measurement run and restored with its documented command: 17,847 / 17,847 checks, as before).

**Assumed load:** one school; a few teachers sharing one PIN; 30–200 Class 8 students; one server process (as `Procfile` starts it).

## Fix status (same day, re-measured after the fixes)

| Finding | Status | Evidence after the fix |
|---|---|---|
| M1 server freezes during AI work | **Fixed** (app + gateway) | status check during a submission: 3.19 s → **0.35 s**, identical to the 0.34–0.42 s baseline on this machine |
| M2 no real photos / recordings | **Open — needs the team** | — |
| M3 no live AI evaluation | **Fixed** | live runs on the real key: skill 100 %, misconception 100 % / 95.2 % (→ 100 % after the R05 fix), plan 100 %, injection 100 %, practice verified 58–62 %, 0 unverified releasable (README, PROMPTS.md) |
| M4 README puts the key on Render | **Fixed** | README deploy step now points to the gateway; app still refuses to start with both set |
| M5 children's data | **Open — needs your decisions** (notice text, retention period) | — |
| S1 storage rewrites | **Partly fixed** — reads no longer write; writes are compact | open a quiz at 600 stored attempts 1,014 → **134 ms**; practice check 1,035 → **262 ms**; file 11.9 → 8.3 MB. A database is still the real fix. |
| S2 one-character evidence | **Fixed** | the `"6"` quote is no longer verified, no lines marked, finding falls back to the typed answer and gets the "could not be traced" flag |
| S3 10-screen results page | **Fixed** | results open in 3 steps; 5,620 px → 1,907 px (plan) / 1,544 px (practice) |
| S4 practice dead-ends | **Fixed** | one question per page with its own Check; stuck students listed in the Review queue as *Needs new practice* until new questions are approved (tested) |
| S5 upload cap | **Fixed** | 16 MB request cap; a 6 MB photo still gets the "5 MB" message beside the photo field |
| S6 lockout abuse | **Fixed** | a guessing wave is refused and logged, the right PIN still works (tested); Windows gateway command has `--proxy-headers` |
| S7 accessibility | **Fixed** | axe-core: 2 serious rules → **0** on all 19 screens, light/desktop and dark/phone |
| S8 tests / CI / hooks | **Fixed** | `engine.py` coverage 68 % → **86 %** (total 89 %); 13 detector cases + 5 correct-answer cases tested; `.github/workflows/tests.yml` runs the suite; pre-commit installed and proven to block a staged GitHub token |
| S9 licences | **Fixed** — `LICENSE` (all rights reserved, assessors may view and run); `THIRD_PARTY_NOTICES.md` (Lucide ISC + Feather MIT text, all dependencies); graphify `LICENSE`, `LICENSE-MIT`, `NOTICE` copied; DESIGN.md's CC BY claim replaced | logo lettering redrawn from Gelasio (SIL OFL) at the same size, position and S/R balance; Gelasio web fonts for the header |
| S10 docs drift | **Fixed** — classes sections added to DESIGN.md and FEATURES.md; test counts, PIN behaviour, deploy, storage limits, results steps updated; Word export now builds from `tools/package.json` | all docs current as of 22 Nov 2026 |

Totals after the fixes: **433 tests pass**, Bandit **0** issues (3,661 lines), gitleaks **0** in tracked files.

## Scorecard

| Area | Score | Why (evidence below) |
|---|---|---|
| Security (code) | **8 / 10** | 0 Bandit issues, 0 known CVEs, 0 XSS sinks unescaped, strong upload and secret handling. Lost points: lockout can be abused to lock teachers out, gateway doc gap. |
| Privacy (children's data) | **3 / 10** | No privacy notice, no consent step, no way to delete a student, data kept forever, data sent to an outside AI service. |
| Architecture | **5 / 10** | Clear module split and a good AI-safety pipeline, but a whole-file JSON store, AI calls that freeze the server, and two 1,200-line files. |
| Performance at school scale | **3 / 10** | Server freezes during every AI call; opening a quiz takes 1 s at 600 stored attempts and queues behind everyone else. |
| AI quality evidence | **3 / 10** | Rules engine proven (17,847 checks), but no live AI evaluation and no real handwritten or voice inputs. |
| Tests and CI | **7 / 10** | 406 passing tests, 87 % coverage. Grading engine only 68 %; CI never runs the tests; commit hooks not installed. |
| Design and accessibility | **7 / 10** | 0 contrast failures; 2 serious axe rules; student results page is 10 screens long; practice dead-ends. |
| Licences | **5 / 10** | All dependencies permissive. No project licence; missing notices for Lucide and graphify; logo letters traced from a Microsoft font. |
| Documentation accuracy | **5 / 10** | Thorough, but the deploy step contradicts the key-off-cloud rule, claims real captures that don't exist, and misses the classes redesign. |

## Must fix (before real students or before submission)

### M1. The server freezes for everyone while one submission is analysed
- **Where:** `app/main.py` — `submit`, `practice_by_voice`, `teach_back`, `reassess` are `async` but call blocking code (`pipeline.process_attempt`, `nexus.transcribe`, `sanitize_image`). The gateway has the same pattern: `gateway/gateway.py` `chat`, `transcribe`, `speech` call blocking `httpx.post` inside `async` endpoints.
- **Evidence:** real uvicorn, simulated 3 s AI call: a `/api/health` request sent during one submission took **3.19 s** (normally milliseconds). Real calls (vision → speech-to-text → diagnosis) take 10–30 s, so a class submitting together waits in a single queue, and the teacher's pages hang too.
- **Fix:** run the blocking work with `await run_in_threadpool(...)` (already in Starlette), or make those endpoints plain `def`. About 10 lines across both servers.

### M2. No real handwritten photos or voice recordings in the test inputs — but the docs say there are
- **Evidence:** `eval/inputs/` contains 5 computer-generated PNGs (`D1`–`D5`) and **0 audio files**. `DESIGN.md` §8 says "Handwritten photos and voice recordings are captured by team members". `eval/make_attack_inputs.py` itself notes the guidelines require at least half of image/audio test inputs to be real captures.
- **Fix:** photograph handwritten working (including one sheet with an injection line) and record the audio scripts in `eval/inputs/attacks/AUDIO_SCRIPTS.md` with a phone; then re-run `eval/run_injection_tests.py`. Needs the team.

### M3. No live AI evaluation exists
- **Evidence:** all 24 files in `eval/results/` are offline rule-only runs or randomised engine checks. `README.md` says "Live Nexus results: see `eval/results/` and PROMPTS.md" — there are none. How well Nexus diagnoses misconceptions (the core of PS-16) is unmeasured.
- **Fix:** run `python -m eval.run_eval` and `python -m eval.compare_models` with the real key; record the numbers in README and PROMPTS.md. Also fill the README's Team row (`_names / roll numbers_`).

### M4. The README tells you to put the Nexus API key on Render
- **Evidence:** `README.md:146` — "set `NEXUS_BASE_URL`, `NEXUS_API_KEY` and `INSTRUCTOR_PIN` as secrets". `render.yaml` and `gateway/DEPLOY.md` (C2) use `GATEWAY_URL` + `GATEWAY_TOKEN` and say to delete `NEXUS_API_KEY` from the app host. The app even refuses to start with both set (`app/secrets_guard.py`).
- **Fix:** rewrite that line to point at `gateway/DEPLOY.md` part C.

### M5. Children's personal data has no privacy notice, consent, deletion or retention limit
- **What is collected:** name, student ID, answers, handwriting transcription, speech transcription, typed notes; photos and audio are sent to Nexus (an outside service). Raw photos and recordings are **not** stored (verified), but transcripts and names are kept with no expiry.
- **Evidence:** no delete endpoint and no retention code in `app/` (searched for delete/retention/purge/erase); no privacy or consent text in `static/index.html`.
- **Why it matters:** Class 8 students are children under India's DPDP Act 2023. The DPDP Rules (notified 14 Nov 2025) phase in verifiable parental consent, data minimisation and erasure duties about 18 months after notification (≈ May 2027). Schools have a limited exemption for teaching purposes; an outside platform acting for the school may not. *Not legal advice — confirm the final Schedule text.*
- **Fix (small):** a short privacy notice on the Start screen (what is collected, why, who processes it); a teacher action to delete a student's data; an automatic purge of transcripts after a set period; record in SECURITY.md that the school is the data fiduciary.

## Should fix

### S1. Storage does not scale: every write rewrites the whole file, and reads also write
Real timings (demo submissions cloned to each size, median of 5, in-process):

| Stored attempts | `state.json` | Open a quiz | Check practice | Teacher list | One student's results |
|---|---|---|---|---|---|
| 30 | 0.6 MB | 86 ms | 67 ms | 14 ms | 11 ms |
| 200 | 4.0 MB | 381 ms | 497 ms | 88 ms | 73 ms |
| 600 | 11.9 MB | 1,014 ms | 1,035 ms | 244 ms | 182 ms |
| 1,500 | 29.7 MB | 2,449 ms | 2,487 ms | 579 ms | 510 ms |

Each attempt is ~20 KB. All writes hold one global lock, so 30 students opening a quiz at 600 stored attempts wait up to ~30 s in turn.
**Fix:** stop `GET /api/quiz`, `POST /api/learner/start` and `GET /api/instructor/config` from saving when nothing changed (quick); move to SQLite (proper).

### S2. A one-character AI quote marks correct working as the error
- **Where:** `app/pipeline.py:122-124` and `:188-189`.
- **Evidence:** correct working `["1/2 + 1/3", "= 3/6 + 2/6", "= 5/6", "check: 1 whole is 6/6"]` with a wrong typed answer; the AI quoting `"6"` is accepted as verified, and **3 correct lines** get the red-pen underline. It also hides weak AI output from the escalation check.
- **Fix:** require a normalised quote of at least 3 characters for working/reflection evidence.

### S3. The student results page is about 10 screens long
- **Evidence:** 5,620 px tall at a 533 px viewport; the second attempt starts at 5,253 px.
- **Fix:** split into steps like the teacher review: Your gaps → Practice → Second attempt.

### S4. Practice dead-ends after one round
- **Evidence:** 3 approved items per skill, mastery needs 3 correct in a row (`app/extras.py:242`), and "Check my practice" marks all items at once. In a real run every skill showed "no new questions left" after the first check; one mistake means waiting for the teacher.
- **Fix:** about 6 verified items per gap (teacher still approves) and one practice question per page.

### S5. Valid uploads can be refused
- **Evidence:** `MAX_BODY = 12 MB` (`app/main.py:85`) but the form allows a 5 MB photo plus a 10 MB recording; a 3 MB photo with a 10 MB recording gets "request too large", which the page can't route to either field.
- **Fix:** raise to 16 MB.

### S6. Lockouts can be abused to lock out the owner
- **App:** `PIN_GLOBAL_MAX = 50` (`app/main.py:62`): 50 wrong PINs from anywhere lock **every** teacher out for 15 minutes, and an attacker can repeat it indefinitely.
- **Gateway (Windows instructions):** `gateway/DEPLOY.md:183` runs uvicorn behind Caddy/Cloudflare without `--proxy-headers`, so every caller appears as 127.0.0.1; 10 bad tokens from anyone lock **your app** out of the gateway for 15 minutes, repeatedly. (The Linux instructions at line 87 are correct.)
- **Fix:** add `--proxy-headers --forwarded-allow-ips 127.0.0.1` to the Windows command; for the app, keep per-IP lockout and replace the global lock with an alert plus a slower global limit.

### S7. Accessibility: 2 serious axe-core rules fail
axe-core 4.10.3, WCAG 2.2 AA + best practice, 19 screens, light/desktop and dark/phone:
- `aria-prohibited-attr` — 10 elements: skill-route dots (`.route-dot`) have `aria-label` but no role, so screen readers skip them. Fix: `role="img"`.
- `scrollable-region-focusable` — up to 6 elements on 5 screens (results, review step, heatmap, usage, settings): sideways-scrolling tables can't be reached by keyboard. Fix: `tabindex="0"`, `role="region"` and a label on `.scroll`.
- Colour contrast: 0 failures (axe and our own audit agree).

### S8. Tests guard less than they look
- Coverage (coverage.py 7.10.7, 406 tests): **87 % overall**; `engine.py` **68 %**, `secrets_tool.py` 47 %.
- 5 of the 7 rule-detector families (simplify, mixed numbers, compare, multiply/"of", equivalent fractions) never run in the test suite. They work today — a 13-case check gave **13 / 13** correct — but nothing would catch a regression.
- CI (`.github/workflows/secret-scan.yml`) only scans for secrets; the 406 tests never run in CI.
- The new Git repo has **no hooks installed**, so the documented pre-commit secret block is not active on this machine.
- **Fix:** add the 13-case table as a test; add a CI job running `pytest`; run `pre-commit install`.

### S9. Licences
- **No project licence.** There is no `LICENSE` file, so by default nobody else may reuse the code; `DESIGN.md` says the quiz content is CC BY 4.0 but nothing in the repo states it.
- **Lucide icons (ISC):** icon paths are copied into `static/index.html` and `static/app.js`; ISC requires the copyright and permission notice in all copies. Only a code comment mentions it. Add a `THIRD_PARTY_NOTICES.md` with the Lucide ISC notice (and the Feather MIT notice Lucide carries).
- **graphify skill (Apache-2.0):** `.claude/skills/graphify/SKILL.md` was copied without graphify's `LICENSE` and `NOTICE`, which Apache-2.0 requires when redistributing. (Ponytail's MIT licence was copied correctly.)
- **Logo letters (fixed the same day: redrawn from Gelasio, SIL OFL):** the crest's S and R were outlines traced from **Georgia Bold**, a Microsoft font. Microsoft's font FAQ says converting Windows fonts to other formats is not permitted, and logo use is not clearly granted. Safest fix: redraw the letters from an SIL Open Font Licence serif (for example Libre Baskerville or EB Garamond), which allows this.
- **Dependencies — all fine:** 30 Python packages are MIT, BSD, Apache-2.0, PSF, MIT-CMU, plus `certifi` (MPL-2.0, fine unmodified). Word-export libraries: 17 MIT, 2 ISC, `jszip` (MIT or GPL — choose MIT), `pako` (MIT and Zlib), `sax` (Blue Oak). Gateway: same permissive set.

### S10. Documentation and tooling drift
- `DESIGN.md`, `SECURITY.md`, `FEATURES.md`, `AI_USAGE.md` and `PROMPTS.md` have **0 mentions** of classes, class lists or the student start step (last edited 20 Nov; the classes work landed 22 Nov).
- Stale counts (understated): docs say 214 tests and 161 attack tests; today there are **406** and **203**. Correct counts: gateway 40 ✓, common attacks 67 ✓, secrets 13 ✓, features 30 ✓.
- `README.md` Limitations still says data resets on redeploy; `render.yaml` now has a disk.
- The Word export (`tools/md2docx.js`) depends on `node_modules` in a temporary folder from an old session, with no `package.json` in the project: the Word copies can't be rebuilt once that folder is cleared.

## Nice to have
- **Code structure:** `main.py` (1,229 lines) and `pipeline.py` score maintainability grade C (radon MI 0.00); `validate_findings` (cyclomatic 68) and `detect_misconception` (64) are far above the usual limit of 10–20. 3 unused imports in `main.py:22`. Lint: 1,322 ruff findings, 1,222 of them long lines; no real bugs found by lint.
- **Supply chain:** Render installs `requirements.txt` (9 direct pins), so 21 indirect packages float; `pytest` is installed in production; CI downloads gitleaks without a checksum; GitHub Actions pinned by tag, not commit SHA.
- **Single-process assumption:** locks and rate limits live in memory; running with `--workers 2` would let two processes overwrite `state.json`. Document it next to the Procfile.
- Abuse-guard dictionaries never shrink; `STAGES` in `static/app.js` is unused.

## Verified healthy
| Check | Tool / method | Result |
|---|---|---|
| Known vulnerabilities | Trivy 0.75.0, app lock file (30 pkgs) + gateway | **0** |
| Python security lint | Bandit 1.8.6, 3,633 lines | **0 issues** (3 justified `nosec`: fixed Windows tools, no shell) |
| Secrets in tracked files | gitleaks 8.30.1 | **0** (8 hits only in ignored graphify cache) |
| XSS | manual review of all 118 non-trivial template interpolations, 65 HTML sinks | **0 unescaped**; CSP blocks inline scripts as a second wall |
| Grading engine | 3 randomised seeds | **17,847 / 17,847** checks; detectors 13 / 13 on classic errors |
| Tests | pytest | **406 passed** |
| Contrast | custom audit + axe | **0 failures**, light and dark |
| Uploads | code review | magic-byte check, decompression-bomb limit, metadata stripped, re-drawn at 1024 px |
| Gateway | code review | hashed tokens (constant-time), model allow-list, token/size/rate/daily caps, kill switch, key-leak guard, no redirects |

## Not checked
Real Nexus calls (no key used), a live Render or gateway deployment, real phones and screen readers, many simultaneous users (one slow request was tested), and legal advice on DPDP or font licensing.

## Sources
- Microsoft font FAQ: https://learn.microsoft.com/typography/fonts/font-faq
- Lucide licence: https://lucide.dev/license
- DPDP Rules 2025 coverage: https://www.livelaw.in/amp/top-stories/digital-personal-data-protection-rules-2025-notified-309928 · https://ksandk.com/data-protection-and-data-privacy/childrens-data-protection-under-indias-dpdp-rules/ · https://www.livelaw.in/articles/dpdp-child-data-rules-demand-edtech-platforms-555317
