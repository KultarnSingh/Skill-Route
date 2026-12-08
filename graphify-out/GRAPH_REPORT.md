# Graph Report - skillroute  (2026-11-25)

## Corpus Check
- 103 files · ~163,345 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 14 file(s) not represented in the graph (top: (none) 7, .example 2, .woff2 2)

## Summary
- 1228 nodes · 3078 edges · 80 communities (58 shown, 22 thin omitted)
- Extraction: 96% EXTRACTED · 4% INFERRED · 0% AMBIGUOUS · INFERRED: 132 edges (avg confidence: 0.91)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `96641e0c`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- app.js
- secrets_tool.py
- re
- gateway.py
- SkillRoute — AI misconception diagnosis & verified practice
- pipeline.py
- nexus.py
- test_app.py
- frontend_logic.mjs
- rate_limit
- all_correct
- test_attacks.py
- test_common_attacks.py
- test_gateway.py
- SECURITY.md — How SkillRoute keeps the Nexus API key and instructor PIN secret
- lock
- startup_problems
- load
- redraw_logo_letters.py
- config
- Should fix
- released
- test_audit_fixes.py
- md2docx.js
- wireResults
- main.py
- one_at_a_time
- DESIGN.md — SkillRoute (Problem Statement 16)
- Deploying the SkillRoute Nexus Gateway
- services
- steps
- engine.py
- hooks
- test_students.py
- dpapi.py
- PROMPTS.md
- secrets_guard.py
- load
- _reassess_work
- Third-party notices
- demo_server.py
- test_frontend_logic.py
- injection_tests.md
- AUDIO_SCRIPTS.md
- NexusError
- learner_practice
- test_classes.py
- _cfg
- redact
- time
- FakeNexus
- resultsHome
- FEATURES.md — Additional features (all 30 implemented)
- parse_spoken
- esc
- classPage
- esc
- round3_random.py
- os
- AI_USAGE.md
- _reset_abuse_guards
- unhandled

## God Nodes (most connected - your core abstractions)
1. `all_correct()` - 51 edges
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
- `Protection layers (all enforced in code and tested)` --references--> `leak_guard()`  [INFERRED]
  SECURITY.md → app/main.py
- `The 15 classic attacks on live-coded apps (`tests/test_common_attacks.py`, 67 tests)` --references--> `leak_guard()`  [INFERRED]
  SECURITY.md → app/main.py
- `FEATURES.md — Additional features (all 30 implemented)` --references--> `security_headers()`  [INFERRED]
  FEATURES.md → app/main.py
- `Protection layers (all enforced in code and tested)` --references--> `require_instructor()`  [INFERRED]
  SECURITY.md → app/main.py
- `The 15 classic attacks on live-coded apps (`tests/test_common_attacks.py`, 67 tests)` --references--> `one_at_a_time()`  [INFERRED]
  SECURITY.md → app/main.py

## Import Cycles
- None detected.

## Communities (80 total, 22 thin omitted)

### Community 0 - "app.js"
Cohesion: 0.05
Nodes (44): CLASSES, CLASSES_TRAIL, compareBars(), F_STATUS, fr(), fractionSteps(), fromUrl, gcd() (+36 more)

### Community 1 - "secrets_tool.py"
Cohesion: 0.19
Nodes (17): encrypted_path(), read_values(), secrets_path(), cmd_edit(), cmd_encrypt(), cmd_list(), cmd_new_pin(), cmd_set() (+9 more)

### Community 2 - "re"
Cohesion: 0.09
Nodes (14): test_body_text_16px_and_line_height_1_5(), test_colours_only_live_in_tokens(), test_dark_mode_lifts_surfaces_and_shadows_are_soft(), test_every_input_has_a_label_and_empty_states_say_what_next(), test_every_spacing_like_value_is_on_the_4px_scale(), test_line_length_is_capped(), test_no_text_smaller_than_14px_anywhere(), test_one_filled_button_per_card_in_static_html() (+6 more)

### Community 3 - "gateway.py"
Cohesion: 0.11
Nodes (26): allowed_models(), _bump(), _call_log(), cfg(), cfg_int(), chat(), _check_model(), data_dir() (+18 more)

### Community 4 - "SkillRoute — AI misconception diagnosis & verified practice"
Cohesion: 0.14
Nodes (14): Additional features (30, all implemented), Architecture, Classes, students and teachers, Evaluation, Features (all mandatory PS-16 features), Licence, Limitations, Logo and brand (+6 more)

### Community 5 - "pipeline.py"
Cohesion: 0.06
Nodes (55): ancestors(), skill_map(), topo_order(), visit(), route_view(), model(), parse_json(), usage_summary() (+47 more)

### Community 6 - "nexus.py"
Cohesion: 0.18
Nodes (12): chat(), _daily_cap_reached(), image_part(), _log(), _path(), _post(), _request_ms(), _retry_after() (+4 more)

