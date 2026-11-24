"use strict";
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch {} } };
let PIN = "";
let QUESTIONS = [];
let CONFIG = null;

async function api(path, opts = {}) {
  const headers = opts.headers || {};
  if (PIN) headers["X-Instructor-Pin"] = PIN;
  if (opts.json) { headers["Content-Type"] = "application/json"; opts.body = JSON.stringify(opts.json); }
  const r = await fetch(path, { method: opts.method || (opts.body ? "POST" : "GET"), headers, body: opts.body });
  let data = null;
  try { data = await r.json(); } catch { data = {}; }
  if (!r.ok) throw new Error(typeof data.detail === "string" ? data.detail : `Request failed (${r.status})`);
  return data;
}
// Doherty threshold: answer within 400 ms, then keep showing what is happening while the AI works (10-30 s).
// Messages advance every 2.5 s and stop on the last one; screen readers hear each step (aria-live).
function progressNotes(el, steps) {
  if (!el) return () => {};
  let i = 0;
  const show = () => { el.innerHTML = `<p class="progress-note" role="status">${esc(steps[Math.min(i, steps.length - 1)])}</p>`; };
  show();
  const timer = setInterval(() => { if (i < steps.length - 1) { i += 1; show(); } }, 2500);
  return () => { clearInterval(timer); if ($(".progress-note", el)) el.innerHTML = ""; };
}
async function busy(btn, fn) {
  // keeps the button's own markup (icons, card content); cards only show the spinner
  const t = btn.innerHTML, card = btn.classList.contains("tile");
  btn.setAttribute("aria-busy", "true"); btn.disabled = true;
  if (!card) btn.textContent = "Working…";
  try { return await fn(); } finally { btn.disabled = false; btn.removeAttribute("aria-busy"); if (!card) btn.innerHTML = t; }
}
const notices = (arr, cls = "notice") => (arr || []).map((n) => `<div class="${cls}">${esc(n)}</div>`).join("");
const errBox = (e) => `<div class="error"><span>${esc(e.message || e)}</span></div>`;
const emptyState = (title, next) => `<div class="empty"><b>${esc(title)}</b><p>${esc(next)}</p></div>`;
// Errors go right under the field they belong to and say how to fix it.
function fieldError(input, msg) {
  if (!input) return;
  clearFieldError(input);
  const id = `${input.id || input.dataset.ans || "f" + Math.random().toString(36).slice(2)}-error`;
  const p = document.createElement("p");
  p.className = "field-error"; p.id = id; p.setAttribute("role", "alert"); p.textContent = msg;
  const host = input.closest(".q") || input.closest(".field") || input.parentElement;
  host.appendChild(p);
  host.classList.add("has-error");
  input.setAttribute("aria-invalid", "true");
  input.setAttribute("aria-describedby", [input.getAttribute("aria-describedby"), id].filter(Boolean).join(" "));
}
function clearFieldError(input) {
  if (!input) return;
  const host = input.closest(".q") || input.closest(".field") || input.parentElement;
  $$(".field-error", host).forEach((e) => {
    input.setAttribute("aria-describedby", (input.getAttribute("aria-describedby") || "").split(" ").filter((x) => x && x !== e.id).join(" "));
    e.remove();
  });
  host.classList.remove("has-error");
  input.removeAttribute("aria-invalid");
}
document.addEventListener("input", (ev) => { if (ev.target.matches?.("[aria-invalid=true]")) clearFieldError(ev.target); });
document.addEventListener("change", (ev) => { if (ev.target.matches?.("[aria-invalid=true]")) clearFieldError(ev.target); });
// Tables that scroll sideways must be reachable by keyboard (WCAG 2.1.1, axe scrollable-region-focusable):
// every .scroll wrapper, wherever it is rendered, becomes a focusable, labelled region.
function labelScrollRegions(root = document) {
  $$(".scroll:not([tabindex])", root).forEach((el) => {
    el.tabIndex = 0;
    el.setAttribute("role", "region");
    el.setAttribute("aria-label", "Table (scrolls sideways)");
  });
}
new MutationObserver(() => labelScrollRegions()).observe(document.body, { childList: true, subtree: true });
// Progress stepper: every assessment moves through the same stages; the current one is highlighted.
const STAGES = { awaiting_review: 1, practice_review: 2, released: 3, reassessed: 4 };
function stepper(status, labels, map) {
  const at = map(status);
  const done = (i) => i < at || (at === labels.length - 1 && status === "reassessed");
  return `<ol class="stepper" aria-label="Progress">${labels.map((l, i) => {
    const cls = done(i) ? "done" : i === at ? "current" : "todo";
    return `<li class="${cls}"${cls === "current" ? ' aria-current="step"' : ""}><span class="dot" aria-hidden="true">${done(i) ? icon("check") : i + 1}</span><span class="lbl">${esc(l)}</span></li>`;
  }).join("")}</ol>`;
}
const stat = (label, value, tone = "", { wide = false, sub = "" } = {}) =>
  `<div class="stat ${tone}${wide ? " wide" : ""}"><span class="stat-label">${esc(label)}</span><span class="stat-value">${value}</span>${sub ? `<span class="stat-sub">${sub}</span>` : ""}</div>`;
const PLAN_STATUS = { resolved: "Fixed", secure: "Secure", persisting: "Still there", new_gap: "New gap", needs_evidence: "Needs more evidence" };
const PLAN_TONE = { resolved: "ok", secure: "ok", persisting: "bad", new_gap: "bad", needs_evidence: "warn" };
const signed = (n) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0");
// Collapsible section: only the part that needs action right now starts open.
const section = (title, body, open = false, meta = "") =>
  `<details class="section"${open ? " open" : ""}><summary><span>${title}</span>${meta ? `<span class="caption">${meta}</span>` : ""}</summary><div class="section-body">${body}</div></details>`;
const ANSWER_RE = /^-?\s*(\d+\s+)?\d+(\s*\/\s*\d+)?$|^-?\d+\.\d{1,6}$/;   // same formats as engine.parse_answer
// Postel's law: accept ½, 1½, 3÷4, the fraction slash and full-width digits - same rule as engine.normalise_answer
const normAnswer = (v) => String(v ?? "").trim().replace(/(\d)([¼-¾⅐-⅞])/g, "$1 $2")
  .normalize("NFKC").replace(/\s*[⁄∕÷]\s*/g, "/").trim();
function answerProblem(v) {
  if (!v) return null;
  v = normAnswer(v);
  if (!ANSWER_RE.test(v)) return "Write a number like 3/4, 1 1/2, ½, 2 or 0.75.";
  if (/\/\s*0+$/.test(v)) return "The bottom number can't be 0. Check the denominator.";
  return null;
}
// One line-icon set (paths from lucide, ISC licence), one size and stroke, coloured by the text role.
const ICONS = {
  check: '<path d="M20 6 9 17l-5-5"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  mic: '<path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><path d="M12 19v3"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
  alert: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
  back: '<path d="m15 18-6-6 6-6"/>',
  next: '<path d="m9 18 6-6-6-6"/>',
};
const icon = (n) => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICONS[n]}</svg>`;
const micLabel = (t) => `${icon("mic")}<span>${esc(t)}</span>`;
const STOP_LABEL = `${icon("stop")}<span>Stop</span>`;
// Signature: the teacher's margin mark. A tick or cross, as if inked in the margin, wherever an answer is judged.
const mark = (ok) => `<span class="mark ${ok ? "mark-ok" : "mark-no"}" role="img" aria-label="${ok ? "correct" : "incorrect"}">${icon(ok ? "check" : "x")}</span>`;
// Plain words instead of code names
const STATUS = { awaiting_review: "Needs review", practice_review: "Practice to approve", released: "Released", reassessed: "Reassessed" };
const F_STATUS = { pending: "To review", confirmed: "Confirmed", rejected: "Rejected" };
const P_STATUS = { pending: "To approve", approved: "Approved", rejected: "Rejected" };
const SOURCE = { rule: "Rule detector", ai: "AI", "ai+rule": "AI and rule" };
const GRADE = { correct: "Correct", incorrect: "Incorrect", missing: "Missing", unparseable: "Unreadable", rapid_guess: "Rapid guess" };
const fmtDate = (ts) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(ts * 1000));
const fmtTime = (ts) => new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" }).format(new Date(ts * 1000));
const fmt2 = (v) => (typeof v === "number" ? v.toFixed(2) : esc(v ?? "—"));
const attention = (v) => v >= 2 ? '<span class="tone-bad">High</span>' : v >= 1 ? '<span class="tone-warn">Medium</span>' : '<span class="muted">Low</span>';
const BAND_LABEL = { less_than_half: "less than ½", half_to_one: "between ½ and 1", more_than_one: "more than 1" };
const KIND_LABEL = { std: "Practice", mistake: "Find the mistake", compare: "Who is right?" };

// ------------------------------------------------------------------ tabs
$$(".tab").forEach((b) => b.addEventListener("click", () => {
  $$(".tab").forEach((x) => { x.classList.toggle("active", x === b); x.setAttribute("aria-pressed", String(x === b)); });
  $$(".panel").forEach((p) => p.classList.toggle("active", p.id === b.dataset.tab));
  $("main").classList.toggle("wide", b.dataset.tab === "instructor");
}));

// ------------------------------------------------------------------ quiz form with confidence (#1) + timing (#2)
const TIMES = {};
function answerInputs(prefix, questions) {
  return questions.map((q) => `<div class="q" data-qid="${esc(q.id)}" data-prefix="${prefix}">
    <span><b>${esc(q.id)}.</b> ${esc(q.text)}</span>
    <input id="${prefix}_${esc(q.id)}" maxlength="20" placeholder="e.g. 3/4" autocomplete="off" inputmode="text" aria-label="Your answer to ${esc(q.id)}">
    <span class="conf" role="group" aria-label="How sure are you about ${esc(q.id)}?">
      <button type="button" class="chipbtn" data-conf="sure" aria-pressed="false">Sure</button>
      <button type="button" class="chipbtn" data-conf="unsure" aria-pressed="false">Not sure</button>
    </span></div>`).join("");
}
function wireQuestions(root) {
  $$(".q", root).forEach((row) => {
    const key = row.dataset.prefix + ":" + row.dataset.qid;
    const inp = $("input", row);
    inp.addEventListener("blur", () => { const why = answerProblem(inp.value.trim()); if (why) fieldError(inp, why); });
    inp.addEventListener("focus", () => { if (!TIMES[key]) TIMES[key] = { start: performance.now(), last: null }; });
    inp.addEventListener("input", () => { if (!TIMES[key]) TIMES[key] = { start: performance.now() }; TIMES[key].last = performance.now(); });
    $$(".chipbtn", row).forEach((b) => b.addEventListener("click", () => {
      $$(".chipbtn", row).forEach((x) => { x.classList.toggle("on", x === b); x.setAttribute("aria-pressed", String(x === b)); });
      row.dataset.conf = b.dataset.conf;
    }));
  });
}
// One question per page. All inputs stay in the page (so collecting answers is unchanged); only one is shown.
function pager(root, { final = null, submit = null, nextFinal = "Next: show your working" } = {}) {
  const qs = $$(".q", root);
  const pages = qs.length + (final ? 1 : 0);
  let at = 0;
  root.classList.add("paged");
  root.insertAdjacentHTML("beforebegin", `<div class="pager-head"><span class="pager-count num" aria-live="polite"></span>
    <progress class="pager-bar" max="${pages}" value="1"></progress></div>`);
  root.insertAdjacentHTML("afterend", `<div class="row pager-nav"><button type="button" class="secondary pager-back">Back</button>
    <button type="button" class="pager-next">Next</button></div>`);
  const head = root.previousElementSibling, nav = root.nextElementSibling;
  const back = $(".pager-back", nav), next = $(".pager-next", nav);
  function show(i) {
    at = Math.max(0, Math.min(pages - 1, i));
    qs.forEach((q, k) => { q.hidden = k !== at; });
    const onFinal = final && at === qs.length, lastQ = at === qs.length - 1;
    if (final) final.hidden = !onFinal;
    if (submit) submit.hidden = !lastQ;
    $(".pager-count", head).textContent = onFinal ? "Last step: your working" : `Question ${at + 1} of ${qs.length}`;
    $(".pager-bar", head).value = at + 1;
    back.disabled = at === 0;
    next.hidden = onFinal || (!final && lastQ);
    next.textContent = final && lastQ ? nextFinal : "Next";
    $("input", qs[at] || final)?.focus({ preventScroll: true });
  }
  function go(step) {
    const inp = qs[at] && $("input", qs[at]);
    if (step > 0 && inp) {
      const why = answerProblem(inp.value.trim());
      if (why) { fieldError(inp, why); inp.focus(); return; }
    }
    show(at + step);
  }
  back.addEventListener("click", () => go(-1));
  next.addEventListener("click", () => go(1));
  qs.forEach((q) => $("input", q).addEventListener("keydown", (ev) => {
    if (ev.key === "Enter") { ev.preventDefault(); if (!next.hidden) go(1); else submit?.click(); }
  }));
  root._pager = { show, toInput: (inp) => show(qs.indexOf(inp.closest(".q"))) };
  show(0);
  return root._pager;
}
function validateAnswers(prefix, questions) {
  let first = null, any = false;
  questions.forEach((q) => {
    const inp = $(`#${prefix}_${CSS.escape(q.id)}`);
    const v = inp?.value.trim();
    if (v) any = true;
    const why = answerProblem(v);
    if (why) { fieldError(inp, why); first = first || inp; } else if (inp) clearFieldError(inp);
  });
  if (!any && questions.length) {
    first = $(`#${prefix}_${CSS.escape(questions[0].id)}`);
    fieldError(first, "Answer at least one question, then submit again.");
  }
  if (first) { first.closest(".paged")?._pager?.toInput(first); first.focus(); }
  return !first;
}
function routeUploadError(e, out) {
  const m = (e.message || "").toLowerCase();
  if (/image|photo|picture|png|jpeg/.test(m)) return fieldError($("#image"), `${e.message}. Choose a JPEG or PNG photo under 5 MB.`);
  if (/audio|voice|recording|webm|mp3/.test(m)) return fieldError($("#audio"), `${e.message}. Use an mp3, wav, m4a, webm or ogg file under 10 MB.`);
  out.innerHTML = errBox(e);
}
function collect(prefix, questions) {
  const answers = {}, meta = {};
  questions.forEach((q) => {
    const row = document.querySelector(`.q[data-prefix="${prefix}"][data-qid="${CSS.escape(q.id)}"]`);
    const v = $(`#${prefix}_${CSS.escape(q.id)}`)?.value.trim();
    if (v) answers[q.id] = v;
    const t = TIMES[prefix + ":" + q.id];
    meta[q.id] = { conf: row?.dataset.conf || null, ms: t && t.last ? Math.round(t.last - t.start) : null };
  });
  return { answers, meta };
}
let QUIZ_ID = null;
async function loadQuiz(qid) {
  const d = await api(`/api/quiz?quiz_id=${encodeURIComponent(qid)}`);
  QUIZ_ID = d.quiz_id;
  QUESTIONS = d.questions;
  $("#quizTitle").textContent = d.title || "Quiz";
  const box = $("#quizQuestions");
  // a fresh quiz: drop the previous pager, answers, timings, photo and recording
  if (box.previousElementSibling?.classList.contains("pager-head")) box.previousElementSibling.remove();
  if (box.nextElementSibling?.classList.contains("pager-nav")) box.nextElementSibling.remove();
  Object.keys(TIMES).filter((k) => k.startsWith("a1:")).forEach((k) => { delete TIMES[k]; });
  ["#note", "#image", "#audio"].forEach((sel) => { $(sel).value = ""; });
  photoFile = null; recordedFile = null; $("#imgCheck").textContent = ""; $("#recState").textContent = "";
  $("#submitOut").innerHTML = "";
  box.innerHTML = answerInputs("a1", QUESTIONS);
  wireQuestions(box);
  pager(box, { final: $("#workStep") });
}

