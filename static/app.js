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
  clipboard: '<rect width="8" height="4" x="8" y="2" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="m9 14 2 2 4-4"/>',
  grid: '<rect width="7" height="7" x="3" y="3" rx="1"/><rect width="7" height="7" x="14" y="3" rx="1"/><rect width="7" height="7" x="14" y="14" rx="1"/><rect width="7" height="7" x="3" y="14" rx="1"/>',
  chart: '<path d="M3 3v18h18"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/>',
  sliders: '<path d="M21 4h-7M10 4H3M21 12h-9M8 12H3M21 20h-5M12 20H3M14 2v4M8 10v4M16 18v4"/>',
  help: '<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  file: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M16 13H8"/><path d="M16 17H8"/>',
  route: '<circle cx="6" cy="19" r="3"/><path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15"/><circle cx="18" cy="5" r="3"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  edit: '<path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/>',
  plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
  target: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
  compare: '<circle cx="18" cy="18" r="3"/><circle cx="6" cy="6" r="3"/><path d="M13 6h3a2 2 0 0 1 2 2v7"/><path d="M11 18H8a2 2 0 0 1-2-2V9"/>',
  gauge: '<path d="m12 14 4-4"/><path d="M3.34 19a10 10 0 1 1 17.32 0"/>',
  pen: '<path d="M12 20h9"/><path d="M16.376 3.622a1 1 0 0 1 3.002 3.002L7.368 18.635a2 2 0 0 1-.855.506l-2.872.838a.5.5 0 0 1-.62-.62l.838-2.872a2 2 0 0 1 .506-.854z"/>',
  repeat: '<path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/>',
  database: '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5V19A9 3 0 0 0 21 19V5"/><path d="M3 12A9 3 0 0 0 21 12"/>',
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
const fmtDay = (ts) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" }).format(new Date(ts * 1000));
const fmtTime = (ts) => new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" }).format(new Date(ts * 1000));
const fmt2 = (v) => (typeof v === "number" ? v.toFixed(2) : esc(v ?? "—"));
const attention = (v) => v >= 2 ? '<span class="tone-bad">High</span>' : v >= 1 ? '<span class="tone-warn">Medium</span>' : '<span class="muted">Low</span>';
const BAND_LABEL = { less_than_half: "less than ½", half_to_one: "between ½ and 1", more_than_one: "more than 1" };
const KIND_LABEL = { std: "Practice", mistake: "Find the mistake", compare: "Who is right?" };

// ------------------------------------------------------------------ pages: every screen has its own address (#/...), so Back works
// Like a phone's Settings app: a Home of cards, each card opens its own page, and every page starts by saying what it is for.
const ROUTES = [];
const route = (pattern, fn) => ROUTES.push([new RegExp(`^${pattern.replace(/:\w+/g, "([^/]+)")}/?$`), fn]);
const enc = encodeURIComponent;
const LAST = { learner: "/", instructor: "/t" };       // the header tabs return to the page you left
let ENTER = true;                                      // fade a page in only when it is a new page, not after every click
function nav(path) { if ((location.hash.slice(1) || "/") === path) renderRoute(); else location.hash = path; }
function redirect(path) { history.replaceState(null, "", `${location.pathname}#${path}`); renderRoute(); }   // no Back trap
const refresh = () => renderRoute({ keep: true });     // redraw this page after an action, without jumping to the top
function setPanel(id) {
  $$(".tab").forEach((x) => { const on = x.dataset.tab === id; x.classList.toggle("active", on); x.setAttribute("aria-pressed", String(on)); });
  $$(".panel").forEach((p) => p.classList.toggle("active", p.id === id));
  $("main").classList.toggle("wide", id === "instructor");
}
$$(".tab").forEach((b) => b.addEventListener("click", () => nav(LAST[b.dataset.tab])));
async function renderRoute({ keep = false, first = false } = {}) {
  const path = location.hash.slice(1) || "/";
  const teacher = path === "/t" || path.startsWith("/t/");
  setPanel(teacher ? "instructor" : "learner");
  LAST[teacher ? "instructor" : "learner"] = path;
  ENTER = !keep;
  if (teacher) {
    if (!PIN) { T.after = path; $("#signinCard").hidden = false; $("#instrBody").hidden = true; return; }
    markNav(T.from === "review" && path.includes("/students/") ? "/t/review" : path);
  }
  const hit = ROUTES.find(([re]) => re.test(path));
  if (!hit) { redirect(teacher ? "/t" : "/"); return; }
  await hit[1](...path.match(hit[0]).slice(1).map(decodeURIComponent));
  if (keep || first || (location.hash.slice(1) || "/") !== path) return;
  window.scrollTo({ top: 0 });
  // screen readers and keyboards start at the new page's title
  const page = $$(".panel.active .t-page, .panel.active .s-page").find((p) => !p.hidden);
  const h = page && $$("h2", page).find((x) => x.offsetParent);
  if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); }
}
window.addEventListener("hashchange", () => renderRoute());
// Top of every page: Back (phones) or the trail of where you are (wider screens), the title, and one sentence on what the page is for.
function pageTop({ trail = [], title, purpose = "", action = "" }) {
  const up = trail[trail.length - 1];
  return `${up ? `<a class="back-link" href="#${esc(up[1])}">${icon("back")}<span>${esc(up[0])}</span></a>
    <nav class="crumbs" aria-label="Where you are"><ol>${trail.map(([l, p]) => `<li><a href="#${esc(p)}">${esc(l)}</a></li>`).join("")}<li><span aria-current="page">${esc(title)}</span></li></ol></nav>` : ""}
    <div class="page-head"><div><h2 class="page-title">${esc(title)}</h2>${purpose ? `<p class="purpose">${esc(purpose)}</p>` : ""}</div>${action}</div>`;
}
// A card that opens a page: icon, name, one line on what it does, and a small fact (how many, how many waiting).
const fcard = ({ path, ic, title, desc, meta = "", badge = "", primary = false }) =>
  `<a class="fcard${primary ? " primary" : ""}" href="#${esc(path)}"><span class="fcard-icon" aria-hidden="true">${icon(ic)}</span>
    <span class="fcard-body"><span class="fcard-title">${esc(title)}${badge ? ` <span class="badge num">${esc(badge)}</span>` : ""}</span>
    <span class="fcard-desc">${esc(desc)}</span>${meta ? `<span class="fcard-meta">${meta}</span>` : ""}</span>
    <span class="fcard-go" aria-hidden="true">${icon("next")}</span></a>`;
const fcards = (...cards) => `<div class="fcards">${cards.join("")}</div>`;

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

