# Graph Report - skillroute  (2026-11-22)

## Corpus Check
- 101 files · ~155,512 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 14 file(s) not represented in the graph (top: (none) 7, .example 2, .woff2 2)

## Summary
- 1144 nodes · 2964 edges · 60 communities (46 shown, 14 thin omitted)
- Extraction: 95% EXTRACTED · 5% INFERRED · 0% AMBIGUOUS · INFERRED: 143 edges (avg confidence: 0.91)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `cfec2d12`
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
- extras.py
- rate_limit
- all_correct
- test_attacks.py
- test_common_attacks.py
- test_gateway.py
- SECURITY.md — How SkillRoute keeps the Nexus API key and instructor PIN secret
- get_config
- lock
- load
- chat
- config
- Should fix
- released
- test_audit_fixes.py
- md2docx.js
- redraw_logo_letters.py
- test_classes.py
- one_at_a_time
- DESIGN.md — SkillRoute (Problem Statement 16)
- Deploying the SkillRoute Nexus Gateway
- services
- steps
- learner_practice
- hooks
- test_students.py
- json
- test_end_to_end_app_to_gateway_to_nexus
- prompts.py
- PROMPTS.md
- run_eval.py
- Third-party notices
- redact
- NexusError
- injection_tests.md
- AUDIO_SCRIPTS.md
- load
- update_plan
- approve_misconception
- compare_models.py
- gateway_mode

## God Nodes (most connected - your core abstractions)
1. `all_correct()` - 48 edges
2. `esc()` - 46 edges
3. `submit()` - 37 edges
4. `FEATURES.md — Additional features (all 30 implemented)` - 36 edges
5. `load()` - 32 edges
6. `released()` - 30 edges
7. `load_default()` - 26 edges
8. `startup_problems()` - 25 edges
9. `lock()` - 24 edges
10. `save()` - 22 edges

## Surprising Connections (you probably didn't know these)
- `Nice to have` --references--> `validate_findings()`  [INFERRED]
  AUDIT.md → app/pipeline.py
- `FEATURES.md — Additional features (all 30 implemented)` --references--> `validate_findings()`  [INFERRED]
  FEATURES.md → app/pipeline.py
- `M1. The server freezes for everyone while one submission is analysed` --references--> `process_attempt()`  [INFERRED]
  AUDIT.md → app/pipeline.py
- `Classes, quizzes and screens (`app/school.py`, `static/app.js`)` --references--> `generate_practice()`  [INFERRED]
  DESIGN.md → app/pipeline.py
- `FEATURES.md — Additional features (all 30 implemented)` --references--> `grade_practice()`  [INFERRED]
  FEATURES.md → app/pipeline.py

## Import Cycles
- None detected.

## Communities (60 total, 14 thin omitted)

### Community 0 - "app.js"
Cohesion: 0.06
Nodes (118): Added after the 30 features: classes and a page-based teacher area (22 Nov 2026), answerInputs(), answerProblem(), api(), arrow(), attention(), audioBlock(), avg10() (+110 more)

### Community 1 - "os"
Cohesion: 0.05
Nodes (49): available(), _Blob, _blob(), DpapiError, protect(), _take(), unprotect(), encrypted_path() (+41 more)

### Community 2 - "re"
Cohesion: 0.06
Nodes (24): font(), main(), page(), save(), chat(), reply(), run_fake(), stt() (+16 more)

### Community 3 - "gateway.py"
Cohesion: 0.11
Nodes (28): leak_guard(), _recent(), allowed_models(), _bump(), _call_log(), cfg(), cfg_int(), chat() (+20 more)

### Community 4 - "SkillRoute — AI misconception diagnosis & verified practice"
Cohesion: 0.14
Nodes (14): Additional features (30, all implemented), Architecture, Classes, students and teachers, Evaluation, Features (all mandatory PS-16 features), Licence, Limitations, Logo and brand (+6 more)

### Community 5 - "pipeline.py"
Cohesion: 0.11
Nodes (27): hint_leaks(), model(), ai_json(), AIOutputError, check_explanation(), diagnose(), _env_int(), generate_practice() (+19 more)

### Community 6 - "nexus.py"
Cohesion: 0.21
Nodes (10): _cfg(), image_part(), _log(), _pace(), _path(), _post(), _request_ms(), _retry_after() (+2 more)

### Community 7 - "test_secrets.py"
Cohesion: 0.06
Nodes (14): _reset_abuse_guards(), client(), FakeNexus, _png(), release_flow(), test_full_workflow_with_all_features(), collect_files(), env() (+6 more)

### Community 8 - "extras.py"
Cohesion: 0.06
Nodes (40): AI-assisted components, AI-generated mistakes and corrections (found while building), Development token / cost notes, Further AI-generated mistakes found while adding the 30 extra features, Important AI development conversations (≤5), Tools used, _across(), detect_misconception() (+32 more)

