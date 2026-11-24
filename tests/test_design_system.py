"""Design-system rules for static/style.css and the HTML, checked on every test run."""
import re
from pathlib import Path

STATIC = Path(__file__).resolve().parent.parent / "static"
CSS = (STATIC / "style.css").read_text(encoding="utf-8")
HTML = (STATIC / "index.html").read_text(encoding="utf-8")
JS = (STATIC / "app.js").read_text(encoding="utf-8")
RULES = re.sub(r"/\*.*?\*/", "", CSS, flags=re.S)
TOKEN_LINES = [ln for ln in RULES.splitlines() if ln.strip().startswith("--")]
STYLE_LINES = [ln for ln in RULES.splitlines() if not ln.strip().startswith("--")]
STYLE = "\n".join(STYLE_LINES)


def test_colours_only_live_in_tokens():
    """Change one token, everything updates: no raw colours outside the token block."""
    assert not re.findall(r"#[0-9a-fA-F]{3,8}\b|rgba?\(", STYLE)


def test_spacing_uses_the_4px_scale():
    for prop in ("padding", "margin", "gap", "row-gap", "column-gap"):
        for value in re.findall(rf"(?<![\w-]){prop}(?:-\w+)?\s*:\s*([^;}}]+)", STYLE):
            for px in re.findall(r"(\d+)px", value):
                assert int(px) % 4 == 0 or int(px) in (1, 2), f"{prop}: {value}"
    for tok in re.findall(r"--s\d+:\s*(\d+)px", CSS):
        assert int(tok) % 4 == 0


def test_body_text_16px_and_line_height_1_5():
    assert re.search(r"--fs-body:\s*16px", CSS) and re.search(r"--lh:\s*1\.5", CSS)
    sizes = [int(x) for x in re.findall(r"--fs-[\w-]+:\s*(\d+)px", CSS)]
    assert min(sizes) >= 14                       # 14 px only for captions, labels and chips


def test_line_length_is_capped():
    assert re.search(r"--measure:\s*6\dch", CSS) and "max-width: var(--measure)" in CSS


def test_radius_is_derived_inner_equals_outer_minus_padding():
    assert "--r-card: calc(var(--r-inner) + var(--pad-card))" in CSS
    assert "calc(var(--r-inner) - var(--pad-block))" in CSS


def test_tap_targets_focus_ring_and_states():
    assert "--tap: 44px" in CSS and "min-height: var(--tap)" in CSS
    assert ":focus-visible { outline: var(--focus-w) solid var(--focus)" in CSS
    assert "outline: none" not in CSS and "outline:0" not in CSS.replace(" ", "")
    for state in (":hover", ":active", ":disabled", "[aria-busy=true]", "[aria-invalid=true]", ".on", ".approved", ".rejected"):
        assert state in CSS, state


def test_dark_mode_lifts_surfaces_and_shadows_are_soft():
    dark = CSS[CSS.index("prefers-color-scheme: dark"):]
    lum = lambda hx: sum(int(hx[i:i + 2], 16) for i in (1, 3, 5))  # noqa: E731
    bg, surf, raised = (re.search(rf"--{n}:\s*(#[0-9a-f]{{6}})", dark).group(1) for n in ("bg", "surface", "surface-raised"))
    assert lum(bg) < lum(surf) < lum(raised)
    assert "invert(" not in CSS
    for alpha in re.findall(r"rgb\([^)]*/\s*([\d.]+)\)", re.search(r"--shadow-1:[^;]+", CSS).group(0)):
        assert float(alpha) <= 0.1


def test_every_input_has_a_label_and_empty_states_say_what_next():
    for iid in re.findall(r'<(?:input|textarea|select)[^>]*\bid="([^"]+)"', HTML):
        assert f'for="{iid}"' in HTML, iid
    assert 'placeholder="answer"' not in JS and "aria-label=\"Your answer" in JS
    for empty in re.findall(r'class="empty"><b>[^<]+</b><p>([^<]+)</p>', HTML):
        assert re.search(r"\b(Press|Submit|Ask|Review|paste)\b", empty), empty
    assert "<p class=\"muted\">No " not in JS