// ------------------------------------------------------------------ student pages: start -> choose a quiz -> quiz -> submitted -> results
const UID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,19}$/;
let LEARNER = null, SUBMITTED = null;
function showS(id) { $$(".s-page").forEach((p) => { p.hidden = p.id !== `s-${id}`; }); }
route("/", () => showS("start"));
route("/quizzes", () => { if (!LEARNER) return redirect("/"); showS("quizzes"); });
route("/quiz", () => { if (!QUIZ_ID) return redirect(LEARNER ? "/quizzes" : "/"); showS("quiz"); });
route("/submitted", () => { if (!SUBMITTED) return redirect("/"); showS("submitted"); });
route("/results", () => resultsPage("home"));
route("/results/gaps", () => resultsPage("gaps"));
route("/results/practice", () => resultsPage("practice"));
route("/results/practice/:skill", (sk) => resultsPage("practice", sk));
route("/results/second", () => resultsPage("second"));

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
    await showOwnResults();
    renderQuizCards();
    nav("/quizzes");
  });
});
function renderQuizCards() {
  const many = LEARNER.classes.length > 1;
  $("#quizCards").innerHTML = (CURRENT ? `<div class="notice"><span>You have results from your last quiz. <a href="#/results">See my results</a></span></div>` : "") +
    LEARNER.classes.map((c) => `${many ? `<h3>${esc(c.name)}</h3>` : `<p class="caption">Class: ${esc(c.name)}</p>`}${c.quizzes.length
    ? `<div class="tiles">${c.quizzes.map((q) => `<button type="button" class="tile" data-quiz="${esc(q.id)}" data-class-name="${esc(c.name)}">
        <span class="tile-title">${esc(q.title)}</span><span class="caption">${esc(q.topic || "")}</span>
        <span class="tile-foot"><span class="caption num">${q.questions} questions</span><span class="tile-go">Start ${icon("next")}</span></span></button>`).join("")}</div>`
    : emptyState("No quiz yet", "Ask your teacher to add a quiz to your class, then press Change and try again.")}`).join("");
  $$("[data-quiz]", $("#quizCards")).forEach((b) => b.addEventListener("click", () => busy(b, async () => {
    try { await loadQuiz(b.dataset.quiz); }
    catch (e) { b.insertAdjacentHTML("afterend", errBox(`${e.message}. Press Change and try again.`)); return; }
    $("#quizWho").textContent = `${LEARNER.name} · ${b.dataset.className}`;
    $("#quizCrumb").textContent = $("#quizTitle").textContent;
    nav("/quiz");
    $("#quizQuestions")._pager?.show(0);
  })));
}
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
    QUIZ_ID = null;                                     // Back from the next page cannot send the same quiz twice
    SUBMITTED = d;
    renderSubmitted(d);
    try { await loadResults(d.id); } catch { CURRENT = null; }
    nav("/submitted");
  } catch (e) { done(); routeUploadError(e, $("#submitOut")); }
}));
// After submitting: what was received and what happens next, on its own page.
function renderSubmitted(d) {
  $("#submittedView").innerHTML = `<h2>Your answers are in</h2>
    <p class="purpose">Thank you. Here is what happens next.</p>
    <div class="stats">${stat("First attempt score", `${d.score}/${d.out_of}`, "", { wide: true, sub: esc(d.message || "") })}</div>
    ${notices(d.notices)}
    <ol class="how-steps">
      <li class="done"><span><b>You took the quiz.</b> Your answers, photo and recording are saved.</span></li>
      <li><span><b>Your teacher checks your work.</b> The app suggests why an answer went wrong; your teacher checks every suggestion first.</span></li>
      <li><span><b>Then follow your route.</b> Open your results to see your gaps, practise them, and take a second attempt.</span></li>
    </ol>
    <div class="id-box"><span class="caption">Your assessment ID (saved on this computer)</span><code>${esc(d.id)}</code>
      <span class="caption">Keep it: it opens your results on any computer.</span></div>
    <div class="row"><a class="button-link primary" href="#/results">See my results</a><a class="button-link" href="#/quizzes">Back to my quizzes</a></div>`;
}

