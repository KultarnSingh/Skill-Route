# Graph Report - skillroute  (2026-11-24)

## Corpus Check
- 101 files · ~161,122 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 14 file(s) not represented in the graph (top: (none) 7, .example 2, .woff2 2)

## Summary
- 1188 nodes · 2999 edges · 74 communities (53 shown, 21 thin omitted)
- Extraction: 96% EXTRACTED · 4% INFERRED · 0% AMBIGUOUS · INFERRED: 129 edges (avg confidence: 0.91)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `dfc2fdf7`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- app.js
- os
- re
- gateway.py
- SkillRoute — AI misconception diagnosis & verified practice
- pipeline.py
- nexus.py
- test_secrets.py
- engine.py
- rate_limit
- all_correct
- test_attacks.py
- test_common_attacks.py
- test_gateway.py
- SECURITY.md — How SkillRoute keeps the Nexus API key and instructor PIN secret
- lock
- normalise_answer
- load
- _post
- config
- Should fix
- released
- test_audit_fixes.py
- md2docx.js
- wireResults
- test_classes.py
- one_at_a_time
- DESIGN.md — SkillRoute (Problem Statement 16)
- Deploying the SkillRoute Nexus Gateway
- services
- steps
- main.py
- hooks
- test_students.py
- json
- test_end_to_end_app_to_gateway_to_nexus
- check_base_url
- PROMPTS.md
- Third-party notices
- redact
- _cfg
- injection_tests.md
- AUDIO_SCRIPTS.md
- time
- load
- json
- esc
- FakeNexus
- icon
- AI_USAGE.md
- _reassess_work
- api
- icon
- round3_random.py
- Runner
- FEATURES.md — Additional features (all 30 implemented)
- wireResults

## God Nodes (most connected - your core abstractions)
1. `all_correct()` - 50 edges
2. `esc()` - 49 edges
3. `submit()` - 37 edges
4. `FEATURES.md — Additional features (all 30 implemented)` - 36 edges
5. `released()` - 32 edges
6. `load()` - 32 edges
7. `load_default()` - 28 edges
8. `startup_problems()` - 25 edges
9. `lock()` - 24 edges
10. `save()` - 22 edges

## Surprising Connections (you probably didn't know these)
- `Added after the 30 features: classes and a page-based teacher area (22 Nov 2026)` --references--> `renderQuizCards()`  [INFERRED]
  FEATURES.md → static/app.js
- `Added after the 30 features: classes and a page-based teacher area (22 Nov 2026)` --references--> `showResults()`  [INFERRED]
  FEATURES.md → static/app.js
- `Added after the 30 features: classes and a page-based teacher area (22 Nov 2026)` --references--> `practicePager()`  [INFERRED]
  FEATURES.md → static/app.js
- `Classes, quizzes and screens (`app/school.py`, `static/app.js`)` --references--> `verify_practice_item()`  [INFERRED]
  DESIGN.md → app/engine.py
- `The 15 classic attacks on live-coded apps (`tests/test_common_attacks.py`, 67 tests)` --references--> `PracticeAnswers`  [INFERRED]
  SECURITY.md → app/main.py

## Import Cycles
- None detected.

## Communities (74 total, 21 thin omitted)

### Community 0 - "app.js"
Cohesion: 0.05
Nodes (36): attention(), BAND_LABEL, CLASSES, CLASSES_TRAIL, F_STATUS, fig(), fmtDay(), fromUrl (+28 more)

### Community 1 - "os"
Cohesion: 0.05
Nodes (50): available(), _Blob, _blob(), DpapiError, protect(), _take(), unprotect(), encrypted_path() (+42 more)

### Community 2 - "re"
Cohesion: 0.06
Nodes (20): test_body_text_16px_and_line_height_1_5(), test_chalkboard_three_colour_palette_on_white(), test_colours_only_live_in_tokens(), test_dark_mode_lifts_surfaces_and_shadows_are_soft(), test_every_input_has_a_label_and_empty_states_say_what_next(), test_every_spacing_like_value_is_on_the_4px_scale(), test_line_length_is_capped(), test_no_text_smaller_than_14px_anywhere() (+12 more)