// ------------------------------------------------------------------ start: name + student ID -> the class's quiz cards -> one quiz
const UID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,19}$/;
let LEARNER = null;
function showStep(id) { ["#startStep", "#pickStep", "#quizStep"].forEach((x) => { $(x).hidden = x !== id; }); }
$("#startBtn").addEventListener("click", (ev) => {
  const name = $("#alias").value.trim(), uid = $("#uid").value.trim();
  let bad = null;
  if (!/[\p{L}\p{N}]/u.test(name)) { fieldError($("#alias"), "Enter your name so your teacher knows whose answers these are."); bad = bad || $("#alias"); }
  else clearFieldError($("#alias"));
  if (!UID_RE.test(uid)) { fieldError($("#uid"), "Enter your student ID: letters and numbers, up to 20, for example S1001."); bad = bad || $("#uid"); }
  else clearFieldError($("#uid"));
  if (bad) { bad.focus(); return; }
  busy(ev.target, async () => {
    try { LEARNER = await api("/api/learner/start", { json: { learner_alias: name, student_uid: uid } }); }
    catch (e) {
      const target = /your name/i.test(e.message) ? $("#alias") : $("#uid");
      fieldError(target, e.message); target.focus(); return;
    }
    $("#whoName").textContent = LEARNER.name;
    $("#whoUid").textContent = `Student ID ${LEARNER.student_uid}`;
    renderQuizCards();
    showStep("#pickStep");
    showOwnResults();
  });
});
function renderQuizCards() {
  const many = LEARNER.classes.length > 1;
  $("#quizCards").innerHTML = LEARNER.classes.map((c) => `${many ? `<h3>${esc(c.name)}</h3>` : `<p class="caption">Class: ${esc(c.name)}</p>`}${c.quizzes.length
    ? `<div class="tiles">${c.quizzes.map((q) => `<button type="button" class="tile" data-quiz="${esc(q.id)}" data-class-name="${esc(c.name)}">
        <span class="tile-title">${esc(q.title)}</span><span class="caption">${esc(q.topic || "")}</span>
        <span class="tile-foot"><span class="caption num">${q.questions} questions</span><span class="tile-go">Start ${icon("next")}</span></span></button>`).join("")}</div>`
    : emptyState("No quiz yet", "Ask your teacher to add a quiz to your class, then press Change and try again.")}`).join("");
  $$("[data-quiz]", $("#quizCards")).forEach((b) => b.addEventListener("click", () => busy(b, async () => {
    try { await loadQuiz(b.dataset.quiz); }
    catch (e) { b.insertAdjacentHTML("afterend", errBox(`${e.message}. Press Change and try again.`)); return; }
    $("#quizWho").textContent = `${LEARNER.name} · ${b.dataset.className}`;
    showStep("#quizStep");
    $("#quizQuestions")._pager?.show(0);
  })));
}
$("#changeWho").addEventListener("click", () => { showStep("#startStep"); $("#alias").focus(); });
$("#backToQuizzes").addEventListener("click", () => { showStep("#pickStep"); $("[data-quiz]", $("#quizCards"))?.focus(); });
["#alias", "#uid"].forEach((sel) => $(sel).addEventListener("keydown", (ev) => { if (ev.key === "Enter") { ev.preventDefault(); $("#startBtn").click(); } }));

// ------------------------------------------------------------------ photo (#26) + recording (#30)
let photoFile = null, recordedFile = null;
$("#image").addEventListener("change", async () => {
  const f = $("#image").files[0];
  photoFile = null;
  if (!f) { $("#imgCheck").textContent = ""; return; }
  $("#imgCheck").textContent = "Checking photo…";
  try {
    const r = await SRMedia.preparePhoto(f);
    photoFile = r.file;
    $("#imgCheck").innerHTML = (r.blurry ? `<div class="notice">This photo looks blurry (sharpness ${r.sharpness}). Please retake it in good light, or submit anyway.</div>` : `<span class="ok inline-icon">${icon("check")} Photo looks sharp</span>`) +
      ` <span class="muted">${r.cropped ? "Auto-cropped to the writing. " : ""}${r.originalKB} KB → ${r.finalKB} KB</span>`;
  } catch { $("#imgCheck").textContent = "Could not check this photo; it will be sent as it is."; }
});
const mainRec = SRMedia.recorder((r) => {
  recordedFile = r.file;
  $("#recBtn").innerHTML = micLabel("Re-record");
  $("#recState").textContent = r.silent ? "No speech heard - please try again." :
    `Recorded ${r.seconds ?? "?"} s${r.trimmedSeconds ? ` (trimmed ${r.trimmedSeconds} s of silence)` : ""}`;
});
$("#recBtn").addEventListener("click", async () => {
  try {
    const was = mainRec.recording;
    await mainRec.toggle();
    if (!was) { $("#recBtn").innerHTML = STOP_LABEL; $("#recState").textContent = "Recording…"; }
  } catch { $("#recState").textContent = "Microphone unavailable - upload a file instead."; }
});

$("#submitBtn").addEventListener("click", (ev) => busy(ev.target, async () => {
  $("#submitOut").innerHTML = "";
  if (!validateAnswers("a1", QUESTIONS)) return;
  const { answers, meta } = collect("a1", QUESTIONS);
  const fd = new FormData();
  fd.append("answers", JSON.stringify(answers));
  fd.append("meta", JSON.stringify(meta));
  fd.append("note", $("#note").value);
  fd.append("learner_alias", $("#alias").value.trim());
  fd.append("student_uid", $("#uid").value.trim());
  fd.append("quiz_id", QUIZ_ID || "");
  const img = photoFile || $("#image").files[0];
  if (img) fd.append("image", img);
  const aud = $("#audio").files[0] || recordedFile;
  if (aud) fd.append("audio", aud);
  const done = progressNotes($("#submitOut"), ["Sending your answers…", "Checking your answers against the key…",
    ...(img ? ["Reading your handwritten working…"] : []), ...(aud ? ["Listening to your reflection…"] : []),
    "Finding what to practise next…", "Almost done - thank you for waiting."]);
  try {
    const d = await api("/api/assessments", { body: fd });
    done();
    store.set("sr_last", JSON.stringify({ id: d.id, uid: LEARNER.student_uid }));
    $("#lookupId").value = d.id;
    $("#submitOut").innerHTML = `<div class="success">Score: <b>${d.score}/${d.out_of}</b>. ${esc(d.message)}<br>
      Your assessment ID: <code>${esc(d.id)}</code> (saved in this browser).</div>` + notices(d.notices);
    showResults(d.id);
  } catch (e) { done(); routeUploadError(e, $("#submitOut")); }
}));

