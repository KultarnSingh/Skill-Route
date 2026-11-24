# Graph Report - skillroute  (2026-11-25)

## Corpus Check
- 103 files · ~161,446 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 14 file(s) not represented in the graph (top: (none) 7, .example 2, .woff2 2)

## Summary
- 1218 nodes · 3058 edges · 78 communities (56 shown, 22 thin omitted)
- Extraction: 96% EXTRACTED · 4% INFERRED · 0% AMBIGUOUS · INFERRED: 131 edges (avg confidence: 0.91)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `834b17f4`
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
- test_app.py
- frontend_logic.mjs
- rate_limit
- all_correct
- test_attacks.py
- test_common_attacks.py
- test_gateway.py
- SECURITY.md — How SkillRoute keeps the Nexus API key and instructor PIN secret
- lock
- security.py
- load
- redraw_logo_letters.py
- config
- Should fix
- released
- test_audit_fixes.py
- md2docx.js
- wireResults
- wireReview
- one_at_a_time
- DESIGN.md — SkillRoute (Problem Statement 16)
- Deploying the SkillRoute Nexus Gateway
- services
- steps
- engine.py
- hooks
- test_students.py
- json
- PROMPTS.md
- json
- load
- _daily_cap_reached
- Third-party notices
- demo_server.py
- load_default
- injection_tests.md
- AUDIO_SCRIPTS.md
- validate_findings
- main.py
- test_classes.py
- _cfg
- redact
- time
- FakeNexus
- resultsHome
- FEATURES.md — Additional features (all 30 implemented)
- test_app.py
- esc
- classPage
- api
- round3_random.py
- compare_models.py
- AI_USAGE.md
- test_evaluate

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
- `The 15 classic attacks on live-coded apps (`tests/test_common_attacks.py`, 67 tests)` --references--> `PracticeAnswers`  [INFERRED]
  SECURITY.md → app/main.py
- `Protection layers (all enforced in code and tested)` --references--> `NexusError`  [INFERRED]
  SECURITY.md → app/nexus.py
- `Protection layers (all enforced in code and tested)` --references--> `install_log_redaction()`  [INFERRED]
  SECURITY.md → app/secrets_guard.py
- `Protection layers (all enforced in code and tested)` --references--> `startup_problems()`  [INFERRED]
  SECURITY.md → app/secrets_guard.py
- `Added after the 30 features: classes and a page-based teacher area (22 Nov 2026)` --references--> `enrol()`  [INFERRED]
  FEATURES.md → app/main.py

## Import Cycles
- None detected.

## Communities (78 total, 22 thin omitted)

### Community 0 - "app.js"
Cohesion: 0.05
Nodes (34): CLASSES, CLASSES_TRAIL, F_STATUS, fromUrl, HOME, ICONS, INS, KIND_LABEL (+26 more)

### Community 1 - "os"
Cohesion: 0.06
Nodes (48): available(), _Blob, _blob(), DpapiError, protect(), _take(), unprotect(), encrypted_path() (+40 more)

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
Cohesion: 0.11
Nodes (28): ancestors(), skill_map(), model(), ai_json(), AIOutputError, diagnose(), _env_int(), generate_feedback() (+20 more)

### Community 6 - "nexus.py"
Cohesion: 0.20
Nodes (10): chat(), image_part(), _log(), _path(), _post(), _request_ms(), _retry_after(), speak() (+2 more)

### Community 7 - "test_app.py"
Cohesion: 0.07
Nodes (11): _reset_abuse_guards(), test_front_end_logic_runs_and_passes(), test_page_names_each_script_and_style_with_its_change_time(), collect_files(), env(), test_gitleaks_catches_a_planted_key(), test_key_only_travels_in_the_authorization_header(), test_leak_guard_blocks_any_response_containing_a_secret() (+3 more)

### Community 8 - "frontend_logic.mjs"
Cohesion: 0.12
Nodes (10): base, ctx, els, grouped, keep(), route, rows, run() (+2 more)

### Community 9 - "rate_limit"
Cohesion: 0.17
Nodes (18): check_answers(), _client_ip(), exclusive(), get_assessment(), parse_json_obj(), practice_by_voice(), rate_limit(), read_uploads() (+10 more)

### Community 10 - "all_correct"
Cohesion: 0.13
Nodes (28): all_correct(), submit(), test_api_failure_falls_back_to_rules(), test_cascade_escalates_to_stronger_model(), test_injection_in_note_is_flagged_and_grades_unchanged(), test_leaked_canary_output_is_discarded(), test_no_escalation_when_cheap_model_is_good(), test_rapid_guess_is_not_a_misconception() (+20 more)

### Community 11 - "test_attacks.py"
Cohesion: 0.11
Nodes (15): _img(), test_A1_every_instructor_route_requires_the_exact_pin(), test_B1_no_file_outside_static_can_be_read(), test_C1_hostile_answers_never_crash_or_corrupt_grading(), test_C2_malformed_or_deeply_nested_json_is_rejected_cleanly(), test_C4_dangerous_image_types_rejected(), test_C5_audio_extension_allow_list(), test_C6_expression_evaluator_cannot_run_code_or_hang() (+7 more)