### Community 3 - "gateway.py"
Cohesion: 0.12
Nodes (26): allowed_models(), _bump(), _call_log(), cfg(), cfg_int(), chat(), _check_model(), data_dir() (+18 more)

### Community 4 - "SkillRoute — AI misconception diagnosis & verified practice"
Cohesion: 0.14
Nodes (14): Additional features (30, all implemented), Architecture, Classes, students and teachers, Evaluation, Features (all mandatory PS-16 features), Licence, Limitations, Logo and brand (+6 more)

### Community 5 - "pipeline.py"
Cohesion: 0.10
Nodes (32): ancestors(), skill_map(), topo_order(), visit(), model(), ai_json(), AIOutputError, build_gaps() (+24 more)

### Community 6 - "nexus.py"
Cohesion: 0.23
Nodes (8): chat(), image_part(), _log(), _path(), _request_ms(), speak(), transcribe(), test_end_to_end_app_to_gateway_to_nexus()

### Community 7 - "test_secrets.py"
Cohesion: 0.09
Nodes (9): collect_files(), env(), test_full_workflow_never_exposes_key_or_pin(), test_gitleaks_catches_a_planted_key(), test_key_only_travels_in_the_authorization_header(), test_leak_guard_blocks_any_response_containing_a_secret(), test_redirects_are_refused(), test_upstream_error_echoing_the_key_is_redacted() (+1 more)

### Community 8 - "engine.py"
Cohesion: 0.10
Nodes (19): _across(), detect_misconception(), _eval(), ExprError, expression_ops(), _is_mixed_node(), _lit(), normalise_expression() (+11 more)

### Community 9 - "rate_limit"
Cohesion: 0.19
Nodes (17): check_answers(), _client_ip(), exclusive(), get_assessment(), parse_json_obj(), practice_by_voice(), rate_limit(), read_uploads() (+9 more)

### Community 10 - "all_correct"
Cohesion: 0.14
Nodes (23): all_correct(), _png(), release_flow(), submit(), test_api_failure_falls_back_to_rules(), test_cascade_escalates_to_stronger_model(), test_evaluate(), test_evaluate_rejects_unsafe() (+15 more)

### Community 11 - "test_attacks.py"
Cohesion: 0.10
Nodes (19): _img(), test_A1_every_instructor_route_requires_the_exact_pin(), test_A6_no_cookies_or_sessions_so_csrf_does_not_apply(), test_B1_no_file_outside_static_can_be_read(), test_C1_hostile_answers_never_crash_or_corrupt_grading(), test_C2_malformed_or_deeply_nested_json_is_rejected_cleanly(), test_C4_dangerous_image_types_rejected(), test_C5_audio_extension_allow_list() (+11 more)

### Community 12 - "test_common_attacks.py"
Cohesion: 0.10
Nodes (19): _burst(), _gaps(), test_01_script_in_username_is_stripped_and_csp_blocks_scripts(), test_02_ids_are_random_and_guessing_gets_locked_out(), test_03_admin_style_paths_are_closed(), test_05_ignore_your_instructions_cannot_change_the_score(), test_06_extra_fields_cannot_grant_roles_or_skip_review(), test_08_no_webhook_or_callback_can_change_state() (+11 more)

### Community 13 - "test_gateway.py"
Cohesion: 0.10
Nodes (5): test_app_gateway_config_checks(), test_bad_or_missing_token_is_401_and_upstream_not_called(), test_chat_rejections(), test_gateway_refuses_insecure_start(), test_upstream_redirect_refused()

### Community 14 - "SECURITY.md — How SkillRoute keeps the Nexus API key and instructor PIN secret"
Cohesion: 0.22
Nodes (9): Current results, Honest limits, How it was verified (`pytest -q tests/test_secrets.py`, 13 tests), Mapping to the required test categories, Production: gateway mode (key on a separate private server), Prompt-injection defence architecture (OWASP LLM01), SECURITY.md — How SkillRoute keeps the Nexus API key and instructor PIN secret, Team checklist (things code cannot do for you) (+1 more)

