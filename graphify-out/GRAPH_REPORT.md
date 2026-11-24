# Graph Report - skillroute  (2026-11-24)

## Corpus Check
- 101 files · ~161,239 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 14 file(s) not represented in the graph (top: (none) 7, .example 2, .woff2 2)

## Summary
- 1191 nodes · 3000 edges · 74 communities (51 shown, 23 thin omitted)
- Extraction: 96% EXTRACTED · 4% INFERRED · 0% AMBIGUOUS · INFERRED: 129 edges (avg confidence: 0.91)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `4b842a9d`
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
- demo_server.py
- load
- chat
- config
- Should fix
- released
- test_audit_fixes.py
- md2docx.js
- wireResults
- load_default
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
- learner_practice
- pytest
- Third-party notices
- redact
- _cfg
- injection_tests.md
- AUDIO_SCRIPTS.md
- time
- load
- json
- NexusError
- esc
- FakeNexus
- resultsPage
- AI_USAGE.md
- topo_order
- api
- icon
- engine.py
- Runner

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

## Communities (74 total, 23 thin omitted)

### Community 0 - "app.js"
Cohesion: 0.05
Nodes (42): attention(), BAND_LABEL, CLASSES, CLASSES_TRAIL, F_STATUS, fcard(), fig(), fmtDay() (+34 more)

### Community 1 - "os"
Cohesion: 0.06
Nodes (47): available(), _Blob, _blob(), DpapiError, protect(), _take(), unprotect(), encrypted_path() (+39 more)

### Community 2 - "re"
Cohesion: 0.06
Nodes (20): test_body_text_16px_and_line_height_1_5(), test_chalkboard_three_colour_palette_on_white(), test_colours_only_live_in_tokens(), test_dark_mode_lifts_surfaces_and_shadows_are_soft(), test_every_input_has_a_label_and_empty_states_say_what_next(), test_every_spacing_like_value_is_on_the_4px_scale(), test_line_length_is_capped(), test_no_text_smaller_than_14px_anywhere() (+12 more)

### Community 3 - "gateway.py"
Cohesion: 0.11
Nodes (26): allowed_models(), _bump(), _call_log(), cfg(), cfg_int(), chat(), _check_model(), data_dir() (+18 more)

### Community 4 - "SkillRoute — AI misconception diagnosis & verified practice"
Cohesion: 0.14
Nodes (14): Additional features (30, all implemented), Architecture, Classes, students and teachers, Evaluation, Features (all mandatory PS-16 features), Licence, Limitations, Logo and brand (+6 more)

### Community 5 - "pipeline.py"
Cohesion: 0.11
Nodes (28): ancestors(), skill_map(), ai_json(), AIOutputError, build_gaps(), check_explanation(), diagnose(), _env_int() (+20 more)

### Community 6 - "nexus.py"
Cohesion: 0.24
Nodes (9): image_part(), _log(), model(), _post(), _request_ms(), _retry_after(), speak(), transcribe() (+1 more)

### Community 7 - "test_secrets.py"
Cohesion: 0.09
Nodes (11): contains_secret(), collect_files(), env(), test_full_workflow_never_exposes_key_or_pin(), test_gitleaks_catches_a_planted_key(), test_key_only_travels_in_the_authorization_header(), test_leak_guard_blocks_any_response_containing_a_secret(), test_no_secrets_in_source_frontend_or_examples() (+3 more)

### Community 8 - "engine.py"
Cohesion: 0.11
Nodes (23): _eval(), evaluate(), ExprError, expression_ops(), normalise_expression(), _operands(), check_arithmetic_claims(), compile_eval() (+15 more)

### Community 9 - "rate_limit"
Cohesion: 0.15
Nodes (21): check_answers(), _client_ip(), exclusive(), get_assessment(), parse_json_obj(), practice_by_voice(), rate_limit(), read_uploads() (+13 more)