// ------------------------------------------------------------------ learner results
$("#lookupBtn").addEventListener("click", () => showResults($("#lookupId").value.trim()));
let CURRENT = null;
function explanationHtml(e, idx) {
  const steps = e.worked_steps || [];
  return `<div class="item" data-exp="${esc(e.skill_id)}">
    <b>${esc(e.skill_name)}</b>
    <p>${esc(e.text)}</p>
    ${(e.simplified || []).map((s, i) => `<p class="simpler"><span class="chip">Simpler ${i + 1}</span> ${esc(s)}</p>`).join("")}
    <div class="vis-wrap" id="vis_${idx}"></div>
    ${steps.length ? `<div class="steps"><b>Worked example</b><ol>${steps.map((s, i) => s.hidden
      ? `<li><button class="secondary small" data-reveal="${idx}_${i}">Try this step yourself, then tap to check</button><span class="hidden-step" id="step_${idx}_${i}" hidden>${esc(s.text)}</span></li>`
      : `<li>${esc(s.text)}</li>`).join("")}</ol></div>` : ""}
    <details class="more-help"><summary>More help with this</summary><div class="row">
      ${(e.simplified || []).length < 2 && CURRENT?.lang === "en" ? `<button class="secondary small" data-simplify="${esc(e.skill_id)}">Explain it more simply</button>` : ""}
      <button class="secondary small" data-teach="${esc(e.skill_id)}">${micLabel("Explain it back")}</button>
      <span class="muted" id="teach_${esc(e.skill_id)}"></span>
    </div></details></div>`;
}
function audioBlock(src, script) {
  if (!src) return script ? `<p class="transcript">${esc(script)}</p>` : "";
  return `<div class="audio"><audio controls src="/api/audio/${esc(src)}"></audio>
    <div class="row"><span class="muted">Speed</span>${[0.75, 1, 1.25].map((s) => `<button class="secondary small" data-speed="${s}">${s}×</button>`).join("")}</div>
    <details open><summary>Transcript</summary><p class="transcript">${esc(script)}</p></details></div>`;
}
function masteryHtml(m) {
  const entries = Object.entries(m || {});
  if (!entries.length) return "";
  return `<h3>My mastery</h3><div class="scroll"><table><tr><th>Skill</th><th>Correct in a row</th><th>Status</th></tr>${entries.map(([sid, v]) =>
    `<tr><td>${esc(sid)}</td><td><progress max="3" value="${Math.min(3, v.current_streak)}"></progress> ${Math.min(3, v.current_streak)}/3</td>
     <td>${v.mastered ? '<span class="chip ok">mastered</span>' : v.out_of_items ? '<span class="chip warn">no new questions left: your teacher will add more</span>' : v.stuck ? '<span class="chip warn">your teacher will help</span>' : `<span class="chip">practising · ${v.fresh_items ?? 0} new question${v.fresh_items === 1 ? "" : "s"} left</span>`}</td></tr>`).join("")}</table></div>
    <p class="caption">Each question counts once. If an answer was shown to you, that question no longer counts towards mastery.</p>`;
}
const ID_RE = /^[a-f0-9]{32}$/;
async function showResults(id) {
  id = (id || "").trim().toLowerCase();
  if (!ID_RE.test(id)) {
    fieldError($("#lookupId"), id ? "That isn't a valid ID. Paste the full 32-character code (numbers and letters a–f) from your confirmation."
                                  : "Paste your assessment ID first.");
    return;
  }
  clearFieldError($("#lookupId"));
  const box = $("#results");
  try {
    const d = await api(`/api/learner/assessments/${encodeURIComponent(id)}`);
    const lang = CURRENT && CURRENT.id === id ? CURRENT.lang : "en";
    CURRENT = { id, lang, data: d, tab: CURRENT && CURRENT.id === id ? CURRENT.tab : null };
    const fb = lang !== "en" && d.translations?.[lang] ? d.translations[lang] : d.feedback;
    const audio = lang !== "en" && d.translations?.[lang] ? d.translations[lang].audio : d.audio;
    let h = stepper(d.status, ["Submitted", "Teacher review", "Practice ready", "Second attempt"],
                    (st) => ({ awaiting_review: 1, practice_review: 1, released: 2, reassessed: 3 }[st] ?? 0));
    h += `<p>First attempt score <b>${d.score}/${d.out_of}</b></p>`;
    if (d.status === "awaiting_review" || d.status === "practice_review") {
      h += `<div class="notice">Your teacher is reviewing your work. Check back soon.</div>`;
    }
    // Released results come in three steps (tabs) instead of one long page: gaps, practice, second attempt.
    let second = "";
    if (d.status === "released") {
      second += `<h3>Second attempt <span class="muted">(${esc(d.reassessment_quiz || "")}, mixed order)</span></h3>
        <div class="questions" id="a2box">${answerInputs("a2", d.questions)}</div>
        <button id="reassessBtn">Submit second attempt</button><div id="reOut"></div>`;
    }
    if (d.plan) second += renderPlan(d.plan, d.plan_audio);
    if (d.recheck) {
      second += `<h3>One-week re-check</h3>` + (d.recheck.open
        ? `<div class="questions" id="rcbox">${answerInputs("rc", d.recheck.questions)}</div><button id="recheckBtn">Submit re-check</button><div id="rcOut"></div>`
        : `<p class="muted">Opens on ${new Date(d.recheck.due * 1000).toLocaleDateString()} for ${esc(d.recheck.skills.join(", "))}.</p>`);
    }
    if (d.recheck_result) second += `<h3>Re-check result</h3>` + Object.entries(d.recheck_result).map(([sk, r]) =>
      `<span class="chip ${r === "retained" ? "ok" : r === "relapsed" ? "bad" : "warn"}">${esc(sk)}: ${esc(r)}</span>`).join(" ");
    if (d.learning_gaps) {
      let gaps = `<p class="label-ai">${esc(d.ai_label)}</p>`;
      gaps += `<div class="row"><span class="muted">Language:</span>
        <button class="secondary small ${lang === "en" ? "on" : ""}" data-lang="en">English</button>
        <button class="secondary small ${lang === "hi" ? "on" : ""}" data-lang="hi">हिंदी</button></div>`;
      gaps += `<h3>Your learning gaps</h3>` + (d.learning_gaps.length ? d.learning_gaps.map((g) =>
        `<div class="item"><b>${esc(g.skill)}</b><br>${esc(g.gap)}<br><span class="muted">Seen in: ${g.evidence.map((e) => `“${esc(e)}”`).join(", ")}</span></div>`).join("")
        : `<div class="success">No learning gaps found in this attempt.</div>`);
      if (fb?.explanations?.length) gaps += `<h3>Explanations</h3>` + fb.explanations.map(explanationHtml).join("");
      if (fb) gaps += `<h3>Listen</h3>` + audioBlock(audio, fb.audio_script);
      gaps += `<details><summary>Hindi fraction words</summary><table>${(d.glossary || []).map(([w, v]) => `<tr><td>${esc(w)}</td><td>${esc(v)}</td></tr>`).join("")}</table></details>`;
      let practice = d.practice?.length ? `<p class="muted">One question at a time. Estimate first, then type or say your answer and check it.</p>
        <div id="practiceList">${d.practice.map((p, i) => `<div class="item practice-item" data-pid="${esc(p.id)}" data-skill="${esc(p.skill_id)}">
          <span class="chip">${esc(KIND_LABEL[p.kind] || "Practice")}</span>
          <p><b>${i + 1}.</b> ${esc(p.text)}</p>
          <div class="row"><span class="muted">First, estimate: the answer is</span>
            <select data-est="${esc(p.id)}" aria-label="Estimate for question ${i + 1}"><option value="">choose…</option>${Object.entries(BAND_LABEL).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select></div>
          <div class="row"><input data-ans="${esc(p.id)}" id="ans_${esc(p.id)}" maxlength="20" placeholder="e.g. 3/4" aria-label="Your answer to question ${i + 1}">
            <button class="secondary small" data-voice="${esc(p.id)}">${micLabel("Say it")}</button>
            ${p.hints?.length ? `<button class="secondary small" data-hint="${esc(p.id)}">Hint 1 of ${p.hints.length}</button>` : ""}
            <span id="pr_${esc(p.id)}"></span></div>
          <ol class="hints" id="hints_${esc(p.id)}"></ol></div>`).join("")}</div><div id="practiceOut"></div>`
        : emptyState("No practice yet", "Your teacher is preparing practice questions. Check back soon.");
      practice += `<div id="masteryBox">${masteryHtml(d.mastery)}</div>`;
      const steps = [["gaps", "1. Your gaps"], ["practice", "2. Practice"], ["second", d.status === "reassessed" ? "3. Your plan" : "3. Second attempt"]];
      const tab = CURRENT.tab || (d.status === "reassessed" ? "second" : "gaps");
      CURRENT.tab = tab;
      CURRENT.route = (d.route || []).map((x) => ({ ...x }));
      h += `<h3>Your route</h3><div id="routeBox">${routeHtml(CURRENT.route)}</div><div id="nextBox"></div>`;
      h += subtabs(steps, tab, "Your results") +
        `<div class="res-panel" data-panel="gaps"${tab === "gaps" ? "" : " hidden"}>${gaps}</div>` +
        `<div class="res-panel" data-panel="practice"${tab === "practice" ? "" : " hidden"}>${practice}</div>` +
        `<div class="res-panel" data-panel="second"${tab === "second" ? "" : " hidden"}>${second}</div>`;
    } else h += second;
    box.innerHTML = h;
    wireResults(id, d, fb);
  } catch (e) {
    if (/not found/i.test(e.message)) fieldError($("#lookupId"), "No assessment has this ID. Check for missing characters, or submit the quiz first.");
    else box.innerHTML = errBox(e);
  }
}
function wireResults(id, d, fb) {
  const box = $("#results");
  (fb?.explanations || []).forEach((e, i) => {
    const svg = SRMedia.drawVisual(e.visual);
    if (svg) $(`#vis_${i}`).appendChild(svg);
  });
  $$("[data-reveal]", box).forEach((b) => b.addEventListener("click", () => { $(`#step_${b.dataset.reveal}`).hidden = false; b.remove(); }));
  $$("[data-speed]", box).forEach((b) => b.addEventListener("click", () => { const a = b.closest(".audio").querySelector("audio"); a.playbackRate = +b.dataset.speed; }));
  $$("[data-lang]", box).forEach((b) => b.addEventListener("click", () => busy(b, async () => {
    const lang = b.dataset.lang;
    if (lang !== "en" && !d.translations?.[lang]) {
      try { await api(`/api/learner/assessments/${id}/feedback/${lang}`, { method: "POST" }); }
      catch (e) {                                  // error right under the language buttons, with what to do
        b.closest(".row").nextElementSibling?.classList.contains("action-error") && b.closest(".row").nextElementSibling.remove();
        b.closest(".row").insertAdjacentHTML("afterend", `<div class="error action-error" role="alert"><span>${esc(e.message)}. Try again in a minute, or keep reading in English.</span></div>`);
        return;
      }
    }
    CURRENT.lang = lang; showResults(id);
  })));
  $$("[data-simplify]", box).forEach((b) => b.addEventListener("click", () => busy(b, async () => {
    try { await api(`/api/learner/assessments/${id}/simplify`, { json: { skill_id: b.dataset.simplify } }); showResults(id); }
    catch (e) { b.insertAdjacentHTML("afterend", errBox(e)); }
  })));
  $$("[data-teach]", box).forEach((b) => {
    const sid = b.dataset.teach;
    const rec = SRMedia.recorder(async (r) => {
      $(`#teach_${CSS.escape(sid)}`).textContent = "Listening…";
      const fd = new FormData(); fd.append("skill_id", sid); fd.append("audio", r.file);
      try {
        const res = await api(`/api/learner/assessments/${id}/teachback`, { body: fd });
        $(`#teach_${CSS.escape(sid)}`).innerHTML = `${res.ok ? mark(true) + " " : ""}${esc(res.feedback)} <span class="muted">(heard: “${esc(res.transcript)}”)</span>`;
      } catch (e) { $(`#teach_${CSS.escape(sid)}`).textContent = e.message; }
      b.innerHTML = micLabel("Explain it back");
    });
    b.addEventListener("click", async () => {
      try { const was = rec.recording; await rec.toggle(); b.innerHTML = was ? micLabel("Explain it back") : STOP_LABEL; }
      catch { $(`#teach_${CSS.escape(sid)}`).textContent = "Microphone unavailable."; }
    });
  });
  $$("[data-hint]", box).forEach((b) => {
    const p = d.practice.find((x) => x.id === b.dataset.hint);
    let shown = 0;
    b.addEventListener("click", () => {
      if (shown >= p.hints.length) return;
      $(`#hints_${CSS.escape(p.id)}`).insertAdjacentHTML("beforeend", `<li>${esc(p.hints[shown])}</li>`);
      shown++;
      b.textContent = shown < p.hints.length ? `Hint ${shown + 1} of ${p.hints.length}` : "No more hints";
      if (shown >= p.hints.length) b.disabled = true;
    });
  });
  $$("[data-voice]", box).forEach((b) => {
    const pid = b.dataset.voice;
    const rec = SRMedia.recorder(async (r) => {
      const fd = new FormData(); fd.append("audio", r.file);
      try {
        const res = await api(`/api/learner/assessments/${id}/practice/${pid}/voice`, { body: fd });
        const x = res.results[0];
        $(`#pr_${CSS.escape(pid)}`).innerHTML = x ? (x.correct === null ? `<span class="muted">${esc(x.message)} (heard “${esc(res.transcript)}”)</span>` : x.correct ? `${mark(true)}<span>Heard ${esc(x.heard)}</span>${x.note ? ` <span class="caption">${esc(x.note)}</span>` : ""}` : `${mark(false)}<span>Heard ${esc(x.heard)}</span>`)
          : `<span class="muted">${esc(res.message || "Could not understand - type it instead.")}</span>`;
        refreshMastery(id);
      } catch (e) { $(`#pr_${CSS.escape(pid)}`).textContent = e.message; }
      b.innerHTML = micLabel("Say it");
    });
    b.addEventListener("click", async () => {
      try { const was = rec.recording; await rec.toggle(); b.innerHTML = was ? micLabel("Say it") : STOP_LABEL; } catch { b.textContent = "No microphone"; }
    });
  });
  // the three result steps
  $$("[data-subtab]", box).forEach((t) => t.addEventListener("click", () => openStep(t.dataset.subtab)));
  wireSubtabs(box, () => {});
  const list = $("#practiceList");
  if (list) practicePager(list, id);
  renderNext(d);
  if ($("#a2box")) { wireQuestions($("#a2box")); pager($("#a2box"), { submit: $("#reassessBtn") }); }
  $("#reassessBtn")?.addEventListener("click", (ev) => busy(ev.target, async () => {
    if (!validateAnswers("a2", d.questions)) return;
    const { answers, meta } = collect("a2", d.questions);
    const fd = new FormData(); fd.append("answers", JSON.stringify(answers)); fd.append("meta", JSON.stringify(meta));
    const done = progressNotes($("#reOut"), ["Sending your second attempt…", "Checking your answers against the key…",
      "Comparing with your first attempt…", "Updating your learning plan…", "Almost done - thank you for waiting."]);
    try { const r = await api(`/api/learner/assessments/${id}/reassess`, { body: fd }); done(); $("#reOut").innerHTML = notices(r.notices); showResults(id); }
    catch (e) { done(); $("#reOut").innerHTML = errBox(e); }
  }));
  if ($("#rcbox")) { wireQuestions($("#rcbox")); pager($("#rcbox"), { submit: $("#recheckBtn") }); }
  $("#recheckBtn")?.addEventListener("click", (ev) => busy(ev.target, async () => {
    const { answers } = collect("rc", d.recheck.questions);
    try { await api(`/api/learner/assessments/${id}/recheck`, { json: { responses: answers } }); showResults(id); }
    catch (e) { $("#rcOut").innerHTML = errBox(e); }
  }));
}
// Practice one question per page: Back, Check (this question only), Next.
function practicePager(list, id) {
  const items = $$(".practice-item", list);
  let at = 0;
  list.insertAdjacentHTML("beforebegin", `<div class="pager-head"><span class="pager-count num" aria-live="polite"></span>
    <progress class="pager-bar" max="${items.length}" value="1"></progress></div>`);
  list.insertAdjacentHTML("afterend", `<div class="row pager-nav"><button type="button" class="secondary pager-back">Back</button>
    <button type="button" id="checkPractice">Check this answer</button><button type="button" class="secondary pager-next">Next</button></div>`);
  const head = list.previousElementSibling, nav = list.nextElementSibling;
  function show(i) {
    at = Math.max(0, Math.min(items.length - 1, i));
    items.forEach((it, k) => { it.hidden = k !== at; });
    $(".pager-count", head).textContent = `Question ${at + 1} of ${items.length}`;
    $(".pager-bar", head).value = at + 1;
    $(".pager-back", nav).disabled = at === 0;
    $(".pager-next", nav).disabled = at === items.length - 1;
    $("#practiceOut").innerHTML = "";
  }
  $(".pager-back", nav).addEventListener("click", () => show(at - 1));
  $(".pager-next", nav).addEventListener("click", () => show(at + 1));
  $("#checkPractice").addEventListener("click", (ev) => busy(ev.target, async () => {
    const item = items[at], i = $("[data-ans]", item), v = i.value.trim(), why = answerProblem(v);
    if (!v) { fieldError(i, "Type an answer to this question, then check it."); i.focus(); return; }
    if (why) { fieldError(i, why); i.focus(); return; }
    clearFieldError(i);
    const est = $(`[data-est="${CSS.escape(i.dataset.ans)}"]`, item).value;
    let r;
    try { r = await api(`/api/learner/assessments/${id}/practice`, { json: { responses: { [i.dataset.ans]: { answer: v, estimate: est || null } } } }); }
    catch (e) { $("#practiceOut").innerHTML = errBox(`${e.message}. Your answer is still here, so try again in a moment.`); return; }
    r.results.forEach((x) => {
      const good = x.estimate_ok === undefined ? "" : x.estimate_ok ? ' <span class="chip ok">good estimate</span>' : ' <span class="chip warn">check your estimate</span>';
      $(`#pr_${CSS.escape(x.id)}`).innerHTML = (x.correct ? `${mark(true)}<span>Correct</span>` : `${mark(false)}<span>Answer: ${esc(x.answer)}</span>`) + good +
        (x.note ? ` <span class="caption">${esc(x.note)}</span>` : "");
    });
    $("#masteryBox").innerHTML = masteryHtml(r.mastery);
    updateRoute(r.mastery);
  }));
  $$("[data-ans]", list).forEach((inp) => inp.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter") { ev.preventDefault(); $("#checkPractice").click(); }
  }));
  list._pager = {
    showSkill(sid) {                                     // the Next button jumps to an unanswered question of that skill
      const open = items.findIndex((it) => it.dataset.skill === sid && !$("[data-ans]", it).value);
      const any = items.findIndex((it) => it.dataset.skill === sid);
      show(open >= 0 ? open : any >= 0 ? any : at);
      $("[data-ans]", items[at])?.focus({ preventScroll: true });
    },
  };
  const firstOpen = items.findIndex((it) => !$("[data-ans]", it).value);
  show(firstOpen < 0 ? 0 : firstOpen);
}