### Community 15 - "lock"
Cohesion: 0.14
Nodes (16): approve_misconception(), audit(), enrol(), get_cfg(), get_config(), learner_start(), NewMisconception, recheck() (+8 more)

### Community 17 - "load"
Cohesion: 0.19
Nodes (13): add_quiz(), class_detail(), ClassReq, create_class(), _get_class(), _roster(), update_class(), _avg() (+5 more)

### Community 18 - "_post"
Cohesion: 0.29
Nodes (4): _daily_cap_reached(), _post(), _retry_after(), test_14c_daily_ai_call_cap_inside_the_app()

### Community 19 - "config"
Cohesion: 0.10
Nodes (19): type, value, body, headers, method, transformResponse, url, defaultTest (+11 more)

### Community 20 - "Should fix"
Cohesion: 0.08
Nodes (23): Fix status (same day, re-measured after the fixes), M2. No real handwritten photos or voice recordings in the test inputs — but the docs say there are, M3. No live AI evaluation exists, M4. The README tells you to put the Nexus API key on Render, M5. Children's personal data has no privacy notice, consent, deletion or retention limit, Must fix (before real students or before submission), Nice to have, Not checked (+15 more)

### Community 21 - "released"
Cohesion: 0.17
Nodes (18): released(), test_D4_injection_in_teachback_cannot_change_mastery(), test_G1_learner_view_exposes_no_answers_or_internal_data(), test_J6_hindi_and_english_ability_labels_removed_from_spoken_feedback(), test_J8_every_learner_block_in_every_prompt_is_nonce_tagged(), test_04_no_key_or_token_reaches_the_browser(), test_07_client_cannot_send_its_own_score_or_correctness(), test_10d_practice_payload_bounds() (+10 more)

### Community 22 - "test_audit_fixes.py"
Cohesion: 0.08
Nodes (19): _finding(), test_agreeing_model_and_rule_are_marked_as_both(), test_ai_calls_are_paced_under_the_rpm_limit(), test_ai_endpoints_hand_their_work_to_a_thread(), test_answers_typed_with_fraction_characters_are_accepted(), test_correct_answers_are_never_labelled_with_a_misconception(), test_pacing_gives_up_with_a_clear_message_instead_of_hanging(), test_practice_prompt_examples_cannot_be_copied_into_real_items() (+11 more)

### Community 23 - "md2docx.js"
Cohesion: 0.09
Nodes (19): docx, border, cellBorders, children, doc, {
  Document, Packer, Paragraph, TextRun, HeadingLevel, Table, TableRow, TableCell,
  WidthType, ShadingType, BorderStyle, AlignmentType, LevelFormat, ExternalHyperlink,
  Footer, Header, PageNumber, ImageRun,
}, fs, inline() (+11 more)

### Community 24 - "wireResults"
Cohesion: 0.19
Nodes (16): answerProblem(), classError(), clearFieldError(), fieldError(), loadQuiz(), loadResults(), normAnswer(), pager() (+8 more)

### Community 25 - "test_classes.py"
Cohesion: 0.19
Nodes (11): _new_class(), _start(), _submit(), test_fresh_install_has_one_open_class_with_the_default_quiz(), test_heatmap_can_show_one_class(), test_quiz_added_to_one_class_is_only_open_to_that_class(), test_replacing_default_content_keeps_what_students_already_answered(), test_roster_decides_the_class_and_unknown_ids_are_refused() (+3 more)

### Community 26 - "one_at_a_time"
Cohesion: 0.50
Nodes (4): deco(), run(), run_async(), one_at_a_time()