### Community 10 - "all_correct"
Cohesion: 0.11
Nodes (27): all_correct(), _png(), release_flow(), submit(), test_answer_parsing(), test_api_failure_falls_back_to_rules(), boom(), test_cascade_escalates_to_stronger_model() (+19 more)

### Community 11 - "test_attacks.py"
Cohesion: 0.11
Nodes (16): _img(), test_A1_every_instructor_route_requires_the_exact_pin(), test_A4_assessment_ids_are_unguessable(), test_B1_no_file_outside_static_can_be_read(), test_C1_hostile_answers_never_crash_or_corrupt_grading(), test_C2_malformed_or_deeply_nested_json_is_rejected_cleanly(), test_C4_dangerous_image_types_rejected(), test_C5_audio_extension_allow_list() (+8 more)

### Community 12 - "test_common_attacks.py"
Cohesion: 0.09
Nodes (20): _burst(), _gaps(), test_01_script_in_username_is_stripped_and_csp_blocks_scripts(), test_02_ids_are_random_and_guessing_gets_locked_out(), test_03_admin_style_paths_are_closed(), test_05_ignore_your_instructions_cannot_change_the_score(), test_06_extra_fields_cannot_grant_roles_or_skip_review(), test_08_no_webhook_or_callback_can_change_state() (+12 more)

### Community 13 - "test_gateway.py"
Cohesion: 0.09
Nodes (6): test_app_gateway_config_checks(), test_app_refuses_nexus_key_on_app_server_in_gateway_mode(), test_bad_or_missing_token_is_401_and_upstream_not_called(), test_chat_rejections(), test_gateway_refuses_insecure_start(), test_upstream_redirect_refused()

### Community 14 - "SECURITY.md — How SkillRoute keeps the Nexus API key and instructor PIN secret"
Cohesion: 0.22
Nodes (9): Current results, Honest limits, How it was verified (`pytest -q tests/test_secrets.py`, 13 tests), Mapping to the required test categories, Production: gateway mode (key on a separate private server), Prompt-injection defence architecture (OWASP LLM01), SECURITY.md — How SkillRoute keeps the Nexus API key and instructor PIN secret, Team checklist (things code cannot do for you) (+1 more)

### Community 15 - "lock"
Cohesion: 0.12
Nodes (18): audit(), enrol(), explanation_view(), get_cfg(), get_config(), learner_get(), learner_notices(), learner_start() (+10 more)

### Community 16 - "demo_server.py"
Cohesion: 0.13
Nodes (10): font(), main(), page(), save(), chat(), reply(), run_fake(), stt() (+2 more)

### Community 17 - "load"
Cohesion: 0.19
Nodes (13): add_quiz(), class_detail(), ClassReq, create_class(), _get_class(), _roster(), update_class(), _avg() (+5 more)

### Community 18 - "chat"
Cohesion: 0.29
Nodes (4): chat(), _daily_cap_reached(), test_14c_daily_ai_call_cap_inside_the_app(), test_end_to_end_app_to_gateway_to_nexus()

### Community 19 - "config"
Cohesion: 0.10
Nodes (19): type, value, body, headers, method, transformResponse, url, defaultTest (+11 more)

### Community 20 - "Should fix"
Cohesion: 0.09
Nodes (22): Fix status (same day, re-measured after the fixes), M2. No real handwritten photos or voice recordings in the test inputs — but the docs say there are, M3. No live AI evaluation exists, M4. The README tells you to put the Nexus API key on Render, M5. Children's personal data has no privacy notice, consent, deletion or retention limit, Must fix (before real students or before submission), Not checked, S10. Documentation and tooling drift (+14 more)

### Community 21 - "released"
Cohesion: 0.15
Nodes (20): released(), test_D4_injection_in_teachback_cannot_change_mastery(), test_G1_learner_view_exposes_no_answers_or_internal_data(), test_J6_hindi_and_english_ability_labels_removed_from_spoken_feedback(), test_J8_every_learner_block_in_every_prompt_is_nonce_tagged(), test_route_turns_a_detour_into_waiting_then_reflects_mastery(), test_stuck_student_is_listed_until_new_questions_are_approved(), test_04_no_key_or_token_reaches_the_browser() (+12 more)

