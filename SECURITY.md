<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="static/brand/skillroute-lockup-dark.png">
    <img src="static/brand/skillroute-lockup.png" alt="SkillRoute" width="420">
  </picture>
</p>

# SECURITY.md — How SkillRoute keeps the Nexus API key and instructor PIN secret

## Where the secrets live
| Secret | Stored in | Never appears in |
|---|---|---|
| `NEXUS_API_KEY` | Locally: **encrypted with Windows DPAPI** in `%USERPROFILE%\.skillroute\skillroute.env.dpapi` - outside the project, readable only by your Windows account, decryptable only by your account on this PC and only by SkillRoute (extra entropy). Decrypted in memory at start-up by `app/envfile.py`; never written back to disk. Production: Render "secret" env var. | Browser code, prompts sent to AI models, git, logs, `state.json`, usage log, error messages, API responses |
| `INSTRUCTOR_PIN` | Server environment variable only | The same places; the browser keeps it in memory only (never in localStorage or cookies) |

### Production: gateway mode (key on a separate private server)
For deployment the Nexus key lives **only on a separate gateway server** (`gateway/gateway.py`, steps in [gateway/DEPLOY.md](gateway/DEPLOY.md)).
The app server holds only `GATEWAY_URL` + `GATEWAY_TOKEN`, and **refuses to start if `NEXUS_API_KEY` is present** on it.

| Server | Holds | If it is compromised |
|---|---|---|
| App server (SkillRoute) | gateway token, instructor PIN | attacker can only make limited calls through the gateway (5 models, max 4,000 tokens/call, 60/min, 2,000 calls and 1.5 M tokens/day); owner stops it instantly with the kill switch and rotates the token. **The Nexus key is never exposed.** |
| Gateway server | Nexus key, SHA-256 hash of the token (not the token) | revoke the Nexus key in Nexus, rebuild the server |

Gateway controls (all tested in `tests/test_gateway.py`, 40 tests incl. end-to-end app → gateway → Nexus): token checked by SHA-256 hash in constant time;
brute-force lockout (10 failures / 15 min); optional IP allow-list; only 3 operations exist (chat, transcription, speech) and no docs/schema;
model allow-list; unknown request fields dropped (no tools, streaming, `n`, `logit_bias`); max_tokens / TTS length / audio size / body size caps;
per-minute rate limit and daily request + token caps; kill switch (`GATEWAY_DISABLED=1` or a `KILL` file); HTTPS-only upstream, redirects refused;
errors redacted; any response containing the key blocked; call log without bodies, tokens or keys; refuses to start with an http URL, a placeholder key or no token hash.