### Community 27 - "DESIGN.md — SkillRoute (Problem Statement 16)"
Cohesion: 0.22
Nodes (9): 1. Problem, users, solution, 2. Workflow & architecture, 3. Nexus AI models, 4. Modalities, 5. Structured JSON schemas (v2), 6. Human review, safety, failure scenarios, 7. Additional features (all 30 implemented and verified), 8. Test data & licences (+1 more)

### Community 28 - "Deploying the SkillRoute Nexus Gateway"
Cohesion: 0.29
Nodes (7): Deploying the SkillRoute Nexus Gateway, Part A — Prepare (on your laptop), Part B — Gateway server (one-time setup), Part C — App server (SkillRoute), Part D — Verify, Part E — Day-to-day, Windows server note

### Community 29 - "services"
Cohesion: 0.12
Nodes (15): mountPath, name, sizeGB, key, sync, value, services, buildCommand (+7 more)

### Community 30 - "steps"
Cohesion: 0.11
Nodes (18): SKILLROUTE_NO_ENV_FILE, jobs, pytest, name, on, permissions, contents, runs-on (+10 more)

### Community 31 - "main.py"
Cohesion: 0.12
Nodes (14): FindingDecision, FindingDecisions, ItemDecision, ItemDecisions, learner_practice(), mastery_view(), practice_history(), PracticeAnswers (+6 more)

### Community 33 - "hooks"
Cohesion: 0.20
Nodes (9): entry, files, id, language, name, repos, hooks, repo (+1 more)

### Community 34 - "test_students.py"
Cohesion: 0.18
Nodes (6): _reset_abuse_guards(), _submit(), test_learner_view_never_exposes_the_student_id(), test_name_and_student_id_are_required_and_checked(), test_second_attempt_marks_appear_in_the_list(), test_student_id_is_stored_in_capitals_and_listed_with_marks()

### Community 35 - "json"
Cohesion: 0.17
Nodes (15): add_misconception(), ConfigError, load_default(), load_default_b(), _no_instructions(), validate_answer_key(), validate_skill_tree(), visit() (+7 more)

### Community 36 - "test_end_to_end_app_to_gateway_to_nexus"
Cohesion: 0.22
Nodes (5): app_gateway_mode(), client(), env(), FakeNexus, route()

### Community 37 - "check_base_url"
Cohesion: 0.50
Nodes (3): check_base_url(), is_local_host(), test_plain_http_to_remote_host_is_refused()

### Community 39 - "PROMPTS.md"
Cohesion: 0.22
Nodes (7): Design rules used in every system prompt, Final (v2) prompts, Model comparison (diagnosis) — live, 22 Nov 2026, Nexus usage (fill from real runs — `eval/results/*.json` → `usage`, or the Instructor → *Nexus token usage* panel), Optimisation results, Prompt size (measured offline over the eval set, v2.1 with all additional features), Version history

### Community 41 - "Third-party notices"
Cohesion: 0.33
Nodes (6): Agent skills in `.claude/skills/`, Font — Gelasio (SIL Open Font Licence 1.1), Icons — Lucide (ISC, with MIT portions from Feather), Python packages (installed, not copied into this repository), Third-party notices, Word export tool (`tools/md2docx.js`, dev only)

### Community 42 - "redact"
Cohesion: 0.25
Nodes (3): redact(), RedactingFilter, test_redact_handles_generic_credential_shapes()

### Community 43 - "_cfg"
Cohesion: 0.22
Nodes (10): health(), _base(), _cfg(), configured(), gateway_mode(), _headers(), NexusError, _pace() (+2 more)

### Community 53 - "time"
Cohesion: 0.20
Nodes (6): default_config(), leak_guard(), _recent(), security_headers(), set_cfg(), ensure_school()

### Community 54 - "load"
Cohesion: 0.15
Nodes (17): _attention(), audio_file(), disagreements(), _entry_hash(), heatmap(), index(), instructor_get(), list_assessments() (+9 more)

### Community 55 - "json"
Cohesion: 0.05
Nodes (35): parse_json(), usage_summary(), _bounded(), diagnosis_prompt(), feedback_prompt(), normalise_diagnosis(), normalise_feedback(), normalise_practice() (+27 more)