### Community 22 - "test_audit_fixes.py"
Cohesion: 0.09
Nodes (15): _finding(), test_agreeing_model_and_rule_are_marked_as_both(), test_ai_calls_are_paced_under_the_rpm_limit(), test_ai_endpoints_hand_their_work_to_a_thread(), test_answers_typed_with_fraction_characters_are_accepted(), test_correct_answers_are_never_labelled_with_a_misconception(), test_pacing_gives_up_with_a_clear_message_instead_of_hanging(), test_practice_prompt_examples_cannot_be_copied_into_real_items() (+7 more)

### Community 23 - "md2docx.js"
Cohesion: 0.09
Nodes (19): docx, border, cellBorders, children, doc, {
  Document, Packer, Paragraph, TextRun, HeadingLevel, Table, TableRow, TableCell,
  WidthType, ShadingType, BorderStyle, AlignmentType, LevelFormat, ExternalHyperlink,
  Footer, Header, PageNumber, ImageRun,
}, fs, inline() (+11 more)

### Community 24 - "wireResults"
Cohesion: 0.12
Nodes (31): answerProblem(), api(), busy(), classError(), clearFieldError(), collect(), fieldError(), loadClass() (+23 more)

### Community 25 - "load_default"
Cohesion: 0.17
Nodes (12): load_default(), grade_attempt(), run_recheck(), _skill_state(), test_confidence_and_rapid_guess_grading(), test_quiz_b_upload_must_not_reuse_ids(), test_F1_malicious_skill_tree_and_answer_key_rejected(), test_J7_instruction_like_text_in_uploaded_configuration_is_rejected() (+4 more)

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
Cohesion: 0.15
Nodes (11): approve_misconception(), FindingDecision, FindingDecisions, ItemDecision, ItemDecisions, NewMisconception, Regenerate, regenerate() (+3 more)

### Community 33 - "hooks"
Cohesion: 0.20
Nodes (9): entry, files, id, language, name, repos, hooks, repo (+1 more)

### Community 34 - "test_students.py"
Cohesion: 0.27
Nodes (6): c(), _submit(), test_learner_view_never_exposes_the_student_id(), test_name_and_student_id_are_required_and_checked(), test_second_attempt_marks_appear_in_the_list(), test_student_id_is_stored_in_capitals_and_listed_with_marks()

### Community 35 - "json"
Cohesion: 0.25
Nodes (9): add_misconception(), ConfigError, load_default_b(), _no_instructions(), validate_answer_key(), validate_skill_tree(), visit(), read_quiz_files() (+1 more)

### Community 36 - "test_end_to_end_app_to_gateway_to_nexus"
Cohesion: 0.22
Nodes (5): app_gateway_mode(), client(), env(), FakeNexus, route()

### Community 37 - "check_base_url"
Cohesion: 0.29
Nodes (5): security_headers(), check_base_url(), is_local_host(), Protection layers (all enforced in code and tested), test_plain_http_to_remote_host_is_refused()

### Community 39 - "learner_practice"
Cohesion: 0.24
Nodes (7): learner_practice(), mastery_view(), practice_history(), PracticeAnswers, _record_practice(), _stuck_alerts(), _voice_work()

### Community 41 - "Third-party notices"
Cohesion: 0.33
Nodes (6): Agent skills in `.claude/skills/`, Font — Gelasio (SIL Open Font Licence 1.1), Icons — Lucide (ISC, with MIT portions from Feather), Python packages (installed, not copied into this repository), Third-party notices, Word export tool (`tools/md2docx.js`, dev only)

### Community 42 - "redact"
Cohesion: 0.25
Nodes (3): redact(), secret_values(), test_redact_handles_generic_credential_shapes()