def test_one_filled_button_per_card_in_static_html():
    cards = re.split(r'<div class="card[" ]', HTML)[1:]
    assert len(cards) >= 7
    for card in cards:
        for step in re.split(r'<div id="\w+Step"', card):            # start screen and quiz are separate screens
            fills = [b for b in re.findall(r"<button([^>]*)>", step) if "secondary" not in b and "danger" not in b and "tab" not in b and "t-nav" not in b]
            assert len(fills) <= 1, fills


def test_no_text_smaller_than_14px_anywhere():
    """Every font-size comes from a token (16 px body, 14 px captions) - no hard-coded small sizes."""
    for value in re.findall(r"font-size:\s*([^;}]+)", STYLE):
        v = value.strip()
        assert v.startswith("var(--fs-") or v in ("inherit", "1em") or (v.endswith("px") and float(v[:-2]) >= 14), v


def test_every_spacing_like_value_is_on_the_4px_scale():
    for prop, value in re.findall(r"(outline-offset|margin[\w-]*|padding[\w-]*|gap|top|left|right|bottom)\s*:\s*([^;}]+)", STYLE):
        for px in re.findall(r"(?<![\w.])-?(\d+(?:\.\d+)?)px", value):
            assert float(px) in (0, 1, 2) or float(px) % 4 == 0, f"{prop}: {value}"


def test_progress_stepper_and_sections_have_distinct_states():
    for sel in (".stepper li.done", ".stepper li.current", ".stepper li.todo", ".section[open]", ".section > summary:hover"):
        assert sel.split(".todo")[0] in CSS, sel
    assert 'aria-current="step"' in JS                                # current step announced to screen readers


def test_errors_appear_beside_the_control_that_failed():
    assert "out(e)" not in JS                                         # no shared error slot at the bottom of the page
    assert "out(e, b)" in JS and "out(e, ev.target)" in JS
    assert "Type an answer to this question, then check it." in JS   # empty practice check says what to do
    assert "answerProblem(v)" in JS                                   # practice answers validated beside their input


def test_unslop_no_text_symbols_italic_or_raw_codes():
    """unslop pass: one line-icon set instead of text symbols, no italic, plain words instead of code names."""
    for glyph in "●■✓✗⚠▸":
        assert glyph not in JS and glyph not in HTML and glyph not in STYLE, glyph
    assert "font-style: italic" not in CSS
    assert "esc(r.status)" not in JS and "esc(f.status)" not in JS and "esc(p.status)" not in JS
    assert "STATUS[st]" in JS and "statusChip(s.latest.status)" in JS and "toLocaleString()" not in JS          # one date format via fmtDate
    assert "tabular-nums" in CSS                                               # figures line up in columns
    assert "!</" not in JS and "!`" not in JS                                  # no exclamation marks in copy


def test_signature_margin_marks_and_squared_paper():
    assert "const mark = (ok)" in JS and "table.marked" in CSS and "--margin-rule" in CSS
    assert "--paper-grid" in CSS and ".vis-wrap, .working" in CSS


def test_unslop_pass_two_layout_rhythm_and_skill_route():
    """Teacher area at app width, one wide tile instead of equal cards, plain plan words, the skill route moment."""
    assert "--page-wide: 1440px" in CSS and "main.wide" in CSS and 'classList.toggle("wide"' in JS
    assert "white-space: nowrap" in CSS                                   # table headers do not wrap
    assert ".stat.wide" in CSS and "vs first attempt" in JS                # a change says what it compares to
    assert "PLAN_STATUS[" in JS and 's.status.replace("_", " ")' not in JS  # no code words in the plan
    assert "function skillRoute(" in JS and ".route-row" in CSS and ".paper" in CSS


