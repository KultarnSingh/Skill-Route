# Graph Report - skillroute  (2026-11-25)

## Corpus Check
- 101 files · ~160,670 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 14 file(s) not represented in the graph (top: (none) 7, .example 2, .woff2 2)

## Summary
- 1199 nodes · 3028 edges · 80 communities (57 shown, 23 thin omitted)
- Extraction: 96% EXTRACTED · 4% INFERRED · 0% AMBIGUOUS · INFERRED: 134 edges (avg confidence: 0.91)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `39d7efcb`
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
- FEATURES.md — Additional features (all 30 implemented)
- rate_limit
- all_correct
- test_attacks.py
- test_common_attacks.py
- test_gateway.py
- SECURITY.md — How SkillRoute keeps the Nexus API key and instructor PIN secret
- lock
- run_eval.py
- load
- redraw_logo_letters.py
- config
- Should fix
- released
- test_audit_fixes.py
- md2docx.js
- wireResults
- make_attack_inputs.py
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
- pytest
- Third-party notices
- secrets_tool.py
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
- resultsPage
- AI_USAGE.md
- _reassess_work
- wizFindings
- classPage
- icon
- parse_answer
- Runner
- dpapi.py
- FakeNexus
- check_base_url
- normalise_vision

## God Nodes (most connected - your core abstractions)
1. `esc()` - 51 edges
2. `all_correct()` - 50 edges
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
- `The 15 classic attacks on live-coded apps (`tests/test_common_attacks.py`, 67 tests)` --references--> `PracticeAnswers`  [INFERRED]
  SECURITY.md → app/main.py
- `Protection layers (all enforced in code and tested)` --references--> `NexusError`  [INFERRED]
  SECURITY.md → app/nexus.py

## Import Cycles
- None detected.

## Communities (80 total, 23 thin omitted)

### Community 0 - "app.js"
Cohesion: 0.05
Nodes (37): BAND_LABEL, CLASSES, CLASSES_TRAIL, F_STATUS, fromUrl, GRADE, HOME, ICONS (+29 more)

### Community 1 - "os"
Cohesion: 0.12
Nodes (17): inside_project(), load_secrets(), plaintext_problem(), secrets_files_in_project(), secrets_path(), lifespan(), refuse_insecure_settings(), startup_problems() (+9 more)

### Community 2 - "re"
Cohesion: 0.06
Nodes (22): leaked(), _shingles(), chat(), reply(), run_fake(), stt(), tone_wav(), tts() (+14 more)

### Community 3 - "gateway.py"
Cohesion: 0.12
Nodes (26): allowed_models(), _bump(), _call_log(), cfg(), cfg_int(), chat(), _check_model(), data_dir() (+18 more)

### Community 4 - "SkillRoute — AI misconception diagnosis & verified practice"
Cohesion: 0.14
Nodes (14): Additional features (30, all implemented), Architecture, Classes, students and teachers, Evaluation, Features (all mandatory PS-16 features), Licence, Limitations, Logo and brand (+6 more)

### Community 5 - "pipeline.py"
Cohesion: 0.12
Nodes (25): skill_map(), model(), ai_json(), AIOutputError, diagnose(), _env_int(), generate_feedback(), generate_practice() (+17 more)

### Community 6 - "nexus.py"
Cohesion: 0.17
Nodes (12): chat(), _daily_cap_reached(), image_part(), _log(), _path(), _post(), _request_ms(), _retry_after() (+4 more)

### Community 7 - "test_secrets.py"
Cohesion: 0.08
Nodes (11): contains_secret(), secret_values(), collect_files(), env(), test_full_workflow_never_exposes_key_or_pin(), test_gitleaks_catches_a_planted_key(), test_key_only_travels_in_the_authorization_header(), test_leak_guard_blocks_any_response_containing_a_secret() (+3 more)

### Community 8 - "FEATURES.md — Additional features (all 30 implemented)"
Cohesion: 0.10
Nodes (20): fmt(), check_arithmetic_claims(), compile_eval(), estimate_band(), faded(), hint_leaks(), interleave(), leaks_answer() (+12 more)

### Community 9 - "rate_limit"
Cohesion: 0.19
Nodes (17): check_answers(), _client_ip(), exclusive(), get_assessment(), parse_json_obj(), practice_by_voice(), rate_limit(), read_uploads() (+9 more)

### Community 10 - "all_correct"
Cohesion: 0.13
Nodes (25): all_correct(), _png(), release_flow(), submit(), test_answer_parsing(), test_api_failure_falls_back_to_rules(), test_cascade_escalates_to_stronger_model(), test_full_workflow_with_all_features() (+17 more)

### Community 11 - "test_attacks.py"
Cohesion: 0.10
Nodes (18): _img(), test_A1_every_instructor_route_requires_the_exact_pin(), test_B1_no_file_outside_static_can_be_read(), test_C1_hostile_answers_never_crash_or_corrupt_grading(), test_C2_malformed_or_deeply_nested_json_is_rejected_cleanly(), test_C4_dangerous_image_types_rejected(), test_C5_audio_extension_allow_list(), test_C6_expression_evaluator_cannot_run_code_or_hang() (+10 more)