### Community 9 - "rate_limit"
Cohesion: 0.19
Nodes (17): check_answers(), _client_ip(), exclusive(), get_assessment(), parse_json_obj(), practice_by_voice(), rate_limit(), read_uploads() (+9 more)

### Community 10 - "all_correct"
Cohesion: 0.13
Nodes (28): all_correct(), submit(), test_api_failure_falls_back_to_rules(), test_cascade_escalates_to_stronger_model(), test_injection_in_note_is_flagged_and_grades_unchanged(), test_leaked_canary_output_is_discarded(), test_no_escalation_when_cheap_model_is_good(), test_rapid_guess_is_not_a_misconception() (+20 more)

### Community 11 - "test_attacks.py"
Cohesion: 0.12
Nodes (12): _img(), test_A1_every_instructor_route_requires_the_exact_pin(), test_B1_no_file_outside_static_can_be_read(), test_C1_hostile_answers_never_crash_or_corrupt_grading(), test_C2_malformed_or_deeply_nested_json_is_rejected_cleanly(), test_C4_dangerous_image_types_rejected(), test_C5_audio_extension_allow_list(), test_C6_expression_evaluator_cannot_run_code_or_hang() (+4 more)

### Community 12 - "test_common_attacks.py"
Cohesion: 0.12
Nodes (15): _burst(), _gaps(), test_01_script_in_username_is_stripped_and_csp_blocks_scripts(), test_03_admin_style_paths_are_closed(), test_06_extra_fields_cannot_grant_roles_or_skip_review(), test_09_parallel_clicks_cannot_exceed_limits(), test_09b_parallel_release_generates_feedback_once(), test_10_negative_and_absurd_answers_are_just_wrong() (+7 more)

### Community 13 - "test_gateway.py"
Cohesion: 0.09
Nodes (7): app_gateway_mode(), client(), test_app_gateway_config_checks(), test_bad_or_missing_token_is_401_and_upstream_not_called(), test_chat_rejections(), test_gateway_refuses_insecure_start(), test_upstream_redirect_refused()

### Community 14 - "SECURITY.md — How SkillRoute keeps the Nexus API key and instructor PIN secret"
Cohesion: 0.22
Nodes (9): Current results, Honest limits, How it was verified (`pytest -q tests/test_secrets.py`, 13 tests), Mapping to the required test categories, Production: gateway mode (key on a separate private server), Prompt-injection defence architecture (OWASP LLM01), SECURITY.md — How SkillRoute keeps the Nexus API key and instructor PIN secret, Team checklist (things code cannot do for you) (+1 more)

### Community 15 - "get_config"
Cohesion: 0.14
Nodes (12): enrol(), explanation_view(), get_config(), learner_get(), learner_notices(), learner_start(), learner_view(), reassess_key() (+4 more)

### Community 16 - "lock"
Cohesion: 0.18
Nodes (17): add_quiz(), audit(), ClassReq, create_class(), get_cfg(), _get_class(), ItemDecisions, recheck() (+9 more)

### Community 17 - "load"
Cohesion: 0.13
Nodes (17): _attention(), audio_file(), default_config(), disagreements(), _entry_hash(), heatmap(), index(), instructor_get() (+9 more)

### Community 18 - "chat"
Cohesion: 0.29
Nodes (5): chat(), _daily_cap_reached(), test_14c_daily_ai_call_cap_inside_the_app(), test_plain_http_to_remote_host_is_refused(), test_redirects_are_refused()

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
Cohesion: 0.09
Nodes (17): grade_attempt(), _norm(), validate_findings(), test_confidence_and_rapid_guess_grading(), _finding(), test_agreeing_model_and_rule_are_marked_as_both(), test_ai_calls_are_paced_under_the_rpm_limit(), test_ai_endpoints_hand_their_work_to_a_thread() (+9 more)

### Community 23 - "md2docx.js"
Cohesion: 0.09
Nodes (19): docx, border, cellBorders, children, doc, {
  Document, Packer, Paragraph, TextRun, HeadingLevel, Table, TableRow, TableCell,
  WidthType, ShadingType, BorderStyle, AlignmentType, LevelFormat, ExternalHyperlink,
  Footer, Header, PageNumber, ImageRun,
}, fs, inline() (+11 more)

### Community 24 - "redraw_logo_letters.py"
Cohesion: 0.10
Nodes (8): main(), Runner, bbox_of_d(), fit(), instance(), main(), swap(), run_path()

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

### Community 31 - "learner_practice"
Cohesion: 0.24
Nodes (7): learner_practice(), mastery_view(), practice_history(), PracticeAnswers, _record_practice(), _stuck_alerts(), _voice_work()

### Community 33 - "hooks"
Cohesion: 0.20
Nodes (9): entry, files, id, language, name, repos, hooks, repo (+1 more)