// ------------------------------------------------------------------ student results: a Home with the route, then one page per part
$("#lookupBtn").addEventListener("click", () => showResults($("#lookupId").value.trim()));
$("#lookupId").addEventListener("keydown", (ev) => { if (ev.key === "Enter") { ev.preventDefault(); $("#lookupBtn").click(); } });
let CURRENT = null;
function explanationHtml(e, idx) {
  const steps = e.worked_steps || [];
  // shown: the explanation, any simpler version the student asked for, the diagram. Folded: everything else.
  return `<div class="item" data-exp="${esc(e.skill_id)}">
    <b>${esc(e.skill_name)}</b>
    <p>${esc(e.text)}</p>
    ${(e.simplified || []).map((s, i) => `<p class="simpler"><span class="chip">Simpler ${i + 1}</span> ${esc(s)}</p>`).join("")}
    <div class="vis-wrap" id="vis_${idx}"></div>
    <details class="more-help"><summary>More help with this</summary>
      ${steps.length ? `<div class="steps"><b>Worked example</b><ol>${steps.map((s, i) => s.hidden
        ? `<li><button class="secondary small" data-reveal="${idx}_${i}">Try this step yourself, then tap to check</button><span class="hidden-step" id="step_${idx}_${i}" hidden>${esc(s.text)}</span></li>`
        : `<li>${esc(s.text)}</li>`).join("")}</ol></div>` : ""}
      <div class="row">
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
const ID_RE = /^[a-f0-9]{32}$/;
async function loadResults(id) {
  const d = await api(`/api/learner/assessments/${enc(id)}`);
  const same = CURRENT && CURRENT.id === id;
  CURRENT = { id, data: d, lang: same ? CURRENT.lang : "en", flash: same ? CURRENT.flash : "",
    route: (d.route || []).map((x) => ({ ...x })), justFixed: same ? CURRENT.justFixed : new Set() };
  return CURRENT;
}
async function showResults(id) {
  id = (id || "").trim().toLowerCase();
  const onResults = (location.hash.slice(1) || "/") === "/results";
  if (!ID_RE.test(id)) {
    if (!onResults) nav("/results");
    fieldError($("#lookupId"), id ? "That isn't a valid ID. Paste the full 32-character code (numbers and letters a–f) from your confirmation."
                                  : "Paste your assessment ID first.");
    return;
  }
  clearFieldError($("#lookupId"));
  try { await loadResults(id); nav("/results"); }
  catch (e) {
    if (!onResults) nav("/results");
    if (/not found/i.test(e.message)) fieldError($("#lookupId"), "No assessment has this ID. Check for missing characters, or submit the quiz first.");
    else fieldError($("#lookupId"), `${e.message}. Try again in a moment.`);
  }
}
function resultsPage(view, skill) {
  showS("results");
  const d = CURRENT?.data;
  $("#lookupCard").hidden = !!d;
  $("#resultsCard").hidden = !d;
  if (!d) { if (view !== "home") redirect("/results"); return; }
  if (view !== "home" && !d.learning_gaps) { redirect("/results"); return; }   // nothing to open before the teacher releases it
  const lang = CURRENT.lang;
  const fb = lang !== "en" && d.translations?.[lang] ? d.translations[lang] : d.feedback;
  const audio = lang !== "en" && d.translations?.[lang] ? d.translations[lang].audio : d.audio;
  const top = (title, purpose) => pageTop({ trail: [["Your results", "/results"]], title, purpose });
  let h;
  if (view === "home") { h = resultsHome(d); CURRENT.justFixed.clear(); CURRENT.flash = ""; }
  else if (view === "gaps") h = top("Your gaps", "What went wrong, why, and how to fix it. Read this before you practise.") + gapsHtml(d, fb, audio, lang);
  else if (view === "practice") {
    const name = skill && CURRENT.route.find((x) => x.skill_id === skill)?.name;
    h = top(name ? `Practise: ${name}` : "Practice", "Estimate first, then answer and check. Three right in a row fixes a skill.") + practiceHtml(d, skill);
  } else h = top(d.status === "reassessed" ? "Your plan" : "Second attempt", d.status === "reassessed"
    ? "How much you improved, and what to do next." : "The same skills in a new order. Take it when your practice is done.") + secondHtml(d);
  $("#results").innerHTML = `<div class="${ENTER ? "enter" : ""}">${h}</div>`;
  wireResults(CURRENT.id, d, fb, skill);
}
// Results Home, "one next step": a progress bar, ONE card saying what to do now with one button, a line of what is done,
// and quiet links to everything else. The whole route is still there, folded, for students who want to see it.
function resultsHome(d) {
  const stops = journeyStops(d), done = stops.filter((x) => x.state === "done");
  const now = stops.find((x) => x.state === "current"), at = Math.min(stops.length, done.length + 1);
  let h = pageTop({ title: "Your results", purpose: "One step at a time. Your progress is saved after every answer." });
  h += CURRENT.flash || "";
  h += `<div class="journey-bar"><progress max="${stops.length}" value="${done.length}" aria-label="Your progress"></progress>
    <span class="caption num">${done.length === stops.length ? "All steps done" : `Step ${at} of ${stops.length}`}</span></div>`;
  if (now) {
    const gap = now.skill && (d.learning_gaps || []).find((g) => g.skill_id === now.skill);
    h += `<div class="do-now"><p class="caption">${now.go ? "Do this now" : "Next"}</p><h3>${esc(now.title)}</h3>
      <p>${esc(gap ? `${gap.gap}. ${now.note}.` : now.note)}</p>${now.go ? `<div id="nextBox">${nextHtml(d, now.cta)}</div>` : ""}</div>`;
  } else {
    h += `<div class="do-now"><p class="caption">Next</p><h3>${d.learning_gaps ? "All done for now" : "Waiting for your teacher"}</h3><div id="nextBox">${nextHtml(d) || ""}</div></div>`;
  }
  if (done.length) h += `<p class="caption done-line">Done: ${done.map((x) => esc(x.short || x.title)).join(" · ")}</p>`;
  if (d.learning_gaps) {
    h += `<nav class="quiet-links" aria-label="More about your results">
      <a href="#/results/gaps">Why I got it wrong</a><a href="#/results/practice">All practice</a>
      <a href="#/results/second">${d.status === "reassessed" ? "Your plan" : "Second attempt"}</a></nav>`;
  }
  h += section("See your whole route", `<div id="routeBox">${routeHtml(stops)}</div>`);
  h += `<p class="caption">Not you? <a href="#/">Start again with your own student ID</a>.</p>`;
  return h;
}
function gapsHtml(d, fb, audio, lang) {
  let h = `<p class="label-ai">${esc(d.ai_label)}</p>`;
  h += `<div class="row"><span class="muted">Language:</span>
    <button class="secondary small ${lang === "en" ? "on" : ""}" data-lang="en">English</button>
    <button class="secondary small ${lang === "hi" ? "on" : ""}" data-lang="hi">हिंदी</button></div>`;
  h += `<h3>What went wrong</h3>` + (d.learning_gaps.length ? d.learning_gaps.map((g) =>
    `<div class="item"><b>${esc(g.skill)}</b><br>${esc(g.gap)}<br><span class="muted">Seen in: ${g.evidence.map((e) => `“${esc(e)}”`).join(", ")}</span></div>`).join("")
    : `<div class="success">No learning gaps found in this attempt.</div>`);
  if (fb?.explanations?.length) h += `<h3>Explanations</h3>` + fb.explanations.map(explanationHtml).join("");
  const listen = fb ? `<h3>Listen to this page</h3>${audioBlock(audio, fb.audio_script)}` : "";
  const words = (d.glossary || []).length ? `<h3>Hindi fraction words</h3><table>${d.glossary.map(([w, v]) => `<tr><td>${esc(w)}</td><td>${esc(v)}</td></tr>`).join("")}</table>` : "";
  if (listen || words) h += section("Listen, and Hindi fraction words", listen + words);
  return h + `<div class="row"><a class="button-link primary" href="#/results/practice">Go to practice</a></div>`;
}
function practiceHtml(d, skill) {
  const items = (d.practice || []).filter((p) => !skill || p.skill_id === skill);
  let h = skill ? `<p class="caption"><a href="#/results/practice">Show practice for every skill</a></p>` : "";
  h += items.length ? `<div id="practiceList">${items.map((p, i) => `<div class="item practice-item" data-pid="${esc(p.id)}" data-skill="${esc(p.skill_id)}">
      <span class="chip">${esc(KIND_LABEL[p.kind] || "Practice")}</span>
      <p><b>${i + 1}.</b> ${esc(p.text)}</p>
      <div class="row"><input data-ans="${esc(p.id)}" id="ans_${esc(p.id)}" maxlength="20" placeholder="e.g. 3/4" aria-label="Your answer to question ${i + 1}">
        ${p.hints?.length ? `<button class="secondary small" data-hint="${esc(p.id)}">Hint 1 of ${p.hints.length}</button>` : ""}
        <span id="pr_${esc(p.id)}"></span></div>
      <ol class="hints" id="hints_${esc(p.id)}"></ol>
      <details class="more-ways"><summary>More ways to answer</summary>
        <div class="row"><label class="inline" for="est_${esc(p.id)}">Estimate first: the answer is</label>
          <select data-est="${esc(p.id)}" id="est_${esc(p.id)}"><option value="">choose…</option>${Object.entries(BAND_LABEL).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select></div>
        <div class="row"><button class="secondary small" data-voice="${esc(p.id)}">${micLabel("Say your answer")}</button></div>
      </details></div>`).join("")}</div><div id="practiceOut"></div>`
    : emptyState("No practice yet", "Your teacher is preparing practice questions. Check back soon.");
  h += `<div id="practiceNext" aria-live="polite">${practiceNextHtml(skill)}</div>`;
  return h;
}
function secondHtml(d) {
  let h = "";
  if (d.status === "released") {
    h += `<p class="caption">Questions in a mixed order</p>
      <div class="questions" id="a2box">${answerInputs("a2", d.questions)}</div>
      <button id="reassessBtn">Submit second attempt</button><div id="reOut"></div>`;
  }
  if (d.plan) h += renderPlan(d.plan, d.plan_audio);
  if (d.recheck) {
    h += `<h3>One-week re-check</h3>` + (d.recheck.open
      ? `<div class="questions" id="rcbox">${answerInputs("rc", d.recheck.questions)}</div><button id="recheckBtn">Submit re-check</button><div id="rcOut"></div>`
      : `<p class="muted">Opens on ${new Date(d.recheck.due * 1000).toLocaleDateString()} for ${esc(d.recheck.skills.join(", "))}.</p>`);
  }
  if (d.recheck_result) h += `<h3>Re-check result</h3>` + Object.entries(d.recheck_result).map(([sk, r]) =>
    `<span class="chip ${r === "retained" ? "ok" : r === "relapsed" ? "bad" : "warn"}">${esc(sk)}: ${esc(r)}</span>`).join(" ");
  return h;
}
function wireResults(id, d, fb) {
  const box = $("#results");
  (fb?.explanations || []).forEach((e, i) => {
    const host = $(`#vis_${i}`), svg = host && SRMedia.drawVisual(e.visual);
    if (svg) host.appendChild(svg);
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
    CURRENT.lang = lang;
    await loadResults(id); refresh();
  })));
  $$("[data-simplify]", box).forEach((b) => b.addEventListener("click", () => busy(b, async () => {
    try { await api(`/api/learner/assessments/${id}/simplify`, { json: { skill_id: b.dataset.simplify } }); await loadResults(id); refresh(); }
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
      b.innerHTML = micLabel("Say your answer");
    });
    b.addEventListener("click", async () => {
      try { const was = rec.recording; await rec.toggle(); b.innerHTML = was ? micLabel("Say your answer") : STOP_LABEL; } catch { b.textContent = "No microphone"; }
    });
  });
  const list = $("#practiceList");
  if (list) practicePager(list, id);
  if ($("#a2box")) { wireQuestions($("#a2box")); pager($("#a2box"), { submit: $("#reassessBtn") }); }
  $("#reassessBtn")?.addEventListener("click", (ev) => busy(ev.target, async () => {
    if (!validateAnswers("a2", d.questions)) return;
    const { answers, meta } = collect("a2", d.questions);
    const fd = new FormData(); fd.append("answers", JSON.stringify(answers)); fd.append("meta", JSON.stringify(meta));
    const done = progressNotes($("#reOut"), ["Sending your second attempt…", "Checking your answers against the key…",
      "Comparing with your first attempt…", "Updating your learning plan…", "Almost done - thank you for waiting."]);
    try {
      const r = await api(`/api/learner/assessments/${id}/reassess`, { body: fd }); done();
      await loadResults(id); CURRENT.flash = notices(r.notices); nav("/results");
    } catch (e) { done(); $("#reOut").innerHTML = errBox(e); }
  }));
  if ($("#rcbox")) { wireQuestions($("#rcbox")); pager($("#rcbox"), { submit: $("#recheckBtn") }); }
  $("#recheckBtn")?.addEventListener("click", (ev) => busy(ev.target, async () => {
    const { answers } = collect("rc", d.recheck.questions);
    try { await api(`/api/learner/assessments/${id}/recheck`, { json: { responses: answers } }); await loadResults(id); nav("/results"); }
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
    CURRENT.data.mastery = r.mastery;
    updateRoute(r.mastery);
  }));
  $$("[data-ans]", list).forEach((inp) => inp.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter") { ev.preventDefault(); $("#checkPractice").click(); }
  }));
  const firstOpen = items.findIndex((it) => !$("[data-ans]", it).value);
  show(firstOpen < 0 ? 0 : firstOpen);
}

