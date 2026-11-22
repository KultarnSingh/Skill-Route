# Graph Report - skillroute  (2026-11-22)

## Corpus Check
- 63 files · ~82,718 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 13 file(s) not represented in the graph (top: (none) 6, .example 2, .woff2 2)

## Summary
- 1138 nodes · 2943 edges · 53 communities (41 shown, 12 thin omitted)
- Extraction: 96% EXTRACTED · 4% INFERRED · 0% AMBIGUOUS · INFERRED: 129 edges (avg confidence: 0.91)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- app.js
- os
- re
- gateway.py
- SkillRoute — AI misconception diagnosis & verified practice
- pipeline.py
- nexus.py
- test_secrets.py
- extras.py
- rate_limit
- all_correct
- test_attacks.py
- test_common_attacks.py
- test_gateway.py
- SECURITY.md — How SkillRoute keeps the Nexus API key and instructor PIN secret
- lock
- school.py
- load
- _post
- config
- Should fix
- released
- test_audit_fixes.py
- md2docx.js
- leak_guard
- test_classes.py
- one_at_a_time
- DESIGN.md — SkillRoute (Problem Statement 16)
- Deploying the SkillRoute Nexus Gateway
- services
- steps
- main.py
- hooks
- test_students.py
- unhandled
- test_end_to_end_app_to_gateway_to_nexus
- check_base_url
- PROMPTS.md
- AI_USAGE.md
- Third-party notices
- redact
- _cfg
- injection_tests.md
- AUDIO_SCRIPTS.md

## God Nodes (most connected - your core abstractions)
1. `all_correct()` - 48 edges
2. `esc()` - 46 edges
3. `submit()` - 37 edges
4. `FEATURES.md — Additional features (all 30 implemented)` - 34 edges
5. `load()` - 32 edges
6. `released()` - 30 edges
7. `startup_problems()` - 25 edges
8. `load_default()` - 25 edges
9. `lock()` - 24 edges
10. `save()` - 22 edges

## Surprising Connections (you probably didn't know these)
- `FEATURES.md — Additional features (all 30 implemented)` --references--> `grade_attempt()`  [INFERRED]
  FEATURES.md → app/engine.py
- `The 15 classic attacks on live-coded apps (`tests/test_common_attacks.py`, 67 tests)` --references--> `grade_attempt()`  [INFERRED]
  SECURITY.md → app/engine.py
- `AI-generated mistakes and corrections (found while building)` --references--> `_operands()`  [INFERRED]
  AI_USAGE.md → app/engine.py
- `Nice to have` --references--> `detect_misconception()`  [INFERRED]
  AUDIT.md → app/engine.py
- `2. Workflow & architecture` --references--> `verify_practice_item()`  [INFERRED]
  DESIGN.md → app/engine.py

## Import Cycles
- None detected.

## Communities (53 total, 12 thin omitted)

### Community 0 - "app.js"
Cohesion: 0.06
Nodes (117): answerInputs(), answerProblem(), api(), arrow(), attention(), audioBlock(), avg10(), backBtn() (+109 more)

### Community 1 - "os"
Cohesion: 0.05
Nodes (48): available(), _Blob, _blob(), DpapiError, protect(), _take(), unprotect(), encrypted_path() (+40 more)

### Community 2 - "re"
Cohesion: 0.06
Nodes (20): test_body_text_16px_and_line_height_1_5(), test_chalkboard_three_colour_palette_on_white(), test_colours_only_live_in_tokens(), test_dark_mode_lifts_surfaces_and_shadows_are_soft(), test_every_input_has_a_label_and_empty_states_say_what_next(), test_every_spacing_like_value_is_on_the_4px_scale(), test_line_length_is_capped(), test_no_text_smaller_than_14px_anywhere() (+12 more)

### Community 3 - "gateway.py"
Cohesion: 0.06
Nodes (36): font(), main(), page(), save(), allowed_models(), _bump(), _call_log(), cfg() (+28 more)

### Community 4 - "SkillRoute — AI misconception diagnosis & verified practice"
Cohesion: 0.14
Nodes (14): Additional features (30, all implemented), Architecture, Classes, students and teachers, Evaluation, Features (all mandatory PS-16 features), Licence, Limitations, Logo and brand (+6 more)

### Community 5 - "pipeline.py"
Cohesion: 0.05
Nodes (59): ancestors(), skill_map(), topo_order(), visit(), hint_leaks(), model(), parse_json(), ai_json() (+51 more)