### Community 34 - "test_students.py"
Cohesion: 0.27
Nodes (6): c(), _submit(), test_learner_view_never_exposes_the_student_id(), test_name_and_student_id_are_required_and_checked(), test_second_attempt_marks_appear_in_the_list(), test_student_id_is_stored_in_capitals_and_listed_with_marks()

### Community 35 - "json"
Cohesion: 0.17
Nodes (17): add_misconception(), ConfigError, load_default(), load_default_b(), _no_instructions(), skill_map(), validate_answer_key(), validate_skill_tree() (+9 more)

### Community 36 - "test_end_to_end_app_to_gateway_to_nexus"
Cohesion: 0.25
Nodes (4): env(), FakeNexus, test_end_to_end_app_to_gateway_to_nexus(), route()

### Community 37 - "prompts.py"
Cohesion: 0.16
Nodes (15): generate_feedback(), _bounded(), diagnosis_prompt(), feedback_prompt(), normalise_feedback(), normalise_vision(), practice_prompt(), simplify_prompt() (+7 more)

### Community 39 - "PROMPTS.md"
Cohesion: 0.22
Nodes (7): Design rules used in every system prompt, Final (v2) prompts, Model comparison (diagnosis) — live, 22 Nov 2026, Nexus usage (fill from real runs — `eval/results/*.json` → `usage`, or the Instructor → *Nexus token usage* panel), Optimisation results, Prompt size (measured offline over the eval set, v2.1 with all additional features), Version history

### Community 40 - "run_eval.py"
Cohesion: 0.17
Nodes (8): check_audio(), check_image(), leaked(), sanitize_image(), _shingles(), UploadError, map_to_b(), run_attempt()

### Community 41 - "Third-party notices"
Cohesion: 0.33
Nodes (6): Agent skills in `.claude/skills/`, Font — Gelasio (SIL Open Font Licence 1.1), Icons — Lucide (ISC, with MIT portions from Feather), Python packages (installed, not copied into this repository), Third-party notices, Word export tool (`tools/md2docx.js`, dev only)

### Community 43 - "NexusError"
Cohesion: 0.18
Nodes (8): security_headers(), _base(), _headers(), NexusError, check_base_url(), is_local_host(), Protection layers (all enforced in code and tested), boom()

### Community 53 - "load"
Cohesion: 0.26
Nodes (6): class_detail(), _avg(), class_summary(), ensure_school(), quiz_stats(), load()

### Community 54 - "update_plan"
Cohesion: 0.22
Nodes (7): ancestors(), topo_order(), visit(), build_gaps(), _skill_state(), update_plan(), Classes, quizzes and screens (`app/school.py`, `static/app.js`)

### Community 55 - "approve_misconception"
Cohesion: 0.20
Nodes (8): approve_misconception(), FindingDecision, FindingDecisions, ItemDecision, NewMisconception, Regenerate, regenerate(), SkillReq

### Community 56 - "compare_models.py"
Cohesion: 0.29
Nodes (4): parse_json(), normalise_diagnosis(), main(), full_answers()

### Community 57 - "gateway_mode"
Cohesion: 0.60
Nodes (4): health(), configured(), gateway_mode(), test_app_gateway_mode_clean_config_has_no_problems()

## Knowledge Gaps
- **14 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `Added after the 30 features: classes and a page-based teacher area (22 Nov 2026)` connect `app.js` to `pipeline.py`, `get_config`, `load`, `released`, `test_classes.py`?**
  _High betweenness centrality (0.198) - this node is a cross-community bridge._
- **Are the 2 inferred relationships involving `esc()` (e.g. with `skipped()` and `wizAnswers()`) actually correct?**
  _`esc()` has 2 INFERRED edges - model-reasoned connections that need verification._
- **Should `app.js` be split into smaller, more focused modules?**
  _Cohesion score 0.05550964187327824 - nodes in this community are weakly interconnected._
- **Why does `FEATURES.md — Additional features (all 30 implemented)` connect `pipeline.py` to `README.md`, `app.js`, `json`, `prompts.py`, `nexus.py`, `extras.py`, `rate_limit`, `NexusError`, `load`, `test_audit_fixes.py`, `update_plan`, `learner_practice`?**
  _High betweenness centrality (0.084) - this node is a cross-community bridge._
- **Should `os` be split into smaller, more focused modules?**
  _Cohesion score 0.053728949478749 - nodes in this community are weakly interconnected._
- **Why does `set_cfg()` connect `load` to `app.js`, `json`, `gateway.py`, `rate_limit`, `lock`, `load`?**
  _High betweenness centrality (0.044) - this node is a cross-community bridge._
- **Should `re` be split into smaller, more focused modules?**
  _Cohesion score 0.05587808417997097 - nodes in this community are weakly interconnected._