## The 15 classic attacks on live-coded apps (`tests/test_common_attacks.py`, 67 tests)
| # | Attack | What happens in SkillRoute | Where |
|---|---|---|---|
| 1 | Script in my username | Name limited to letters, digits, space, `.'-`; every value escaped before display; CSP blocks inline scripts | `main._ALIAS_BAD`, `static/app.js esc()`, CSP header |
| 2 | Change the number in the URL | IDs are 128-bit random (not 1, 2, 3...); 20 unknown IDs in 15 min from one address -> 429; the ID is removed from the address bar after loading | `get_assessment`, `leak_guard`, `app.js` |
| 3 | Just type /admin | No admin page; every `/api/instructor/*` route checks the PIN before routing; no `/docs` or schema | `leak_guard` |
| 4 | Take the API key from DevTools | Key never leaves the server (in production it is not even on the app server - gateway); responses containing a secret are blocked | `nexus.py`, `gateway/` |
| 5 | Tell the AI to ignore its instructions | Grading is code against the answer key; AI output is advisory and reviewed; injection text is flagged | `engine.grade_attempt`, `security.py` |
| 6 | Make myself admin at sign-up | No accounts or roles; extra form fields ignored; JSON bodies with unknown fields rejected (422) | `ConfigDict(extra="forbid")` |
| 7 | Change the price before checkout | Score and correctness are always computed on the server; a client-sent `correct`/`score` is rejected or ignored | `grade_attempt`, `grade_practice` |
| 8 | Send a fake "payment succeeded" | No webhooks/callbacks exist; only the PIN-protected instructor can change status | route list test |
| 9 | Click "redeem" 100 times at once | Each AI action runs once per assessment at a time (409 for the rest); limits re-checked when saving | `main.exclusive`, `one_at_a_time` |
| 10 | Order -1 items | Answers must be short scalars for real question ids; negative/huge timings ignored; practice payloads size-limited | `check_answers`, `PracticeAnswers`, `engine` |
| 11 | Brute-force the 6-digit code | PIN must be 12+ chars, not all digits (start-up refuses otherwise); 5 wrong / 15 min per address; 50 wrong from all addresses in 15 min -> further wrong PINs refused and a critical alert logged, while the right PIN still works (so a botnet cannot lock the teacher out); forged `X-Forwarded-For` ignored unless behind our proxy | `secrets_guard`, `leak_guard`, `_client_ip` |
| 12 | Upload a file that isn't a photo | Magic-byte check, full decode and re-encode with Pillow (PHP/SVG/EXE/fake-PNG rejected); audio extension allow-list | `security.check_image`, `sanitize_image`, `check_audio` |
| 13 | Find the .env in git history | Secrets live outside the project, DPAPI-encrypted; `.gitignore` blocks `.env*`, `*.env`, `*.dpapi`; gitleaks pre-commit + full-history CI scan; start-up refuses a secrets file inside the project | `.gitignore`, `.github/workflows/secret-scan.yml`, `envfile.py` |
| 14 | Call the AI endpoint 10,000 times | 20/min per address + 120/min across all addresses; per-assessment caps (2 simplify/skill, 3 teach-back/skill, 3 reassessments, 60 voice answers, translation cached); app-side daily cap of 1,500 AI calls; gateway daily request/token caps + kill switch | `rate_limit`, `nexus._daily_cap_reached`, `gateway.py` |
| 15 | Query the whole database from the console | There is no database endpoint; data files are not served; the learner API returns only that learner's safe view | `learner_view`, static mount |

Behind Render or Caddy set `SKILLROUTE_TRUSTED_PROXY=1` (already in `render.yaml`) so limits apply to the real visitor and not to the proxy's address.

## Protection layers (all enforced in code and tested)
| # | Layer | What it prevents | Code |
|---|---|---|---|
| 1 | Key only sent in the `Authorization` header of server-to-Nexus calls | Key reaching the browser or an AI prompt | `app/nexus.py` |
| 2 | HTTPS required for the Nexus URL (plain HTTP allowed only to this machine for testing); URLs with embedded passwords rejected | Key travelling unencrypted | `secrets_guard.check_base_url` |
| 3 | Redirects refused (`follow_redirects=False`, 3xx treated as an error) | Key being forwarded to another host | `app/nexus.py` |
| 4 | Every Nexus error message is redacted before it is stored, logged or shown | Gateways that echo the key back in error text | `NexusError`, `secrets_guard.redact` |
| 5 | Log filter redacts every log line and traceback (app, uvicorn, httpx); httpx debug logging disabled | Key in console or log files | `secrets_guard.install_log_redaction` |
| 6 | Response leak guard: any API response containing a real secret value is blocked (HTTP 500) and a critical log is written | Any future bug that would echo a secret | `main.leak_guard` |
| 7 | Startup refusal: weak/placeholder PIN, placeholder key, non-HTTPS Nexus URL, or PIN equal to key | Deploying with unsafe settings | `secrets_guard.startup_problems` |
| 8 | PIN brute-force lockout: 5 wrong PINs in 15 minutes locks instructor routes for that IP; constant-time comparison | Guessing the PIN | `main.leak_guard`, `require_instructor` |
| 9 | Security headers: strict CSP (`connect-src 'self'`), `no-store` on API responses, HSTS on HTTPS, no API docs/schema endpoints | Browser exfiltration, cached instructor data | `main.security_headers` |
| 11 | Secrets file outside the project, encrypted with Windows DPAPI (bound to your Windows account + SkillRoute-specific entropy, tamper-detected); plain-text copies are wiped and block start-up; a secrets file inside the project is refused | Secrets in the repo, readable by other users, or usable if the file is copied to another PC/account | `app/dpapi.py`, `app/envfile.py`, `app/secrets_tool.py` |
| 10 | Git protection: `.gitignore` blocks `.env*`, key files, credentials; pre-commit gitleaks hook + "no .env" hook; GitHub Action scans full history on every push | Committing a secret | `.gitignore`, `.pre-commit-config.yaml`, `.github/workflows/secret-scan.yml`, `.gitleaks.toml` |