### Community 6 - "nexus.py"
Cohesion: 0.21
Nodes (9): chat(), image_part(), _log(), _path(), _request_ms(), speak(), transcribe(), usage_summary() (+1 more)

### Community 7 - "test_secrets.py"
Cohesion: 0.07
Nodes (11): client(), FakeNexus, collect_files(), env(), test_full_workflow_never_exposes_key_or_pin(), test_gitleaks_catches_a_planted_key(), test_key_only_travels_in_the_authorization_header(), test_leak_guard_blocks_any_response_containing_a_secret() (+3 more)

### Community 8 - "extras.py"
Cohesion: 0.07
Nodes (33): _across(), detect_misconception(), _eval(), evaluate(), ExprError, expression_ops(), fmt(), grade_attempt() (+25 more)

### Community 9 - "rate_limit"
Cohesion: 0.16
Nodes (20): check_answers(), _client_ip(), exclusive(), get_assessment(), parse_json_obj(), practice_by_voice(), rate_limit(), read_uploads() (+12 more)

### Community 10 - "all_correct"
Cohesion: 0.11
Nodes (31): all_correct(), _png(), release_flow(), submit(), test_answer_parsing(), test_api_failure_falls_back_to_rules(), test_cascade_escalates_to_stronger_model(), test_full_workflow_with_all_features() (+23 more)

### Community 11 - "test_attacks.py"
Cohesion: 0.11
Nodes (17): _img(), test_A1_every_instructor_route_requires_the_exact_pin(), test_B1_no_file_outside_static_can_be_read(), test_C1_hostile_answers_never_crash_or_corrupt_grading(), test_C2_malformed_or_deeply_nested_json_is_rejected_cleanly(), test_C4_dangerous_image_types_rejected(), test_C5_audio_extension_allow_list(), test_C6_expression_evaluator_cannot_run_code_or_hang() (+9 more)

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
Cohesion: 0.10
Nodes (24): approve_misconception(), audit(), enrol(), FindingDecision, FindingDecisions, get_cfg(), get_config(), ItemDecision (+16 more)

### Community 16 - "school.py"
Cohesion: 0.16
Nodes (15): add_quiz(), class_detail(), ClassReq, create_class(), _get_class(), _roster(), update_class(), _avg() (+7 more)

### Community 17 - "load"
Cohesion: 0.18
Nodes (11): _attention(), audio_file(), disagreements(), heatmap(), index(), list_assessments(), list_classes(), needs_practice() (+3 more)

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
Cohesion: 0.18
Nodes (17): released(), test_D4_injection_in_teachback_cannot_change_mastery(), test_G1_learner_view_exposes_no_answers_or_internal_data(), test_J6_hindi_and_english_ability_labels_removed_from_spoken_feedback(), test_J8_every_learner_block_in_every_prompt_is_nonce_tagged(), test_stuck_student_is_listed_until_new_questions_are_approved(), test_04_no_key_or_token_reaches_the_browser(), test_10d_practice_payload_bounds() (+9 more)

### Community 22 - "test_audit_fixes.py"
Cohesion: 0.07
Nodes (25): add_misconception(), ConfigError, load_default(), load_default_b(), _no_instructions(), validate_answer_key(), validate_skill_tree(), visit() (+17 more)

### Community 23 - "md2docx.js"
Cohesion: 0.09
Nodes (19): docx, border, cellBorders, children, doc, {
  Document, Packer, Paragraph, TextRun, HeadingLevel, Table, TableRow, TableCell,
  WidthType, ShadingType, BorderStyle, AlignmentType, LevelFormat, ExternalHyperlink,
  Footer, Header, PageNumber, ImageRun,
}, fs, inline() (+11 more)

### Community 24 - "leak_guard"
Cohesion: 0.21
Nodes (7): default_config(), leak_guard(), _recent(), security_headers(), set_cfg(), install_log_redaction(), Protection layers (all enforced in code and tested)

### Community 25 - "test_classes.py"
Cohesion: 0.19
Nodes (11): _new_class(), _start(), _submit(), test_fresh_install_has_one_open_class_with_the_default_quiz(), test_heatmap_can_show_one_class(), test_quiz_added_to_one_class_is_only_open_to_that_class(), test_replacing_default_content_keeps_what_students_already_answered(), test_roster_decides_the_class_and_unknown_ids_are_refused() (+3 more)

### Community 26 - "one_at_a_time"
Cohesion: 0.50
Nodes (4): deco(), run(), run_async(), one_at_a_time()