### Community 12 - "test_common_attacks.py"
Cohesion: 0.12
Nodes (15): _burst(), _gaps(), test_01_script_in_username_is_stripped_and_csp_blocks_scripts(), test_03_admin_style_paths_are_closed(), test_06_extra_fields_cannot_grant_roles_or_skip_review(), test_09_parallel_clicks_cannot_exceed_limits(), test_09b_parallel_release_generates_feedback_once(), test_10_negative_and_absurd_answers_are_just_wrong() (+7 more)

### Community 13 - "test_gateway.py"
Cohesion: 0.09
Nodes (6): test_app_gateway_config_checks(), test_app_refuses_nexus_key_on_app_server_in_gateway_mode(), test_bad_or_missing_token_is_401_and_upstream_not_called(), test_chat_rejections(), test_gateway_refuses_insecure_start(), test_upstream_redirect_refused()

### Community 14 - "SECURITY.md — How SkillRoute keeps the Nexus API key and instructor PIN secret"
Cohesion: 0.22
Nodes (9): Current results, Honest limits, How it was verified (`pytest -q tests/test_secrets.py`, 13 tests), Mapping to the required test categories, Production: gateway mode (key on a separate private server), Prompt-injection defence architecture (OWASP LLM01), SECURITY.md — How SkillRoute keeps the Nexus API key and instructor PIN secret, Team checklist (things code cannot do for you) (+1 more)

### Community 15 - "lock"
Cohesion: 0.12
Nodes (19): approve_misconception(), audit(), enrol(), get_cfg(), get_config(), ItemDecisions, learner_start(), NewMisconception (+11 more)

### Community 16 - "security.py"
Cohesion: 0.15
Nodes (11): normalise_answer(), usage_summary(), check_audio(), check_image(), leaked(), _shingles(), UploadError, full_answers() (+3 more)

### Community 17 - "load"
Cohesion: 0.19
Nodes (13): add_quiz(), class_detail(), ClassReq, create_class(), _get_class(), _roster(), update_class(), _avg() (+5 more)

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
Cohesion: 0.18
Nodes (23): Added after the 30 features: classes and a page-based teacher area (22 Nov 2026), answerProblem(), api(), busy(), clearFieldError(), collect(), fieldError(), loadQuiz() (+15 more)

### Community 25 - "wireReview"
Cohesion: 0.40
Nodes (5): keepByDefault(), misOptions(), progressNotes(), wireReview(), yesNo()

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
Cohesion: 0.17
Nodes (13): _across(), detect_misconception(), _eval(), evaluate(), ExprError, expression_ops(), _is_mixed_node(), _lit() (+5 more)

### Community 33 - "hooks"
Cohesion: 0.20
Nodes (9): entry, files, id, language, name, repos, hooks, repo (+1 more)

### Community 34 - "test_students.py"
Cohesion: 0.27
Nodes (6): c(), _submit(), test_learner_view_never_exposes_the_student_id(), test_name_and_student_id_are_required_and_checked(), test_second_attempt_marks_appear_in_the_list(), test_student_id_is_stored_in_capitals_and_listed_with_marks()

### Community 35 - "json"
Cohesion: 0.25
Nodes (9): add_misconception(), ConfigError, load_default_b(), _no_instructions(), validate_answer_key(), validate_skill_tree(), visit(), read_quiz_files() (+1 more)

### Community 36 - "PROMPTS.md"
Cohesion: 0.22
Nodes (7): Design rules used in every system prompt, Final (v2) prompts, Model comparison (diagnosis) — live, 22 Nov 2026, Nexus usage (fill from real runs — `eval/results/*.json` → `usage`, or the Instructor → *Nexus token usage* panel), Optimisation results, Prompt size (measured offline over the eval set, v2.1 with all additional features), Version history

### Community 37 - "json"
Cohesion: 0.16
Nodes (15): _bounded(), diagnosis_prompt(), feedback_prompt(), normalise_feedback(), normalise_practice(), normalise_vision(), practice_prompt(), simplify_prompt() (+7 more)

### Community 39 - "load"
Cohesion: 0.17
Nodes (15): _attention(), audio_file(), disagreements(), _entry_hash(), heatmap(), index(), instructor_get(), learner_get() (+7 more)

### Community 41 - "Third-party notices"
Cohesion: 0.33
Nodes (6): Agent skills in `.claude/skills/`, Font — Gelasio (SIL Open Font Licence 1.1), Icons — Lucide (ISC, with MIT portions from Feather), Python packages (installed, not copied into this repository), Third-party notices, Word export tool (`tools/md2docx.js`, dev only)