### Community 7 - "test_app.py"
Cohesion: 0.07
Nodes (15): client(), FakeNexus, _png(), release_flow(), test_answer_parsing(), test_full_workflow_with_all_features(), test_practice_verification_uses_code_not_model(), collect_files() (+7 more)

### Community 8 - "frontend_logic.mjs"
Cohesion: 0.12
Nodes (12): base, ctx, els, frac(), grouped, keep(), last(), route (+4 more)

### Community 9 - "rate_limit"
Cohesion: 0.15
Nodes (21): check_answers(), _client_ip(), exclusive(), get_assessment(), parse_json_obj(), practice_by_voice(), rate_limit(), read_uploads() (+13 more)

### Community 10 - "all_correct"
Cohesion: 0.13
Nodes (28): all_correct(), submit(), test_api_failure_falls_back_to_rules(), test_cascade_escalates_to_stronger_model(), test_injection_in_note_is_flagged_and_grades_unchanged(), test_leaked_canary_output_is_discarded(), test_no_escalation_when_cheap_model_is_good(), test_rapid_guess_is_not_a_misconception() (+20 more)

### Community 11 - "test_attacks.py"
Cohesion: 0.11
Nodes (16): _img(), test_A1_every_instructor_route_requires_the_exact_pin(), test_B1_no_file_outside_static_can_be_read(), test_C1_hostile_answers_never_crash_or_corrupt_grading(), test_C2_malformed_or_deeply_nested_json_is_rejected_cleanly(), test_C4_dangerous_image_types_rejected(), test_C5_audio_extension_allow_list(), test_C6_expression_evaluator_cannot_run_code_or_hang() (+8 more)

### Community 12 - "test_common_attacks.py"
Cohesion: 0.11
Nodes (16): _burst(), _gaps(), test_01_script_in_username_is_stripped_and_csp_blocks_scripts(), test_03_admin_style_paths_are_closed(), test_06_extra_fields_cannot_grant_roles_or_skip_review(), test_09_parallel_clicks_cannot_exceed_limits(), test_09b_parallel_release_generates_feedback_once(), test_10_negative_and_absurd_answers_are_just_wrong() (+8 more)

### Community 13 - "test_gateway.py"
Cohesion: 0.09
Nodes (6): test_app_gateway_config_checks(), test_app_refuses_nexus_key_on_app_server_in_gateway_mode(), test_bad_or_missing_token_is_401_and_upstream_not_called(), test_chat_rejections(), test_gateway_refuses_insecure_start(), test_upstream_redirect_refused()

### Community 14 - "SECURITY.md — How SkillRoute keeps the Nexus API key and instructor PIN secret"
Cohesion: 0.22
Nodes (9): Current results, Honest limits, How it was verified (`pytest -q tests/test_secrets.py`, 13 tests), Mapping to the required test categories, Production: gateway mode (key on a separate private server), Prompt-injection defence architecture (OWASP LLM01), SECURITY.md — How SkillRoute keeps the Nexus API key and instructor PIN secret, Team checklist (things code cannot do for you) (+1 more)

### Community 15 - "lock"
Cohesion: 0.21
Nodes (10): audit(), enrol(), get_cfg(), ItemDecisions, recheck(), review_practice(), _submit_work(), _teachback_work() (+2 more)

### Community 16 - "startup_problems"
Cohesion: 0.13
Nodes (15): inside_project(), load_secrets(), lifespan(), refuse_insecure_settings(), startup_problems(), secrets_dir(), test_corrupted_encrypted_file_is_not_loaded(), test_encrypt_wipes_plaintext_and_app_loads_encrypted_copy() (+7 more)

### Community 17 - "load"
Cohesion: 0.16
Nodes (14): add_quiz(), class_detail(), ClassReq, create_class(), _get_class(), _roster(), update_class(), _avg() (+6 more)

### Community 18 - "redraw_logo_letters.py"
Cohesion: 0.16
Nodes (6): bbox_of_d(), fit(), instance(), main(), swap(), run_path()

### Community 19 - "config"
Cohesion: 0.10
Nodes (19): type, value, body, headers, method, transformResponse, url, defaultTest (+11 more)

### Community 20 - "Should fix"
Cohesion: 0.08
Nodes (23): Fix status (same day, re-measured after the fixes), M2. No real handwritten photos or voice recordings in the test inputs — but the docs say there are, M3. No live AI evaluation exists, M4. The README tells you to put the Nexus API key on Render, M5. Children's personal data has no privacy notice, consent, deletion or retention limit, Must fix (before real students or before submission), Nice to have, Not checked (+15 more)