### Community 27 - "DESIGN.md — SkillRoute (Problem Statement 16)"
Cohesion: 0.25
Nodes (8): 1. Problem, users, solution, 3. Nexus AI models, 4. Modalities, 5. Structured JSON schemas (v2), 6. Human review, safety, failure scenarios, 7. Additional features (all 30 implemented and verified), 8. Test data & licences, DESIGN.md — SkillRoute (Problem Statement 16)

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
Cohesion: 0.16
Nodes (15): _entry_hash(), explanation_view(), instructor_get(), learner_get(), learner_notices(), learner_practice(), learner_view(), mastery_view() (+7 more)

### Community 33 - "hooks"
Cohesion: 0.20
Nodes (9): entry, files, id, language, name, repos, hooks, repo (+1 more)

### Community 34 - "test_students.py"
Cohesion: 0.27
Nodes (6): c(), _submit(), test_learner_view_never_exposes_the_student_id(), test_name_and_student_id_are_required_and_checked(), test_second_attempt_marks_appear_in_the_list(), test_student_id_is_stored_in_capitals_and_listed_with_marks()

### Community 36 - "test_end_to_end_app_to_gateway_to_nexus"
Cohesion: 0.22
Nodes (5): app_gateway_mode(), client(), env(), FakeNexus, route()

### Community 37 - "check_base_url"
Cohesion: 0.50
Nodes (3): check_base_url(), is_local_host(), test_plain_http_to_remote_host_is_refused()

### Community 39 - "PROMPTS.md"
Cohesion: 0.22
Nodes (7): Design rules used in every system prompt, Final (v2) prompts, Model comparison (diagnosis) — live, 22 Nov 2026, Nexus usage (fill from real runs — `eval/results/*.json` → `usage`, or the Instructor → *Nexus token usage* panel), Optimisation results, Prompt size (measured offline over the eval set, v2.1 with all additional features), Version history

### Community 40 - "AI_USAGE.md"
Cohesion: 0.25
Nodes (6): AI-assisted components, AI-generated mistakes and corrections (found while building), Development token / cost notes, Further AI-generated mistakes found while adding the 30 extra features, Important AI development conversations (≤5), Tools used

### Community 41 - "Third-party notices"
Cohesion: 0.33
Nodes (6): Agent skills in `.claude/skills/`, Font — Gelasio (SIL Open Font Licence 1.1), Icons — Lucide (ISC, with MIT portions from Feather), Python packages (installed, not copied into this repository), Third-party notices, Word export tool (`tools/md2docx.js`, dev only)

### Community 42 - "redact"
Cohesion: 0.25
Nodes (3): redact(), RedactingFilter, test_redact_handles_generic_credential_shapes()

### Community 43 - "_cfg"
Cohesion: 0.22
Nodes (10): health(), _base(), _cfg(), configured(), gateway_mode(), _headers(), NexusError, _pace() (+2 more)

## Knowledge Gaps
- **12 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `FEATURES.md — Additional features (all 30 implemented)` connect `pipeline.py` to `README.md`, `nexus.py`, `extras.py`, `rate_limit`, `load`, `test_audit_fixes.py`, `leak_guard`, `main.py`?**
  _High betweenness centrality (0.063) - this node is a cross-community bridge._
- **Are the 2 inferred relationships involving `esc()` (e.g. with `skipped()` and `wizAnswers()`) actually correct?**
  _`esc()` has 2 INFERRED edges - model-reasoned connections that need verification._
- **Should `app.js` be split into smaller, more focused modules?**
  _Cohesion score 0.05518207282913165 - nodes in this community are weakly interconnected._
- **Why does `SkillRoute — AI misconception diagnosis & verified practice` connect `SkillRoute — AI misconception diagnosis & verified practice` to `README.md`?**
  _High betweenness centrality (0.041) - this node is a cross-community bridge._
- **Should `os` be split into smaller, more focused modules?**
  _Cohesion score 0.05131578947368421 - nodes in this community are weakly interconnected._
- **Why does `SECURITY.md — How SkillRoute keeps the Nexus API key and instructor PIN secret` connect `SECURITY.md — How SkillRoute keeps the Nexus API key and instructor PIN secret` to `README.md`, `leak_guard`, `rate_limit`?**
  _High betweenness centrality (0.034) - this node is a cross-community bridge._
- **Should `re` be split into smaller, more focused modules?**
  _Cohesion score 0.05893719806763285 - nodes in this community are weakly interconnected._