### Community 42 - "demo_server.py"
Cohesion: 0.13
Nodes (10): font(), main(), page(), save(), chat(), reply(), run_fake(), stt() (+2 more)

### Community 43 - "load_default"
Cohesion: 0.21
Nodes (10): load_default(), grade_attempt(), parse_json(), normalise_diagnosis(), main(), test_confidence_and_rapid_guess_grading(), test_one_character_quote_does_not_mark_correct_working(), test_quiz_marks_a_typed_half_correct() (+2 more)

### Community 53 - "validate_findings"
Cohesion: 0.33
Nodes (4): topo_order(), visit(), route_view(), build_gaps()

### Community 54 - "main.py"
Cohesion: 0.11
Nodes (17): explanation_view(), FindingDecision, FindingDecisions, ItemDecision, learner_notices(), learner_practice(), learner_view(), mastery_view() (+9 more)

### Community 55 - "test_classes.py"
Cohesion: 0.23
Nodes (10): _new_class(), _start(), _submit(), test_fresh_install_has_one_open_class_with_the_default_quiz(), test_heatmap_can_show_one_class(), test_quiz_added_to_one_class_is_only_open_to_that_class(), test_roster_decides_the_class_and_unknown_ids_are_refused(), test_roster_parsing_reports_bad_entries() (+2 more)

### Community 56 - "_cfg"
Cohesion: 0.22
Nodes (10): health(), _base(), _cfg(), configured(), gateway_mode(), _headers(), NexusError, _pace() (+2 more)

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
Cohesion: 0.22
Nodes (11): journeyStops(), nextHtml(), nextStep(), practiceHtml(), practiceNextHtml(), redirect(), resultsHome(), resultsPage() (+3 more)

### Community 63 - "FEATURES.md — Additional features (all 30 implemented)"
Cohesion: 0.12
Nodes (15): check_arithmetic_claims(), estimate_band(), faded(), hint_leaks(), interleave(), leaks_answer(), mastery_state(), _num() (+7 more)

### Community 64 - "test_app.py"
Cohesion: 0.12
Nodes (9): client(), FakeNexus, _png(), release_flow(), test_answer_parsing(), test_full_workflow_with_all_features(), test_practice_verification_uses_code_not_model(), test_quiz_b_upload_must_not_reuse_ids() (+1 more)

### Community 65 - "esc"
Cohesion: 0.12
Nodes (33): answerInputs(), answersStrip(), arrow(), bySkill(), esc(), explanationHtml(), fmtDate(), fmtTime() (+25 more)

### Community 72 - "classPage"
Cohesion: 0.16
Nodes (21): cellTitle(), classPage(), dtable(), fcard(), fmtDay(), groupStudents(), icon(), isStuck() (+13 more)

### Community 73 - "api"
Cohesion: 0.21
Nodes (15): classError(), emptyState(), errBox(), fillClassSelects(), insightsPage(), loadDis(), loadEditClass(), loadHeat() (+7 more)

### Community 74 - "round3_random.py"
Cohesion: 0.18
Nodes (8): fmt(), parse_answer(), verify_practice_item(), grade_practice(), main(), rand_frac(), wrong_values(), test_rule_detectors_find_classic_mistakes()

### Community 76 - "AI_USAGE.md"
Cohesion: 0.25
Nodes (6): AI-assisted components, AI-generated mistakes and corrections (found while building), Development token / cost notes, Further AI-generated mistakes found while adding the 30 extra features, Important AI development conversations (≤5), Tools used

## Knowledge Gaps
- **22 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `Added after the 30 features: classes and a page-based teacher area (22 Nov 2026)` connect `wireResults` to `load`, `load_default`, `lock`, `released`, `time`, `FEATURES.md — Additional features (all 30 implemented)`?**
  _High betweenness centrality (0.190) - this node is a cross-community bridge._
- **Should `app.js` be split into smaller, more focused modules?**
  _Cohesion score 0.05179704016913319 - nodes in this community are weakly interconnected._
- **Why does `FEATURES.md — Additional features (all 30 implemented)` connect `FEATURES.md — Additional features (all 30 implemented)` to `README.md`, `json`, `pipeline.py`, `nexus.py`, `load`, `rate_limit`, `round3_random.py`, `load_default`, `main.py`, `wireResults`, `redact`, `engine.py`?**
  _High betweenness centrality (0.090) - this node is a cross-community bridge._
- **Should `os` be split into smaller, more focused modules?**
  _Cohesion score 0.05737234652897304 - nodes in this community are weakly interconnected._
- **Why does `practicePager()` connect `wireResults` to `app.js`, `api`, `esc`, `resultsHome`?**
  _High betweenness centrality (0.068) - this node is a cross-community bridge._
- **Should `re` be split into smaller, more focused modules?**
  _Cohesion score 0.09359605911330049 - nodes in this community are weakly interconnected._
- **Should `gateway.py` be split into smaller, more focused modules?**
  _Cohesion score 0.11313131313131314 - nodes in this community are weakly interconnected._