### Community 43 - "_cfg"
Cohesion: 0.33
Nodes (8): health(), _base(), _cfg(), configured(), gateway_mode(), _headers(), _path(), test_app_gateway_mode_clean_config_has_no_problems()

### Community 53 - "time"
Cohesion: 0.24
Nodes (5): default_config(), leak_guard(), _recent(), set_cfg(), ensure_school()

### Community 54 - "load"
Cohesion: 0.17
Nodes (15): _attention(), audio_file(), disagreements(), _entry_hash(), heatmap(), index(), instructor_get(), list_assessments() (+7 more)

### Community 55 - "json"
Cohesion: 0.06
Nodes (38): parse_json(), usage_summary(), _bounded(), diagnosis_prompt(), feedback_prompt(), normalise_diagnosis(), normalise_feedback(), normalise_practice() (+30 more)

### Community 57 - "esc"
Cohesion: 0.16
Nodes (27): answerInputs(), arrow(), audioBlock(), emptyState(), errBox(), esc(), explanationHtml(), fmtTime() (+19 more)

### Community 62 - "resultsPage"
Cohesion: 0.28
Nodes (9): journeyStops(), nextHtml(), nextStep(), pageTop(), practiceNextHtml(), resultsHome(), resultsPage(), routeHtml() (+1 more)

### Community 63 - "AI_USAGE.md"
Cohesion: 0.25
Nodes (6): AI-assisted components, AI-generated mistakes and corrections (found while building), Development token / cost notes, Further AI-generated mistakes found while adding the 30 extra features, Important AI development conversations (≤5), Tools used

### Community 64 - "topo_order"
Cohesion: 0.40
Nodes (4): topo_order(), visit(), route_view(), test_released_student_gets_a_route_in_prerequisite_order()

### Community 72 - "api"
Cohesion: 0.16
Nodes (14): fillClassSelects(), groupStudents(), loadEditClass(), markNav(), redirect(), refreshClasses(), renderRoute(), setPanel() (+6 more)

### Community 73 - "icon"
Cohesion: 0.20
Nodes (18): Added after the 30 features: classes and a page-based teacher area (22 Nov 2026), fmt2(), fmtDate(), icon(), mark(), misOptions(), nextBtn(), notices() (+10 more)

### Community 74 - "engine.py"
Cohesion: 0.11
Nodes (14): _across(), detect_misconception(), fmt(), _is_mixed_node(), _lit(), normalise_answer(), parse_answer(), verify_practice_item() (+6 more)

## Knowledge Gaps
- **23 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `Added after the 30 features: classes and a page-based teacher area (22 Nov 2026)` connect `icon` to `engine.py`, `lock`, `released`, `time`, `load`, `wireResults`, `json`?**
  _High betweenness centrality (0.199) - this node is a cross-community bridge._
- **Are the 2 inferred relationships involving `esc()` (e.g. with `skipped()` and `wizAnswers()`) actually correct?**
  _`esc()` has 2 INFERRED edges - model-reasoned connections that need verification._
- **Should `app.js` be split into smaller, more focused modules?**
  _Cohesion score 0.04931972789115646 - nodes in this community are weakly interconnected._
- **Why does `FEATURES.md — Additional features (all 30 implemented)` connect `engine.py` to `README.md`, `json`, `check_base_url`, `nexus.py`, `learner_practice`, `pipeline.py`, `rate_limit`, `engine.py`, `icon`, `load`, `load_default`?**
  _High betweenness centrality (0.100) - this node is a cross-community bridge._
- **Should `os` be split into smaller, more focused modules?**
  _Cohesion score 0.05543345543345543 - nodes in this community are weakly interconnected._
- **Why does `practicePager()` connect `wireResults` to `app.js`, `icon`, `esc`?**
  _High betweenness centrality (0.050) - this node is a cross-community bridge._
- **Should `re` be split into smaller, more focused modules?**
  _Cohesion score 0.05893719806763285 - nodes in this community are weakly interconnected._