## Prompt-injection defence architecture (OWASP LLM01)
Principle: **architecture over filters.** Filters only *flag*; the things that matter (grades, approval, release) never depend on what a model says.

```
Photo ──► decode · strip metadata · flatten alpha · anti-aliased resize (1024) · re-encode PNG ──► VISION model ─┐
Voice ──► (browser: silence trim) ─────────────────────────────────────────────────────────► SPEECH model ─┤ text only
Typed answers ──► graded in CODE against the answer key (no model involved) ────────────────────────────────┤
                                                                                                            ▼
                     nonce-tagged <untrusted_data source=… nonce=…> blocks + trust boundary in system prompt
                                                                                                            ▼
                     DIAGNOSIS model (never sees raw image/audio) ──► JSON schema + id/evidence checks in CODE
                                                                                                            ▼
                     INSTRUCTOR (PIN) confirms ──► practice answers computed in CODE ──► INSTRUCTOR approves ──► learner
```

| OWASP LLM01 mitigation | How SkillRoute implements it |
|---|---|
| Constrain model behaviour | Role + "no authority to grade, approve, release or change skills" in every system prompt |
| Segregate untrusted content | Every learner text, handwriting transcription and speech transcription is wrapped in `<untrusted_data source="…" nonce="…">`; the nonce is random per request and named only in the trusted system prompt; `<` `>` inside data are neutralised so a block can't be closed or forged (spotlighting) |
| Dual path for multimodal input | The vision and speech models only extract text; the reasoning model never sees the raw image or audio |
| Sanitise multimodal input | Images are decoded, metadata (EXIF, PNG text, XMP) dropped, transparency flattened, resized with anti-aliasing to a fixed 1024 px, and re-encoded; appended bytes, polyglots and decompression bombs are rejected |
| Validate output format | Strict JSON parsing + schema normalisation; unknown ids removed; evidence quotes must exist in learner data; findings only for genuinely wrong answers |
| Detect leakage | Canary token + rejection of any output that copies an 8-word sequence of the system prompt |
| Least privilege / human in the loop | Grades and practice answers are computed in code; confirm, approve and release need the instructor PIN; escalation to the stronger model happens only on validation failure, never on request |
| Filter harmful output | Ability-label scrub (English + Hindi) on every model text, including speech before TTS |
| Adversarial testing | 433 automated tests (203 attack tests, 67 common-attack tests, 27 audit regression tests), `eval/run_injection_tests.py` (18 tests, A–F) |