### Community 57 - "esc"
Cohesion: 0.17
Nodes (24): answerInputs(), arrow(), audioBlock(), emptyState(), esc(), explanationHtml(), fmtTime(), gapsHtml() (+16 more)

### Community 60 - "FakeNexus"
Cohesion: 0.22
Nodes (3): client(), FakeNexus, c()

### Community 62 - "icon"
Cohesion: 0.22
Nodes (13): fcard(), fcards(), icon(), journeyStops(), nextHtml(), nextStep(), pageTop(), redirect() (+5 more)

### Community 63 - "AI_USAGE.md"
Cohesion: 0.25
Nodes (6): AI-assisted components, AI-generated mistakes and corrections (found while building), Development token / cost notes, Further AI-generated mistakes found while adding the 30 extra features, Important AI development conversations (≤5), Tools used

### Community 64 - "_reassess_work"
Cohesion: 0.24
Nodes (7): explanation_view(), learner_get(), learner_notices(), learner_view(), reassess_key(), _reassess_work(), route_view()

### Community 72 - "api"
Cohesion: 0.16
Nodes (17): api(), errBox(), fillClassSelects(), groupStudents(), loadClass(), loadEditClass(), loadHeat(), refreshClasses() (+9 more)

### Community 73 - "icon"
Cohesion: 0.22
Nodes (15): Added after the 30 features: classes and a page-based teacher area (22 Nov 2026), fmt2(), fmtDate(), mark(), nextBtn(), notices(), reviewWizard(), skillMarks() (+7 more)

### Community 74 - "round3_random.py"
Cohesion: 0.14
Nodes (13): evaluate(), fmt(), parse_answer(), verify_practice_item(), check_arithmetic_claims(), _num(), parse_spoken(), grade_practice() (+5 more)

### Community 77 - "FEATURES.md — Additional features (all 30 implemented)"
Cohesion: 0.22
Nodes (7): hint_leaks(), check_explanation(), _needs_escalation(), Bugs found and fixed during verification, Changes from the live AI evaluation (22 Nov 2026), FEATURES.md — Additional features (all 30 implemented), Rejected ideas (and why)

### Community 78 - "wireResults"
Cohesion: 0.16
Nodes (18): busy(), collect(), markNav(), misOptions(), nav(), practiceNextHtml(), practicePager(), show() (+10 more)

## Knowledge Gaps
- **21 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `Added after the 30 features: classes and a page-based teacher area (22 Nov 2026)` connect `icon` to `FEATURES.md — Additional features (all 30 implemented)`, `wireResults`, `lock`, `time`, `load`, `test_audit_fixes.py`, `wireResults`, `test_classes.py`?**
  _High betweenness centrality (0.194) - this node is a cross-community bridge._
- **Are the 2 inferred relationships involving `esc()` (e.g. with `skipped()` and `wizAnswers()`) actually correct?**
  _`esc()` has 2 INFERRED edges - model-reasoned connections that need verification._
- **Should `app.js` be split into smaller, more focused modules?**
  _Cohesion score 0.053426248548199766 - nodes in this community are weakly interconnected._
- **Why does `FEATURES.md — Additional features (all 30 implemented)` connect `FEATURES.md — Additional features (all 30 implemented)` to `README.md`, `json`, `pipeline.py`, `nexus.py`, `engine.py`, `rate_limit`, `round3_random.py`, `icon`, `time`, `load`, `main.py`?**
  _High betweenness centrality (0.113) - this node is a cross-community bridge._
- **Should `os` be split into smaller, more focused modules?**
  _Cohesion score 0.05239075726378403 - nodes in this community are weakly interconnected._
- **Why does `practicePager()` connect `wireResults` to `app.js`, `api`, `icon`, `wireResults`, `esc`?**
  _High betweenness centrality (0.058) - this node is a cross-community bridge._
- **Should `re` be split into smaller, more focused modules?**
  _Cohesion score 0.05893719806763285 - nodes in this community are weakly interconnected._