// ---------- Signature: the student's route. Every skill is a stop, gaps are detours, and one button shows the next step.
// Hick's law: one obvious main action; it hides when its step is already open, so two main buttons never compete.
const ROUTE_NOTE = { secure: "Secure", fixed: "Fixed", detour: "Detour: practise this", checked: "Look at this with your teacher",
  waiting: "Your teacher is adding questions" };
const ROUTE_ICON = { secure: "check", fixed: "check", detour: "alert", waiting: "alert" };
function routeHtml(stops) {
  if (!stops?.length) return "";
  return `<ol class="route-map paper" aria-label="Your route through the skills">${stops.map((x) => {
    const left = x.state === "detour" && x.fresh_items != null ? ` · ${plural(x.fresh_items, "question")} left` : "";
    return `<li class="stop ${x.state}" data-stop="${esc(x.skill_id)}"><span class="stop-dot" aria-hidden="true">${ROUTE_ICON[x.state] ? icon(ROUTE_ICON[x.state]) : ""}</span>
      <span class="stop-text"><span class="stop-name">${esc(x.name)}</span><span class="stop-note">${esc(ROUTE_NOTE[x.state] || "")}${left}</span></span></li>`;
  }).join("")}</ol>`;
}
function nextStep(d) {
  const detour = (CURRENT.route || []).find((x) => x.state === "detour" && x.fresh_items !== 0);
  if (detour && d.practice?.length) return { tab: "practice", skill: detour.skill_id, label: `Next: practise ${detour.name}` };
  if (d.status === "released") return { tab: "second", label: "Next: take your second attempt" };
  if (d.recheck?.open) return { tab: "second", label: "Next: do your one-week re-check" };
  return null;
}
function renderNext(d) {
  const box = $("#nextBox");
  if (!box || !d) return;
  const n = nextStep(d);
  if (!n) {
    const waiting = (CURRENT.route || []).some((x) => x.state === "waiting");
    box.innerHTML = `<div class="success"><span>${waiting ? "Your teacher is adding new questions for you. Check back soon."
      : "You are on track. Nothing more to do right now."}</span></div>`;
    return;
  }
  box.innerHTML = n.tab === CURRENT.tab ? ""
    : `<button type="button" class="next-cta" data-next="${n.tab}">${esc(n.label)} ${icon("next")}</button>`;
  $("[data-next]", box)?.addEventListener("click", () => openStep(n.tab, n.skill));
}
function openStep(tab, skill) {
  const box = $("#results");
  CURRENT.tab = tab;
  $$("[data-subtab]", box).forEach((x) => x.setAttribute("aria-selected", String(x.dataset.subtab === tab)));
  $$(".res-panel", box).forEach((pnl) => { pnl.hidden = pnl.dataset.panel !== tab; });
  if (skill) $("#practiceList")?._pager?.showSkill(skill);
  renderNext(CURRENT.data);
  if (skill) $(".subtabs", box)?.scrollIntoView({ block: "start", behavior: "smooth" });
}
function updateRoute(mastery) {
  if (!CURRENT.route) return;
  const before = Object.fromEntries(CURRENT.route.map((x) => [x.skill_id, x.state]));
  CURRENT.route.forEach((x) => {
    const m = mastery?.[x.skill_id];
    if (!m || !["detour", "waiting", "fixed"].includes(x.state)) return;
    x.state = m.mastered ? "fixed" : m.out_of_items ? "waiting" : "detour";
    x.fresh_items = m.fresh_items;
  });
  $("#routeBox").innerHTML = routeHtml(CURRENT.route);
  CURRENT.route.forEach((x) => {                         // follow-through: a detour that just became fixed pops in
    if (before[x.skill_id] !== "fixed" && x.state === "fixed") $(`[data-stop="${CSS.escape(x.skill_id)}"]`)?.classList.add("just-fixed");
  });
  renderNext(CURRENT.data);
}
async function refreshMastery(id) {
  try { const d = await api(`/api/learner/assessments/${id}`); $("#masteryBox").innerHTML = masteryHtml(d.mastery); } catch {}
}
const arrow = (t) => esc(String(t || "").replace("->", "→"));
function renderPlan(plan, audio, { title = true } = {}) {
  return `${title ? `<h3>Updated learning plan <span class="muted">score ${arrow(plan.score_change)}</span></h3>` : ""}
    <div class="scroll"><table><tr><th>Skill</th><th>Status</th><th>Misconception (before → now)</th></tr>${plan.skills.map((s) =>
      `<tr><td>${esc(s.skill_id)} ${esc(s.skill_name)}</td><td><span class="tone-${PLAN_TONE[s.status] || ""}">${esc(PLAN_STATUS[s.status] || s.status)}</span>${s.stuck ? ' <span class="flag tone-warn">Teacher alerted</span>' : ""}</td>
      <td>${esc(s.misconception_before || "—")} → ${esc(s.misconception_now || "—")}</td></tr>`).join("")}</table></div>
    <h3>Next steps</h3><ul>${plan.next_steps.map((n) => `<li>${esc(n)}</li>`).join("") || "<li>All assessed skills secure.</li>"}</ul>
    ${audio ? `<audio controls src="/api/audio/${esc(audio)}"></audio>` : ""}`;
}

// ------------------------------------------------------------------ teacher: sign-in
$("#pinBtn").addEventListener("click", async () => {
  PIN = $("#pin").value;
  try {
    CONFIG = await api("/api/instructor/config");
    clearFieldError($("#pin"));
    $("#pin").value = "";
    $("#pinState").textContent = "";
    $("#signinCard").hidden = true;
    $("#instrBody").hidden = false;
    renderConfig();
    goClasses();
  } catch (e) {
    PIN = "";
    $("#pinState").textContent = "";
    fieldError($("#pin"), /too many|locked/i.test(e.message) ? `${e.message}.`
      : /not configured/i.test(e.message) ? "No PIN is set on the server. Run: python -m app.secrets_tool new-pin"
      : "Wrong PIN. Check Caps Lock and try again.");
  }
});
$("#pin").addEventListener("keydown", (ev) => { if (ev.key === "Enter") { ev.preventDefault(); $("#pinBtn").click(); } });
// reload, so no student's name or mark stays in the page (hidden content is still readable in developer tools)
$("#signOut").addEventListener("click", () => { PIN = ""; location.reload(); });