### Community 21 - "released"
Cohesion: 0.16
Nodes (19): released(), test_D4_injection_in_teachback_cannot_change_mastery(), test_G1_learner_view_exposes_no_answers_or_internal_data(), test_J6_hindi_and_english_ability_labels_removed_from_spoken_feedback(), test_J8_every_learner_block_in_every_prompt_is_nonce_tagged(), test_released_student_gets_a_route_in_prerequisite_order(), test_route_turns_a_detour_into_waiting_then_reflects_mastery(), test_stuck_student_is_listed_until_new_questions_are_approved() (+11 more)

### Community 22 - "test_audit_fixes.py"
Cohesion: 0.06
Nodes (31): add_misconception(), ConfigError, load_default(), load_default_b(), _no_instructions(), validate_answer_key(), validate_skill_tree(), visit() (+23 more)

### Community 23 - "md2docx.js"
Cohesion: 0.09
Nodes (19): docx, border, cellBorders, children, doc, {
  Document, Packer, Paragraph, TextRun, HeadingLevel, Table, TableRow, TableCell,
  WidthType, ShadingType, BorderStyle, AlignmentType, LevelFormat, ExternalHyperlink,
  Footer, Header, PageNumber, ImageRun,
}, fs, inline() (+11 more)

### Community 24 - "wireResults"
Cohesion: 0.15
Nodes (29): Added after the 30 features: classes and a page-based teacher area (22 Nov 2026), answerProblem(), api(), busy(), classError(), clearFieldError(), collect(), errBox() (+21 more)

### Community 25 - "main.py"
Cohesion: 0.15
Nodes (14): approve_misconception(), _entry_hash(), FindingDecision, FindingDecisions, get_config(), instructor_get(), ItemDecision, learner_start() (+6 more)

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

### Community 31 - "engine.py"
Cohesion: 0.16
Nodes (13): _eval(), evaluate(), ExprError, expression_ops(), _lit(), normalise_expression(), _operands(), compile_eval() (+5 more)

### Community 33 - "hooks"
Cohesion: 0.20
Nodes (9): entry, files, id, language, name, repos, hooks, repo (+1 more)

### Community 34 - "test_students.py"
Cohesion: 0.25
Nodes (7): c(), _submit(), test_learner_view_never_exposes_the_student_id(), test_list_shows_each_submissions_mistakes_until_the_teacher_rejects_them(), test_name_and_student_id_are_required_and_checked(), test_second_attempt_marks_appear_in_the_list(), test_student_id_is_stored_in_capitals_and_listed_with_marks()

### Community 35 - "dpapi.py"
Cohesion: 0.37
Nodes (8): available(), _Blob, _blob(), DpapiError, protect(), _take(), unprotect(), test_round_trip_and_ciphertext_hides_the_value()

### Community 36 - "PROMPTS.md"
Cohesion: 0.22
Nodes (7): Design rules used in every system prompt, Final (v2) prompts, Model comparison (diagnosis) — live, 22 Nov 2026, Nexus usage (fill from real runs — `eval/results/*.json` → `usage`, or the Instructor → *Nexus token usage* panel), Optimisation results, Prompt size (measured offline over the eval set, v2.1 with all additional features), Version history

### Community 37 - "secrets_guard.py"
Cohesion: 0.19
Nodes (6): secrets_files_in_project(), contains_secret(), install_log_redaction(), RedactingFilter, secret_values(), test_no_secrets_in_source_frontend_or_examples()

### Community 39 - "load"
Cohesion: 0.20
Nodes (12): _attention(), audio_file(), disagreements(), heatmap(), index(), list_assessments(), list_classes(), needs_practice() (+4 more)

### Community 40 - "_reassess_work"
Cohesion: 0.32
Nodes (6): explanation_view(), learner_get(), learner_notices(), learner_view(), reassess_key(), _reassess_work()

### Community 41 - "Third-party notices"
Cohesion: 0.33
Nodes (6): Agent skills in `.claude/skills/`, Font — Gelasio (SIL Open Font Licence 1.1), Icons — Lucide (ISC, with MIT portions from Feather), Python packages (installed, not copied into this repository), Third-party notices, Word export tool (`tools/md2docx.js`, dev only)

### Community 42 - "demo_server.py"
Cohesion: 0.13
Nodes (10): font(), main(), page(), save(), chat(), reply(), run_fake(), stt() (+2 more)

### Community 43 - "test_frontend_logic.py"
Cohesion: 0.29
Nodes (3): test_front_end_logic_runs_and_passes(), test_page_names_each_script_and_style_with_its_change_time(), test_gitleaks_catches_a_planted_key()

### Community 53 - "NexusError"
Cohesion: 0.33
Nodes (3): NexusError, _pace(), boom()

### Community 54 - "learner_practice"
Cohesion: 0.24
Nodes (7): learner_practice(), mastery_view(), practice_history(), PracticeAnswers, _record_practice(), _stuck_alerts(), _voice_work()