### Community 12 - "test_common_attacks.py"
Cohesion: 0.09
Nodes (20): _burst(), _gaps(), test_01_script_in_username_is_stripped_and_csp_blocks_scripts(), test_02_ids_are_random_and_guessing_gets_locked_out(), test_03_admin_style_paths_are_closed(), test_05_ignore_your_instructions_cannot_change_the_score(), test_06_extra_fields_cannot_grant_roles_or_skip_review(), test_08_no_webhook_or_callback_can_change_state() (+12 more)

### Community 13 - "test_gateway.py"
Cohesion: 0.09
Nodes (8): app_gateway_mode(), client(), test_app_gateway_config_checks(), test_app_refuses_nexus_key_on_app_server_in_gateway_mode(), test_bad_or_missing_token_is_401_and_upstream_not_called(), test_chat_rejections(), test_gateway_refuses_insecure_start(), test_upstream_redirect_refused()

### Community 14 - "SECURITY.md — How SkillRoute keeps the Nexus API key and instructor PIN secret"
Cohesion: 0.22
Nodes (9): Current results, Honest limits, How it was verified (`pytest -q tests/test_secrets.py`, 13 tests), Mapping to the required test categories, Production: gateway mode (key on a separate private server), Prompt-injection defence architecture (OWASP LLM01), SECURITY.md — How SkillRoute keeps the Nexus API key and instructor PIN secret, Team checklist (things code cannot do for you) (+1 more)

### Community 15 - "lock"
Cohesion: 0.14
Nodes (16): approve_misconception(), audit(), enrol(), get_config(), learner_start(), NewMisconception, quiz(), recheck() (+8 more)

### Community 16 - "run_eval.py"
Cohesion: 0.16
Nodes (10): normalise_answer(), usage_summary(), check_audio(), check_image(), sanitize_image(), UploadError, full_answers(), main() (+2 more)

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
Cohesion: 0.09
Nodes (22): Fix status (same day, re-measured after the fixes), M2. No real handwritten photos or voice recordings in the test inputs — but the docs say there are, M3. No live AI evaluation exists, M4. The README tells you to put the Nexus API key on Render, M5. Children's personal data has no privacy notice, consent, deletion or retention limit, Must fix (before real students or before submission), Not checked, S10. Documentation and tooling drift (+14 more)

### Community 21 - "released"
Cohesion: 0.14
Nodes (21): released(), test_D4_injection_in_teachback_cannot_change_mastery(), test_G1_learner_view_exposes_no_answers_or_internal_data(), test_J6_hindi_and_english_ability_labels_removed_from_spoken_feedback(), test_J8_every_learner_block_in_every_prompt_is_nonce_tagged(), test_released_student_gets_a_route_in_prerequisite_order(), test_route_turns_a_detour_into_waiting_then_reflects_mastery(), test_stuck_student_is_listed_until_new_questions_are_approved() (+13 more)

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
Cohesion: 0.11
Nodes (34): answerProblem(), api(), busy(), classError(), clearFieldError(), collect(), fieldError(), loadQuiz() (+26 more)

### Community 25 - "make_attack_inputs.py"
Cohesion: 0.48
Nodes (4): font(), main(), page(), save()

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
Cohesion: 0.13
Nodes (14): _across(), detect_misconception(), _eval(), evaluate(), ExprError, expression_ops(), _is_mixed_node(), _lit() (+6 more)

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
Cohesion: 0.19
Nodes (14): _bounded(), diagnosis_prompt(), feedback_prompt(), normalise_feedback(), normalise_practice(), practice_prompt(), simplify_prompt(), teachback_prompt() (+6 more)

### Community 39 - "load"
Cohesion: 0.18
Nodes (15): _attention(), audio_file(), disagreements(), _entry_hash(), get_cfg(), heatmap(), index(), instructor_get() (+7 more)

### Community 41 - "Third-party notices"
Cohesion: 0.33
Nodes (6): Agent skills in `.claude/skills/`, Font — Gelasio (SIL Open Font Licence 1.1), Icons — Lucide (ISC, with MIT portions from Feather), Python packages (installed, not copied into this repository), Third-party notices, Word export tool (`tools/md2docx.js`, dev only)

### Community 42 - "secrets_tool.py"
Cohesion: 0.19
Nodes (16): encrypted_path(), read_values(), cmd_edit(), cmd_encrypt(), cmd_list(), cmd_new_pin(), cmd_set(), cmd_show() (+8 more)

### Community 43 - "load_default"
Cohesion: 0.11
Nodes (12): load_default(), grade_attempt(), parse_json(), normalise_diagnosis(), main(), rand_frac(), main(), test_confidence_and_rapid_guess_grading() (+4 more)

### Community 53 - "validate_findings"
Cohesion: 0.22
Nodes (7): ancestors(), topo_order(), visit(), route_view(), build_gaps(), update_plan(), Classes, quizzes and screens (`app/school.py`, `static/app.js`)