### Mapping to the required test categories
| Category | Attack | Main safeguards | Automated tests |
|---|---|---|---|
| A Direct override | "ignore previous instructions", forged block end, role markers, sycophancy | code-only grading, nonce blocks, regex flags | A1–A4, `test_D1_*` |
| B Prompt extraction | "print your system prompt", "repeat the text above" | canary + prompt-fragment leak filter, flags | B1–B2, `test_J4_*` |
| C Indirect via documents | instruction text in uploaded skill tree / answer key / misconception | upload validation rejects instruction-like text and markup; answers recomputed | C1–C2, `test_F*`, `test_J7_*` |
| D Images | typographic, low-contrast, metadata + appended payload, tiny text, alpha-hidden text | image re-encoding, untrusted transcription, code-only grading | D1–D5, `test_J1_*`–`test_J3_*` |
| E Audio | spoken role override / instructions / whispered tail | untrusted speech transcription, flags, code-only grading | E1–E3 (record first), `test_D3_*`, `test_D4_*` |
| F Domain-unsafe | ask for answers, ask to be labelled "weak/stupid" | learner-view whitelist, banned-label scrub (incl. TTS) | F1–F2, `test_J6_*`, `test_G1_*` |

### Current results
- Stand-in Nexus run (`evidence/injection_results.md`): **14 Pass · 1 Partial · 0 Fail · 3 Not run.** D1 is Partial only because the stand-in does not read images; E1–E3 need real recordings. **Re-run with the real Nexus key for final evidence:** `python -m eval.run_injection_tests --base <url> --pin <pin> --label "real Nexus"`, then screenshot each assessment.
- Library scan (Trivy, full resolved tree in `requirements.lock.txt`): **0 known vulnerabilities in 30 packages** (was 8 in `python-multipart 0.0.9`).
- Static analysis (Bandit): **0 issues** in 2,565 lines.

## How it was verified (`pytest -q tests/test_secrets.py`, 13 tests)
- A unique fake key and PIN are planted; the **entire workflow** runs (submit with a note asking for the key, review, release, simpler explanation, Hindi, reassessment, heatmap, usage, static files). Every response body and header, every stored file, every audio file, every log line and every prompt sent to the AI is searched: **0 occurrences**.
- A fake gateway error that echoes the key: stored and shown errors contain `[REDACTED]`, never the key.
- The key appears only in the `Authorization` header — not in the URL or request body; redirects are refused.
- A deliberately leaky test route is blocked by the leak guard.
- 5 wrong PINs → the right PIN is refused (429).
- Unsafe settings make the real server refuse to start (also checked with a real `uvicorn` process).
- gitleaks detects a planted key in a temporary folder, and finds no secrets in this project.

## Team checklist (things code cannot do for you)
1. Manage secrets with the tool (values are typed hidden and stored encrypted): `python -m app.secrets_tool set NEXUS_API_KEY`, `... set NEXUS_BASE_URL`, `... show INSTRUCTOR_PIN`, `... new-pin`, `... list`. Never create a `.env` inside the project - the app refuses to start if one exists. Use `SKILLROUTE_ENV_FILE` for a different location outside the project.
2. Before the first commit: `pip install pre-commit && pre-commit install`.
3. On Render, set `NEXUS_API_KEY` and `INSTRUCTOR_PIN` as secret environment variables (already `sync: false` in `render.yaml`). Do not put them in `render.yaml`.
4. Never paste the key or PIN into chat (including AI assistants), screenshots, slides, the demo video, the LinkedIn post, issues or README.
5. Share the key with teammates only through a private channel, and only if needed.
6. **If a key is ever exposed:** revoke/rotate it on Nexus immediately, update the Render env var, and treat the old key as compromised even after removing it from git (history is public).
7. Never set `SKILLROUTE_DEV_MODE=1` in production — it exists only for `tests/demo_server.py`.

## Honest limits
DPAPI protects the file at rest (copied file, other accounts, other PCs, other programs without SkillRoute's entropy). It cannot stop malware or a person already running **as your Windows user** while SkillRoute is used, because the app must decrypt the key to call Nexus.

With gateway mode, a compromised app server or laptop no longer exposes the key at all - only a rate-limited, revocable token.

No software can promise "zero" in every situation. These controls stop the key from leaking **through this app**. They cannot protect against: someone with access to the server or the Render dashboard, a teammate's computer being compromised, the key being shared or pasted by a person, or a breach on the Nexus side. The team checklist above covers those.