def test_wide_tables_scroll_inside_their_card_never_the_page():
    """The token-usage table once spilled out of its card on narrow screens."""
    assert ".scroll { overflow-x: auto; max-width: 100%; }" in CSS and ".card { min-width: 0; }" in CSS
    usage = JS[JS.index('async function loadUsage'):]
    assert '<div class="scroll"><table class="usage">' in usage
    assert "Input tok" not in JS and "Avg ms" not in JS and "Prompt ver." not in JS      # plain headers
    assert 'toLocaleString("en-GB")' in usage                                             # 7,062 not 7062
    for title in ("<th>Assessment</th>", "<th>Misconception (before → now)</th>", "<th>Correct in a row</th>"):
        i = JS.index(title)
        assert '<div class="scroll"><table>' in JS[max(0, i - 120):i], title


def test_chalkboard_three_colour_palette_on_white():
    """Slate green, chalk, saffron; white sheets and top bar on a warm desk; 48 px crest with a display-size wordmark."""
    tokens = "\n".join(TOKEN_LINES)
    hexes = {h.lower() for h in re.findall(r"#[0-9a-fA-F]{6}", tokens)}
    for old in ("#1f3a60", "#a9c1e8", "#a92630", "#1a6b3f"):
        assert old not in hexes, old                                   # old navy / red / green are gone
    assert {"#24443a", "#f5f3ee"} <= hexes and "--accent-line: #b7791f" in CSS
    light = CSS[:CSS.index("prefers-color-scheme: dark")]
    for tok in ("surface", "topbar"):
        assert re.search(rf"--{tok}:\s*#ffffff", light), tok             # white sheets
    assert re.search(r"--bg:\s*#f6f5f1", light)                          # on a warm desk
    assert "background: var(--topbar)" in CSS and "--s14: 56px" in CSS
    assert ".logo { width: var(--s12); height: var(--s12)" in CSS and "font-size: var(--fs-display)" in CSS


def test_teacher_area_is_pages_not_one_long_scroll():
    """Drill-down like a phone's Settings: Home of cards -> feature page -> its parts, each with its own address,
    Back/where-you-are trail and a one-sentence purpose; review in four steps, each step its own address."""
    for page in ("view", "ins-heat", "ins-dis", "ins-usage", "setup-create", "setup-edit", "setup-quiz", "setup-content"):
        assert f'id="page-{page}"' in HTML, page
    for path in ("/t", "/t/classes", "/t/insights", "/t/setup", "/t/help"):
        assert f'data-path="{path}"' in HTML, path
    assert ".t-app" in CSS and ".t-nav[aria-current=page]" in CSS and ".row-link:hover" in CSS and ".crumbs" in CSS and ".back-link" in CSS
    for r in ('route("/t",', 'route("/t/classes"', 'route("/t/classes/:cid"', 'route("/t/classes/:cid/quiz/:qid"',
              "route(SP,", "route(`${SP}/review/:aid/:step`", 'route("/t/help"', 'route("/t/insights/:part"', 'route("/t/setup/:part"'):
        assert r in JS, r
    assert 'aria-label="Where you are"' in JS and '<p class="purpose">' in JS and JS.count("purpose:") >= 10
    assert 'window.addEventListener("hashchange"' in JS and "function redirect(" in JS
    assert 'const WIZ = ["Check answers", "Confirm misconceptions", "Approve practice", "Release"]' in JS
    assert 'id="pickStep"' in HTML and "/api/learner/start" in JS and 'fd.append("quiz_id"' in JS
    # the student side is pages too: start, choose a quiz, the quiz, what happens next, results (and its parts)
    for page in ("start", "quizzes", "quiz", "submitted", "results"):
        assert f'id="s-{page}"' in HTML, page
    for r in ('route("/quizzes"', 'route("/submitted"', 'route("/results/gaps"', 'route("/results/practice/:skill"', 'route("/results/second"'):
        assert r in JS, r
    assert 'id="newRoster"' in HTML and 'id="addQuizBtn"' in HTML