// ---------- Signature: the student's route, drawn like a metro line. Top to bottom: the quiz, one stop per gap,
// the second attempt and the re-check. Done stops are filled and joined by a solid line; the stop you are at says
// "You are here"; stops ahead are open circles on a dashed line. Hick's law: below it, ONE Continue button.
const STOP_SR = { done: "Done.", current: "You are here.", todo: "Coming up.", wait: "Waiting for your teacher." };
function journeyStops(d) {
  const route = CURRENT.route || [];
  const secure = route.filter((x) => x.state === "secure");
  const stops = [{ state: "done", title: "Quiz taken", short: `quiz taken (${d.score}/${d.out_of})`, go: d.learning_gaps ? "/results/gaps" : null, detail: secure.map((x) => x.name),
    note: `Score ${d.score}/${d.out_of}${secure.length ? ` · ${plural(secure.length, "skill")} already secure` : ""}` }];
  if (!d.learning_gaps) {
    return stops.concat([
      { state: "current", title: "Your teacher checks your work", note: "Nothing to do yet. Come back later." },
      { state: "todo", title: "Practise your gaps", note: "Opens after your teacher's review" },
      { state: "todo", title: "Second attempt", note: "Show what you fixed" }]);
  }
  const gaps = route.filter((x) => ["detour", "waiting", "fixed", "checked"].includes(x.state));
  gaps.forEach((x) => {
    const empty = x.state === "waiting" || (x.state === "detour" && x.fresh_items === 0);
    stops.push({ skill: x.skill_id, title: `Practise: ${x.name}`, label: `practise ${x.name}`, cta: "Start practice", short: `${x.name} fixed`, popped: CURRENT.justFixed.has(x.skill_id),
      state: x.state === "fixed" ? "done" : x.state === "detour" && !empty ? "todo" : "wait",
      note: x.state === "fixed" ? "Fixed: three right in a row" : empty ? "Your teacher is adding new questions"
        : x.state === "checked" ? "Look at this with your teacher" : x.fresh_items != null ? `${plural(x.fresh_items, "question")} left` : "Practise this skill",
      go: x.state === "checked" ? null : `/results/practice/${enc(x.skill_id)}` });
  });
  if (!gaps.length) stops.push({ state: "done", title: "No gaps to practise", note: "Every skill in this quiz is secure" });
  const re = d.status === "reassessed";
  stops.push({ state: re ? "done" : "todo", title: re ? "Second attempt and your plan" : "Take your second attempt", short: "second attempt", label: "take your second attempt", cta: "Start second attempt", go: "/results/second",
    note: re && d.plan ? `Score ${String(d.plan.score_change || "").replace("->", "→")}` : "Same skills, new order. Take it when you feel ready." });
  if (d.recheck || d.recheck_result) {
    stops.push({ state: d.recheck_result ? "done" : d.recheck?.open ? "todo" : "wait", title: "One-week re-check", short: "re-check", label: "do your one-week re-check", cta: "Start re-check", go: "/results/second",
      note: d.recheck_result ? "Done" : d.recheck?.open ? "Open now" : `Opens on ${new Date(d.recheck.due * 1000).toLocaleDateString()}` });
  }
  const here = stops.find((s) => s.state === "todo");
  if (here) here.state = "current";
  return stops;
}
function routeHtml(stops) {
  if (!stops?.length) return "";
  return `<ol class="metro" aria-label="Your route">${stops.map((s) => {
    const name = s.go ? `<a href="#${esc(s.go)}">${esc(s.title)}</a>` : esc(s.title);
    return `<li class="metro-stop ${s.state}${s.popped ? " just-fixed" : ""}"${s.state === "current" ? ' aria-current="step"' : ""}>
      <span class="metro-dot" aria-hidden="true">${s.state === "done" ? icon("check") : ""}</span>
      <span class="metro-text">${s.state === "current" ? `<span class="metro-here" aria-hidden="true">You are here</span>` : ""}
        <span class="metro-name"><span class="visually-hidden">${STOP_SR[s.state]} </span>${name}</span><span class="metro-note">${esc(s.note)}</span>
        ${s.detail?.length ? `<details class="metro-more"><summary>Show the secure skills</summary><ul>${s.detail.map((n) => `<li>${esc(n)}</li>`).join("")}</ul></details>` : ""}</span></li>`;
  }).join("")}</ol>`;
}
function nextStep(d) {
  const s = journeyStops(d).find((x) => x.state === "current" && x.go);
  return s ? { go: s.go, label: s.label } : null;
}
function nextHtml(d, text = null) {
  const n = nextStep(d);
  if (n) return `<a class="next-cta" href="#${esc(n.go)}"><span>${esc(text || `Continue: ${n.label}`)}</span>${icon("next")}</a>`;
  if (!d.learning_gaps) return "";
  const waiting = CURRENT.route.some((x) => x.state === "waiting" || (x.state === "detour" && x.fresh_items === 0));
  return `<div class="success"><span>${waiting ? "Your teacher is adding new questions for you. Check back soon."
    : "You are on track. Nothing more to do right now."}</span></div>`;
}
// On a practice page: once the skill (or every skill) is fixed, say so and offer the next step on the route.
function practiceNextHtml(skill) {
  const gaps = CURRENT.route.filter((x) => ["detour", "waiting", "fixed"].includes(x.state) && (!skill || x.skill_id === skill));
  if (!gaps.length || !gaps.every((x) => x.state === "fixed")) return "";
  return `<div class="success"><span>${skill ? "Skill fixed: three right in a row" : "Every skill on your route is fixed"}</span></div>${nextHtml(CURRENT.data)}`;
}
function updateRoute(mastery) {
  if (!CURRENT?.route) return;
  CURRENT.route.forEach((x) => {
    const m = mastery?.[x.skill_id];
    if (!m || !["detour", "waiting", "fixed"].includes(x.state)) return;
    const was = x.state;
    x.state = m.mastered ? "fixed" : m.out_of_items ? "waiting" : "detour";
    x.fresh_items = m.fresh_items;
    if (was !== "fixed" && x.state === "fixed") CURRENT.justFixed.add(x.skill_id);   // follow-through: pops in on the route
  });
  const box = $("#practiceNext");
  if (box) box.innerHTML = practiceNextHtml(location.hash.split("/results/practice/")[1] ? decodeURIComponent(location.hash.split("/results/practice/")[1]) : null);
}
async function refreshMastery(id) {
  try {
    const d = await api(`/api/learner/assessments/${id}`);
    CURRENT.data.mastery = d.mastery;
    updateRoute(d.mastery);
  } catch {}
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
    const to = T.after || "/t";
    T.after = null;
    nav(to);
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
$("#signOut").addEventListener("click", () => { PIN = ""; history.replaceState(null, "", `${location.pathname}#/t`); location.reload(); });

// ------------------------------------------------------------------ teacher: pages
// Home -> a feature page -> its parts, one page each, every page with its address, Back and a one-line purpose.
const T = { after: null, from: null, student: null };
let CLASSES = [];
let TREE = null;                                     // skill tree of the quiz the open attempt belongs to
const HOME = [["Home", "/t"]];
function showT(id) { $$(".t-page").forEach((p) => { p.hidden = p.id !== `page-${id}`; }); }
function tView(html) { $("#page-view").innerHTML = `<div class="view${ENTER ? " enter" : ""}">${html}</div>`; showT("view"); }
function markNav(path) {
  let best = null;
  $$(".t-nav[data-path]").forEach((b) => {
    const p = b.dataset.path;
    if ((path === p || path.startsWith(`${p}/`)) && (!best || p.length > best.dataset.path.length)) best = b;
  });
  $$(".t-nav[data-path]").forEach((b) => { if (b === best) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current"); });
}
$$(".t-nav[data-path]").forEach((b) => b.addEventListener("click", () => { T.from = null; nav(b.dataset.path); }));
// a student opened from the review queue goes back to the queue; opened from a class, back to the class
document.addEventListener("click", (ev) => { const a = ev.target.closest?.("a[data-from]"); if (a) T.from = a.dataset.from; });
const tError = (trail, title, e) => tView(pageTop({ trail, title }) + errBox(`${e.message || e}. Refresh the page to try again.`));

const fig = (label, value, tone = "") => `<span class="fig"><span class="fig-label">${esc(label)}</span><span class="fig-value num${tone ? ` ${tone}` : ""}">${value}</span></span>`;
const avg10 = (v) => (v == null ? "—" : `${v}/10`);
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const WAITING = ["awaiting_review", "practice_review"];
const statusChip = (st) => `<span class="chip${WAITING.includes(st) ? " warn" : ""}">${esc(STATUS[st] || st)}</span>`;
const toReview = (c) => c.waiting + (c.needs_practice || 0);

async function refreshClasses() {
  CLASSES = await api("/api/instructor/classes");
  const n = CLASSES.reduce((t, c) => t + toReview(c), 0);
  $("#reviewCount").textContent = n || "";
  $("#reviewCount").hidden = !n;
  $("#reviewCount").setAttribute("aria-label", `${plural(n, "submission")} waiting`);
  fillClassSelects();
  return CLASSES;
}

// ---------- Home: one card per thing a teacher does
// the most urgent first: reviews by attention, then students stuck in practice
const isStuck = (r) => !WAITING.includes(r.status) && (r.needs_practice || []).length > 0;
const queue = (rows) => rows.filter((r) => WAITING.includes(r.status) || isStuck(r))
  .sort((a, b) => (isStuck(a) - isStuck(b)) || (b.attention - a.attention) || (a.created - b.created));
const reviewHref = (r) => `#${esc(studentPath(r.class_id, r.student_uid || `name:${r.learner_alias}`))}/review/${esc(r.id)}${isStuck(r) ? "/3" : ""}`;
// Teacher home, one next step: the most urgent piece of work first, with one button; everything else below.
route("/t", async () => {
  let rows;
  try { [rows] = await Promise.all([api("/api/instructor/assessments"), refreshClasses()]); } catch (e) { tError([], "Teacher home", e); return; }
  const q = queue(rows), top = q[0];
  const now = top ? `<div class="do-now"><p class="caption">Do this now</p>
      <h3>${isStuck(top) ? `Add practice for ${esc(top.learner_alias)}` : `Review ${esc(top.learner_alias)}'s work`}</h3>
      <p>${esc(top.class_name)} · ${esc(top.quiz_title)} · ${isStuck(top) ? `stuck on ${esc(top.needs_practice.join(", "))}` : `submitted ${fmtDay(top.created)}`}${q.length > 1 ? ` · <a href="#/t/review">${plural(q.length - 1, "more")} waiting</a>` : ""}</p>
      <a class="button-link primary" data-from="review" href="${reviewHref(top)}">${isStuck(top) ? "Add practice" : "Start review"}</a></div>`
    : `<div class="do-now"><p class="caption">Do this now</p><h3>Nothing to review</h3><p>New submissions appear here as soon as students finish a quiz.</p></div>`;
  tView(pageTop({ title: "Teacher home", purpose: "The most urgent work is first. Everything else is below." }) + now +
    `<h3>Everything else</h3>` + fcards(
    fcard({ path: "/t/review", ic: "clipboard", title: "Review work", badge: q.length || "",
      desc: "Everything waiting for you, most urgent first. Each review is four short steps.",
      meta: q.length ? `<span class="tone-warn">${plural(q.length, "submission")} waiting</span>` : "Nothing waiting right now" }),
    fcard({ path: "/t/classes", ic: "grid", title: "My classes", desc: "Each class with its quizzes and students. Open a student to see marks, gaps and progress.",
      meta: plural(CLASSES.length, "class", "classes") }),
    fcard({ path: "/t/insights", ic: "chart", title: "Class insights", desc: "Which skills each class is missing, and which small groups to teach together." }),
    fcard({ path: "/t/setup", ic: "sliders", title: "Set up", desc: "Create a class, add its list of student IDs, or add a quiz." }),
    fcard({ path: "/t/help", ic: "help", title: "How SkillRoute works", desc: "The four steps from a quiz to a fixed skill, what the AI does, and what you decide." })));
});

// ---------- Review queue: everything waiting for the teacher, across classes
const studentPath = (cid, key) => `/t/classes/${enc(cid)}/students/${enc(key)}`;
route("/t/review", async () => {
  let rows;
  try { [rows] = await Promise.all([api("/api/instructor/assessments"), refreshClasses()]); }
  catch (e) { tError(HOME, "Review work", e); return; }
  // reviews first (most urgent first), then students stuck in practice who need new questions approved
  const stuck = isStuck, waiting = queue(rows);
  tView(pageTop({ trail: HOME, title: "Review work", purpose: "Work waiting for you, most urgent first. Open one: each review takes four short steps, and nothing reaches the student until you release it." }) +
    (waiting.length ? `<div class="tiles">${waiting.map((r) => `<a class="tile" data-from="review" href="${reviewHref(r)}">
      <span class="tile-top"><span class="tile-title">${esc(r.learner_alias)}</span>${stuck(r) ? '<span class="chip warn">Needs new practice</span>' : statusChip(r.status)}</span>
      <span class="caption">${esc(r.class_name)} · ${esc(r.quiz_title)}${r.student_uid ? ` · <span class="num">${esc(r.student_uid)}</span>` : ""}</span>
      <span class="figs">${fig("First attempt", esc(r.score))}${stuck(r) ? fig("Stuck on", esc(r.needs_practice.join(", "))) : fig("Attention", r.status === "awaiting_review" ? attention(r.attention) : "—")}${fig("Submitted", fmtDay(r.created))}</span></a>`).join("")}</div>`
      : emptyState("Nothing to review", "New submissions appear here. Ask students to take a quiz, then come back.")));
});

// ---------- Classes -> one class -> its quizzes or its students
const CLASSES_TRAIL = [...HOME, ["My classes", "/t/classes"]];
route("/t/classes", async () => {
  try { await refreshClasses(); } catch (e) { tError(HOME, "My classes", e); return; }
  tView(pageTop({ trail: HOME, title: "My classes", purpose: "Pick a class to see its quizzes and students.", action: `<a class="button-link" href="#/t/setup/create">${icon("plus")}<span>New class</span></a>` }) +
    (CLASSES.length ? `<div class="tiles">${CLASSES.map((c) => `<a class="tile" href="#/t/classes/${esc(enc(c.id))}">
      <span class="tile-top"><span class="tile-title">${esc(c.name)}</span>${toReview(c) ? `<span class="badge">${toReview(c)} to review</span>` : ""}</span>
      <span class="caption">${c.open ? "Open to any student ID" : `${plural(c.roster_size, "student")} on the class list`}</span>
      <span class="figs">${fig("Quizzes", c.quiz_count)}${fig("Submitted", c.submitted)}${fig("Average", avg10(c.average))}</span></a>`).join("")}</div>`
      : emptyState("No classes yet", "Create a class under Set up, then ask your students to open the Student page.")));
});
async function loadClass(cid) {
  const [c, rows] = await Promise.all([api(`/api/instructor/classes/${enc(cid)}`), api(`/api/instructor/assessments?class_id=${enc(cid)}`)]);
  return { c, rows, base: `/t/classes/${enc(cid)}`, trail: [...CLASSES_TRAIL, [c.name, `/t/classes/${enc(cid)}`]] };
}
route("/t/classes/:cid", async (cid) => {
  let k; try { k = await loadClass(cid); } catch (e) { tError(CLASSES_TRAIL, "Class", e); return; }
  const { c, rows, base } = k, students = groupStudents(rows);
  const waiting = rows.filter((r) => WAITING.includes(r.status) || (r.needs_practice || []).length).length;
  tView(pageTop({ trail: CLASSES_TRAIL, title: c.name, purpose: `${c.open ? "Open to any student ID" : `${plural(c.roster_size, "student")} on the class list`}. Open its students or quizzes below.` }) +
    fcards(
      fcard({ path: `${base}/students`, ic: "users", title: "Students", desc: "Every student's marks, gaps and progress, most urgent first.", primary: waiting > 0,
        meta: students.length ? `${plural(students.length, "student")}${waiting ? ` · <span class="tone-warn">${waiting} waiting</span>` : ""}` : "No submissions yet" }),
      fcard({ path: `${base}/quizzes`, ic: "file", title: "Quizzes", desc: "The quizzes this class can take. Open one to see who took it and how they did.", meta: plural(c.quiz_count, "quiz", "quizzes") }),
      fcard({ path: `/t/setup/quiz/${enc(cid)}`, ic: "plus", title: "Add a quiz", desc: "Give this class another quiz, with the default fractions content or your own files." }),
      fcard({ path: `/t/setup/edit/${enc(cid)}`, ic: "edit", title: "Edit class", desc: "Change the class name or its list of student IDs." })));
});
route("/t/classes/:cid/quizzes", async (cid) => {
  let k; try { k = await loadClass(cid); } catch (e) { tError(CLASSES_TRAIL, "Quizzes", e); return; }
  const { c, base, trail } = k;
  tView(pageTop({ trail, title: "Quizzes", purpose: `The quizzes students in ${c.name} can take. Open a quiz to see only the students who took it.`,
    action: `<a class="button-link" href="#/t/setup/quiz/${esc(enc(cid))}">${icon("plus")}<span>Add a quiz</span></a>` }) +
    (c.quizzes.length ? `<div class="tiles">${c.quizzes.map((q) => `<a class="tile" href="#${esc(base)}/quizzes/${esc(enc(q.id))}">
      <span class="tile-top"><span class="tile-title">${esc(q.title)}</span></span>
      <span class="caption">${esc(q.topic || "")} · ${plural(q.questions, "question")}</span>
      <span class="figs">${fig("Submitted", q.submitted)}${fig("Average", avg10(q.average))}${fig("Waiting", q.waiting, q.waiting ? "tone-warn" : "")}</span></a>`).join("")}</div>`
      : emptyState("No quizzes yet", "Add a quiz to this class. Students see it as soon as you add it.")));
});
function studentTiles(students, cid, idle = []) {
  return students.length || idle.length
    ? `<div class="tiles">${students.map((s) => `<a class="tile" data-from="class" href="#${esc(studentPath(cid, s.key))}">
      <span class="tile-top"><span class="tile-title">${esc(s.name)}</span>${statusChip(s.latest.status)}</span>
      <span class="caption">${s.uid ? `Student ID <span class="num">${esc(s.uid)}</span>` : "No student ID"}${s.items.length > 1 ? ` · ${s.items.length} attempts` : ""}</span>
      <span class="figs">${fig("First attempt", esc(s.latest.score))}${fig("Second", s.latest.score2 ? esc(s.latest.score2) : "—")}${s.attention ? fig("Attention", attention(s.attention)) : fig("Last active", fmtDay(s.last))}</span>
      ${studentAlerts(s) ? `<span class="tile-alerts">${studentAlerts(s)}</span>` : ""}</a>`).join("")}${
      idle.map((uid) => `<div class="tile idle"><span class="tile-title num">${esc(uid)}</span><span class="caption">Not started yet</span></div>`).join("")}</div>`
    : emptyState("No students yet", "Ask students to open the Student page, enter their name and student ID, and pick a quiz. They appear here, most urgent first.");
}
route("/t/classes/:cid/quizzes/:qid", async (cid, qid) => {
  let k; try { k = await loadClass(cid); } catch (e) { tError(CLASSES_TRAIL, "Quiz", e); return; }
  const { c, rows, base, trail } = k, q = c.quizzes.find((x) => x.id === qid);
  if (!q) { redirect(`${base}/quizzes`); return; }
  tView(pageTop({ trail: [...trail, ["Quizzes", `${base}/quizzes`]], title: q.title, purpose: "The students who took this quiz, most urgent first. Open one to review their work." }) +
    `<div class="stats">${stat("Submitted", q.submitted)}${stat("Average", avg10(q.average))}${stat("Waiting for review", q.waiting, q.waiting ? "warn" : "ok")}</div>` +
    studentTiles(groupStudents(rows.filter((r) => r.quiz_id === qid)), cid));
});
route("/t/classes/:cid/students", async (cid) => {
  let k; try { k = await loadClass(cid); } catch (e) { tError(CLASSES_TRAIL, "Students", e); return; }
  const { c, rows, trail } = k, students = groupStudents(rows);
  const seen = new Set(students.map((s) => s.uid));
  tView(pageTop({ trail, title: "Students", purpose: `Everyone in ${c.name}, most urgent first. Open a student to review their work and follow their progress.` }) +
    studentTiles(students, cid, (c.roster || []).filter((uid) => !seen.has(uid))));
});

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

// ---------- One student: a Home with the next step, then Review, Skill route, Practice and history, Attempts (one page each)
const SP = "/t/classes/:cid/students/:key";
async function withStudent(cid, key, draw) {
  let rows;
  try { rows = await api(`/api/instructor/assessments?class_id=${enc(cid)}`); } catch (e) { tError(CLASSES_TRAIL, "Student", e); return; }
  const s = groupStudents(rows).find((x) => x.key === key);
  if (!s) { redirect(`/t/classes/${enc(cid)}/students`); return; }
  let all;
  try { all = await Promise.all(s.items.map((r) => api(`/api/instructor/assessments/${r.id}`))); } catch (e) { tError(CLASSES_TRAIL, s.name, e); return; }
  const prev = T.student?.key === key && T.student?.classId === cid ? T.student : {};
  const S = T.student = { classId: cid, key, s, all, base: studentPath(cid, key), lastView: prev.lastView };
  S.trail = T.from === "review" ? [...HOME, ["Review work", "/t/review"]]
    : [...CLASSES_TRAIL, [all[0].class_name || "Class", `/t/classes/${enc(cid)}`], ["Students", `/t/classes/${enc(cid)}/students`]];
  S.inner = [...S.trail, [s.name, S.base]];
  TREE = all[0].skill_tree || CONFIG?.skill_tree;
  draw(S);
  refreshClasses().catch(() => {});
}
function todoCount(a) {
  if (a.status === "awaiting_review") return a.attempt1.findings.filter((f) => f.status === "pending").length || 1;
  if (a.status === "practice_review") return (a.practice || []).filter((p) => p.status === "pending").length || 1;
  return 0;
}
const NEXT = {
  awaiting_review: "Check the answers, then confirm or reject each diagnosed misconception.",
  practice_review: "Approve or reject the generated practice, then release it to the student.",
  released: "Released. Waiting for the student to practise and take the second attempt.",
  reassessed: "Complete. Check the updated learning plan and any stuck or re-check alerts.",
};
route(SP, (cid, key) => withStudent(cid, key, (S) => {
  const s = S.s, latest = S.all[0], open = S.all.find((a) => WAITING.includes(a.status));
  const stuck = s.items.find((r) => !WAITING.includes(r.status) && (r.needs_practice || []).length);
  const m1 = latest.attempt1, m2 = latest.attempt2, diff = m2 ? m2.score - m1.score : 0;
  const mastery = Object.entries(latest.mastery || {});
  const next = open ? NEXT[open.status] : stuck ? `Stuck on ${stuck.needs_practice.join(", ")}: add and approve new practice questions.` : NEXT[latest.status];
  const go = open ? `${S.base}/review/${open.id}` : stuck ? `${S.base}/review/${stuck.id}/3` : "";
  tView(pageTop({ trail: S.trail, title: s.name, purpose: `${s.uid ? `Student ID ${s.uid} · ` : ""}${plural(S.all.length, "attempt")}. Start with the next step, or open any part of the report below.` }) +
    `<div class="stats">${stat("Marks", m2 ? `${m1.score}/${m1.out_of} → ${m2.score}/${m2.out_of}` : `${m1.score}/${m1.out_of}`, "",
      { wide: true, sub: m2 ? `<span class="tone-${diff > 0 ? "ok" : diff < 0 ? "bad" : ""}">${signed(diff)} vs first attempt</span>` : "First attempt · second attempt not taken yet" })}${
      stat("Learning gaps", (latest.gaps || []).length, (latest.gaps || []).length ? "warn" : "ok")}${
      stat("Skills mastered", mastery.length ? `${mastery.filter(([, v]) => v.mastered).length} of ${mastery.length}` : "—")}</div>` +
    `<div class="next-step"><b>Next step</b><p>${esc(next || "")}</p>${go ? `<a class="button-link primary" href="#${esc(go)}">${open?.status === "awaiting_review" ? "Start review" : "Continue review"}</a>` : ""}</div>` +
    fcards(
      fcard({ path: `${S.base}/review`, ic: "clipboard", title: "Review work", badge: open ? todoCount(open) : "",
        desc: "Four short steps: check the answers, confirm misconceptions, approve practice, release to the student.",
        meta: open ? `<span class="tone-warn">${esc(STATUS[open.status])}</span>` : "Nothing waiting: open to see past reviews" }),
      fcard({ path: `${S.base}/route`, ic: "route", title: "Skill route", desc: "Each skill from the first attempt to the second. Highlighted rows still need work." }),
      fcard({ path: `${S.base}/history`, ic: "clock", title: "History", desc: "Every attempt, the confirmed gaps, practice progress, the learning plan and the audit log.", meta: plural(S.all.length, "attempt") })));
}));
route(`${SP}/history`, (cid, key) => withStudent(cid, key, (S) => {
  const all = S.all, latest = all[0], gaps = latest.gaps || [];
  tView(pageTop({ trail: S.inner, title: "History", purpose: "Every attempt and the confirmed gaps first; practice, the learning plan and the audit log below." }) +
    `<h3>Learning gaps</h3>` + (gaps.length ? gaps.map((g) => `<div class="item"><b>${esc(skillName(g.skill_id))}</b> <span class="caption">${esc(g.skill_id)}</span>
      <p class="meta">${esc(g.misconception_desc || "Practise this skill")}${g.root_prerequisites?.length ? ` · prerequisite gap ${esc(g.root_prerequisites.join(", "))}` : ""}</p></div>`).join("")
    : latest.status === "awaiting_review" ? emptyState("Not reviewed yet", "Review the diagnosis first; confirmed gaps appear here.")
    : emptyState("No learning gaps", "Every answer in this attempt was correct or no misconception was confirmed.")) +
    `<h3>Attempts</h3><div class="scroll"><table><tr><th>Date</th><th>Quiz</th><th>First attempt</th><th>Second attempt</th><th>Status</th><th><span class="visually-hidden">Open</span></th></tr>${all.map((a) =>
    `<tr><td class="num">${fmtDate(a.created)}</td><td>${esc(a.quiz_title || "")}</td><td class="num">${a.attempt1.score}/${a.attempt1.out_of}</td><td class="num">${a.attempt2 ? `${a.attempt2.score}/${a.attempt2.out_of}` : '<span class="muted">—</span>'}</td>
     <td>${statusChip(a.status)}</td><td><a href="#${esc(S.base)}/review/${esc(a.id)}">Open review</a></td></tr>`).join("")}</table></div>` +
    `<h3>Practice, plan and audit log</h3>` + studentHistory(latest));
}));
route(`${SP}/route`, (cid, key) => withStudent(cid, key, (S) => {
  const r = skillRoute(S.all[0]);
  tView(pageTop({ trail: S.inner, title: "Skill route", purpose: "First attempt to second, skill by skill. Highlighted rows still need work." }) +
    (r || emptyState("No skills to show yet", "The route appears once the student has answered at least one question.")));
}));
// Review: four steps, each its own address (…/review/<attempt>/<step>), so Back goes to the previous step.
route(`${SP}/review`, (cid, key) => withStudent(cid, key, (S) => {
  const a = S.all.find((x) => WAITING.includes(x.status)) || S.all[0];
  redirect(`${S.base}/review/${a.id}/${(WIZ_START[a.status] ?? 0) + 1}`);
}));
route(`${SP}/review/:aid`, (cid, key, aid) => withStudent(cid, key, (S) => {
  const a = S.all.find((x) => x.id === aid) || S.all[0];
  redirect(`${S.base}/review/${a.id}/${(WIZ_START[a.status] ?? 0) + 1}`);
}));
route(`${SP}/review/:aid/:step`, (cid, key, aid, step) => withStudent(cid, key, (S) => {
  const a = S.all.find((x) => x.id === aid);
  if (!a) { redirect(`${S.base}/review`); return; }
  TREE = a.skill_tree || CONFIG?.skill_tree;
  const at = Math.min(Math.max(0, (parseInt(step, 10) || 1) - 1), WIZ_MAX[a.status] ?? 0);
  if (String(at + 1) !== step) history.replaceState(null, "", `${location.pathname}#${S.base}/review/${a.id}/${at + 1}`);
  S.wiz = at;
  tView(pageTop({ trail: S.inner, title: "Review work", purpose: "Four short steps. Nothing reaches the student until you release it in step 4." }) + reviewWizard(a));
  wireReview(a);
}));
const reviewPath = (a, step) => `${T.student.base}/review/${a.id}/${step}`;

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
  const box = $("#page-view");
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
  $$("[data-wiz]", box).forEach((b) => b.addEventListener("click", () => nav(reviewPath(a, +b.dataset.wiz + 1))));
  $("#attemptPick")?.addEventListener("change", (ev) => nav(`${T.student.base}/review/${ev.target.value}`));
  $$("[data-fid] .fs", box).forEach((sel) => sel.addEventListener("change", () => {
    sel.closest("[data-fid]").querySelector(".fm").innerHTML = misOptions(sel.value, null);
  }));
  $$("[data-addmis]", box).forEach((b) => b.addEventListener("click", () => busy(b, async () => {
    const m = JSON.parse(b.dataset.addmis);
    try { await api("/api/instructor/misconceptions", { json: { skill_id: m.skill_id, id: m.id, description: m.description, quiz_id: a.quiz_id } }); await refresh(); }
    catch (e) { out(e, b); }
  })));
  $("#confirmFindings")?.addEventListener("click", (ev) => busy(ev.target, async () => {
    const decisions = $$("[data-fid]", box).map((row) => ({
      id: row.dataset.fid, action: row.querySelector("input[type=radio]:checked").value,
      skill_id: row.querySelector(".fs").value, misconception_id: row.querySelector(".fm").value,
    }));
    const done = progressNotes($("#detailOut"), ["Saving your decisions…", "Writing practice questions for each confirmed gap…",
      "Checking every answer in code…", "Almost done…"]);
    try { await api(`/api/instructor/assessments/${a.id}/findings`, { json: { decisions } }); done(); nav(reviewPath(a, 3)); }
    catch (e) { done(); out(e, ev.target); }
  }));
  const decide = (b, id, action) => busy(b, async () => {
    try { await api(`/api/instructor/assessments/${a.id}/practice`, { json: { decisions: [{ id, action }] } }); await refresh(); } catch (e) { out(e, b); }
  });
  $$("[data-approve]", box).forEach((b) => b.addEventListener("click", () => decide(b, b.dataset.approve, "approve")));
  $$("[data-reject]", box).forEach((b) => b.addEventListener("click", () => decide(b, b.dataset.reject, "reject")));
  $$("[data-regen]", box).forEach((b) => b.addEventListener("click", () => busy(b, async () => {
    try { await api(`/api/instructor/assessments/${a.id}/practice/regenerate`, { json: { skill_id: b.dataset.regen } }); await refresh(); } catch (e) { out(e, b); }
  })));
  $("#releaseBtn")?.addEventListener("click", (ev) => busy(ev.target, async () => {
    const done = progressNotes($("#detailOut"), ["Writing the explanations…", "Checking them against the practice answers…",
      "Recording the audio version…", "Almost done…"]);
    try { await api(`/api/instructor/assessments/${a.id}/release`, { method: "POST" }); done(); nav(reviewPath(a, 4)); }
    catch (e) { done(); out(e, ev.target); }
  }));
}

// ---------- Class insights: a page of three cards, each view its own page
const INS = {
  heat: ["Skill heatmap", "Which skills each student is missing, and which small groups to teach together.", "target"],
  dis: ["AI and your decisions", "Every time you changed or rejected the AI's diagnosis. Use it to judge how far to trust the AI.", "compare"],
  usage: ["AI usage", "Tokens and time per prompt version and model, to keep cost and speed in check.", "gauge"],
};
const insCard = (k, primary = false) => fcard({ path: `/t/insights/${k}`, ic: INS[k][2], title: INS[k][0], desc: INS[k][1], primary });
route("/t/insights", () => tView(pageTop({ trail: HOME, title: "Class insights", purpose: "See which skills each class is missing, so you know what to reteach and to whom." }) +
  fcards(insCard("heat", true)) +
  `<h3>For the project team</h3><p class="caption">How well the AI did and what it cost. Most teachers can skip these.</p>` + fcards(insCard("dis"), insCard("usage"))));
route("/t/insights/:part", async (part) => {
  const p = INS[part];
  if (!p) { redirect("/t/insights"); return; }
  $(`#page-ins-${part} .page-top`).innerHTML = pageTop({ trail: [...HOME, ["Class insights", "/t/insights"]], title: p[0], purpose: p[1] });
  showT(`ins-${part}`);
  if (!CLASSES.length) await refreshClasses().catch(() => {});
  ({ heat: loadHeat, dis: loadDis, usage: loadUsage })[part]();
});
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

// ---------- Set up: classes, class lists, quizzes, default content
function fillClassSelects() {
  const opts = CLASSES.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join("");
  ["#editClass", "#quizClass"].forEach((sel) => { const v = $(sel).value; $(sel).innerHTML = opts; if (v && CLASSES.some((c) => c.id === v)) $(sel).value = v; });
  const hv = $("#heatClass").value;
  $("#heatClass").innerHTML = `<option value="">All classes</option>${opts}`;
  if (CLASSES.some((c) => c.id === hv)) $("#heatClass").value = hv;
}
// ---------- Set up: a page of cards; creating a class, editing one, adding a quiz and the default content are pages of their own
const SETUP = {
  create: ["Create a class", "Name the class and paste its student IDs. Students on the list can then start the class's quizzes.", "plus"],
  edit: ["Edit a class", "Change a class name or replace its list of student IDs.", "edit"],
  quiz: ["Add a quiz", "Give a class another quiz. Students in the class see it as soon as you add it.", "file"],
  content: ["Default content", "The skill tree and answer keys that quizzes with the default content use.", "database"],
};
route("/t/setup", () => tView(pageTop({ trail: HOME, title: "Set up", purpose: "Create classes, add their student lists and add quizzes. Do these once at the start of a term." }) +
  fcards(...["create", "edit", "quiz"].map((k) => fcard({ path: `/t/setup/${k}`, ic: SETUP[k][2], title: SETUP[k][0], desc: SETUP[k][1] })))));
route("/t/setup/:part", (part) => setupPage(part));
route("/t/setup/:part/:cid", (part, cid) => setupPage(part, cid));
async function setupPage(part, cid = null) {
  const p = SETUP[part];
  if (!p) { redirect("/t/setup"); return; }
  try { await refreshClasses(); } catch (e) { $(`#page-setup-${part} .page-top`).innerHTML = errBox(e); }
  const cls = cid && CLASSES.find((c) => c.id === cid);
  if (cls) { $("#editClass").value = cid; $("#quizClass").value = cid; }
  const trail = cls ? [...CLASSES_TRAIL, [cls.name, `/t/classes/${enc(cid)}`]]
    : [...HOME, ["Set up", "/t/setup"], ...(part === "content" ? [["Add a quiz", "/t/setup/quiz"]] : [])];
  $(`#page-setup-${part} .page-top`).innerHTML = pageTop({ trail, title: p[0], purpose: p[1] });
  ["#createClassOut", "#saveClassOut", "#addQuizOut"].forEach((s) => { if (ENTER) $(s).innerHTML = ""; });
  if (part === "edit") await loadEditClass();
  showT(`setup-${part}`);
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
    $("#createClassOut").innerHTML = `<div class="success"><span>Created <b>${esc(d.name)}</b> ${d.roster_size ? `with ${plural(d.roster_size, "student ID")}` : "open to any student ID"}. It has the default quiz. <a href="#/t/classes/${esc(enc(d.id))}">Open the class</a> or <a href="#/t/setup/quiz/${esc(enc(d.id))}">add another quiz</a>.</span></div>${skipped(d)}`;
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

// ---------- How SkillRoute works: the whole idea on one page, in plain words
route("/t/help", () => tView(pageTop({ trail: HOME, title: "How SkillRoute works",
  purpose: "SkillRoute finds why a student got an answer wrong, and gives practice for exactly that. The AI suggests; you decide." }) + `
  <h3>The four steps</h3>
  <ol class="how-steps">
    <li><span><b>The student takes a quiz.</b> One question at a time. For each answer they say how sure they are. They can add a photo of their working and say how they solved it.</span></li>
    <li><span><b>The AI suggests, you decide.</b> Answers are marked against your key in code. A rule detector and the AI suggest why each wrong answer went wrong (the misconception), quoting the student's own work as evidence. You confirm, change or reject each one.</span></li>
    <li><span><b>Practice on a route.</b> For each confirmed gap the AI writes practice questions; code works out every answer and blocks any it cannot check. You approve them and release. The student sees a route with one stop per gap; three right in a row fixes a skill.</span></li>
    <li><span><b>Second attempt and plan.</b> The same skills in a new order. SkillRoute compares both attempts and writes an updated learning plan. A student who keeps getting a skill wrong is flagged to you as stuck.</span></li>
  </ol>
  <h3>Who does what</h3>
  <div class="grid2 who-does">
    <div class="item"><b>The AI (through Nexus)</b><ul><li>Reads the handwritten working and the spoken reflection</li><li>Suggests a misconception for each wrong answer, with evidence</li><li>Writes practice questions, hints and explanations</li></ul></div>
    <div class="item"><b>You</b><ul><li>Confirm, change or reject every suggested misconception</li><li>Approve or reject every practice question</li><li>Decide when the student sees anything</li></ul></div>
    <div class="item"><b>Code, never the AI</b><ul><li>Marks every answer against your answer key</li><li>Solves every practice question and blocks unverified ones</li><li>Keeps a tamper-evident audit log of every decision</li></ul></div>
    <div class="item"><b>The student</b><ul><li>Sees nothing until you release it</li><li>Follows their route: gaps, practice, second attempt</li><li>Can read or listen to explanations, in English or Hindi</li></ul></div>
  </div>
  <h3>What each page is for</h3>
  <dl class="terms">
    <dt><a href="#/t/review">Review work</a></dt><dd>Everything waiting for you, most urgent first. Each review is four steps: check answers, confirm misconceptions, approve practice, release.</dd>
    <dt><a href="#/t/classes">My classes</a></dt><dd>Each class, its quizzes and its students. Open a student for their marks, skill route, practice and history.</dd>
    <dt><a href="#/t/insights">Class insights</a></dt><dd>A heatmap of missing skills with suggested small groups, where you disagreed with the AI, and AI usage.</dd>
    <dt><a href="#/t/setup">Set up</a></dt><dd>Create classes, add lists of student IDs, add quizzes, and change the default questions.</dd>
  </dl>
  <h3>Words used in the app</h3>
  <dl class="terms">
    <dt>Misconception</dt><dd>The wrong idea behind a mistake, for example adding the bottom numbers of two fractions.</dd>
    <dt>Learning gap</dt><dd>A skill with a confirmed misconception. Only confirmed gaps get practice.</dd>
    <dt>Route and detour</dt><dd>What the student sees: one stop per gap, then the second attempt. A gap is a detour until it is fixed.</dd>
    <dt>Mastered</dt><dd>Three correct answers in a row on a skill. Each question counts once; a question whose answer was shown no longer counts.</dd>
    <dt>Stuck</dt><dd>The student keeps missing a skill or has run out of new questions. Add and approve new practice for them.</dd>
    <dt>Re-check</dt><dd>A short quiz one week later on the fixed skills, to see if the learning lasted.</dd>
    <dt>Injection flag</dt><dd>Text in the student's photo or recording that tries to give the AI instructions. It is ignored and shown to you.</dd>
  </dl>`));

// ------------------------------------------------------------------ init
// Shared school computers: the last results open only for the student ID that submitted them, never on page load.
async function showOwnResults() {
  let saved = null;
  try { saved = JSON.parse(store.get("sr_last") || "null"); } catch { saved = null; }
  if (saved?.uid && saved.uid === LEARNER.student_uid && ID_RE.test(saved.id || "")) {
    $("#lookupId").value = saved.id;
    try { await loadResults(saved.id); } catch { CURRENT = null; }
  } else {
    if (saved) store.set("sr_last", "");               // someone else's (or an old-format) ID: forget it
    CURRENT = null; $("#lookupId").value = ""; clearFieldError($("#lookupId")); $("#results").innerHTML = "";
  }
}
const fromUrl = new URLSearchParams(location.search).get("a");
// keep the ID out of the address bar, browser history and screenshots (the page address after # stays)
if (location.search) history.replaceState(null, "", location.pathname + location.hash);
renderRoute({ first: true });
if (fromUrl) showResults(fromUrl);