// ------------------------------------------------------------------ teacher: pages
// One page at a time: Classes -> a class (quizzes, students) -> a student (tabs). Review, Insights and Settings are their own pages.
const T = { classId: null, classTab: "quizzes", quizFilter: null, cls: null, rows: [], student: null, insTab: "heat" };
let CLASSES = [];
let TREE = null;                                     // skill tree of the quiz the open attempt belongs to
const PAGES = ["classes", "review", "class", "student", "insights", "settings"];
function showPage(page, nav = page) {
  PAGES.forEach((p) => { $(`#page-${p}`).hidden = p !== page; });
  $$(".t-nav[data-page]").forEach((b) => { if (b.dataset.page === nav) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current"); });
  window.scrollTo({ top: 0 });
}
const go = (page, arg) => ({ classes: goClasses, review: goReview, insights: goInsights, settings: goSettings })[page](arg);
$$(".t-nav[data-page]").forEach((b) => b.addEventListener("click", () => go(b.dataset.page)));

const backBtn = (label, attr) => `<button type="button" class="secondary small back" ${attr}>${icon("back")}<span>${esc(label)}</span></button>`;
const pageHead = (title, caption = "", action = "") =>
  `<div class="page-head"><div><h2>${title}</h2>${caption ? `<p class="caption">${caption}</p>` : ""}</div>${action}</div>`;
const fig = (label, value, tone = "") => `<span class="fig"><span class="fig-label">${esc(label)}</span><span class="fig-value num${tone ? ` ${tone}` : ""}">${value}</span></span>`;
const avg10 = (v) => (v == null ? "—" : `${v}/10`);
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const subtabs = (items, current, label) => `<div class="subtabs" role="tablist" aria-label="${esc(label)}">${items.map(([id, text, count]) =>
  `<button type="button" role="tab" class="subtab" data-subtab="${id}" aria-selected="${id === current}">${esc(text)}${count ? ` <span class="badge num">${count}</span>` : ""}</button>`).join("")}</div>`;
const WAITING = ["awaiting_review", "practice_review"];
const statusChip = (st) => `<span class="chip${WAITING.includes(st) ? " warn" : ""}">${esc(STATUS[st] || st)}</span>`;

async function refreshClasses() {
  CLASSES = await api("/api/instructor/classes");
  const n = CLASSES.reduce((t, c) => t + c.waiting + (c.needs_practice || 0), 0);
  $("#reviewCount").textContent = n || "";
  $("#reviewCount").hidden = !n;
  $("#reviewCount").setAttribute("aria-label", `${plural(n, "submission")} waiting`);
  fillClassSelects();
  return CLASSES;
}

// ---------- Classes: one card per class
async function goClasses() {
  const el = $("#page-classes");
  try { await refreshClasses(); } catch (e) { el.innerHTML = errBox(e); showPage("classes"); return; }
  el.innerHTML = pageHead("Your classes", "Pick a class to see its quizzes and students.", `<button type="button" class="secondary" data-go="settings">New class</button>`) +
    (CLASSES.length ? `<div class="tiles">${CLASSES.map((c) => `<button type="button" class="tile" data-class="${esc(c.id)}">
      <span class="tile-top"><span class="tile-title">${esc(c.name)}</span>${c.waiting + (c.needs_practice || 0) ? `<span class="badge">${c.waiting + (c.needs_practice || 0)} to review</span>` : ""}</span>
      <span class="caption">${c.open ? "Open to any student ID" : `${plural(c.roster_size, "student")} on the class list`}</span>
      <span class="figs">${fig("Quizzes", c.quiz_count)}${fig("Submitted", c.submitted)}${fig("Average", avg10(c.average))}</span></button>`).join("")}</div>`
      : emptyState("No classes yet", "Create a class in Settings, then ask your students to open the Student page."));
  $$("[data-class]", el).forEach((b) => b.addEventListener("click", () => { T.quizFilter = null; goClass(b.dataset.class, "quizzes"); }));
  $$("[data-go]", el).forEach((b) => b.addEventListener("click", () => goSettings({ focus: "#newClassName" })));
  showPage("classes");
}

// ---------- One class: Quizzes tab, then Students tab
async function goClass(cid, tab = T.classTab) {
  T.classId = cid; T.classTab = tab;
  const el = $("#page-class");
  try {
    [T.cls, T.rows] = await Promise.all([api(`/api/instructor/classes/${encodeURIComponent(cid)}`),
      api(`/api/instructor/assessments?class_id=${encodeURIComponent(cid)}`)]);
  } catch (e) { el.innerHTML = backBtn("All classes", 'data-back="classes"') + errBox(e); wireBack(el); showPage("class", "classes"); return; }
  renderClass();
  showPage("class", "classes");
}
function renderClass() {
  const c = T.cls, el = $("#page-class");
  const rows = T.quizFilter ? T.rows.filter((r) => r.quiz_id === T.quizFilter) : T.rows;
  const students = groupStudents(rows);
  const seen = new Set(students.map((s) => s.uid));
  const idle = (c.roster || []).filter((uid) => !seen.has(uid));
  let h = backBtn("All classes", 'data-back="classes"');
  h += pageHead(esc(c.name), `${c.open ? "Open to any student ID" : `${plural(c.roster_size, "student")} on the class list`} · ${plural(c.quiz_count, "quiz", "quizzes")}`,
    `<button type="button" class="secondary" data-edit="${esc(c.id)}">Edit class</button>`);
  h += subtabs([["quizzes", "Quizzes"], ["students", "Students"]], T.classTab, "Class");
  if (T.classTab === "quizzes") {
    h += c.quizzes.length ? `<div class="tiles">${c.quizzes.map((q) => `<button type="button" class="tile" data-quiz="${esc(q.id)}">
      <span class="tile-top"><span class="tile-title">${esc(q.title)}</span></span>
      <span class="caption">${esc(q.topic || "")} · ${plural(q.questions, "question")}</span>
      <span class="figs">${fig("Submitted", q.submitted)}${fig("Average", avg10(q.average))}${fig("Waiting", q.waiting, q.waiting ? "tone-warn" : "")}</span></button>`).join("")}</div>
      <p class="caption">Open a quiz to see only the students who took it.</p>`
      : emptyState("No quizzes yet", "Add a quiz to this class in Settings. Students see it as soon as you add it.");
  } else {
    if (T.quizFilter) {
      const q = c.quizzes.find((x) => x.id === T.quizFilter);
      h += `<div class="filter-bar"><span>Showing students who took <b>${esc(q?.title || "this quiz")}</b></span><button type="button" class="secondary small" id="clearFilter">Show all quizzes</button></div>`;
    }
    h += students.length || idle.length
      ? `<div class="tiles">${students.map((s) => `<button type="button" class="tile" data-student="${esc(s.key)}">
        <span class="tile-top"><span class="tile-title">${esc(s.name)}</span>${statusChip(s.latest.status)}</span>
        <span class="caption">${s.uid ? `Student ID <span class="num">${esc(s.uid)}</span>` : "No student ID"}${s.items.length > 1 ? ` · ${s.items.length} attempts` : ""}</span>
        <span class="figs">${fig("First attempt", esc(s.latest.score))}${fig("Second", s.latest.score2 ? esc(s.latest.score2) : "—")}${s.attention ? fig("Attention", attention(s.attention)) : fig("Last active", fmtDate(s.last))}</span>
        ${studentAlerts(s) ? `<span class="tile-alerts">${studentAlerts(s)}</span>` : ""}</button>`).join("")}${
        idle.map((uid) => `<div class="tile idle"><span class="tile-title num">${esc(uid)}</span><span class="caption">Not started yet</span></div>`).join("")}</div>`
      : emptyState("No students yet", "Ask students to open the Student page, enter their name and student ID, and pick a quiz. They appear here, most urgent first.");
  }
  el.innerHTML = h;
  wireBack(el);
  wireSubtabs(el, (tab) => { T.classTab = tab; renderClass(); });
  $$("[data-quiz]", el).forEach((b) => b.addEventListener("click", () => { T.quizFilter = b.dataset.quiz; T.classTab = "students"; renderClass(); }));
  $("#clearFilter")?.addEventListener("click", () => { T.quizFilter = null; renderClass(); });
  $$("[data-student]", el).forEach((b) => b.addEventListener("click", () => openStudent(T.classId, b.dataset.student)));
  $$("[data-edit]", el).forEach((b) => b.addEventListener("click", () => goSettings({ cid: b.dataset.edit, focus: "#editClassName" })));
}
function wireSubtabs(el, onPick) {
  $$("[data-subtab]", el).forEach((b) => b.addEventListener("click", () => onPick(b.dataset.subtab)));
  // arrow keys move between tabs, as in any tab list
  $$("[role=tablist]", el).forEach((list) => list.addEventListener("keydown", (ev) => {
    if (!["ArrowLeft", "ArrowRight"].includes(ev.key)) return;
    const tabs = $$("[role=tab]", list), i = tabs.indexOf(document.activeElement);
    if (i < 0) return;
    tabs[(i + (ev.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length].focus();
  }));
}
function wireBack(el) {
  $$("[data-back]", el).forEach((b) => b.addEventListener("click", () => {
    const to = b.dataset.back;
    if (to === "classes") goClasses();
    else if (to === "review") goReview();
    else goClass(T.classId, "students");
  }));
}

// One card per student (by student ID). Older submissions without an ID are grouped by name.
function groupStudents(rows) {
  const by = new Map();
  rows.forEach((r) => {
    const key = r.student_uid || `name:${r.learner_alias}`;
    if (!by.has(key)) by.set(key, { key, uid: r.student_uid, name: r.learner_alias, items: [] });
    by.get(key).items.push(r);
  });
  by.forEach((s) => {
    s.items.sort((a, b) => b.created - a.created);
    const latest = s.items[0];
    Object.assign(s, { latest, name: latest.learner_alias, last: latest.created,
      attention: Math.max(...s.items.map((r) => (r.status === "awaiting_review" ? r.attention : 0))),
      flags: s.items.reduce((n, r) => n + r.flags, 0), stuck: [...new Set(s.items.flatMap((r) => r.stuck))],
      recheck: s.items.some((r) => r.recheck_due) });
  });
  return [...by.values()].sort((a, b) => (b.attention - a.attention) || (b.last - a.last));
}
function studentAlerts(s) {
  return `${s.flags ? `<span class="flag tone-bad">${icon("alert")}${plural(s.flags, "injection flag")}</span>` : ""}${s.stuck.length ? `<span class="flag tone-warn">Stuck on ${esc(s.stuck.join(", "))}</span>` : ""}${s.recheck ? '<span class="flag">Re-check due</span>' : ""}`;
}

// ---------- Review queue: everything waiting for the teacher, across classes
async function goReview() {
  const el = $("#page-review");
  let rows;
  try { [rows] = await Promise.all([api("/api/instructor/assessments"), refreshClasses()]); }
  catch (e) { el.innerHTML = errBox(e); showPage("review"); return; }
  // reviews first (most urgent first), then students stuck in practice who need new questions approved
  const stuck = (r) => !WAITING.includes(r.status) && (r.needs_practice || []).length > 0;
  const waiting = rows.filter((r) => WAITING.includes(r.status) || stuck(r))
    .sort((a, b) => (stuck(a) - stuck(b)) || (b.attention - a.attention) || (a.created - b.created));
  el.innerHTML = pageHead("Review queue", "Work waiting for you, most urgent first. Each review takes four short steps.") +
    (waiting.length ? `<div class="tiles">${waiting.map((r) => `<button type="button" class="tile" data-row="${esc(r.id)}">
      <span class="tile-top"><span class="tile-title">${esc(r.learner_alias)}</span>${stuck(r) ? '<span class="chip warn">Needs new practice</span>' : statusChip(r.status)}</span>
      <span class="caption">${esc(r.class_name)} · ${esc(r.quiz_title)}${r.student_uid ? ` · <span class="num">${esc(r.student_uid)}</span>` : ""}</span>
      <span class="figs">${fig("First attempt", esc(r.score))}${stuck(r) ? fig("Stuck on", esc(r.needs_practice.join(", "))) : fig("Attention", r.status === "awaiting_review" ? attention(r.attention) : "—")}${fig("Submitted", fmtDate(r.created))}</span></button>`).join("")}</div>`
      : emptyState("Nothing to review", "New submissions appear here. Ask students to take a quiz, then come back."));
  $$("[data-row]", el).forEach((b) => b.addEventListener("click", () => {
    const r = waiting.find((x) => x.id === b.dataset.row);
    openStudent(r.class_id, r.student_uid || `name:${r.learner_alias}`, { tab: "review", aid: r.id, from: "review", wiz: stuck(r) ? 2 : null });
  }));
  showPage("review");
}

// ---------- One student: own page with Back and tabs
async function openStudent(classId, key, { tab = "overview", aid = null, from = "class", wiz = null } = {}) {
  let rows;
  try { rows = await api(`/api/instructor/assessments?class_id=${encodeURIComponent(classId)}`); } catch (e) { $("#page-student").innerHTML = errBox(e); return; }
  const s = groupStudents(rows).find((x) => x.key === key);
  if (!s) { goClass(classId); return; }
  T.classId = classId;
  T.student = { classId, key, s, from, tab, aid: aid || s.items[0].id, wiz, all: [] };
  await reloadStudent();
  showPage("student", from === "review" ? "review" : "classes");
}
async function reloadStudent(wiz) {
  const S = T.student;
  S.all = await Promise.all(S.s.items.map((r) => api(`/api/instructor/assessments/${r.id}`)));
  if (wiz !== undefined) S.wiz = wiz;
  renderStudent();
  refreshClasses().catch(() => {});
}
function todoCount(a) {
  if (a.status === "awaiting_review") return a.attempt1.findings.filter((f) => f.status === "pending").length || 1;
  if (a.status === "practice_review") return (a.practice || []).filter((p) => p.status === "pending").length || 1;
  return 0;
}
function renderStudent() {
  const S = T.student, s = S.s, latest = S.all[0];
  const a = S.all.find((x) => x.id === S.aid) || latest;
  TREE = a.skill_tree || CONFIG?.skill_tree;
  const el = $("#page-student");
  let h = backBtn(S.from === "review" ? "Review queue" : latest.class_name || "Class", `data-back="${S.from === "review" ? "review" : "class"}"`);
  h += pageHead(esc(s.name), `${s.uid ? `Student ID <span class="num">${esc(s.uid)}</span> · ` : ""}${esc(latest.class_name || "")} · ${plural(S.all.length, "attempt")}`);
  h += subtabs([["overview", "Overview"], ["route", "Skill route"], ["review", "Review", todoCount(a)], ["history", "Practice and history"]], S.tab, "Student report");
  const panel = ({ overview: studentOverview, route: studentRoute, review: reviewWizard, history: studentHistory })[S.tab](a);
  // staging: fade in only when the view really changes (tab, review step, attempt), not after every approve click
  const view = `${S.tab}|${S.wiz}|${a.id}`, changed = view !== S.lastView;
  S.lastView = view;
  h += `<div class="tabpanel${changed ? " enter" : ""}" role="tabpanel">${panel}</div>`;
  el.innerHTML = h;
  wireBack(el);
  wireSubtabs(el, (tab) => { S.tab = tab; renderStudent(); });
  $$("[data-open]", el).forEach((b) => b.addEventListener("click", () => { S.aid = b.dataset.open; S.wiz = null; S.tab = "review"; renderStudent(); }));
  $("#attemptPick")?.addEventListener("change", (ev) => { S.aid = ev.target.value; S.wiz = null; renderStudent(); });
  if (S.tab === "review") wireReview(a);
}
const NEXT = {
  awaiting_review: "Check the answers, then confirm or reject each diagnosed misconception.",
  practice_review: "Approve or reject the generated practice, then release it to the student.",
  released: "Released. Waiting for the student to practise and take the second attempt.",
  reassessed: "Complete. Check the updated learning plan and any stuck or re-check alerts.",
};
function studentOverview() {
  const S = T.student, all = S.all, latest = all[0];
  const m1 = latest.attempt1, m2 = latest.attempt2;
  const mastery = Object.entries(latest.mastery || {});
  const diff = m2 ? m2.score - m1.score : 0;
  let h = `<div class="stats">${stat("Marks", m2 ? `${m1.score}/${m1.out_of} → ${m2.score}/${m2.out_of}` : `${m1.score}/${m1.out_of}`, "",
      { wide: true, sub: m2 ? `<span class="tone-${diff > 0 ? "ok" : diff < 0 ? "bad" : ""}">${signed(diff)} vs first attempt</span>` : "First attempt · second attempt not taken yet" })}${
    stat("Learning gaps", (latest.gaps || []).length, (latest.gaps || []).length ? "warn" : "ok")}${
    stat("Skills mastered", mastery.length ? `${mastery.filter(([, v]) => v.mastered).length} of ${mastery.length}` : "—")}</div>`;
  h += `<div class="next-step"><b>Next step</b><p>${esc(NEXT[latest.status] || "")}</p>${WAITING.includes(latest.status)
    ? `<button type="button" data-open="${esc(latest.id)}">${latest.status === "awaiting_review" ? "Start review" : "Continue review"}</button>` : ""}</div>`;
  const gaps = latest.gaps || [];
  h += `<h3>Learning gaps</h3>` + (gaps.length ? gaps.map((g) => `<div class="item"><b>${esc(skillName(g.skill_id))}</b> <span class="caption">${esc(g.skill_id)}</span>
      <p class="meta">${esc(g.misconception_desc || "Practise this skill")}${g.root_prerequisites?.length ? ` · prerequisite gap ${esc(g.root_prerequisites.join(", "))}` : ""}</p></div>`).join("")
    : latest.status === "awaiting_review" ? emptyState("Not reviewed yet", "Review the diagnosis first; confirmed gaps appear here.")
    : emptyState("No learning gaps", "Every answer in this attempt was correct or no misconception was confirmed."));
  h += `<h3>Attempts</h3><div class="scroll"><table><tr><th>Date</th><th>Quiz</th><th>First attempt</th><th>Second attempt</th><th>Status</th><th><span class="visually-hidden">Open</span></th></tr>${all.map((a) =>
    `<tr><td class="num">${fmtDate(a.created)}</td><td>${esc(a.quiz_title || "")}</td><td class="num">${a.attempt1.score}/${a.attempt1.out_of}</td><td class="num">${a.attempt2 ? `${a.attempt2.score}/${a.attempt2.out_of}` : '<span class="muted">—</span>'}</td>
     <td>${statusChip(a.status)}</td><td><button class="secondary small" data-open="${esc(a.id)}">Open review</button></td></tr>`).join("")}</table></div>`;
  return h;
}
function studentRoute() {
  const r = skillRoute(T.student.all[0]);
  return r ? `<p class="caption">First attempt to second, skill by skill. Highlighted rows still need work.</p>${r}`
    : emptyState("No skills to show yet", "The route appears once the student has answered at least one question.");
}
function studentHistory(a) {
  const mastery = Object.entries(T.student.all[0].mastery || {});
  let h = section("Practice progress", mastery.length ? `<div class="scroll"><table><tr><th>Skill</th><th>Correct in a row</th><th>Questions left</th><th>Status</th></tr>${mastery.map(([sid, v]) =>
      `<tr><td>${esc(skillName(sid))} <span class="caption">${esc(sid)}</span></td><td class="num">${Math.min(3, v.current_streak)}/3</td><td class="num">${v.fresh_items ?? "—"}</td>
       <td>${v.mastered ? '<span class="tone-ok">Mastered</span>' : v.stuck ? '<span class="tone-warn">Stuck: add new questions</span>' : "Practising"}</td></tr>`).join("")}</table></div>`
    : emptyState("No practice yet", "Practice appears here once you release it and the student starts answering."),
    true, mastery.length ? `${mastery.filter(([, v]) => v.mastered).length} mastered` : "not started");
  if (a.plan) h += section("Updated learning plan", renderPlan(a.plan, a.plan_audio, { title: false }), true, arrow(a.plan.score_change));
  if (a.feedback?.explanations) h += section("Released feedback", releasedFeedback(a), false, plural(a.feedback.explanations.length, "explanation"));
  const tb = Object.entries(a.teachback || {});
  if (tb.length) h += section("Teach-back recordings", tb.map(([sid, t]) => `<div class="item"><b>${esc(skillName(sid))}</b> ${t.ok ? '<span class="chip ok">key idea present</span>' : '<span class="chip warn">check</span>'}<br>“${esc(t.transcript)}”</div>`).join(""), false, plural(tb.length, "recording"));
  h += section("Audit log <span class=\"caption\">human review evidence</span>", `<div class="scroll"><table>${(a.audit || []).map((x) => `<tr><td class="num">${fmtTime(x.ts)}</td><td>${esc(x.actor)}</td><td>${esc(x.action)}</td><td>${esc(x.detail)}</td><td class="muted"><code>${esc((x.hash || "").slice(0, 8))}</code></td></tr>`).join("")}</table></div>`,
    false, `${(a.audit || []).length} entr${(a.audit || []).length === 1 ? "y" : "ies"} · ${a.audit_check?.valid ? "intact" : "TAMPERED"}`);
  return h;
}
const releasedFeedback = (a) => `${a.feedback.explanations.map((e) => `<div class="item"><b>${esc(e.skill_name)}</b>: ${esc(e.text)}${(e.checks || []).length ? notices(e.checks) : ""}</div>`).join("")}
  ${a.feedback.audio_file ? `<audio controls src="/api/audio/${esc(a.feedback.audio_file)}"></audio>` : ""}<p class="transcript">${esc(a.feedback.audio_script || "")}</p>${notices(a.feedback.notices)}`;

const skillName = (sid) => TREE?.skills.find((s) => s.id === sid)?.name || sid;
// Moment: the skill route. One line per skill, first attempt to second, each end marked like an exercise book.
function skillMarks(graded) {
  const by = {};
  (graded || []).forEach((g) => { (by[g.skill] ||= []).push(g.status); });
  const out = {};
  Object.entries(by).forEach(([sid, st]) => {
    out[sid] = st.every((x) => x === "missing") ? null : st.every((x) => x === "correct");
  });
  return out;
}
function skillRoute(a) {
  const first = skillMarks(a.attempt1?.graded), second = a.attempt2 ? skillMarks(a.attempt2.graded) : null;
  const plan = Object.fromEntries((a.plan?.skills || []).map((s) => [s.skill_id, s.status]));
  const gaps = new Set((a.gaps || []).map((g) => g.skill_id));
  const tree = a.skill_tree || TREE;
  const order = (tree?.skills || []).map((s) => s.id).filter((sid) => sid in first || (second && sid in second));
  if (!order.length) return "";
  const end = (v) => (v === null || v === undefined ? '<span class="route-dot" role="img" aria-label="no answer"></span>' : mark(v));
  const rows = order.map((sid) => {
    const status = plan[sid] ? `<span class="tone-${PLAN_TONE[plan[sid]] || ""}">${esc(PLAN_STATUS[plan[sid]])}</span>`
      : gaps.has(sid) ? '<span class="tone-warn">Gap to practise</span>' : first[sid] ? '<span class="muted">Secure</span>' : '<span class="muted">—</span>';
    const act = ["persisting", "new_gap"].includes(plan[sid]) || (!plan[sid] && gaps.has(sid));
    return `<li class="route-row${act ? " attn" : ""}"><span class="route-skill">${esc(skillName(sid))} <span class="caption">${esc(sid)}</span></span>
      <span class="route-end">${end(first[sid])}</span><span class="route-line${second ? "" : " pending"}" aria-hidden="true"></span>
      <span class="route-end">${second ? end(second[sid]) : '<span class="route-dot" role="img" aria-label="not taken yet"></span>'}</span>
      <span class="route-status">${status}</span></li>`;
  }).join("");
  return `<ol class="route paper"><li class="route-row route-head" aria-hidden="true"><span>Skill</span><span>First</span><span></span><span>Second</span><span>Status</span></li>${rows}</ol>`;
}

// ---------- Review: four steps, one page each
const WIZ = ["Check answers", "Confirm misconceptions", "Approve practice", "Release"];
const WIZ_DONE = { awaiting_review: 0, practice_review: 2, released: 4, reassessed: 4 };   // steps finished for this status
const WIZ_MAX = { awaiting_review: 1, practice_review: 3, released: 3, reassessed: 3 };    // furthest step the teacher can open
const WIZ_START = { awaiting_review: 0, practice_review: 2, released: 3, reassessed: 3 };
function misOptions(skillId, selected) {
  const s = TREE?.skills.find((x) => x.id === skillId);
  return `<option value="">(none / unlisted)</option>` + (s ? s.misconceptions : []).map((m) =>
    `<option value="${esc(m.id)}" ${m.id === selected ? "selected" : ""}>${esc(m.id)}</option>`).join("");
}
function wizStepper(a, at) {
  const decided = a.status === "practice_review" && !(a.practice || []).some((p) => p.status === "pending");
  const doneTo = decided ? 3 : WIZ_DONE[a.status] ?? 0, max = WIZ_MAX[a.status] ?? 0;
  return `<ol class="stepper wiz" aria-label="Review steps">${WIZ.map((label, i) => {
    const done = i < doneTo || (a.status === "awaiting_review" && i < at);
    const cls = i === at ? "current" : done ? "done" : "todo";
    const inner = `<span class="dot" aria-hidden="true">${done && i !== at ? icon("check") : i + 1}</span><span class="lbl">${esc(label)}</span>`;
    return `<li class="${cls}"${i === at ? ' aria-current="step"' : ""}>${i !== at && i <= max ? `<button type="button" class="step-btn" data-wiz="${i}">${inner}</button>` : inner}</li>`;
  }).join("")}</ol>`;
}
const wizNav = (at, primary = "") => `<div class="row wiz-nav">${at > 0 ? `<button type="button" class="secondary" data-wiz="${at - 1}">${icon("back")}<span>Back</span></button>` : ""}${primary}</div>`;
const nextBtn = (at, label) => `<button type="button" data-wiz="${at + 1}">${esc(label)} ${icon("next")}</button>`;
function reviewWizard(a) {
  const S = T.student;
  const at = Math.min(S.wiz ?? WIZ_START[a.status] ?? 0, WIZ_MAX[a.status] ?? 0);
  S.wiz = at;
  let h = "";
  if (S.all.length > 1) {
    h += `<div class="field field-narrow"><label for="attemptPick">Attempt</label><select id="attemptPick">${S.all.map((x) =>
      `<option value="${esc(x.id)}"${x.id === a.id ? " selected" : ""}>${fmtDate(x.created)} · ${esc(x.quiz_title || "")} · ${esc(STATUS[x.status] || x.status)}</option>`).join("")}</select></div>`;
  }
  h += `<p class="caption">Reviewing ${esc(a.learner_alias)}'s ${esc(a.quiz_title || "quiz")} attempt from ${fmtDate(a.created)}. ID <code>${esc(a.id)}</code></p>`;
  h += wizStepper(a, at);
  h += `<h3 class="step-title">Step ${at + 1} of ${WIZ.length}: ${esc(WIZ[at])}</h3>`;
  h += [wizAnswers, wizFindings, wizPractice, wizRelease][at](a, at);
  return `<div id="detail">${h}<div id="detailOut"></div></div>`;
}
function wizAnswers(a, at) {
  const r = a.attempt1, dm = r.diagnosis_model || {};
  const st = { correct: "ok", incorrect: "bad", missing: "warn", unparseable: "warn", rapid_guess: "warn" };
  const hot = new Set(r.findings.flatMap((f) => f.working_line_refs || []));
  const wrong = r.graded.filter((g) => g.status !== "correct").length;
  const pending = r.findings.filter((f) => f.status === "pending").length;
  let h = `<p class="muted">Look over the marked answers, the photo of the working and the spoken reflection. Nothing changes until the next step.</p>`;
  h += `<div class="stats">${stat("First attempt", `${r.score}/${r.out_of}`, "", { wide: true, sub: wrong ? `<span class="tone-warn">${wrong} wrong or missing</span>` : '<span class="tone-ok">All correct</span>' })}${stat("Findings to review", pending, pending ? "warn" : "ok")}${stat("Injection flags", r.injection_flags.length, r.injection_flags.length ? "bad" : "ok")}${stat("Audit log", a.audit_check?.valid ? "Intact" : "Tampered", a.audit_check?.valid ? "ok" : "bad")}</div>`;
  h += notices(r.notices) + (r.injection_flags.length ? `<div class="error"><span>Injection indicators: ${r.injection_flags.map(esc).join("; ")}</span></div>` : "");
  h += `<h3>Answers marked against the key</h3><div class="scroll"><table class="marked"><tr><th class="margin"><span class="visually-hidden">Mark</span></th><th>Q</th><th>Expression</th><th>Student</th><th>Key</th><th>Status</th><th>Sure?</th><th>Time</th><th>Rule detector</th></tr>${r.graded.map((g) =>
    `<tr><td class="margin">${g.status === "correct" ? mark(true) : g.status === "incorrect" ? mark(false) : ""}</td><td>${esc(g.question_id)}</td><td>${esc(g.expression)}</td><td class="num">${esc(g.given || "—")}</td><td class="num">${esc(g.expected)}</td>
    <td><span class="tone-${st[g.status]}">${esc(GRADE[g.status] || g.status)}</span></td><td>${esc(g.confidence === "unsure" ? "Not sure" : g.confidence === "sure" ? "Sure" : "—")}</td>
    <td class="num">${g.ms != null ? (g.ms / 1000).toFixed(1) + " s" : "—"}</td><td>${esc(g.rule_misconception || "")}</td></tr>`).join("")}</table></div>`;
  h += `<div class="grid2"><div><h3>Handwritten working</h3>${r.working.provided ? `<p class="caption">Read by Nexus vision · quality ${esc(r.working.quality || "n/a")} · underlined lines contain the error</p><ol class="working">${r.working.lines.map((l, i) => `<li class="${hot.has(i) ? "hot" : ""}">${esc(l)}</li>`).join("") || "<li>(nothing read)</li>"}</ol>` : `<p class="muted">The student did not send a photo.</p>`}</div>
    <div><h3>Spoken reflection</h3>${r.reflection.provided ? `<p class="caption">Nexus speech-to-text</p><pre>${esc(r.reflection.text || "(empty)")}</pre>` : `<p class="muted">The student did not send a recording.</p>`}
    ${r.note ? `<h3>Typed note</h3><pre>${esc(r.note)}</pre>` : ""}</div></div>`;
  h += `<p class="caption">Diagnosis model: ${esc(dm.model || "rules only")}${dm.escalated ? ' <span class="chip warn">escalated to stronger model</span>' : ""}</p>`;
  return h + wizNav(at, nextBtn(at, "Next: confirm misconceptions"));
}
function wizFindings(a, at) {
  const r = a.attempt1;
  const order = a.findings_by_priority || r.findings.map((f) => f.id);
  const findings = order.map((fid) => r.findings.find((f) => f.id === fid)).filter(Boolean);
  const editing = a.status === "awaiting_review";
  let h = `<p class="muted">${editing ? "Least certain first. Confirm, change or reject each one. Only confirmed misconceptions get practice." : "Your decisions on this attempt. They can't be changed after saving."}</p>`;
  h += findings.length ? findings.map((f) => `<div class="item ${f.status === "confirmed" ? "approved" : f.status === "rejected" ? "rejected" : ""}">
    <div class="row"><b>${esc(f.id)} · ${esc(f.question_id)}</b><span class="chip">${esc(F_STATUS[f.status] || f.status)}</span></div>
    <p class="meta">${esc(SOURCE[f.source] || f.source)} · confidence ${fmt2(f.confidence)} · priority ${fmt2(f.priority ?? 0)}${f.learner_confidence ? ` · student was ${f.learner_confidence === "sure" ? "sure" : '<span class="tone-warn">not sure</span>'}` : ""}</p>
    <div>${esc(f.description)}</div>
    <div class="muted">Evidence: ${f.evidence.map((e) => `<span class="evidence" title="${e.verified ? "Found in the student's data" : "Not found in the student's data"}">${mark(e.verified)}${esc(e.source)}: “${esc(e.quote)}”</span>`).join(" ")}</div>
    ${f.flags.length ? notices(f.flags) : ""}
    ${f.suggested_misconception ? `<div class="suggest">AI suggests a new misconception for ${esc(f.suggested_misconception.skill_id)}: <b>${esc(f.suggested_misconception.id)}</b> - ${esc(f.suggested_misconception.description)}
      <button class="small secondary" data-addmis='${esc(JSON.stringify(f.suggested_misconception))}'>Add to skill tree</button></div>` : ""}
    ${editing ? `<div class="row" data-fid="${esc(f.id)}">
      <label class="inline">Skill <select class="fs">${(TREE?.skills || []).map((s) => `<option ${s.id === f.skill_id ? "selected" : ""}>${esc(s.id)}</option>`).join("")}</select></label>
      <label class="inline">Misconception <select class="fm">${misOptions(f.skill_id, f.misconception_id)}</select></label>
      <label class="inline"><input type="radio" name="d_${esc(f.id)}" value="confirm" ${f.status !== "rejected" ? "checked" : ""}> Confirm</label>
      <label class="inline"><input type="radio" name="d_${esc(f.id)}" value="reject" ${f.status === "rejected" ? "checked" : ""}> Reject</label></div>` : `<div class="muted">Mapped to ${esc(f.skill_id)} / ${esc(f.misconception_id || "-")}</div>`}
    </div>`).join("") : emptyState("No incorrect answers", "Nothing to diagnose. Save the review to move on to practice and release.");
  if (a.gaps?.length) h += `<h3>Skill gaps</h3>${a.gaps.map((g) => `<span class="chip">${esc(g.skill_id)} ${esc(g.misconception_id || "")}${g.root_prerequisites.length ? ` · prerequisite gap ${esc(g.root_prerequisites.join(","))}` : ""}</span>`).join(" ")}`;
  return h + wizNav(at, editing ? `<button type="button" id="confirmFindings">Save and generate practice</button>` : nextBtn(at, "Next: approve practice"));
}
function wizPractice(a, at) {
  const items = a.practice || [];
  const pendingItems = items.filter((p) => p.status === "pending").length;
  let h = `<p class="muted">Every question was solved by the engine. Only verified questions can be approved. ${a.status === "practice_review" ? "Approve or reject each one." : "Need more? Add new verified questions; approved ones reach the student straight away."}</p>`;
  h += notices(a.practice_notices);
  h += items.length ? items.map((p) => `<div class="item ${p.status}"><div class="row"><b>${esc(skillName(p.skill_id))}</b><span class="meta">${esc(KIND_LABEL[p.kind] || p.kind || "Practice")}</span>
      ${p.verified ? `<span class="flag tone-ok">${icon("check")}Answer verified</span>` : `<span class="flag tone-bad">${icon("x")}Failed verification</span>`}<span class="chip">${esc(P_STATUS[p.status] || p.status)}</span></div>
      <div>${esc(p.text)}</div><div class="muted">expression <code>${esc(p.expression)}</code> · computed answer <b>${esc(p.answer ?? "—")}</b> · model said ${esc(p.model_answer)} · estimate band ${esc(BAND_LABEL[p.band] || "-")}</div>
      ${(p.hints || []).length ? `<ol class="hints">${p.hints.map((x) => `<li>${esc(x)}</li>`).join("")}</ol>` : ""}
      ${p.reasons.length ? notices(p.reasons) : ""}
      ${p.status === "pending" ? `<div class="row"><button class="small secondary" data-approve="${esc(p.id)}" ${p.verified ? "" : "disabled title='unverified items cannot be approved'"}>Approve</button>
        <button class="small danger" data-reject="${esc(p.id)}">Reject</button></div>` : ""}</div>`).join("")
    : emptyState("No practice generated", "Add new questions for a skill below, or go on and release the feedback without practice.");
  const regen = (a.gaps || []).map((g) => `<button class="secondary small" data-regen="${esc(g.skill_id)}">${a.status === "practice_review" ? "Regenerate" : "Add new questions for"} ${esc(skillName(g.skill_id))}</button>`).join("");
  if (regen) h += `<div class="row">${regen}</div>`;
  const label = pendingItems ? `Next: release (${pendingItems} still to decide)` : "Next: release";
  return h + wizNav(at, nextBtn(at, label));
}
function wizRelease(a, at) {
  const items = a.practice || [];
  const n = (st) => items.filter((p) => p.status === st).length;
  let h = `<div class="stats">${stat("Approved", n("approved"), "ok")}${stat("Rejected", n("rejected"))}${stat("Still to decide", n("pending"), n("pending") ? "warn" : "ok")}${stat("Learning gaps", (a.gaps || []).length)}</div>`;
  if (a.status === "practice_review") {
    h += `<p class="muted">The student will see their learning gaps, an explanation for each, the audio version and the approved practice.</p>`;
    if (n("pending")) h += `<div class="notice"><span>Approve or reject the ${plural(n("pending"), "question")} still to decide in step 3 first.</span></div>`;
    return h + wizNav(at, `<button type="button" id="releaseBtn">Release to student</button>`);
  }
  h += `<div class="success"><span>Released to ${esc(a.learner_alias)}. ${a.status === "reassessed" ? "The second attempt is in: see the learning plan below." : "Waiting for practice and the second attempt."}</span></div>`;
  if (a.feedback?.explanations) h += section("What the student sees", releasedFeedback(a), false, plural(a.feedback.explanations.length, "explanation"));
  if (a.plan) h += section("Updated learning plan", renderPlan(a.plan, a.plan_audio, { title: false }), a.status === "reassessed", arrow(a.plan.score_change));
  return h + wizNav(at);
}
function wireReview(a) {
  const box = $("#page-student");
  // errors appear directly under the control that failed (not at the bottom of the page)
  const out = (e, el) => {
    $$(".action-error", box).forEach((x) => x.remove());
    const host = el?.closest(".row, .suggest") || $("#detailOut");
    const msg = String(e.message || e).replace(/\.?$/, ".");
    // server messages that already say what to do ("approve or reject every item first") are shown as they are;
    // the rest get a next step so the teacher is never left without one
    const fix = /\b(first|approve|reject|wait|try again|choose|upload|check)\b/i.test(msg) ? ""
      : " Refresh this page to see the current status, then try again.";
    host.insertAdjacentHTML(host.id === "detailOut" ? "beforeend" : "afterend",
      `<div class="error action-error" role="alert"><span>${esc(msg + fix)}</span></div>`);
  };
  $$("[data-wiz]", box).forEach((b) => b.addEventListener("click", () => {
    T.student.wiz = +b.dataset.wiz; renderStudent();
    $(".subtabs", box)?.scrollIntoView({ block: "start" });
  }));
  $$("[data-fid] .fs", box).forEach((sel) => sel.addEventListener("change", () => {
    sel.closest("[data-fid]").querySelector(".fm").innerHTML = misOptions(sel.value, null);
  }));
  $$("[data-addmis]", box).forEach((b) => b.addEventListener("click", () => busy(b, async () => {
    const m = JSON.parse(b.dataset.addmis);
    try { await api("/api/instructor/misconceptions", { json: { skill_id: m.skill_id, id: m.id, description: m.description, quiz_id: a.quiz_id } }); await reloadStudent(); }
    catch (e) { out(e, b); }
  })));
  $("#confirmFindings")?.addEventListener("click", (ev) => busy(ev.target, async () => {
    const decisions = $$("[data-fid]", box).map((row) => ({
      id: row.dataset.fid, action: row.querySelector("input[type=radio]:checked").value,
      skill_id: row.querySelector(".fs").value, misconception_id: row.querySelector(".fm").value,
    }));
    const done = progressNotes($("#detailOut"), ["Saving your decisions…", "Writing practice questions for each confirmed gap…",
      "Checking every answer in code…", "Almost done…"]);
    try { await api(`/api/instructor/assessments/${a.id}/findings`, { json: { decisions } }); done(); await reloadStudent(2); }
    catch (e) { done(); out(e, ev.target); }
  }));
  const decide = (b, id, action) => busy(b, async () => {
    try { await api(`/api/instructor/assessments/${a.id}/practice`, { json: { decisions: [{ id, action }] } }); await reloadStudent(); } catch (e) { out(e, b); }
  });
  $$("[data-approve]", box).forEach((b) => b.addEventListener("click", () => decide(b, b.dataset.approve, "approve")));
  $$("[data-reject]", box).forEach((b) => b.addEventListener("click", () => decide(b, b.dataset.reject, "reject")));
  $$("[data-regen]", box).forEach((b) => b.addEventListener("click", () => busy(b, async () => {
    try { await api(`/api/instructor/assessments/${a.id}/practice/regenerate`, { json: { skill_id: b.dataset.regen } }); await reloadStudent(); } catch (e) { out(e, b); }
  })));
  $("#releaseBtn")?.addEventListener("click", (ev) => busy(ev.target, async () => {
    const done = progressNotes($("#detailOut"), ["Writing the explanations…", "Checking them against the practice answers…",
      "Recording the audio version…", "Almost done…"]);
    try { await api(`/api/instructor/assessments/${a.id}/release`, { method: "POST" }); done(); await reloadStudent(3); }
    catch (e) { done(); out(e, ev.target); }
  }));
}

// ---------- Insights
function goInsights(tab = T.insTab) {
  T.insTab = tab;
  $$("[data-ins]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.ins === tab)));
  $$(".ins").forEach((c) => { c.hidden = c.id !== `ins-${tab}`; });
  showPage("insights");
  ({ heat: loadHeat, dis: loadDis, usage: loadUsage })[tab]();
  if (!CLASSES.length) refreshClasses().catch(() => {});
}
$$("[data-ins]").forEach((b) => b.addEventListener("click", () => goInsights(b.dataset.ins)));
wireSubtabs($("#page-insights"), () => {});
async function loadHeat() {
  try {
    const cid = $("#heatClass").value;
    const d = await api(`/api/instructor/heatmap${cid ? `?class_id=${encodeURIComponent(cid)}` : ""}`);
    const cls = { gap: "bad", ok: "ok", no_evidence: "warn" };
    $("#heat").innerHTML = d.grid.length ? `<div class="scroll"><table class="heat"><tr><th>Student</th>${d.skills.map((s) => `<th title="${esc(d.names[s])}">${esc(s)}</th>`).join("")}</tr>${d.grid.map((r) =>
      `<tr><td>${esc(r.learner)} <span class="muted">${esc(r.id)}</span></td>${d.skills.map((s) => `<td class="cell ${cls[r.cells[s]] || ""}" title="${esc(r.cells[s])}">${r.cells[s] === "gap" ? "gap" : r.cells[s] === "ok" ? icon("check") : r.cells[s] === "no_evidence" ? "?" : ""}</td>`).join("")}</tr>`).join("")}</table></div>
      <h3>Suggested small groups</h3>${d.groups.length ? d.groups.map((g) => `<div class="item"><b>${esc(g.skill_id)} ${esc(g.skill)}</b> (${g.learners.length}): ${g.learners.map(esc).join(", ")}</div>`).join("") : emptyState("No shared gaps yet", "Groups appear when 2 or more students have the same confirmed gap.")}`
      : emptyState("No submissions yet", "The heatmap fills in as students submit. Press Refresh after the first submissions.");
  } catch (e) { $("#heat").innerHTML = errBox(e); }
}
$("#heatBtn").addEventListener("click", loadHeat);
$("#heatClass").addEventListener("change", loadHeat);
async function loadDis() {
  try {
    const d = await api("/api/instructor/disagreements");
    const t = d.totals;
    $("#dis").innerHTML = `<div class="stats">${stat("AI findings reviewed", t.reviewed_ai_findings)}${stat("Agreed", t.agreed, "ok")}${stat("Edited", t.edited, t.edited ? "warn" : "")}${stat("Rejected", t.rejected, t.rejected ? "warn" : "")}${stat("Agreement", t.agreement_pct == null ? "—" : `${t.agreement_pct}%`)}</div>` +
      (d.rows.length ? `<div class="scroll"><table><tr><th>Assessment</th><th>Q</th><th>Type</th><th>AI said</th><th>Teacher decided</th></tr>${d.rows.map((r) => `<tr><td>${esc(r.assessment)}</td><td>${esc(r.question)}</td><td>${esc(r.kind)}</td><td>${esc(r.ai)}</td><td>${esc(r.instructor)}</td></tr>`).join("")}</table></div>`
        : emptyState("No disagreements yet", "Review some AI findings first. Every edit or rejection you make is listed here."));
  } catch (e) { $("#dis").innerHTML = errBox(e); }
}
$("#disBtn").addEventListener("click", loadDis);
async function loadUsage() {
  try {
    const u = await api("/api/instructor/usage");
    const rows = Object.entries(u.by_version_op_model);
    const n = (v) => Number(v || 0).toLocaleString("en-GB");
    const ok = (v) => Math.max(1, v.calls - v.failed);
    const tot = rows.reduce((t, [, v]) => ({ calls: t.calls + v.calls, failed: t.failed + v.failed, inp: t.inp + v.input_tokens,
      out: t.out + v.output_tokens, ms: t.ms + v.latency_ms, ok: t.ok + (v.calls - v.failed) }), { calls: 0, failed: 0, inp: 0, out: 0, ms: 0, ok: 0 });
    $("#usage").innerHTML = rows.length ? `<div class="stats">${
      stat("Tokens used", n(tot.inp + tot.out), "", { wide: true, sub: `${n(tot.inp)} in · ${n(tot.out)} out` })}${
      stat("Calls", n(tot.calls), tot.failed ? "warn" : "", { sub: tot.failed ? `${n(tot.failed)} failed` : "none failed" })}${
      stat("Average time", `${n(Math.round(tot.ms / Math.max(1, tot.ok)))} ms`)}</div>
      <div class="scroll"><table class="usage"><tr><th>Prompt</th><th>Step</th><th>Model</th><th class="r">Calls</th><th class="r">Failed</th><th class="r">Tokens in</th><th class="r">Tokens out</th><th class="r">Avg time</th></tr>${rows.map(([k, v]) => {
      const [ver, op, m] = k.split("|");
      return `<tr><td>${esc(ver)}</td><td>${esc(op)}</td><td><code class="nowrap">${esc(m)}</code></td><td class="num r">${n(v.calls)}</td>
        <td class="num r${v.failed ? " tone-bad" : ""}">${n(v.failed)}</td><td class="num r">${n(v.input_tokens)}</td><td class="num r">${n(v.output_tokens)}</td>
        <td class="num r">${n(Math.round(v.latency_ms / ok(v)))} ms</td></tr>`;
    }).join("")}</table></div>` : emptyState("No Nexus calls yet", "Submit an attempt with a photo or voice note, then press Refresh to see tokens per model.");
  } catch (e) { $("#usage").innerHTML = errBox(e); }
}
$("#usageBtn").addEventListener("click", loadUsage);

// ---------- Settings: classes, class lists, quizzes, default content
function fillClassSelects() {
  const opts = CLASSES.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join("");
  ["#editClass", "#quizClass"].forEach((sel) => { const v = $(sel).value; $(sel).innerHTML = opts; if (v && CLASSES.some((c) => c.id === v)) $(sel).value = v; });
  const hv = $("#heatClass").value;
  $("#heatClass").innerHTML = `<option value="">All classes</option>${opts}`;
  if (CLASSES.some((c) => c.id === hv)) $("#heatClass").value = hv;
}
async function goSettings({ cid = null, focus = null } = {}) {
  try { await refreshClasses(); } catch (e) { $("#createClassOut").innerHTML = errBox(e); }
  if (cid) { $("#editClass").value = cid; $("#quizClass").value = cid; }
  await loadEditClass();
  showPage("settings");
  if (focus) { $(focus).scrollIntoView({ block: "center" }); $(focus).focus({ preventScroll: true }); }
}
async function loadEditClass() {
  const cid = $("#editClass").value;
  $("#saveClassOut").innerHTML = "";
  if (!cid) return;
  try {
    const c = await api(`/api/instructor/classes/${encodeURIComponent(cid)}`);
    $("#editClassName").value = c.name;
    $("#editRoster").value = c.roster.join("\n");
  } catch (e) { $("#saveClassOut").innerHTML = errBox(e); }
}
$("#editClass").addEventListener("change", loadEditClass);
async function rosterFromFile(input, target) {
  const f = input.files[0];
  if (!f) return;
  if (f.size > 200000) { fieldError(input, "This file is too big for a class list. Use a CSV or text file under 200 KB."); return; }
  target.value = (await f.text()).slice(0, 20000);
  clearFieldError(input);
  target.focus();
}
$("#newRosterFile").addEventListener("change", () => rosterFromFile($("#newRosterFile"), $("#newRoster")));
$("#editRosterFile").addEventListener("change", () => rosterFromFile($("#editRosterFile"), $("#editRoster")));
const skipped = (d) => (d.rejected?.length ? `<div class="notice"><span>Skipped entries that aren't student IDs: ${d.rejected.map(esc).join(", ")}. Fix them and save again if they should be on the list.</span></div>` : "");
function classError(e, nameInput, rosterInput, outEl) {
  if (/name/i.test(e.message)) fieldError(nameInput, e.message);
  else if (/roster|student id/i.test(e.message)) fieldError(rosterInput, `${e.message}. Split the list into two classes or remove extra IDs.`);
  else outEl.innerHTML = errBox(e);
}
$("#createClassBtn").addEventListener("click", (ev) => busy(ev.target, async () => {
  $("#createClassOut").innerHTML = "";
  const name = $("#newClassName").value.trim();
  if (!name) { fieldError($("#newClassName"), "Give the class a name, for example 8B Fractions."); $("#newClassName").focus(); return; }
  try {
    const d = await api("/api/instructor/classes", { json: { name, roster: $("#newRoster").value } });
    $("#createClassOut").innerHTML = `<div class="success"><span>Created <b>${esc(d.name)}</b> ${d.roster_size ? `with ${plural(d.roster_size, "student ID")}` : "open to any student ID"}. It has the default quiz; add more below.</span></div>${skipped(d)}`;
    $("#newClassName").value = ""; $("#newRoster").value = ""; $("#newRosterFile").value = "";
    await refreshClasses();
    $("#editClass").value = d.id; $("#quizClass").value = d.id;
    loadEditClass();
  } catch (e) { classError(e, $("#newClassName"), $("#newRoster"), $("#createClassOut")); }
}));
$("#saveClassBtn").addEventListener("click", (ev) => busy(ev.target, async () => {
  $("#saveClassOut").innerHTML = "";
  const cid = $("#editClass").value, name = $("#editClassName").value.trim();
  if (!cid) { fieldError($("#editClass"), "Create a class first."); return; }
  if (!name) { fieldError($("#editClassName"), "Give the class a name, for example 8B Fractions."); $("#editClassName").focus(); return; }
  try {
    const d = await api(`/api/instructor/classes/${encodeURIComponent(cid)}`, { method: "PUT", json: { name, roster: $("#editRoster").value } });
    $("#saveClassOut").innerHTML = `<div class="success"><span>Saved <b>${esc(d.name)}</b>: ${d.roster_size ? plural(d.roster_size, "student ID") : "open to any student ID"}.</span></div>${skipped(d)}`;
    $("#editRosterFile").value = "";
    await refreshClasses();
  } catch (e) { classError(e, $("#editClassName"), $("#editRoster"), $("#saveClassOut")); }
}));
$$("input[name=qzSource]").forEach((r) => r.addEventListener("change", () => { $("#qzFiles").hidden = !$("#qzUpload").checked; }));
$("#addQuizBtn").addEventListener("click", (ev) => busy(ev.target, async () => {
  $("#addQuizOut").innerHTML = "";
  const cid = $("#quizClass").value, title = $("#newQuizTitle").value.trim();
  if (!cid) { fieldError($("#quizClass"), "Create a class first."); return; }
  if (!title) { fieldError($("#newQuizTitle"), "Give the quiz a title, for example Fractions test 2."); $("#newQuizTitle").focus(); return; }
  const fd = new FormData();
  fd.append("title", title);
  if ($("#qzUpload").checked) {
    if (!$("#qzTree").files[0]) { fieldError($("#qzTree"), "Choose your skill tree JSON file."); return; }
    if (!$("#qzKey").files[0]) { fieldError($("#qzKey"), "Choose the quiz A answer key JSON file."); return; }
    fd.append("skill_tree", $("#qzTree").files[0]);
    fd.append("answer_key", $("#qzKey").files[0]);
    if ($("#qzKeyB").files[0]) fd.append("answer_key_b", $("#qzKeyB").files[0]);
  } else fd.append("use_default", "true");
  try {
    const d = await api(`/api/instructor/classes/${encodeURIComponent(cid)}/quizzes`, { body: fd });
    const cname = CLASSES.find((c) => c.id === cid)?.name || "the class";
    $("#addQuizOut").innerHTML = `<div class="success"><span>Added <b>${esc(d.title)}</b> (${plural(d.questions, "question")}) to ${esc(cname)}. Students in this class can pick it now.</span></div>`;
    $("#newQuizTitle").value = "";
    ["#qzTree", "#qzKey", "#qzKeyB"].forEach((s) => { $(s).value = ""; });
    refreshClasses();
  } catch (e) {
    const m = e.message.toLowerCase();
    const target = /title/.test(m) ? "#newQuizTitle" : /quiz b/.test(m) ? "#qzKeyB" : /answer|question|key/.test(m) ? "#qzKey" : /skill|tree|prereq|cycle/.test(m) ? "#qzTree" : null;
    if (target) fieldError($(target), `${e.message}. Fix it and add the quiz again.`);
    else $("#addQuizOut").innerHTML = errBox(e);
  }
}));
function renderConfig() {
  const t = CONFIG.skill_tree, k = CONFIG.answer_key, b = CONFIG.answer_key_b;
  $("#cfgOut").innerHTML = `<p><b>${esc(t.topic)}</b> · ${plural(t.skills.length, "skill")} · quiz A ${plural(k.questions.length, "question")} · quiz B ${b ? plural(b.questions.length, "question") : "not set (the second attempt reuses quiz A)"}</p>
    <div class="scroll"><table><tr><th>Skill</th><th>Prerequisites</th><th>Known misconceptions</th></tr>${t.skills.map((s) =>
      `<tr><td><b>${esc(s.id)}</b> ${esc(s.name)}</td><td>${s.prerequisites.map((p) => `<span class="chip">${esc(p)}</span>`).join("") || "-"}</td>
      <td>${s.misconceptions.map((m) => `<span class="chip ${m.added_by ? "ok" : ""}" title="${esc(m.description)}">${esc(m.id)}</span>`).join("")}</td></tr>`).join("")}</table></div>`;
}
async function reloadConfig() { CONFIG = await api("/api/instructor/config"); renderConfig(); }
$("#defaultCfgBtn").addEventListener("click", (ev) => busy(ev.target, async () => {
  const fd = new FormData(); fd.append("use_default", "true");
  try { await api("/api/instructor/config", { body: fd }); await reloadConfig(); }
  catch (e) { $("#cfgOut").innerHTML = errBox(e); }
}));
$("#uploadCfgBtn").addEventListener("click", (ev) => busy(ev.target, async () => {
  if (!$("#cfgTree").files[0]) return fieldError($("#cfgTree"), "Choose your skill tree JSON file.");
  if (!$("#cfgKey").files[0]) return fieldError($("#cfgKey"), "Choose the quiz A answer key JSON file.");
  const fd = new FormData();
  fd.append("skill_tree", $("#cfgTree").files[0]);
  fd.append("answer_key", $("#cfgKey").files[0]);
  if ($("#cfgKeyB").files[0]) fd.append("answer_key_b", $("#cfgKeyB").files[0]);
  try { await api("/api/instructor/config", { body: fd }); await reloadConfig(); }
  catch (e) {
    const m = e.message.toLowerCase();
    const target = /quiz b/.test(m) ? "#cfgKeyB" : /answer|question|key/.test(m) ? "#cfgKey" : /skill|tree|prereq|cycle/.test(m) ? "#cfgTree" : null;
    if (target) fieldError($(target), `${e.message}. Fix the file and upload again.`);
    else $("#cfgOut").innerHTML = errBox(e) + $("#cfgOut").innerHTML;
  }
}));

// ------------------------------------------------------------------ init
// Shared school computers: the last results open only for the student ID that submitted them, never on page load.
const RESULTS_EMPTY = $("#results").innerHTML;
function showOwnResults() {
  let saved = null;
  try { saved = JSON.parse(store.get("sr_last") || "null"); } catch { saved = null; }
  if (saved?.uid && saved.uid === LEARNER.student_uid && ID_RE.test(saved.id || "")) {
    $("#lookupId").value = saved.id; showResults(saved.id);
  } else {
    if (saved) store.set("sr_last", "");               // someone else's (or an old-format) ID: forget it
    CURRENT = null; $("#lookupId").value = ""; clearFieldError($("#lookupId")); $("#results").innerHTML = RESULTS_EMPTY;
  }
}
const fromUrl = new URLSearchParams(location.search).get("a");
// keep the ID out of the address bar, browser history and screenshots
if (location.search) history.replaceState(null, "", location.pathname);
if (fromUrl) { $("#lookupId").value = fromUrl; showResults(fromUrl); }