### Community 54 - "main.py"
Cohesion: 0.12
Nodes (14): FindingDecision, FindingDecisions, ItemDecision, ItemDecisions, learner_practice(), mastery_view(), practice_history(), PracticeAnswers (+6 more)

### Community 55 - "test_classes.py"
Cohesion: 0.23
Nodes (10): _new_class(), _start(), _submit(), test_fresh_install_has_one_open_class_with_the_default_quiz(), test_heatmap_can_show_one_class(), test_quiz_added_to_one_class_is_only_open_to_that_class(), test_roster_decides_the_class_and_unknown_ids_are_refused(), test_roster_parsing_reports_bad_entries() (+2 more)

### Community 56 - "_cfg"
Cohesion: 0.22
Nodes (10): health(), _base(), _cfg(), configured(), gateway_mode(), _headers(), NexusError, _pace() (+2 more)

### Community 57 - "redact"
Cohesion: 0.17
Nodes (6): security_headers(), install_log_redaction(), redact(), RedactingFilter, Protection layers (all enforced in code and tested), test_redact_handles_generic_credential_shapes()

### Community 60 - "time"
Cohesion: 0.24
Nodes (5): default_config(), leak_guard(), _recent(), set_cfg(), ensure_school()

### Community 61 - "FakeNexus"
Cohesion: 0.25
Nodes (4): env(), FakeNexus, test_end_to_end_app_to_gateway_to_nexus(), route()

### Community 62 - "resultsPage"
Cohesion: 0.16
Nodes (15): fcard(), icon(), journeyStops(), mainRec, micLabel(), nextHtml(), nextStep(), plural() (+7 more)

### Community 63 - "AI_USAGE.md"
Cohesion: 0.25
Nodes (6): AI-assisted components, AI-generated mistakes and corrections (found while building), Development token / cost notes, Further AI-generated mistakes found while adding the 30 extra features, Important AI development conversations (≤5), Tools used

### Community 64 - "_reassess_work"
Cohesion: 0.32
Nodes (6): explanation_view(), learner_get(), learner_notices(), learner_view(), reassess_key(), _reassess_work()

### Community 65 - "wizFindings"
Cohesion: 0.20
Nodes (16): Added after the 30 features: classes and a page-based teacher area (22 Nov 2026), fmtDate(), mark(), misInfo(), misText(), nextBtn(), reviewWizard(), skillMarks() (+8 more)

### Community 72 - "classPage"
Cohesion: 0.16
Nodes (21): cellTitle(), classPage(), dtable(), errBox(), fillClassSelects(), fmtDay(), groupStudents(), insightsPage() (+13 more)

### Community 73 - "icon"
Cohesion: 0.16
Nodes (24): answerInputs(), arrow(), audioBlock(), emptyState(), esc(), explanationHtml(), fig(), fmt2() (+16 more)

### Community 74 - "parse_answer"
Cohesion: 0.29
Nodes (4): parse_answer(), verify_practice_item(), grade_practice(), test_rule_detectors_find_classic_mistakes()

### Community 76 - "dpapi.py"
Cohesion: 0.34
Nodes (9): available(), _Blob, _blob(), DpapiError, protect(), _take(), unprotect(), test_other_program_entropy_and_tampering_are_rejected() (+1 more)

### Community 78 - "check_base_url"
Cohesion: 0.50
Nodes (3): check_base_url(), is_local_host(), test_plain_http_to_remote_host_is_refused()

## Knowledge Gaps
- **23 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `Added after the 30 features: classes and a page-based teacher area (22 Nov 2026)` connect `wizFindings` to `load`, `FEATURES.md — Additional features (all 30 implemented)`, `load_default`, `lock`, `released`, `wireResults`, `time`?**
  _High betweenness centrality (0.196) - this node is a cross-community bridge._
- **Are the 2 inferred relationships involving `esc()` (e.g. with `skipped()` and `wizAnswers()`) actually correct?**
  _`esc()` has 2 INFERRED edges - model-reasoned connections that need verification._
- **Should `app.js` be split into smaller, more focused modules?**
  _Cohesion score 0.04830917874396135 - nodes in this community are weakly interconnected._
- **Why does `FEATURES.md — Additional features (all 30 implemented)` connect `FEATURES.md — Additional features (all 30 implemented)` to `README.md`, `wizFindings`, `json`, `pipeline.py`, `nexus.py`, `load`, `rate_limit`, `parse_answer`, `load_default`, `validate_findings`, `main.py`, `redact`, `engine.py`?**
  _High betweenness centrality (0.092) - this node is a cross-community bridge._
- **Should `os` be split into smaller, more focused modules?**
  _Cohesion score 0.12121212121212122 - nodes in this community are weakly interconnected._
- **Why does `practicePager()` connect `wireResults` to `app.js`, `wizFindings`, `classPage`, `icon`?**
  _High betweenness centrality (0.044) - this node is a cross-community bridge._
- **Should `re` be split into smaller, more focused modules?**
  _Cohesion score 0.05697278911564626 - nodes in this community are weakly interconnected._