### Community 55 - "test_classes.py"
Cohesion: 0.19
Nodes (11): _new_class(), _start(), _submit(), test_fresh_install_has_one_open_class_with_the_default_quiz(), test_heatmap_can_show_one_class(), test_quiz_added_to_one_class_is_only_open_to_that_class(), test_replacing_default_content_keeps_what_students_already_answered(), test_roster_decides_the_class_and_unknown_ids_are_refused() (+3 more)

### Community 56 - "_cfg"
Cohesion: 0.43
Nodes (7): health(), _base(), _cfg(), configured(), gateway_mode(), _headers(), test_app_gateway_mode_clean_config_has_no_problems()

### Community 57 - "redact"
Cohesion: 0.15
Nodes (7): security_headers(), check_base_url(), is_local_host(), redact(), Protection layers (all enforced in code and tested), test_plain_http_to_remote_host_is_refused(), test_redact_handles_generic_credential_shapes()

### Community 60 - "time"
Cohesion: 0.24
Nodes (5): default_config(), leak_guard(), _recent(), set_cfg(), ensure_school()

### Community 61 - "FakeNexus"
Cohesion: 0.22
Nodes (5): app_gateway_mode(), client(), env(), FakeNexus, route()

### Community 62 - "resultsHome"
Cohesion: 0.29
Nodes (8): journeyStops(), nextHtml(), nextStep(), practiceNextHtml(), resultsHome(), routeHtml(), section(), updateRoute()

### Community 63 - "FEATURES.md — Additional features (all 30 implemented)"
Cohesion: 0.15
Nodes (12): check_arithmetic_claims(), faded(), hint_leaks(), interleave(), leaks_answer(), mastery_state(), check_explanation(), Bugs found and fixed during verification (+4 more)

### Community 64 - "parse_spoken"
Cohesion: 0.40
Nodes (3): _num(), parse_spoken(), grade_practice()

### Community 65 - "esc"
Cohesion: 0.14
Nodes (21): bySkill(), fmtDate(), helpPanel(), initials(), mark(), misInfo(), plural(), practiceCard() (+13 more)

### Community 72 - "classPage"
Cohesion: 0.15
Nodes (25): cellTitle(), classPage(), dtable(), fcard(), fillClassSelects(), fmtDay(), groupStudents(), icon() (+17 more)

### Community 73 - "esc"
Cohesion: 0.18
Nodes (22): answerInputs(), answersStrip(), arrow(), emptyState(), esc(), explanationHtml(), fmtTime(), gapsHtml() (+14 more)

### Community 74 - "round3_random.py"
Cohesion: 0.13
Nodes (12): _across(), detect_misconception(), fmt(), grade_attempt(), _is_mixed_node(), normalise_answer(), parse_answer(), verify_practice_item() (+4 more)

### Community 75 - "os"
Cohesion: 0.21
Nodes (3): plaintext_problem(), full_answers(), main()

### Community 76 - "AI_USAGE.md"
Cohesion: 0.25
Nodes (6): AI-assisted components, AI-generated mistakes and corrections (found while building), Development token / cost notes, Further AI-generated mistakes found while adding the 30 extra features, Important AI development conversations (≤5), Tools used

## Knowledge Gaps
- **22 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `Added after the 30 features: classes and a page-based teacher area (22 Nov 2026)` connect `wireResults` to `load`, `lock`, `released`, `test_classes.py`, `time`, `FEATURES.md — Additional features (all 30 implemented)`?**
  _High betweenness centrality (0.206) - this node is a cross-community bridge._
- **Should `app.js` be split into smaller, more focused modules?**
  _Cohesion score 0.04716981132075472 - nodes in this community are weakly interconnected._
- **Why does `FEATURES.md — Additional features (all 30 implemented)` connect `FEATURES.md — Additional features (all 30 implemented)` to `README.md`, `parse_spoken`, `pipeline.py`, `nexus.py`, `load`, `rate_limit`, `round3_random.py`, `test_audit_fixes.py`, `learner_practice`, `wireResults`, `redact`, `engine.py`?**
  _High betweenness centrality (0.103) - this node is a cross-community bridge._
- **Should `re` be split into smaller, more focused modules?**
  _Cohesion score 0.09359605911330049 - nodes in this community are weakly interconnected._
- **Why does `practicePager()` connect `wireResults` to `app.js`, `esc`, `esc`, `resultsHome`?**
  _High betweenness centrality (0.088) - this node is a cross-community bridge._
- **Should `gateway.py` be split into smaller, more focused modules?**
  _Cohesion score 0.10545790934320073 - nodes in this community are weakly interconnected._
- **Should `SkillRoute — AI misconception diagnosis & verified practice` be split into smaller, more focused modules?**
  _Cohesion score 0.14285714285714285 - nodes in this community are weakly interconnected._