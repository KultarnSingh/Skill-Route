<<<<<<< HEAD
"use strict";
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch {} } };
const sess = {
  get(k) { try { return JSON.parse(sessionStorage.getItem(k) || "null"); } catch { return null; } },
  set(k, v) { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch {} },
  del(k) { try { sessionStorage.removeItem(k); } catch {} },
};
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
// the teacher menu runs from under the top bar to the bottom of the window, so it needs the bar's height (it wraps on small screens)
const setHeaderHeight = () => document.documentElement.style.setProperty("--header-h", `${$("header").offsetHeight}px`);
new ResizeObserver(setHeaderHeight).observe($("header"));
setHeaderHeight();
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
const fmtDate = (ts) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(ts * 1000));
const fmtDay = (ts) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" }).format(new Date(ts * 1000));
const fmtTime = (ts) => new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" }).format(new Date(ts * 1000));
const KIND_LABEL = { std: "Practice", mistake: "Find the mistake", compare: "Who is right?" };

// ------------------------------------------------------------------ pages: every screen has its own address (#/...), so Back works
// Like a phone's Settings app: a Home of cards, each card opens its own page, and every page starts by saying what it is for.
const ROUTES = [];
const route = (pattern, fn) => ROUTES.push([new RegExp(`^${pattern.replace(/:\w+/g, "([^/]+)")}/?$`), fn]);
const enc = encodeURIComponent;
const LAST = { learner: "/", instructor: "/t" };       // the header tabs return to the page you left
let ENTER = true;
let SEQ = 0;                                           // counts page opens: a slow page checks it before painting
const stale = (seq) => seq !== SEQ;                                      // fade a page in only when it is a new page, not after every click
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
  if (!teacher && PIN) { lockTeacher(); return; }     // leaving for the student view locks the teacher area
  if (teacher) {
    if (!PIN) { T.after = path; $("#signinCard").hidden = false; $("#instrBody").hidden = true; return; }
    markNav(T.from === "review" && path.includes("/students/") ? "/t" : path);
  }
  const hit = ROUTES.find(([re]) => re.test(path));
  if (!hit) { redirect(teacher ? "/t" : "/"); return; }
  if (!teacher && path !== "/") await hydrateStudentSession(path);
  SEQ += 1;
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
function saveQuizDraft(root, at) {
  if (!QUIZ_ID || root.closest("#a2box, #rcbox") || root.id !== "quizQuestions") return;
  const { answers, meta } = collect("a1", QUESTIONS);
  sess.set("sr_sess_quiz", {
    quiz_id: QUIZ_ID, title: $("#quizTitle").textContent || "Quiz",
    class_name: $("#quizWho").textContent.split(" · ").slice(1).join(" · "),
    answers, meta, at: at ?? (root._pager?.at?.() || 0),
  });
}
function wireQuestions(root) {
  $$(".q", root).forEach((row) => {
    const key = row.dataset.prefix + ":" + row.dataset.qid;
    const inp = $("input", row);
    inp.addEventListener("blur", () => { const why = answerProblem(inp.value.trim()); if (why) fieldError(inp, why); });
    inp.addEventListener("focus", () => { if (!TIMES[key]) TIMES[key] = { start: performance.now(), last: null }; });
    inp.addEventListener("input", () => { if (!TIMES[key]) TIMES[key] = { start: performance.now() }; TIMES[key].last = performance.now(); saveQuizDraft(root); });
    $$(".chipbtn", row).forEach((b) => b.addEventListener("click", () => {
      $$(".chipbtn", row).forEach((x) => { x.classList.toggle("on", x === b); x.setAttribute("aria-pressed", String(x === b)); });
      row.dataset.conf = b.dataset.conf;
      saveQuizDraft(root);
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
    saveQuizDraft(root, at);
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
  root._pager = { show, at: () => at, toInput: (inp) => show(qs.indexOf(inp.closest(".q"))) };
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
async function loadQuiz(qid, draft = null, className = "") {
  const d = await api(`/api/quiz?quiz_id=${encodeURIComponent(qid)}`);
  QUIZ_ID = d.quiz_id;
  QUESTIONS = d.questions;
  $("#quizTitle").textContent = d.title || "Quiz";
  const box = $("#quizQuestions");
  // a fresh quiz: drop the previous pager, answers, timings, photo and recording
  if (box.previousElementSibling?.classList.contains("pager-head")) box.previousElementSibling.remove();
  if (box.nextElementSibling?.classList.contains("pager-nav")) box.nextElementSibling.remove();
  Object.keys(TIMES).filter((k) => k.startsWith("a1:")).forEach((k) => { delete TIMES[k]; });
  ["#image", "#audio"].forEach((sel) => { $(sel).value = ""; });
  photoFile = null; recordedFile = null; $("#imgCheck").textContent = ""; $("#recState").textContent = "";
  $("#submitOut").innerHTML = "";
  box.innerHTML = answerInputs("a1", QUESTIONS);
  wireQuestions(box);
  if (draft) {
    Object.entries(draft.answers || {}).forEach(([k, v]) => { const inp = $(`#a1_${CSS.escape(k)}`); if (inp) inp.value = v; });
    Object.entries(draft.meta || {}).forEach(([k, m]) => {
      const row = document.querySelector(`.q[data-prefix="a1"][data-qid="${CSS.escape(k)}"]`);
      if (row && m?.conf) {
        row.dataset.conf = m.conf;
        $$(".chipbtn", row).forEach((x) => { const on = x.dataset.conf === m.conf; x.classList.toggle("on", on); x.setAttribute("aria-pressed", String(on)); });
      }
    });
  }
  const pg = pager(box, { final: $("#workStep") });
  if (draft?.at) pg.show(draft.at);
  if (LEARNER) {
    const cname = className || draft?.class_name || "";
    $("#quizWho").textContent = `${LEARNER.name}${cname ? ` · ${cname}` : ""}`;
    $("#quizCrumb").textContent = $("#quizTitle").textContent;
    saveQuizDraft(box, draft?.at || 0);
  }
}

// ------------------------------------------------------------------ student pages: start -> choose a quiz -> quiz -> submitted -> results
const UID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,19}$/;
let LEARNER = null, SUBMITTED = null;
function showS(id) { $$(".s-page").forEach((p) => { p.hidden = p.id !== `s-${id}`; }); }
// Shared computers: opening the start page forgets the last student, so the next one can't open their results.
function forgetStudent() {
  LEARNER = null; CURRENT = null; SUBMITTED = null; QUIZ_ID = null;
  ["#alias", "#uid", "#lookupId"].forEach((sel) => { $(sel).value = ""; });
  $("#results").innerHTML = "";
  try { ["sr_sess_learner", "sr_sess_quiz", "sr_sess_submitted", "sr_sess_current"].forEach((k) => sessionStorage.removeItem(k)); } catch {}
}
function getQuizHistory(uid) {
  if (!uid) return [];
  let list = [];
  try { list = JSON.parse(store.get("sr_history") || "[]"); } catch { list = []; }
  if (!Array.isArray(list)) list = [];
  let last = null;
  try { last = JSON.parse(store.get("sr_last") || "null"); } catch { last = null; }
  if (last?.uid && last.uid === uid && ID_RE.test(last.id || "") && !list.some((x) => x && x.id === last.id)) {
    list.unshift({ id: last.id, uid: last.uid, quiz_id: last.quiz_id || "", title: last.title || "Quiz", score: last.score, out_of: last.out_of, created: last.created || Math.floor(Date.now() / 1000) });
  }
  return list.filter((x) => x && x.uid === uid && ID_RE.test(x.id || ""));
}
function saveQuizHistory(entry) {
  let list = [];
  try { list = JSON.parse(store.get("sr_history") || "[]"); } catch { list = []; }
  if (!Array.isArray(list)) list = [];
  list = [entry, ...list.filter((x) => x && x.id !== entry.id)].slice(0, 50);
  store.set("sr_history", JSON.stringify(list));
}
function quizHistoryHtml(uid) {
  const hist = getQuizHistory(uid);
  if (!hist.length) return "";
  return `<div class="history-box"><h3>Your quiz history</h3><div class="history-list">${hist.map((h) =>
    `<div class="history-row"><div><b>${esc(h.title || "Quiz")}</b><br><span class="caption num">${h.score != null ? `Score ${h.score}/${h.out_of} · ` : ""}${h.created ? fmtDate(h.created) : ""}</span></div>
      <button type="button" class="secondary small" data-open-res="${esc(h.id)}">Open results</button></div>`).join("")}</div></div>`;
}
async function hydrateStudentSession(path) {
  if (!LEARNER) {
    const l = sess.get("sr_sess_learner");
    if (l?.student_uid) {
      LEARNER = l;
      $("#alias").value = l.name || "";
      $("#uid").value = l.student_uid || "";
      $("#whoName").textContent = l.name || "";
      $("#whoUid").textContent = `Student ID ${l.student_uid}`;
    }
  }
  if (path === "/quizzes" && LEARNER) {
    if (!CURRENT) await showOwnResults();
    renderQuizCards();
  }
  if (path === "/quiz" && !QUIZ_ID) {
    const draft = sess.get("sr_sess_quiz");
    if (draft?.quiz_id) {
      try { await loadQuiz(draft.quiz_id, draft, draft.class_name || ""); } catch { sess.del("sr_sess_quiz"); }
    }
  }
  if (path === "/submitted" && !SUBMITTED) {
    const s = sess.get("sr_sess_submitted");
    if (s?.id) { SUBMITTED = s; renderSubmitted(s); }
  }
  if (path.startsWith("/results") && !CURRENT) {
    const cur = sess.get("sr_sess_current");
    if (cur?.id && ID_RE.test(cur.id)) {
      $("#lookupId").value = cur.id;
      try { await loadResults(cur.id, cur.lang || "en"); } catch { CURRENT = null; }
    }
  }
}
route("/", () => { forgetStudent(); showS("start"); });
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
    sess.set("sr_sess_learner", LEARNER);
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
    : emptyState("No quiz yet", "Ask your teacher to add a quiz to your class, then press Change and try again.")}`).join("") +
    quizHistoryHtml(LEARNER.student_uid);
  $$("[data-quiz]", $("#quizCards")).forEach((b) => b.addEventListener("click", () => busy(b, async () => {
    try { await loadQuiz(b.dataset.quiz, null, b.dataset.className); }
    catch (e) { b.insertAdjacentHTML("afterend", errBox(`${e.message}. Press Change and try again.`)); return; }
    nav("/quiz");
    $("#quizQuestions")._pager?.show(0);
  })));
  $$("[data-open-res]", $("#quizCards")).forEach((b) => b.addEventListener("click", () => showResults(b.dataset.openRes)));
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
  fd.append("note", "");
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
    const qtitle = $("#quizTitle").textContent || "Quiz";
    store.set("sr_last", JSON.stringify({ id: d.id, uid: LEARNER.student_uid, quiz_id: QUIZ_ID || "", title: qtitle, score: d.score, out_of: d.out_of, created: Math.floor(Date.now() / 1000) }));
    saveQuizHistory({ id: d.id, uid: LEARNER.student_uid, quiz_id: QUIZ_ID || "", title: qtitle, score: d.score, out_of: d.out_of, created: Math.floor(Date.now() / 1000) });
    sess.del("sr_sess_quiz");
    $("#lookupId").value = d.id;
    QUIZ_ID = null;                                     // Back from the next page cannot send the same quiz twice
    SUBMITTED = d;
    sess.set("sr_sess_submitted", d);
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
  return `<div class="item" data-exp="${esc(e.skill_id)}">
    <b>${esc(e.skill_name)}</b>
    <p>${esc(e.text)}</p>
    ${(e.simplified || []).map((s, i) => `<p class="simpler"><span class="chip">Simpler ${i + 1}</span> ${esc(s)}</p>`).join("")}
    <div class="vis-wrap" id="vis_${idx}"></div>
    ${steps.length ? `<details class="more-help"><summary>See a worked example</summary><ol class="steps">${steps.map((s, i) => s.hidden
      ? `<li><button class="secondary small" data-reveal="${idx}_${i}">Try this step yourself, then tap to check</button><span class="hidden-step" id="step_${idx}_${i}" hidden>${esc(s.text)}</span></li>`
      : `<li>${esc(s.text)}</li>`).join("")}</ol></details>` : ""}</div>`;
}
const ID_RE = /^[a-f0-9]{32}$/;
async function loadResults(id, lang = null) {
  const d = await api(`/api/learner/assessments/${enc(id)}`);
  const same = CURRENT && CURRENT.id === id;
  const chosenLang = lang || (same ? CURRENT.lang : "en");
  CURRENT = { id, data: d, lang: chosenLang, flash: same ? CURRENT.flash : "",
    route: (d.route || []).map((x) => ({ ...x })), justFixed: same ? CURRENT.justFixed : new Set() };
  sess.set("sr_sess_current", { id, lang: chosenLang });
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
  if (LEARNER?.student_uid) h += quizHistoryHtml(LEARNER.student_uid);
  h += `<p class="caption">Not you? <a href="#/">Start again with your own student ID</a>.</p>`;
  return h;
}
function gapsHtml(d, fb, audio, lang) {
  let h = `<p class="label-ai">${esc(d.ai_label)}</p>`;
  h += `<div class="row lang-row"><span class="caption">Read in</span>
    <button class="secondary small ${lang === "en" ? "on" : ""}" data-lang="en" aria-pressed="${lang === "en"}">English</button>
    <button class="secondary small ${lang === "hi" ? "on" : ""}" data-lang="hi" aria-pressed="${lang === "hi"}" lang="hi">हिंदी</button></div>`;
  h += `<h3>What went wrong</h3>` + (d.learning_gaps.length ? d.learning_gaps.map((g) =>
    `<div class="item"><b>${esc(g.skill)}</b><br>${esc(g.gap)}<br><span class="muted">Seen in: ${g.evidence.map((e) => `“${esc(e)}”`).join(", ")}</span></div>`).join("")
    : `<div class="success">No learning gaps found in this attempt.</div>`);
  if (fb?.explanations?.length) h += `<h3>Explanations</h3>` + fb.explanations.map(explanationHtml).join("");
  if (audio) h += `<h3>Listen</h3><audio controls src="/api/audio/${esc(audio)}"></audio>`;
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
      </div>`).join("")}</div><div id="practiceOut"></div>`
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
    await loadResults(id, lang); refresh();
  })));
  $$("[data-open-res]", box).forEach((b) => b.addEventListener("click", () => showResults(b.dataset.openRes)));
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
    const est = "";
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
// Shared computers: the teacher area locks after 15 minutes without a click or key press, and when the student view opens.
// Reloading drops every name and mark from the page (hidden content is still readable in developer tools).
function lockTeacher() { PIN = ""; location.reload(); }
let lastUse = Date.now();
["pointerdown", "keydown"].forEach((t) => document.addEventListener(t, () => { lastUse = Date.now(); }, true));
setInterval(() => { if (PIN && Date.now() - lastUse > 15 * 60 * 1000) lockTeacher(); }, 30 * 1000);
// reload, so no student's name or mark stays in the page (hidden content is still readable in developer tools)
$("#signOut").addEventListener("click", () => { PIN = ""; history.replaceState(null, "", `${location.pathname}#/t`); location.reload(); });

// ------------------------------------------------------------------ teacher: pages
// Home -> a feature page -> its parts, one page each, every page with its address, Back and a one-line purpose.
const T = { after: null, from: null, student: null };
let CLASSES = [];
let TREE = null;                                     // skill tree of the quiz the open attempt belongs to
const HOME = [];                                     // sidebar pages are top level: no trail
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

// ---------- To review: the teacher's home. The most urgent student first, then a plain list of everyone else waiting.
// reviews by attention first, then students stuck in practice who need new questions approved
const isStuck = (r) => !WAITING.includes(r.status) && (r.needs_practice || []).length > 0;
const queue = (rows) => rows.filter((r) => WAITING.includes(r.status) || isStuck(r))
  .sort((a, b) => (isStuck(a) - isStuck(b)) || (b.attention - a.attention) || (a.created - b.created));
const studentPath = (cid, key) => `/t/classes/${enc(cid)}/students/${enc(key)}`;
const reviewHref = (r) => `#${esc(studentPath(r.class_id, r.student_uid || `name:${r.learner_alias}`))}/attempt/${esc(r.id)}`;   // the child first, then the review
// A data table you can click: a header row and one link per row, laid out on the same column grid (columns set in CSS: the
// security policy blocks inline styles).
// On a phone the header hides and each row stacks; every cell keeps its label.
function dtable(label, cols, head, rows) {
  if (!rows.length) return "";
  // each row is one plain link (read out as "link"); the header row is only visual, so each cell carries its own label
  return `<div class="dtable dt-${cols}" aria-label="${esc(label)}" role="group">
    <div class="dt-head" aria-hidden="true">${head.map((h) => `<span>${h}</span>`).join("")}<span></span></div>
    ${rows.map((r) => `<a class="dt-row" href="${r.href}"${r.from ? ` data-from="${r.from}"` : ""}>${r.cells.map((c, i) =>
      `<span class="dt-cell"${i ? ` data-label="${esc(head[i])}"` : ""}>${i ? `<span class="visually-hidden">${esc(head[i])}: </span>` : ""}${c}</span>`).join("")}<span class="dt-go" aria-hidden="true">${icon("next")}</span></a>`).join("")}
  </div>`;
}
const cellTitle = (name, sub = "") => `<span class="dt-title">${name}</span>${sub ? `<span class="dt-sub">${sub}</span>` : ""}`;
const waitingFor = (r) => isStuck(r) ? `<span class="chip warn">New practice</span>` : statusChip(r.status);
route("/t", async () => {
  let rows;
  const seq = SEQ;
  try { [rows] = await Promise.all([api("/api/instructor/assessments"), refreshClasses()]); } catch (e) { if (!stale(seq)) tError([], "To review", e); return; }
  if (stale(seq)) return;
  const q = queue(rows), top = q[0];
  const n = (f) => q.filter(f).length;
  const head = pageTop({ title: "To review", purpose: "Students waiting for you, most urgent first. Nothing reaches a student until you release it." });
  const stats = `<div class="kpis">${[["Answers to check", n((r) => r.status === "awaiting_review")], ["Practice to approve", n((r) => r.status === "practice_review")], ["Stuck in practice", n(isStuck)]]
    .map(([l, v]) => `<div class="kpi"><span class="kpi-label">${l}</span><span class="kpi-value num">${v}</span></div>`).join("")}</div>`;
  if (!top) { tView(head + stats + emptyState("Nothing to review", "New submissions appear here as soon as students finish a quiz.")); return; }
  tView(head + stats +
    `<div class="do-now"><p class="caption">Most urgent</p>
      <h3>${isStuck(top) ? `Add practice for ${esc(top.learner_alias)}` : `Review ${esc(top.learner_alias)}'s work`}</h3>
      <p>${esc(top.class_name)} · ${esc(top.quiz_title)} · ${isStuck(top) ? `stuck on ${esc(top.needs_practice.join(", "))}` : `submitted ${fmtDay(top.created)}`}</p>
      <a class="button-link primary" data-from="review" href="${reviewHref(top)}">Open ${esc(top.learner_alias)}'s work</a></div>` +
    (q.length > 1 ? `<h3 class="list-title">Also waiting <span class="caption num">${q.length - 1}</span></h3>` +
      dtable("Also waiting", "review", ["Student", "Class and quiz", "Waiting for", "Submitted"],
        q.slice(1).map((r) => ({ href: reviewHref(r), from: "review", cells: [
          cellTitle(esc(r.learner_alias), r.flags ? `<span class="flag tone-bad">${icon("alert")}${plural(r.flags, "injection flag")}</span>` : (r.student_uid ? `<span class="num">${esc(r.student_uid)}</span>` : "")),
          `${esc(r.class_name)}<span class="dt-sub">${esc(r.quiz_title)}</span>`, waitingFor(r), `<span class="num">${fmtDay(r.created)}</span>`] }))) : ""));
});
route("/t/review", () => redirect("/t"));

// ---------- Classes: a table of classes; one class is one page with its students (filter by quiz)
const CLASSES_TRAIL = [["Classes", "/t/classes"]];
route("/t/classes", async () => {
  const seq = SEQ;
  try { await refreshClasses(); } catch (e) { if (!stale(seq)) tError([], "Classes", e); return; }
  if (stale(seq)) return;
  tView(pageTop({ title: "Classes", purpose: "Open a class to see its students and how each one is doing.", action: `<a class="button-link" href="#/t/setup/create">${icon("plus")}<span>New class</span></a>` }) +
    (CLASSES.length ? dtable("Classes", "classes", ["Class", "Students", "Quizzes", "Submissions", "Average", "To review"],
      CLASSES.map((c) => ({ href: `#/t/classes/${esc(enc(c.id))}`, cells: [cellTitle(esc(c.name), c.open ? "Open to any student ID" : ""),
        `<span class="num">${c.open ? "—" : c.roster_size}</span>`, `<span class="num">${c.quiz_count}</span>`, `<span class="num">${c.submitted}</span>`,
        `<span class="num">${avg10(c.average)}</span>`, toReview(c) ? `<span class="chip warn">${toReview(c)} waiting</span>` : '<span class="muted">—</span>'] })))
      : emptyState("No classes yet", "Create a class under Set up, then ask your students to open the Student page.")));
});
async function classPage(cid, qid = null) {
  let c, rows;
  const seq = SEQ;
  try { [c, rows] = await Promise.all([api(`/api/instructor/classes/${enc(cid)}`), api(`/api/instructor/assessments?class_id=${enc(cid)}`)]); }
  catch (e) { if (!stale(seq)) tError(CLASSES_TRAIL, "Class", e); return; }
  if (stale(seq)) return;
  const base = `/t/classes/${enc(cid)}`, quiz = qid && c.quizzes.find((x) => x.id === qid);
  if (qid && !quiz) { redirect(base); return; }
  const students = groupStudents(quiz ? rows.filter((r) => r.quiz_id === qid) : rows);
  const seen = new Set(students.map((s) => s.uid)), idle = quiz ? [] : (c.roster || []).filter((uid) => !seen.has(uid));
  const waiting = students.filter((s) => WAITING.includes(s.latest.status)).length;
  const filter = c.quizzes.length > 1 ? `<div class="field field-narrow"><label for="quizFilter">Quiz</label><select id="quizFilter">
      <option value="">All quizzes</option>${c.quizzes.map((x) => `<option value="${esc(x.id)}"${x.id === qid ? " selected" : ""}>${esc(x.title)} · ${plural(x.submitted, "submission")}</option>`).join("")}</select></div>` : "";
  tView(pageTop({ trail: CLASSES_TRAIL, title: c.name,
      purpose: `${c.open ? "Open to any student ID" : `${plural(c.roster_size, "student")} on the class list`} · ${c.quizzes.map((x) => x.title).join(", ") || "no quizzes yet"}`,
      action: `<span class="head-actions"><a class="button-link" href="#/t/setup/quiz/${esc(enc(cid))}">${icon("plus")}<span>Add a quiz</span></a><a class="button-link" href="#/t/setup/edit/${esc(enc(cid))}">${icon("edit")}<span>Edit class</span></a></span>` }) +
    `<div class="kpis">${[["Students who took a quiz", students.length], ["Waiting for review", waiting], ["Not started", idle.length]]
      .map(([l, v]) => `<div class="kpi"><span class="kpi-label">${l}</span><span class="kpi-value num">${v}</span></div>`).join("")}</div>` + filter +
    (students.length ? dtable("Students", "students", ["Student", "First attempt", "Second", "Status", "Last active"],
      students.map((s) => ({ href: `#${esc(studentPath(cid, s.key))}`, from: "class", cells: [
        cellTitle(esc(s.name), [s.uid ? `<span class="num">${esc(s.uid)}</span>` : "", studentAlerts(s)].filter(Boolean).join(" ")),
        `<span class="num">${esc(s.latest.score)}</span>`, `<span class="num">${s.latest.score2 ? esc(s.latest.score2) : "—"}</span>`,
        statusChip(s.latest.status), `<span class="num">${fmtDay(s.last)}</span>`] })))
      : emptyState(quiz ? "Nobody has taken this quiz yet" : "No students yet", "Ask students to open the Student page, enter their name and student ID, and pick a quiz.")) +
    (idle.length ? `<p class="caption idle-line">Not started yet: <span class="num">${idle.map(esc).join(", ")}</span></p>` : ""));
  $("#quizFilter")?.addEventListener("change", (ev) => nav(ev.target.value ? `${base}/quiz/${enc(ev.target.value)}` : base));
}
route("/t/classes/:cid", (cid) => classPage(cid));
route("/t/classes/:cid/quiz/:qid", (cid, qid) => classPage(cid, qid));
route("/t/classes/:cid/students", (cid) => redirect(`/t/classes/${enc(cid)}`));

// One row per student (by student ID). Older submissions without an ID are grouped by name.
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
    // one student ID typed with different names (a typo, or a classmate's ID): show every name, never just the newest
    const names = [...new Set(s.items.map((r) => r.learner_alias))];
    Object.assign(s, { latest, names, name: names.join(" / "), last: latest.created,
      attention: Math.max(...s.items.map((r) => (r.status === "awaiting_review" ? r.attention : 0))),
      flags: s.items.reduce((n, r) => n + r.flags, 0), stuck: [...new Set(s.items.flatMap((r) => r.stuck))],
      recheck: s.items.some((r) => r.recheck_due) });
  });
  return [...by.values()].sort((a, b) => (b.attention - a.attention) || (b.last - a.last));
}
function studentAlerts(s) {
  return `${s.names?.length > 1 ? `<span class="flag tone-warn">${icon("alert")}One student ID, ${s.names.length} names: check who took each quiz</span>` : ""}${s.flags ? `<span class="flag tone-bad">${icon("alert")}${plural(s.flags, "injection flag")}</span>` : ""}${s.stuck.length ? `<span class="flag tone-warn">Stuck on ${esc(s.stuck.join(", "))}</span>` : ""}${s.recheck ? '<span class="flag">Re-check due</span>' : ""}`;
}

// ---------- One student, one page: marks, the next step, gaps, skill route, attempts, then history folded
const SP = "/t/classes/:cid/students/:key";
// detail: "all" loads every attempt in full (the student page); an attempt id loads only that one (review); null loads none
async function withStudent(cid, key, draw, detail = "all") {
  const seq = SEQ;
  let rows;
  try { rows = await api(`/api/instructor/assessments?class_id=${enc(cid)}`); } catch (e) { if (!stale(seq)) tError(CLASSES_TRAIL, "Student", e); return; }
  if (stale(seq)) return;
  const s = groupStudents(rows).find((x) => x.key === key);
  if (!s) { redirect(`/t/classes/${enc(cid)}`); return; }
  let all;
  try {
    if (detail === "all") all = await Promise.all(s.items.map((r) => api(`/api/instructor/assessments/${r.id}`)));
    else if (detail && s.items.some((r) => r.id === detail)) {
      const d = await api(`/api/instructor/assessments/${detail}`);
      all = s.items.map((r) => (r.id === detail ? d : r));
    } else all = s.items;
  } catch (e) { if (!stale(seq)) tError(CLASSES_TRAIL, s.name, e); return; }
  if (stale(seq)) return;
  const prev = T.student?.key === key && T.student?.classId === cid ? T.student : {};
  const S = T.student = { classId: cid, key, s, all, rows, base: studentPath(cid, key), lastView: prev.lastView };
  S.trail = T.from === "review" ? [["To review", "/t"]] : [...CLASSES_TRAIL, [all[0].class_name || "Class", `/t/classes/${enc(cid)}`]];
  S.inner = [...S.trail, [s.name, S.base]];
  TREE = all.find((x) => x.skill_tree)?.skill_tree || CONFIG?.skill_tree;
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
// One student, one page: the record on the left, a side panel with the next step and marks on the right.
// The student page shows one submission at a time (the newest unless one is chosen), so marks, gaps and the skill route
// always belong to the quiz named at the top. The next step still looks across every submission.
route(SP, (cid, key) => withStudent(cid, key, (S) => studentPage(S, null)));
route(`${SP}/attempt/:aid`, (cid, key, aid) => withStudent(cid, key, (S) => studentPage(S, aid)));
function studentPage(S, aid) {
  // Only the essentials: who, how they did on this quiz, the one next step, and the skill route.
  // Other quizzes are tabs; practice history and the audit log are one link away.
  const s = S.s, all = S.all, shown = all.find((a) => a.id === aid) || all[0];
  const open = WAITING.includes(shown.status) ? shown : all.find((a) => WAITING.includes(a.status));
  const stuck = s.items.find((r) => isStuck(r));
  const m1 = shown.attempt1, m2 = shown.attempt2, gaps = shown.gaps || [];
  const go = open ? `${S.base}/review/${open.id}` : stuck ? `${S.base}/review/${stuck.id}` : "";
  const goLabel = open?.status === "awaiting_review" ? "Start review" : open ? "Continue review" : "Add practice";
  const marks = m2 ? `${m1.score}/${m1.out_of} → ${m2.score}/${m2.out_of} <span class="caption">${signed(m2.score - m1.score)} vs first attempt</span>` : `${m1.score}/${m1.out_of}`;
  const head = `<div class="student-strip">
      <div class="strip-facts"><span class="strip-score num">${marks}</span>
        <span>${plural(gaps.length, "learning gap")}</span>${statusChip(shown.status)}</div>
      ${go ? `<a class="button-link primary" href="#${esc(go)}">${goLabel}</a>` : ""}</div>
    ${studentAlerts(s) ? `<div class="row-alerts">${studentAlerts(s)}</div>` : ""}`;
  const tabs = all.length > 1 ? `<nav class="sub-tabs" aria-label="${esc(s.name)}'s quizzes">${all.map((a) =>
      `<a href="#${esc(S.base)}/attempt/${esc(a.id)}"${a.id === shown.id ? ' aria-current="page"' : ""}>${esc(a.quiz_title || "Quiz")}<span class="caption">${fmtDay(a.created)}${s.names.length > 1 ? ` · as ${esc(a.learner_alias)}` : ""}</span></a>`).join("")}</nav>` : "";
  const gapList = gaps.length ? `<h3>Learning gaps</h3><ul class="plain-list">${gaps.map((g) => `<li><b>${esc(skillName(g.skill_id))}</b> <span class="caption">${esc(g.misconception_desc || "Practise this skill")}</span></li>`).join("")}</ul>` : "";
  const route_ = skillRoute(shown);
  tView(pageTop({ trail: S.trail, title: s.name, purpose: [s.uid, shown.class_name].filter(Boolean).join(" · ") }) + head + tabs + gapList +
    `<h3>Skill route</h3>` + (route_ || `<p class="caption">Appears once the student has answered at least one question.</p>`) +
    `<p class="more-link"><a href="#${esc(S.base)}/attempt/${esc(shown.id)}/history">Practice history and audit log ${icon("next")}</a></p>`);
}
// practice progress, the learning plan, what the student saw and the audit log, for one quiz
route(`${SP}/attempt/:aid/history`, (cid, key, aid) => withStudent(cid, key, (S) => {
  const shown = S.all.find((a) => a.id === aid) || S.all[0];
  tView(pageTop({ trail: [...S.trail, [S.s.name, `${S.base}/attempt/${shown.id}`]], title: "History",
    purpose: `${shown.quiz_title || "Quiz"} · ${fmtDate(shown.created)}: practice, the learning plan and every decision` }) + studentHistory(shown));
}));
route(`${SP}/history`, (cid, key) => redirect(studentPath(cid, key)));
route(`${SP}/route`, (cid, key) => redirect(studentPath(cid, key)));
function studentHistory(a) {
  const mastery = Object.entries(a.mastery || {});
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

// ---------- Review: one page per submission. It starts with the child and moves through three stages with the work:
//   1 What went wrong (yes or no for each mistake) -> 2 Practice (remove any question you don't want) -> 3 Sent
const REVIEW_STAGES = ["What went wrong", "Practice", "Send"];
const stageOf = (a) => (a.status === "awaiting_review" ? 0 : a.status === "practice_review" ? 1 : 2);
const reviewPath = (a) => `${T.student.base}/review/${a.id}`;
route(`${SP}/review`, (cid, key) => withStudent(cid, key, (S) => {
  const a = S.all.find((x) => WAITING.includes(x.status)) || S.all[0];
  redirect(`${S.base}/review/${a.id}`);
}, null));
route(`${SP}/review/:aid/:step`, (cid, key, aid) => redirect(`${studentPath(cid, key)}/review/${enc(aid)}`));   // old step links
route(`${SP}/review/:aid`, (cid, key, aid) => withStudent(cid, key, (S) => {
  const a = S.all.find((x) => x.id === aid);
  if (!a) { redirect(S.base); return; }
  TREE = a.skill_tree || CONFIG?.skill_tree;
  tView(reviewPage(a));
  wireReview(a);
}, aid));

const initials = (n) => String(n || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
const misInfo = (sid, mid) => TREE?.skills.find((s) => s.id === sid)?.misconceptions.find((m) => m.id === mid);
const sureWords = (c) => (c >= 0.8 ? "AI is confident" : c >= 0.5 ? "AI is fairly sure" : "AI is unsure");
// a saved decision wins; otherwise a named mistake starts on Yes and an answer the AI couldn't explain on No
const keepByDefault = (f) => f.status === "confirmed" || (f.status === "pending" && !!f.misconception_id);
// the bar at the bottom of the window: what will happen, and the one button that does it
const reviewBar = (note, button) => `<div class="wiz-nav"><span class="caption wiz-note">${note}</span>${button}</div>`;

function reviewPage(a) {
  const st = stageOf(a), r = a.attempt1, name = a.learner_alias;
  return `<div class="review2" id="detail">
    <div class="child-card"><span class="avatar" aria-hidden="true">${esc(initials(name))}</span>
      <div class="child-who"><h2 class="page-title child-name">${esc(name)}</h2><span class="caption">${esc(a.class_name || "")} · ${esc(a.quiz_title || "Quiz")} · ${fmtDate(a.created)} · nothing reaches ${esc(name)} until you send it</span></div>
      <ol class="stages" aria-label="Review stages">${REVIEW_STAGES.map((l, i) => `<li class="${i < st ? "done" : i === st ? "current" : ""}"${i === st ? ' aria-current="step"' : ""}>
        <span class="dot" aria-hidden="true">${i < st || a.status !== "practice_review" && i === 2 && st === 2 ? icon("check") : i + 1}</span><span>${esc(i === 2 && st === 2 ? "Sent" : l)}</span></li>`).join("")}</ol>
      <div class="child-score"><b class="num">${r.score}/${r.out_of}</b><span class="caption">first attempt</span></div></div>
    ${[stageWrong, stagePractice, stageSent][st](a)}<div id="detailOut"></div></div>`;
}

const ANSWER_WORD = { correct: "Correct", incorrect: "Incorrect", missing: "Blank", unparseable: "Unreadable", rapid_guess: "Too fast" };
async function loadAuthMedia(root) {
  for (const el of $$("[data-auth-src]", root)) {
    const url = el.dataset.authSrc;
    if (!url || !PIN) continue;
    try {
      const r = await fetch(url, { headers: { "X-Instructor-Pin": PIN } });
      if (!r.ok) throw new Error();
      const blob = await r.blob();
      el.src = URL.createObjectURL(blob);
    } catch {
      el.insertAdjacentHTML("afterend", '<p class="caption">Preview unavailable.</p>');
      el.hidden = true;
    }
  }
}
// the child's answers, optional uploaded file and voice recording, and verify/override controls
function answersStrip(a) {
  const r = a.attempt1, name = a.learner_alias, given = {}, canEdit = a.status === "awaiting_review";
  r.graded.forEach((g) => { if (g.given && g.status !== "correct") given[g.given] = (given[g.given] || 0) + 1; });
  const [repeat, times] = Object.entries(given).sort((x, y) => y[1] - x[1])[0] || [];
  const hotLines = new Set((r.findings || []).flatMap((f) => f.working_line_refs || []));
  let h = `<section class="r-sec"><h3>${esc(name)}'s answers</h3>
    <div class="scroll"><table class="marked"><thead><tr><th class="margin">Mark</th><th>Question</th><th>Correct answer</th><th>${esc(name)}'s answer</th><th>Result</th>${canEdit ? "<th>Verify / override</th>" : ""}</tr></thead><tbody>`;
  h += r.graded.map((g) => {
    const ok = g.status === "correct", conf = g.confidence === "sure" ? "Sure" : g.confidence === "unsure" ? "Not sure" : "";
    const row = `<tr class="${ok ? "" : "wrong"}"><td class="margin">${mark(ok)}</td>
      <td><b>${esc(g.question_id)}</b> <span class="num caption">${esc(g.expression)}</span></td>
      <td class="num">${esc(g.expected)}</td>
      <td><span class="num">${esc(g.given || "—")}</span>${conf ? ` <span class="chip">${conf}</span>` : ""}</td>
      <td class="result"><span>${esc(ANSWER_WORD[g.status] || g.status)}</span>${g.teacher_override ? ' <span class="chip ok">Teacher override</span>' : ""}</td>
      ${canEdit ? `<td><button type="button" class="secondary small" data-ov-q="${esc(g.question_id)}">Override</button></td>` : ""}</tr>`;
    if (!canEdit) return row;
    const panel = `<tr data-ov-panel="${esc(g.question_id)}" hidden><td colspan="6"><div class="ov-panel"><div class="ov-inline">
      <div class="field"><label for="ov_ans_${esc(g.question_id)}">Recorded answer for ${esc(g.question_id)}</label>
        <input id="ov_ans_${esc(g.question_id)}" data-ov-ans="${esc(g.question_id)}" value="${esc(g.given || "")}" maxlength="20"></div>
      <div class="field"><label for="ov_st_${esc(g.question_id)}">Mark as</label>
        <select id="ov_st_${esc(g.question_id)}" data-ov-st="${esc(g.question_id)}">
          <option value="correct"${ok ? " selected" : ""}>Correct</option>
          <option value="incorrect"${!ok ? " selected" : ""}>Incorrect</option>
        </select></div>
      <button type="button" class="small" data-save-ov="${esc(g.question_id)}">Save</button>
      <button type="button" class="secondary small" data-cancel-ov="${esc(g.question_id)}">Cancel</button>
    </div></div></td></tr>`;
    return row + panel;
  }).join("");
  h += `</tbody></table></div>`;
  if (times >= 3) h += `<div class="notice"><span>Wrote <b class="num">${esc(repeat)}</b> for ${times} of ${r.graded.length} questions: may be guessing.</span></div>`;
  if (r.injection_flags.length) h += `<div class="error"><span>The photo or recording tried to give the AI instructions. They were ignored.</span></div>`;
  h += `<div class="grid2 media-review">
    <div class="media-card"><h4>Uploaded file (handwritten working)</h4>`;
  if (r.working.provided) {
    if (r.working.image_file) h += `<img class="working-photo" alt="Handwritten working uploaded by ${esc(name)}" data-auth-src="/api/instructor/assessments/${enc(a.id)}/working-image">`;
    h += `<ol class="working">${r.working.lines.map((l, idx) => `<li${hotLines.has(idx) ? ' class="hot"' : ""}>${esc(l)}</li>`).join("") || "<li>(nothing read)</li>"}</ol>`;
    if (canEdit) {
      h += `<div class="field"><label for="workLinesEdit">Verify or edit reading (one line per row)</label>
        <textarea id="workLinesEdit" rows="3">${esc((r.working.lines || []).join("\n"))}</textarea></div>
        <div class="row"><button type="button" class="secondary small" id="saveWorkLines">Save working text</button>${r.working.teacher_override ? '<span class="chip ok">Verified</span>' : ""}</div>`;
    }
  } else {
    h += `<p class="caption">No file uploaded (optional).</p>`;
  }
  h += `</div><div class="media-card"><h4>Student's voice (spoken reflection)</h4>`;
  if (r.reflection.provided) {
    if (r.reflection.audio_file) h += `<audio controls data-auth-src="/api/instructor/assessments/${enc(a.id)}/reflection-audio"></audio>`;
    h += `<pre>${esc(r.reflection.text || "(empty)")}</pre>`;
    if (canEdit) {
      h += `<div class="field"><label for="reflTextEdit">Verify or edit voice transcript</label>
        <textarea id="reflTextEdit" rows="3">${esc(r.reflection.text || "")}</textarea></div>
        <div class="row"><button type="button" class="secondary small" id="saveReflText">Save voice text</button>${r.reflection.teacher_override ? '<span class="chip ok">Verified</span>' : ""}</div>`;
    }
  } else {
    h += `<p class="caption">No voice reflection uploaded (optional).</p>`;
  }
  h += `</div></div>`;
  return h + notices(r.notices) + `</section>`;
}

// yes or no: should the child practise this skill? Changing the skill or the mistake is folded away.
const yesNo = (f, name) => `<div class="finding-decide" data-fid="${esc(f.id)}">
    <span class="yn-q">Should ${esc(name)} practise this?</span>
    <div class="seg" role="radiogroup" aria-label="Should ${esc(name)} practise ${esc(f.question_id)}?">
      <label><input type="radio" name="d_${esc(f.id)}" value="confirm" ${keepByDefault(f) ? "checked" : ""}><span>Yes, practise</span></label>
      <label><input type="radio" name="d_${esc(f.id)}" value="reject" ${keepByDefault(f) ? "" : "checked"}><span>No</span></label></div></div>`;

// The child's answer and the correct one as two fraction bars on the same scale, so the size of the mistake shows at
// a glance. Only for plain fractions, mixed numbers and whole numbers up to 3 wholes; anything else shows no bars.
function parseFrac(t) {
  const v = normAnswer(t);
  let m = v.match(/^(\d+)\s+(\d+)\/(\d+)$/);
  if (m && +m[3]) return { n: +m[1] * +m[3] + +m[2], d: +m[3] };
  m = v.match(/^(\d+)\/(\d+)$/);
  if (m && +m[2]) return { n: +m[1], d: +m[2] };
  return /^\d+$/.test(v) ? { n: +v, d: 1 } : null;
}
function compareBars(given, expected, name) {
  const a = parseFrac(given), b = parseFrac(expected);
  if (!a || !b || a.d > 24 || b.d > 24) return "";
  const wholes = Math.max(1, Math.ceil(Math.max(a.n / a.d, b.n / b.d)));
  if (wholes > 3) return "";
  const W = 420, left = 112, barH = 24, gap = 12, unit = (W - left - 4) / wholes;
  const row = (p, y, label, cls) => `<text x="0" y="${y + barH * 0.7}" class="vis-label">${esc(label)}</text>` +
    Array.from({ length: wholes * p.d }, (_, k) => `<rect x="${(left + k * unit / p.d).toFixed(1)}" y="${y}" width="${(unit / p.d).toFixed(1)}" height="${barH}" class="${k < p.n ? cls : "vis-off"}"/>`).join("");
  return `<svg class="vis compare-bars" viewBox="0 0 ${W} ${2 * barH + gap + 2}" role="img" aria-label="${esc(name)} wrote ${esc(given)}; the correct answer is ${esc(expected)}">
    ${row(a, 1, `wrote ${given}`, "vis-res")}${row(b, 1 + barH + gap, `correct ${expected}`, "vis-on")}</svg>`;
}

// ---------- Review helpers (the right-hand panel): what the mistake means, who else made it, the question worked out,
// and quick decisions. Explanations exist for the built-in fractions mistakes; any other mistake shows its own description.
const MIS_EXPLAIN = {
  M_PARTS_SWAPPED: ["Reads the bottom number as the parts taken and the top as the parts in the whole.", "Calls 3/4 \"four out of three\".", "Shade 3 of 4 equal parts; say \"3 parts out of 4\"."],
  M_EQUIV_NUMERATOR_UNCHANGED: ["Changes the bottom number but forgets the top must change by the same factor.", "Writes 2/3 = 2/6.", "Multiply top and bottom by the same number: 2/3 = 4/6."],
  M_EQUIV_ADDITIVE: ["Adds the same number to top and bottom, thinking that keeps the fraction the same.", "Writes 1/2 = 2/3 (added 1 to both).", "Only multiplying or dividing both keeps the size; show 1/2 and 2/3 as bars."],
  M_NOT_SIMPLIFIED: ["Stops before the fraction is in lowest terms, or divides by a factor that isn't the largest.", "Leaves 12/18 as 6/9.", "Find the greatest common factor first: 12 and 18 share 6."],
  M_SIMPLIFY_SUBTRACT: ["Takes the same number away from top and bottom instead of dividing.", "12/18 → subtract 11 → 1/7, or writes 1/2.", "Simplifying means dividing both by a common factor: 12 ÷ 6 / 18 ÷ 6 = 2/3."],
  M_NO_COMMON_DENOMINATOR: ["Doesn't see why the pieces must be the same size before adding or taking away.", "Adds 1/2 and 1/3 without changing either.", "Show halves and thirds as bars: they only add once both are sixths."],
  M_ADD_ACROSS: ["Adds the tops together and the bottoms together, like two separate sums.", "1/2 + 1/3 = 2/5.", "Make the bottoms the same first: 3/6 + 2/6 = 5/6. 2/5 is less than 1/2, so it can't be right."],
  M_SUB_ACROSS: ["Takes away the tops and the bottoms separately.", "3/4 − 1/6 = 2/(−2) or 2/2.", "Find a common denominator: 9/12 − 2/12 = 7/12."],
  M_NUMERATORS_NOT_SCALED: ["Finds the common bottom number but leaves the tops as they were.", "1/2 + 1/3 = 1/6 + 1/6 = 2/6.", "Whatever multiplies the bottom must multiply the top: 1/2 = 3/6, 1/3 = 2/6."],
  M_MIXED_WHOLE_DROPPED: ["Ignores the whole number in a mixed number and works with the fraction only.", "1 1/2 + 2/3 worked as 1/2 + 2/3.", "Turn the mixed number into one fraction first: 1 1/2 = 3/2."],
  M_MIXED_CONVERSION: ["Turns a mixed number into a fraction the wrong way.", "1 1/2 = 2/2 or 3/1.", "Wholes × bottom + top, over the same bottom: 1 1/2 = (1×2 + 1)/2 = 3/2."],
  M_MULT_KEEP_DENOMINATOR: ["Multiplies the tops but keeps one of the bottom numbers.", "2/3 × 3/5 = 6/5.", "Multiply tops and bottoms: (2×3)/(3×5) = 6/15 = 2/5."],
  M_MULT_DIV_CONFUSION: ["Flips a fraction when multiplying, using the rule for dividing.", "2/3 × 3/5 worked as 2/3 × 5/3.", "Flip only when dividing; to multiply, go straight across."],
  M_DIV_NO_RECIPROCAL: ["Divides top by top and bottom by bottom instead of flipping the second fraction.", "3/4 ÷ 1/2 = 3/2 by luck, or 1/2 ÷ 1/4 = 1/2.", "Keep, change, flip: 3/4 × 2/1 = 6/4 = 3/2."],
  M_RECIPROCAL_WRONG_OPERAND: ["Flips the first fraction instead of the one being divided by.", "3/4 ÷ 1/2 worked as 4/3 × 1/2.", "Only the fraction after ÷ is flipped."],
  M_COMPARE_BY_DENOMINATOR: ["Thinks a bigger bottom number means a bigger fraction.", "Says 4/7 > 3/5 because 7 > 5.", "A bigger bottom number means smaller pieces; compare with a common denominator."],
  M_COMPARE_BY_NUMERATOR: ["Compares only the top numbers of fractions with different bottoms.", "Says 4/7 > 3/5 because 4 > 3.", "Rewrite both over the same bottom: 21/35 and 20/35."],
  M_OF_ONLY_DIVIDES: ["Divides by the bottom number but forgets to multiply by the top.", "3/4 of 20 = 5.", "Divide by the bottom, then multiply by the top: 20 ÷ 4 × 3 = 15."],
  M_OF_INVERTED: ["Multiplies by the bottom and divides by the top.", "3/4 of 20 worked as 20 × 4 ÷ 3.", "Fraction of: ÷ bottom, × top."],
};
const gcd = (x, y) => (y ? gcd(y, x % y) : Math.abs(x));
const fr = (n, d) => { const g = gcd(n, d) || 1; return d / g === 1 ? `${n / g}` : `${n / g}/${d / g}`; };
// the correct working, one line per step, for the question shapes the fractions quizzes use; null for anything else
function fractionSteps(expr) {
  const one = (t) => parseFrac(t.trim());
  const s = String(expr || "").trim();
  let m = s.match(/^max\((.+),(.+)\)$/);
  if (m) {
    const a = one(m[1]), b = one(m[2]);
    if (!a || !b) return null;
    const L = a.d * b.d / gcd(a.d, b.d);
    return [`Same bottom number: ${a.n}/${a.d} = ${a.n * L / a.d}/${L}, ${b.n}/${b.d} = ${b.n * L / b.d}/${L}`,
      `${a.n * L / a.d} ${a.n * L / a.d > b.n * L / b.d ? ">" : "<"} ${b.n * L / b.d}, so ${a.n * L / a.d > b.n * L / b.d ? m[1].trim() : m[2].trim()} is bigger`];
  }
  m = s.match(/^(.+?)\s([+\-*/])\s(.+)$/);
  if (!m) {
    const a = one(s);
    if (!a || a.d === 1) return null;
    const g = gcd(a.n, a.d);
    return g > 1 ? [`The largest number that divides ${a.n} and ${a.d} is ${g}`, `${a.n} ÷ ${g} = ${a.n / g}, ${a.d} ÷ ${g} = ${a.d / g}`, `So ${s} = ${fr(a.n, a.d)}`]
      : [`${s} is already in lowest terms`];
  }
  const a = one(m[1]), b = one(m[3]), op = m[2], steps = [];
  if (!a || !b) return null;
  [[m[1], a], [m[3], b]].forEach(([t, p]) => { if (/\s/.test(t.trim())) steps.push(`Mixed number: ${t.trim()} = ${p.n}/${p.d}`); });
  if (op === "+" || op === "-") {
    const L = a.d * b.d / gcd(a.d, b.d), an = a.n * L / a.d, bn = b.n * L / b.d, n = op === "+" ? an + bn : an - bn;
    if (a.d !== b.d) steps.push(`Same bottom number ${L}: ${a.n}/${a.d} = ${an}/${L}, ${b.n}/${b.d} = ${bn}/${L}`);
    steps.push(`${op === "+" ? "Add" : "Take away"} the tops: ${an} ${op === "+" ? "+" : "−"} ${bn} = ${n}, so ${n}/${L}`);
    if (gcd(n, L) > 1) steps.push(`Simplify: ${n}/${L} = ${fr(n, L)}`);
  } else {
    const c = op === "/" ? { n: b.d, d: b.n } : b;
    if (op === "/") steps.push(`Dividing: flip the second fraction, ${b.n}/${b.d} → ${b.d}/${b.n}, and multiply`);
    const n = a.n * c.n, d = a.d * c.d;
    steps.push(`Multiply the tops and the bottoms: ${a.n} × ${c.n} = ${n}, ${a.d} × ${c.d} = ${d}, so ${n}/${d}`);
    if (gcd(n, d) > 1) steps.push(`Simplify: ${n}/${d} = ${fr(n, d)}`);
  }
  return steps;
}
// classmates (other student IDs) whose submission has the same suggested mistake
function sameInClass(mid) {
  const S = T.student, seen = new Map();
  (S?.rows || []).forEach((r) => {
    const key = r.student_uid || `name:${r.learner_alias}`;
    if (key !== S.key && (r.mistakes || []).includes(mid)) seen.set(key, r.learner_alias);
  });
  return [...seen.values()];
}
function helpPanel(a, clear, unclear) {
  const r = a.attempt1, name = a.learner_alias;
  const per = clear.map((f, i) => {
    const g = r.graded.find((x) => x.question_id === f.question_id) || {};
    const ex = MIS_EXPLAIN[f.misconception_id], others = sameInClass(f.misconception_id), steps = fractionSteps(g.expression);
    return `<div class="help-for" data-for="${i}"${i ? " hidden" : ""}>
      <section><h4>What this mistake means</h4>${ex ? `<p>${esc(ex[0])}</p><p class="caption">For example: ${esc(ex[1])}</p><p class="caption">To teach it: ${esc(ex[2])}</p>`
        : `<p>${esc(misInfo(f.skill_id, f.misconception_id)?.description || f.description)}</p>`}</section>
      <section><h4>Same mistake in this class</h4>${others.length ? `<p><b>${plural(others.length, "other student")}</b>: ${esc(others.slice(0, 6).join(", "))}${others.length > 6 ? ` and ${others.length - 6} more` : ""}</p>
        <p class="caption">Worth teaching to the group, not just to ${esc(name)}.</p>` : `<p class="caption">Nobody else in this class so far.</p>`}</section>
      <section><h4>The question</h4><p><b>${esc(f.question_id)}</b>&nbsp; <span class="num">${esc(g.expression || "")}</span></p>
        ${steps ? `<ol class="steps-list">${steps.map((x) => `<li>${esc(x)}</li>`).join("")}</ol>` : ""}
        <p class="caption">Correct answer <b class="num">${esc(g.expected || "")}</b> · ${esc(name)} wrote <b class="num">${esc(g.given || "—")}</b></p>
        ${r.working.provided && r.working.lines.length ? `<details class="change"><summary>${esc(name)}'s working</summary><ol class="working">${r.working.lines.map((l) => `<li>${esc(l)}</li>`).join("")}</ol></details>` : ""}</section>
    </div>`;
  }).join("");
  return `<aside class="review-help" aria-label="Help with this review">${per}
    <section class="quick"><h4>Quick decisions</h4>
      <button type="button" class="secondary small" data-quick="all-yes">Practise every mistake</button>
      <button type="button" class="secondary small" data-quick="all-no">Practise none</button>
      <button type="button" class="secondary small" data-quick="guessing">Likely guessing: skip ${esc(name)}</button></section>
  </aside>`;
}

const misOptionsHtml = (sid, chosen) => `<option value="">None / Unclear</option>` +
  ((TREE?.skills.find((s) => s.id === sid)?.misconceptions) || []).map((m) =>
    `<option value="${esc(m.id)}"${m.id === chosen ? " selected" : ""}>${esc(m.id)} — ${esc(m.description)}</option>`).join("");
function diagnosisOverrideControls(f) {
  const skills = TREE?.skills || [];
  return `<details class="override-box"${f.teacher_overridden ? " open" : ""}><summary><span>Verify or override AI diagnosis</span></summary>
    <div class="field"><label for="fsk_${esc(f.id)}">Skill</label>
      <select id="fsk_${esc(f.id)}" data-fskill="${esc(f.id)}">${skills.map((s) =>
        `<option value="${esc(s.id)}"${s.id === f.skill_id ? " selected" : ""}>${esc(s.id)}: ${esc(s.name)}</option>`).join("")}</select></div>
    <div class="field"><label for="fmis_${esc(f.id)}">Misconception</label>
      <select id="fmis_${esc(f.id)}" data-fmis="${esc(f.id)}">${misOptionsHtml(f.skill_id, f.misconception_id)}</select></div>
    <div class="field"><label for="fdesc_${esc(f.id)}">Explanation / teacher note</label>
      <input id="fdesc_${esc(f.id)}" data-fdesc="${esc(f.id)}" value="${esc(f.description || "")}" maxlength="400"></div></details>`;
}
function stageWrong(a) {
  const r = a.attempt1, name = a.learner_alias;
  const order = a.findings_by_priority || r.findings.map((f) => f.id);
  const findings = order.map((fid) => r.findings.find((f) => f.id === fid)).filter(Boolean);
  const graded = (f) => r.graded.find((x) => x.question_id === f.question_id) || {};
  const clear = findings.filter((f) => f.misconception_id), unclear = findings.filter((f) => !f.misconception_id), n = clear.length;
  const where = (f) => { const g = graded(f); return `${esc(skillName(f.skill_id))} · ${esc(f.question_id)}: ${esc(g.expression || "")} · ${esc(name)} wrote <b class="num">${esc(g.given || "—")}</b>, correct <span class="num">${esc(g.expected || "")}</span>`; };
  let h = answersStrip(a) + `<div class="review-grid"><div class="review-main"><section class="r-sec one-at-a-time" data-count="${n}">`;
  // one card per mistake; only one is shown at a time. Choosing Yes or No moves on to the next one.
  h += clear.map((f, i) => { const m = misInfo(f.skill_id, f.misconception_id); return `<div class="mistake oat-card" data-i="${i}"${i ? " hidden" : ""}>
      <div class="oat-body"><p class="oat-count">Mistake ${i + 1} of ${n}</p>
      <p class="caption">${where(f)}</p>
      <p class="mistake-what">${esc(m?.description || f.description)}</p>
      <p class="caption">${esc(sureWords(f.confidence))}${f.evidence.length ? ` · seen in ${f.evidence.map((e) => `“${esc(e.quote)}”`).join(", ")}` : ""}</p>
      ${diagnosisOverrideControls(f)}</div>
      <div class="oat-side">${compareBars(graded(f).given, graded(f).expected, name)}${yesNo(f, name)}
      ${i ? `<button type="button" class="link-btn" data-go="${i - 1}">${icon("back")}<span>Previous mistake</span></button>` : ""}</div></div>`; }).join("");
  // the last page: what was decided (tap one to change it), and the answers the AI couldn't explain
  h += `<div class="oat-card oat-summary" data-i="${n}"${n ? " hidden" : ""}>
      <h3>${n ? "Your decisions" : "What went wrong"}</h3>
      ${n ? `<ul class="decisions">${clear.map((f, i) => `<li><button type="button" class="link-btn" data-go="${i}"><span>${esc(misInfo(f.skill_id, f.misconception_id)?.description || f.description)}</span>
        <span class="caption">${esc(f.question_id)} · ${esc(skillName(f.skill_id))}</span></button><b class="decision-word" data-word="${esc(f.id)}"></b></li>`).join("")}</ul>` : ""}
      ${unclear.length ? `<details class="unclear-box"><summary><span><b>${plural(unclear.length, "answer")} the AI couldn't explain</b>
        <span class="caption">Not practised unless you choose Yes</span></span></summary><ul class="unclear-rows">${unclear.map((f) => `<li>
        <div class="unclear-q caption">${where(f)}${diagnosisOverrideControls(f)}</div>${yesNo(f, name)}</li>`).join("")}</ul></details>` : ""}
      ${!findings.length ? `<p>No wrong answers to look at. Make the practice to move on.</p>` : ""}</div>`;
  h += `</section></div>` + helpPanel(a, clear, unclear) + `</div>`;
  return h + reviewBar(`<span id="keptCount"></span>`, `<button type="button" id="confirmFindings">Next: make the practice ${icon("next")}</button>`);
}

// practice, grouped by skill; everything checked in code goes, unless the teacher removes or overrides it
const practiceCard = (p) => `<div class="pq ${p.status}">
    <p class="pq-text">${esc(p.text)}</p>
    <div class="pq-foot"><span class="pq-answer">${p.verified ? `${mark(true)}<span>Answer <b class="num">${esc(p.answer)}</b>${p.teacher_override ? ' <span class="chip ok">Teacher override</span>' : ""}</span>` : `${mark(false)}<span>Couldn't be checked, so it won't be sent</span>`}</span>
      <span class="row">${p.status !== "rejected" ? `<button type="button" class="small secondary" data-edit-p="${esc(p.id)}">Override</button>` : ""}
      ${p.status === "pending" && p.verified ? `<button type="button" class="small secondary" data-reject="${esc(p.id)}">Remove</button>`
        : p.status === "rejected" ? '<span class="caption">Removed</span>' : ""}</span></div>
    <div class="p-override" data-ov-p="${esc(p.id)}" hidden>
      <div class="field"><label for="pt_${esc(p.id)}">Question text</label><input id="pt_${esc(p.id)}" data-ptext="${esc(p.id)}" value="${esc(p.text)}" maxlength="300"></div>
      <div class="ov-inline">
        <div class="field"><label for="px_${esc(p.id)}">Expression (optional)</label><input id="px_${esc(p.id)}" data-pexpr="${esc(p.id)}" value="${esc(p.expression || "")}" maxlength="80"></div>
        <div class="field"><label for="pa_${esc(p.id)}">Answer</label><input id="pa_${esc(p.id)}" data-pans="${esc(p.id)}" value="${esc(p.answer || p.model_answer || "")}" maxlength="20"></div>
        <button type="button" class="small" data-save-p="${esc(p.id)}">Save &amp; approve</button>
        <button type="button" class="secondary small" data-cancel-p="${esc(p.id)}">Cancel</button>
      </div>
    </div>
    </div>`;
const OPEN_SKILLS = new Set();                          // practice folds the teacher opened stay open after a Remove
const bySkill = (items) => [...new Set(items.map((p) => p.skill_id))].map((sid) => {
  const mine = items.filter((p) => p.skill_id === sid), gone = mine.filter((p) => p.status === "rejected").length;
  return `<details class="skill-fold" data-skill="${esc(sid)}"${OPEN_SKILLS.has(sid) ? " open" : ""}><summary><b>${esc(skillName(sid))}</b>
    <span class="caption">${plural(mine.length - gone, "question")}${gone ? ` · ${gone} removed` : ""}</span></summary>${mine.map(practiceCard).join("")}</details>`;
}).join("");
function stagePractice(a) {
  const items = a.practice || [], name = a.learner_alias;
  const going = items.filter((p) => p.status !== "rejected" && p.verified).length;
  let h = `<section class="r-sec"><h3>${esc(name)}'s practice</h3>
    <p class="caption">Every answer below was worked out in code. Remove any question you don't want; the rest go to ${esc(name)} when you send.</p>` + notices(a.practice_notices);
  h += items.length ? bySkill(items) : `<p>No practice: no skill was chosen. You can still send ${esc(name)} the feedback.</p>`;
  h += `</section>`;
  return h + reviewBar(`${plural(going, "question")} will be sent`, `<button type="button" id="sendBtn">Send to ${esc(name)}</button>`);
}
function stageSent(a) {
  const items = a.practice || [], name = a.learner_alias, waiting = items.filter((p) => p.status === "pending");
  let h = `<section class="r-sec"><div class="success"><span>Sent to ${esc(name)}: ${plural((a.gaps || []).length, "skill")} to practise and ${plural(items.filter((p) => p.status === "approved").length, "question")}. ${a.status === "reassessed" ? "The second attempt is in; the updated plan is below." : "Waiting for practice and the second attempt."}</span></div>`;
  if (waiting.length) h += `<h3>New questions to check</h3><p class="caption">${esc(name)} ran out of questions, so new ones were written. Send the ones you want.</p>${bySkill(waiting)}
    <div class="row"><button type="button" id="sendNew">Send ${plural(waiting.filter((p) => p.verified).length, "new question")}</button></div>`;
  else {
    const out = Object.entries(a.mastery || {}).filter(([, m]) => m.stuck).map(([sid]) => sid);
    if (out.length) h += `<p>${esc(name)} has run out of questions for ${esc(out.map(skillName).join(", "))}.</p><div class="row">${out.map((sid) =>
      `<button class="secondary" data-regen="${esc(sid)}">Write new questions for ${esc(skillName(sid))}</button>`).join("")}</div>`;
  }
  if (a.plan) h += section("Updated learning plan", renderPlan(a.plan, a.plan_audio, { title: false }), a.status === "reassessed", arrow(a.plan.score_change));
  return h + `<div class="do-now" id="nextStudent" hidden></div></section>`;
}

function wireReview(a) {
  const box = $("#page-view");
  loadAuthMedia(box);
  // errors appear right under the control that failed
  const out = (e, el) => {
    $$(".action-error", box).forEach((x) => x.remove());
    const host = el?.closest(".row, .suggest, .pq, .ov-panel, .media-card") || $("#detailOut");
    const msg = String(e.message || e).replace(/\.?$/, ".");
    const fix = /\b(first|approve|reject|wait|try again|choose|upload|check)\b/i.test(msg) ? "" : " Refresh this page to see the current status, then try again.";
    host.insertAdjacentHTML(host.id === "detailOut" ? "beforeend" : "afterend", `<div class="error action-error" role="alert"><span>${esc(msg + fix)}</span></div>`);
  };
  $$("[data-ov-q]", box).forEach((b) => b.addEventListener("click", () => {
    const row = $(`[data-ov-panel="${CSS.escape(b.dataset.ovQ)}"]`, box);
    if (row) row.hidden = !row.hidden;
  }));
  $$("[data-cancel-ov]", box).forEach((b) => b.addEventListener("click", () => {
    const row = $(`[data-ov-panel="${CSS.escape(b.dataset.cancelOv)}"]`, box);
    if (row) row.hidden = true;
  }));
  $$("[data-save-ov]", box).forEach((b) => b.addEventListener("click", () => busy(b, async () => {
    const qid = b.dataset.saveOv;
    const given = $(`[data-ov-ans="${CSS.escape(qid)}"]`, box)?.value.trim() ?? "";
    const status = $(`[data-ov-st="${CSS.escape(qid)}"]`, box)?.value;
    try { await api(`/api/instructor/assessments/${a.id}/answers/override`, { json: { overrides: [{ question_id: qid, status, given }] } }); await refresh(); }
    catch (e) { out(e, b); }
  })));
  $("#saveWorkLines")?.addEventListener("click", (ev) => busy(ev.target, async () => {
    const lines = ($("#workLinesEdit", box)?.value || "").split("\n").map((x) => x.trim()).filter(Boolean);
    try { await api(`/api/instructor/assessments/${a.id}/transcripts`, { json: { working_lines: lines } }); await refresh(); }
    catch (e) { out(e, ev.target); }
  }));
  $("#saveReflText")?.addEventListener("click", (ev) => busy(ev.target, async () => {
    const txt = $("#reflTextEdit", box)?.value || "";
    try { await api(`/api/instructor/assessments/${a.id}/transcripts`, { json: { reflection_text: txt } }); await refresh(); }
    catch (e) { out(e, ev.target); }
  }));
  $$("[data-fskill]", box).forEach((sel) => sel.addEventListener("change", () => {
    const mis = $(`[data-fmis="${CSS.escape(sel.dataset.fskill)}"]`, box);
    if (mis) mis.innerHTML = misOptionsHtml(sel.value, "");
  }));
  $$("[data-edit-p]", box).forEach((b) => b.addEventListener("click", () => {
    const pan = $(`[data-ov-p="${CSS.escape(b.dataset.editP)}"]`, box);
    if (pan) pan.hidden = !pan.hidden;
  }));
  $$("[data-cancel-p]", box).forEach((b) => b.addEventListener("click", () => {
    const pan = $(`[data-ov-p="${CSS.escape(b.dataset.cancelP)}"]`, box);
    if (pan) pan.hidden = true;
  }));
  $$("[data-save-p]", box).forEach((b) => b.addEventListener("click", () => busy(b, async () => {
    const pid = b.dataset.saveP;
    const text = $(`[data-ptext="${CSS.escape(pid)}"]`, box)?.value.trim() || "";
    const expression = $(`[data-pexpr="${CSS.escape(pid)}"]`, box)?.value.trim() || null;
    const answer = $(`[data-pans="${CSS.escape(pid)}"]`, box)?.value.trim() || "";
    try { await api(`/api/instructor/assessments/${a.id}/practice/override`, { json: { id: pid, text, expression, answer } }); await refresh(); }
    catch (e) { out(e, b); }
  })));
  const toTop = async () => { await refresh(); window.scrollTo({ top: 0 }); };
  const kept = () => {
    const n = $$("[data-fid]", box).filter((row) => row.querySelector("input[value=confirm]").checked).length;
    if ($("#keptCount")) $("#keptCount").textContent = n ? `${plural(n, "mistake")} to practise` : "Nothing to practise yet";
  };
  $$("[data-fid] input[type=radio]", box).forEach((x) => x.addEventListener("change", kept));
  kept();
  const cards = $$(".oat-card", box);
  const word = () => $$("[data-word]", box).forEach((w) => {
    const yes = $(`[data-fid="${CSS.escape(w.dataset.word)}"] input[value=confirm]`, box)?.checked;
    w.textContent = yes ? "Practise" : "No";
  });
  const show = (i) => {
    cards.forEach((c) => { c.hidden = +c.dataset.i !== i; });
    const forI = $$(".help-for", box);
    forI.forEach((x) => { x.hidden = +x.dataset.for !== i; });
    word();
    const now = cards.find((c) => !c.hidden);
    (now?.querySelector("input:checked") || now?.querySelector("h3, .link-btn"))?.focus({ preventScroll: true });
  };
  $$("[data-go]", box).forEach((b) => b.addEventListener("click", () => show(+b.dataset.go)));
  $$("[data-quick]", box).forEach((b) => b.addEventListener("click", () => {
    const yes = b.dataset.quick === "all-yes";
    $$("[data-fid]", box).forEach((row) => {
      const named = !!row.closest(".oat-card.mistake");                 // "practise every mistake" means the named ones
      const want = yes && named ? "confirm" : yes ? null : "reject";
      if (want) row.querySelector(`input[value=${want}]`).checked = true;
    });
    kept();
    show(cards.length - 1);                                          // go to the summary to check and continue
  }));
  // "click", not "change": choosing the answer that is already selected still moves on
  $$(".oat-card:not(.oat-summary) input[type=radio]", box).forEach((x) => x.addEventListener("click", () => {
    const i = +x.closest(".oat-card").dataset.i;
    setTimeout(() => show(i + 1), 250);                   // a short beat so the choice is seen before moving on
  }));
  word();
  $$(".skill-fold", box).forEach((d) => d.addEventListener("toggle", () => {
    if (d.open) OPEN_SKILLS.add(d.dataset.skill); else OPEN_SKILLS.delete(d.dataset.skill);
  }));
  $("#confirmFindings")?.addEventListener("click", (ev) => busy(ev.target, async () => {
    const decisions = $$("[data-fid]", box).map((row) => {
      const fid = row.dataset.fid;
      const sk = $(`[data-fskill="${CSS.escape(fid)}"]`, box)?.value || null;
      const misEl = $(`[data-fmis="${CSS.escape(fid)}"]`, box);
      const mis = misEl ? misEl.value : null;
      const desc = $(`[data-fdesc="${CSS.escape(fid)}"]`, box)?.value.trim() || null;
      return { id: fid, action: row.querySelector("input[type=radio]:checked").value, skill_id: sk, misconception_id: mis, description: desc };
    });
    const done = progressNotes($("#detailOut"), ["Saving your decisions…", "Writing practice questions for each skill…", "Checking every answer in code…", "Almost done…"]);
    try { await api(`/api/instructor/assessments/${a.id}/findings`, { json: { decisions } }); done(); await toTop(); }
    catch (e) { done(); out(e, ev.target); }
  }));
  $$("[data-reject]", box).forEach((b) => b.addEventListener("click", () => busy(b, async () => {
    try { await api(`/api/instructor/assessments/${a.id}/practice`, { json: { decisions: [{ id: b.dataset.reject, action: "reject" }] } }); await refresh(); } catch (e) { out(e, b); }
  })));
  $$("[data-regen]", box).forEach((b) => b.addEventListener("click", () => busy(b, async () => {
    try { await api(`/api/instructor/assessments/${a.id}/practice/regenerate`, { json: { skill_id: b.dataset.regen } }); await refresh(); } catch (e) { out(e, b); }
  })));
  // sending decides every question still open (checked ones go, unchecked ones can't) and then releases
  const decideRest = async () => {
    const decisions = (a.practice || []).filter((p) => p.status === "pending").map((p) => ({ id: p.id, action: p.verified ? "approve" : "reject" }));
    if (decisions.length) await api(`/api/instructor/assessments/${a.id}/practice`, { json: { decisions } });
  };
  $("#sendBtn")?.addEventListener("click", (ev) => busy(ev.target, async () => {
    const done = progressNotes($("#detailOut"), ["Writing the explanations…", "Checking them against the practice answers…", "Recording the audio version…", "Almost done…"]);
    try { await decideRest(); await api(`/api/instructor/assessments/${a.id}/release`, { method: "POST" }); done(); await toTop(); }
    catch (e) { done(); out(e, ev.target); }
  }));
  $("#sendNew")?.addEventListener("click", (ev) => busy(ev.target, async () => {
    try { await decideRest(); await refresh(); } catch (e) { out(e, ev.target); }
  }));
  if ($("#nextStudent")) api("/api/instructor/assessments").then((rows) => {
    const next = queue(rows).find((r) => r.id !== a.id), el = $("#nextStudent");
    if (!el) return;
    el.innerHTML = next ? `<p class="caption">Next</p><h3>${esc(next.learner_alias)}</h3><p>${esc(next.class_name)} · ${esc(next.quiz_title)}</p>
      <a class="button-link primary" data-from="review" href="${reviewHref(next)}">Open ${esc(next.learner_alias)}'s work</a>`
      : `<p class="caption">Next</p><h3>All caught up</h3><p>Nobody else is waiting for a review.</p>`;
    el.hidden = false;
  }).catch(() => {});
}

// ---------- Class insights: a page of three cards, each view its own page
const INS = {
  heat: ["Reports", "Which skills each student is missing, and which small groups to teach together.", "target"],
  dis: ["AI and your decisions", "Every time you changed or rejected the AI's diagnosis. Use it to judge how far to trust the AI.", "compare"],
  usage: ["AI usage", "Tokens and time per prompt version and model, to keep cost and speed in check.", "gauge"],
};
route("/t/insights", () => insightsPage("heat"));
route("/t/insights/:part", (part) => insightsPage(part));
async function insightsPage(part) {
  const p = INS[part];
  if (!p) { redirect("/t/insights"); return; }
  $(`#page-ins-${part} .page-top`).innerHTML = pageTop({ trail: part === "heat" ? [] : [["Reports", "/t/insights"]], title: p[0], purpose: p[1] });
  showT(`ins-${part}`);
  const seq = SEQ;
  if (!CLASSES.length) await refreshClasses().catch(() => {});
  if (stale(seq)) return;
  ({ heat: loadHeat, dis: loadDis, usage: loadUsage })[part]();
}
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
  const seq = SEQ;
  try { await refreshClasses(); } catch (e) { $(`#page-setup-${part} .page-top`).innerHTML = errBox(e); }
  if (stale(seq)) return;
  const cls = cid && CLASSES.find((c) => c.id === cid);
  if (cls) { $("#editClass").value = cid; $("#quizClass").value = cid; }
  const trail = cls ? [...CLASSES_TRAIL, [cls.name, `/t/classes/${enc(cid)}`]]
    : [...HOME, ["Set up", "/t/setup"], ...(part === "content" ? [["Add a quiz", "/t/setup/quiz"]] : [])];
  $(`#page-setup-${part} .page-top`).innerHTML = pageTop({ trail, title: p[0], purpose: p[1] });
  ["#createClassOut", "#saveClassOut", "#addQuizOut"].forEach((s) => { if (ENTER) $(s).innerHTML = ""; });
  if (part === "edit") await loadEditClass();
  if (stale(seq)) return;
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
    <dt><a href="#/t">To review</a></dt><dd>Everyone waiting for you, most urgent first. Each review is four steps: check answers, confirm misconceptions, approve practice, release.</dd>
    <dt><a href="#/t/classes">Classes</a></dt><dd>Each class with its students. Open a student for their marks, gaps, skill route, attempts and history, all on one page.</dd>
    <dt><a href="#/t/insights">Reports</a></dt><dd>A heatmap of missing skills with suggested small groups. The project team can also see where you disagreed with the AI and how much AI was used.</dd>
    <dt><a href="#/t/setup">Set up</a></dt><dd>Create classes, add lists of student IDs, and add quizzes.</dd>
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
=======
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
// the teacher menu runs from under the top bar to the bottom of the window, so it needs the bar's height (it wraps on small screens)
const setHeaderHeight = () => document.documentElement.style.setProperty("--header-h", `${$("header").offsetHeight}px`);
new ResizeObserver(setHeaderHeight).observe($("header"));
setHeaderHeight();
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
const fmtDate = (ts) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(ts * 1000));
const fmtDay = (ts) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" }).format(new Date(ts * 1000));
const fmtTime = (ts) => new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" }).format(new Date(ts * 1000));
const KIND_LABEL = { std: "Practice", mistake: "Find the mistake", compare: "Who is right?" };

// ------------------------------------------------------------------ pages: every screen has its own address (#/...), so Back works
// Like a phone's Settings app: a Home of cards, each card opens its own page, and every page starts by saying what it is for.
const ROUTES = [];
const route = (pattern, fn) => ROUTES.push([new RegExp(`^${pattern.replace(/:\w+/g, "([^/]+)")}/?$`), fn]);
const enc = encodeURIComponent;
const LAST = { learner: "/", instructor: "/t" };       // the header tabs return to the page you left
let ENTER = true;
let SEQ = 0;                                           // counts page opens: a slow page checks it before painting
const stale = (seq) => seq !== SEQ;                                      // fade a page in only when it is a new page, not after every click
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
  if (!teacher && PIN) { lockTeacher(); return; }     // leaving for the student view locks the teacher area
  if (teacher) {
    if (!PIN) { T.after = path; $("#signinCard").hidden = false; $("#instrBody").hidden = true; return; }
    markNav(T.from === "review" && path.includes("/students/") ? "/t" : path);
  }
  const hit = ROUTES.find(([re]) => re.test(path));
  if (!hit) { redirect(teacher ? "/t" : "/"); return; }
  SEQ += 1;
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
  ["#image", "#audio", "#note"].forEach((sel) => { $(sel).value = ""; });
  photoFile = null; recordedFile = null; $("#imgCheck").textContent = ""; $("#recState").textContent = ""; $("#audioCheck").textContent = "";
  $("#submitOut").innerHTML = "";
  box.innerHTML = answerInputs("a1", QUESTIONS);
  wireQuestions(box);
  pager(box, { final: $("#workStep") });
}

// ------------------------------------------------------------------ student pages: start -> choose a quiz -> quiz -> submitted -> results
const UID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,19}$/;
let LEARNER = null, SUBMITTED = null;
function showS(id) { $$(".s-page").forEach((p) => { p.hidden = p.id !== `s-${id}`; }); }
// Shared computers: opening the start page forgets the last student, so the next one can't open their results.
function forgetStudent() {
  LEARNER = null; CURRENT = null; SUBMITTED = null; QUIZ_ID = null;
  ["#alias", "#uid", "#lookupId"].forEach((sel) => { $(sel).value = ""; });
  $("#results").innerHTML = "";
}
route("/", () => { forgetStudent(); showS("start"); });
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
        <span class="tile-title">${esc(q.title)}</span>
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
$("#audio").addEventListener("change", () => {
  const f = $("#audio").files[0];
  $("#audioCheck").textContent = !f ? "" : f.size > 10 * 1024 * 1024 ? "This file is over 10 MB. Choose a shorter recording."
    : `Ready to send: ${f.name} (${Math.max(1, Math.round(f.size / 1024))} KB)`;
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
  fd.append("note", $("#note").value.trim().slice(0, 2000));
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
  return `<div class="item" data-exp="${esc(e.skill_id)}">
    <b>${esc(e.skill_name)}</b>
    <p>${esc(e.text)}</p>
    ${(e.simplified || []).map((s, i) => `<p class="simpler"><span class="chip">Simpler ${i + 1}</span> ${esc(s)}</p>`).join("")}
    ${CURRENT?.lang === "en" && (e.simplified || []).length < 2
      ? `<div class="row"><button type="button" class="secondary small" data-simplify="${esc(e.skill_id)}">Explain more simply</button></div>` : ""}
    <div class="vis-wrap" id="vis_${idx}"></div>
    ${steps.length ? `<details class="more-help"><summary>See a worked example</summary><ol class="steps">${steps.map((s, i) => s.hidden
      ? `<li><button class="secondary small" data-reveal="${idx}_${i}">Try this step yourself, then tap to check</button><span class="hidden-step" id="step_${idx}_${i}" hidden>${esc(s.text)}</span></li>`
      : `<li>${esc(s.text)}</li>`).join("")}</ol></details>` : ""}</div>`;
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
  h += `<div class="row lang-row"><span class="caption">Read in</span>
    <button class="secondary small ${lang === "en" ? "on" : ""}" data-lang="en" aria-pressed="${lang === "en"}">English</button>
    <button class="secondary small ${lang === "hi" ? "on" : ""}" data-lang="hi" aria-pressed="${lang === "hi"}" lang="hi">हिंदी</button></div>`;
  h += `<h3>What went wrong</h3>` + (d.learning_gaps.length ? d.learning_gaps.map((g) =>
    `<div class="item"><b>${esc(g.skill)}</b><br>${esc(g.gap)}<br><span class="muted">Seen in: ${g.evidence.map((e) => `“${esc(e)}”`).join(", ")}</span></div>`).join("")
    : `<div class="success">No learning gaps found in this attempt.</div>`);
  if (fb?.explanations?.length) h += `<h3>Explanations</h3>` + fb.explanations.map(explanationHtml).join("");
  if (audio) h += `<h3>Listen</h3><audio controls src="/api/audio/${esc(audio)}"></audio>`;
  return h + `<div class="row"><a class="button-link primary" href="#/results/practice">Go to practice</a></div>`;
}
const ESTIMATES = [["less_than_half", "Less than ½"], ["half_to_one", "½ to 1"], ["more_than_one", "More than 1"]];
function practiceHtml(d, skill) {
  const items = (d.practice || []).filter((p) => !skill || p.skill_id === skill);
  let h = skill ? `<p class="caption"><a href="#/results/practice">Show practice for every skill</a></p>` : "";
  h += items.length ? `<div id="practiceList">${items.map((p, i) => `<div class="item practice-item" data-pid="${esc(p.id)}" data-skill="${esc(p.skill_id)}">
      <span class="chip">${esc(KIND_LABEL[p.kind] || "Practice")}</span>
      <p><b>${i + 1}.</b> ${esc(p.text)}</p>
      <div class="row est-row" role="group" aria-label="Estimate first: about how big is the answer?"><span class="caption">Estimate first:</span>
        ${ESTIMATES.map(([v, t]) => `<button type="button" class="chipbtn" data-est="${v}" aria-pressed="false">${t}</button>`).join("")}</div>
      <div class="row"><input data-ans="${esc(p.id)}" id="ans_${esc(p.id)}" maxlength="20" placeholder="e.g. 3/4" aria-label="Your answer to question ${i + 1}">
        ${p.hints?.length ? `<button class="secondary small" data-hint="${esc(p.id)}">Hint 1 of ${p.hints.length}</button>` : ""}
        <span id="pr_${esc(p.id)}"></span></div>
      <ol class="hints" id="hints_${esc(p.id)}"></ol>
      </div>`).join("")}</div><div id="practiceOut"></div>`
    : emptyState("No practice yet", "Your teacher is preparing practice questions. Check back soon.");
  h += `<div id="practiceNext" aria-live="polite">${practiceNextHtml(skill)}</div>`;
  return h;
}
function secondHtml(d) {
  let h = "";
  if (d.status === "released") {
    const left = (CURRENT.route || []).filter((x) => x.state === "detour" || x.state === "waiting").map((x) => x.name);
    if (left.length) h += `<div class="notice"><span>You haven't fixed ${esc(left.join(", "))} yet. You can take the second attempt now,
      but finishing your practice first usually helps. <a href="#/results">Back to your results</a></span></div>`;
    h += `<p class="caption">Questions in a mixed order</p>
      <div class="questions" id="a2box">${answerInputs("a2", d.questions)}</div>
      <button id="reassessBtn">Submit second attempt</button><div id="reOut"></div>`;
  }
  if (d.plan) h += renderPlan(d.plan, d.plan_audio);
  if (d.recheck) {
    h += `<h3>One-week re-check</h3>` + (d.recheck.open
      ? `<div class="questions" id="rcbox">${answerInputs("rc", d.recheck.questions)}</div><button id="recheckBtn">Submit re-check</button><div id="rcOut"></div>`
      : `<p class="muted">Opens on ${new Date(d.recheck.due * 1000).toLocaleDateString()} for ${esc((d.recheck.names || d.recheck.skills).join(", "))}.</p>`);
  }
  const RC_WORD = { retained: "still fixed", relapsed: "needs more practice", needs_evidence: "not answered" };
  if (d.recheck_result) h += `<h3>Re-check result</h3>` + Object.entries(d.recheck_result).map(([sk, r]) =>
    `<span class="chip ${r === "retained" ? "ok" : r === "relapsed" ? "bad" : "warn"}">${esc(d.recheck_names?.[sk] || sk)}: ${esc(RC_WORD[r] || r)}</span>`).join(" ");
  return h;
}
function wireResults(id, d, fb) {
  const box = $("#results");
  (fb?.explanations || []).forEach((e, i) => {
    const host = $(`#vis_${i}`), svg = host && SRMedia.drawVisual(e.visual);
    if (svg) host.appendChild(svg);
  });
  $$("[data-reveal]", box).forEach((b) => b.addEventListener("click", () => { $(`#step_${b.dataset.reveal}`).hidden = false; b.remove(); }));
  $$("[data-simplify]", box).forEach((b) => b.addEventListener("click", () => busy(b, async () => {
    try { await api(`/api/learner/assessments/${id}/simplify`, { json: { skill_id: b.dataset.simplify } }); }
    catch (e) {
      b.closest(".row").insertAdjacentHTML("afterend", `<div class="error action-error" role="alert"><span>${esc(e.message)}. Try the worked example below, or ask your teacher.</span></div>`);
      return;
    }
    await loadResults(id); refresh();
  })));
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
    const est = item.dataset.est || "";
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
  items.forEach((it) => $$("[data-est]", it).forEach((b) => b.addEventListener("click", () => {
    const on = it.dataset.est !== b.dataset.est;             // tap again to clear: the estimate stays optional
    it.dataset.est = on ? b.dataset.est : "";
    $$("[data-est]", it).forEach((x) => { const pressed = on && x === b; x.classList.toggle("on", pressed); x.setAttribute("aria-pressed", String(pressed)); });
  })));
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
  if (skill && gaps.length && gaps[0].state === "waiting") {
    return `<div class="notice"><span>You have answered every question for this skill. Your teacher is adding new ones; check back soon.</span></div>${nextHtml(CURRENT.data)}`;
  }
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
const arrow = (t) => esc(String(t || "").replace("->", "→"));
function renderPlan(plan, audio, { title = true } = {}) {
  return `${title ? `<h3>Updated learning plan <span class="muted">score ${arrow(plan.score_change)}</span></h3>` : ""}
    <div class="scroll"><table><tr><th>Skill</th><th>Status</th>${!plan.for_student ? "<th>Misconception (before → now)</th>" : "<th>What went wrong (before → now)</th>"}</tr>${plan.skills.map((s) =>
      `<tr><td>${plan.for_student ? "" : `${esc(s.skill_id)} `}${esc(s.skill_name)}</td><td><span class="tone-${PLAN_TONE[s.status] || ""}">${esc(PLAN_STATUS[s.status] || s.status)}</span>${s.stuck && ["persisting", "new_gap"].includes(s.status) ? ' <span class="flag tone-warn">Teacher alerted</span>' : ""}</td>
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
// Shared computers: the teacher area locks after 15 minutes without a click or key press, and when the student view opens.
// Reloading drops every name and mark from the page (hidden content is still readable in developer tools).
function lockTeacher() { PIN = ""; location.reload(); }
let lastUse = Date.now();
["pointerdown", "keydown"].forEach((t) => document.addEventListener(t, () => { lastUse = Date.now(); }, true));
setInterval(() => { if (PIN && Date.now() - lastUse > 15 * 60 * 1000) lockTeacher(); }, 30 * 1000);
// reload, so no student's name or mark stays in the page (hidden content is still readable in developer tools)
$("#signOut").addEventListener("click", () => { PIN = ""; history.replaceState(null, "", `${location.pathname}#/t`); location.reload(); });

// ------------------------------------------------------------------ teacher: pages
// Home -> a feature page -> its parts, one page each, every page with its address, Back and a one-line purpose.
const T = { after: null, from: null, student: null };
let CLASSES = [];
let TREE = null;                                     // skill tree of the quiz the open attempt belongs to
const HOME = [];                                     // sidebar pages are top level: no trail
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

// ---------- To review: the teacher's home. The most urgent student first, then a plain list of everyone else waiting.
// reviews by attention first, then students stuck in practice who need new questions approved
const isStuck = (r) => !WAITING.includes(r.status) && (r.needs_practice || []).length > 0;
const queue = (rows) => rows.filter((r) => WAITING.includes(r.status) || isStuck(r))
  .sort((a, b) => (isStuck(a) - isStuck(b)) || (b.attention - a.attention) || (a.created - b.created));
const studentPath = (cid, key) => `/t/classes/${enc(cid)}/students/${enc(key)}`;
const reviewHref = (r) => `#${esc(studentPath(r.class_id, r.student_uid || `name:${r.learner_alias}`))}/attempt/${esc(r.id)}`;   // the child first, then the review
// A data table you can click: a header row and one link per row, laid out on the same column grid (columns set in CSS: the
// security policy blocks inline styles).
// On a phone the header hides and each row stacks; every cell keeps its label.
function dtable(label, cols, head, rows) {
  if (!rows.length) return "";
  // each row is one plain link (read out as "link"); the header row is only visual, so each cell carries its own label
  return `<div class="dtable dt-${cols}" aria-label="${esc(label)}" role="group">
    <div class="dt-head" aria-hidden="true">${head.map((h) => `<span>${h}</span>`).join("")}<span></span></div>
    ${rows.map((r) => `<a class="dt-row" href="${r.href}"${r.from ? ` data-from="${r.from}"` : ""}>${r.cells.map((c, i) =>
      `<span class="dt-cell"${i ? ` data-label="${esc(head[i])}"` : ""}>${i ? `<span class="visually-hidden">${esc(head[i])}: </span>` : ""}${c}</span>`).join("")}<span class="dt-go" aria-hidden="true">${icon("next")}</span></a>`).join("")}
  </div>`;
}
const cellTitle = (name, sub = "") => `<span class="dt-title">${name}</span>${sub ? `<span class="dt-sub">${sub}</span>` : ""}`;
const waitingFor = (r) => isStuck(r) ? `<span class="chip warn">New practice</span>` : statusChip(r.status);
route("/t", async () => {
  let rows;
  const seq = SEQ;
  try { [rows] = await Promise.all([api("/api/instructor/assessments"), refreshClasses()]); } catch (e) { if (!stale(seq)) tError([], "To review", e); return; }
  if (stale(seq)) return;
  const q = queue(rows), top = q[0];
  const n = (f) => q.filter(f).length;
  const head = pageTop({ title: "To review", purpose: "Students waiting for you, most urgent first. Nothing reaches a student until you release it." });
  const stats = `<div class="kpis">${[["Answers to check", n((r) => r.status === "awaiting_review")], ["Practice to approve", n((r) => r.status === "practice_review")], ["Stuck in practice", n(isStuck)]]
    .map(([l, v]) => `<div class="kpi"><span class="kpi-label">${l}</span><span class="kpi-value num">${v}</span></div>`).join("")}</div>`;
  if (!top) { tView(head + stats + emptyState("Nothing to review", "New submissions appear here as soon as students finish a quiz.")); return; }
  tView(head + stats +
    `<div class="do-now"><p class="caption">Most urgent</p>
      <h3>${isStuck(top) ? `Add practice for ${esc(top.learner_alias)}` : `Review ${esc(top.learner_alias)}'s work`}</h3>
      <p>${esc(top.class_name)} · ${esc(top.quiz_title)} · ${isStuck(top) ? `stuck on ${esc(top.needs_practice.join(", "))}` : `submitted ${fmtDay(top.created)}`}</p>
      <a class="button-link primary" data-from="review" href="${reviewHref(top)}">Open ${esc(top.learner_alias)}'s work</a></div>` +
    (q.length > 1 ? `<h3 class="list-title">Also waiting <span class="caption num">${q.length - 1}</span></h3>` +
      dtable("Also waiting", "review", ["Student", "Class and quiz", "Waiting for", "Submitted"],
        q.slice(1).map((r) => ({ href: reviewHref(r), from: "review", cells: [
          cellTitle(esc(r.learner_alias), r.flags ? `<span class="flag tone-bad">${icon("alert")}${plural(r.flags, "injection flag")}</span>` : (r.student_uid ? `<span class="num">${esc(r.student_uid)}</span>` : "")),
          `${esc(r.class_name)}<span class="dt-sub">${esc(r.quiz_title)}</span>`, waitingFor(r), `<span class="num">${fmtDay(r.created)}</span>`] }))) : ""));
});
route("/t/review", () => redirect("/t"));

// ---------- Classes: a table of classes; one class is one page with its students (filter by quiz)
const CLASSES_TRAIL = [["Classes", "/t/classes"]];
route("/t/classes", async () => {
  const seq = SEQ;
  try { await refreshClasses(); } catch (e) { if (!stale(seq)) tError([], "Classes", e); return; }
  if (stale(seq)) return;
  tView(pageTop({ title: "Classes", purpose: "Open a class to see its students and how each one is doing.", action: `<a class="button-link" href="#/t/setup/create">${icon("plus")}<span>New class</span></a>` }) +
    (CLASSES.length ? dtable("Classes", "classes", ["Class", "Students", "Quizzes", "Submissions", "Average", "To review"],
      CLASSES.map((c) => ({ href: `#/t/classes/${esc(enc(c.id))}`, cells: [cellTitle(esc(c.name), c.open ? "Open to any student ID" : ""),
        `<span class="num">${c.open ? "—" : c.roster_size}</span>`, `<span class="num">${c.quiz_count}</span>`, `<span class="num">${c.submitted}</span>`,
        `<span class="num">${avg10(c.average)}</span>`, toReview(c) ? `<span class="chip warn">${toReview(c)} waiting</span>` : '<span class="muted">—</span>'] })))
      : emptyState("No classes yet", "Create a class under Set up, then ask your students to open the Student page.")));
});
async function classPage(cid, qid = null) {
  let c, rows;
  const seq = SEQ;
  try { [c, rows] = await Promise.all([api(`/api/instructor/classes/${enc(cid)}`), api(`/api/instructor/assessments?class_id=${enc(cid)}`)]); }
  catch (e) { if (!stale(seq)) tError(CLASSES_TRAIL, "Class", e); return; }
  if (stale(seq)) return;
  const base = `/t/classes/${enc(cid)}`, quiz = qid && c.quizzes.find((x) => x.id === qid);
  if (qid && !quiz) { redirect(base); return; }
  const students = groupStudents(quiz ? rows.filter((r) => r.quiz_id === qid) : rows);
  const seen = new Set(students.map((s) => s.uid)), idle = quiz ? [] : (c.roster || []).filter((uid) => !seen.has(uid));
  const waiting = students.filter((s) => WAITING.includes(s.latest.status)).length;
  const filter = c.quizzes.length > 1 ? `<div class="field field-narrow"><label for="quizFilter">Quiz</label><select id="quizFilter">
      <option value="">All quizzes</option>${c.quizzes.map((x) => `<option value="${esc(x.id)}"${x.id === qid ? " selected" : ""}>${esc(x.title)} · ${plural(x.submitted, "submission")}</option>`).join("")}</select></div>` : "";
  tView(pageTop({ trail: CLASSES_TRAIL, title: c.name,
      purpose: `${c.open ? "Open to any student ID" : `${plural(c.roster_size, "student")} on the class list`} · ${c.quizzes.map((x) => x.title).join(", ") || "no quizzes yet"}`,
      action: `<span class="head-actions"><a class="button-link" href="#/t/setup/quiz/${esc(enc(cid))}">${icon("plus")}<span>Add a quiz</span></a><a class="button-link" href="#/t/setup/edit/${esc(enc(cid))}">${icon("edit")}<span>Edit class</span></a></span>` }) +
    `<div class="kpis">${[["Students who took a quiz", students.length], ["Waiting for review", waiting], ["Not started", idle.length]]
      .map(([l, v]) => `<div class="kpi"><span class="kpi-label">${l}</span><span class="kpi-value num">${v}</span></div>`).join("")}</div>` + filter +
    (students.length ? dtable("Students", "students", ["Student", "First attempt", "Second", "Status", "Last active"],
      students.map((s) => ({ href: `#${esc(studentPath(cid, s.key))}`, from: "class", cells: [
        cellTitle(esc(s.name), [s.uid ? `<span class="num">${esc(s.uid)}</span>` : "", studentAlerts(s)].filter(Boolean).join(" ")),
        `<span class="num">${esc(s.latest.score)}</span>`, `<span class="num">${s.latest.score2 ? esc(s.latest.score2) : "—"}</span>`,
        statusChip(s.latest.status), `<span class="num">${fmtDay(s.last)}</span>`] })))
      : emptyState(quiz ? "Nobody has taken this quiz yet" : "No students yet", "Ask students to open the Student page, enter their name and student ID, and pick a quiz.")) +
    (idle.length ? `<p class="caption idle-line">Not started yet: <span class="num">${idle.map(esc).join(", ")}</span></p>` : ""));
  $("#quizFilter")?.addEventListener("change", (ev) => nav(ev.target.value ? `${base}/quiz/${enc(ev.target.value)}` : base));
}
route("/t/classes/:cid", (cid) => classPage(cid));
route("/t/classes/:cid/quiz/:qid", (cid, qid) => classPage(cid, qid));
route("/t/classes/:cid/students", (cid) => redirect(`/t/classes/${enc(cid)}`));

// One row per student (by student ID). Older submissions without an ID are grouped by name.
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
    // one student ID typed with different names (a typo, or a classmate's ID): show every name, never just the newest
    const names = [...new Set(s.items.map((r) => r.learner_alias))];
    Object.assign(s, { latest, names, name: names.join(" / "), last: latest.created,
      attention: Math.max(...s.items.map((r) => (r.status === "awaiting_review" ? r.attention : 0))),
      flags: s.items.reduce((n, r) => n + r.flags, 0), stuck: [...new Set(s.items.flatMap((r) => r.stuck))],
      recheck: s.items.some((r) => r.recheck_due) });
  });
  return [...by.values()].sort((a, b) => (b.attention - a.attention) || (b.last - a.last));
}
function studentAlerts(s) {
  return `${s.names?.length > 1 ? `<span class="flag tone-warn">${icon("alert")}One student ID, ${s.names.length} names: check who took each quiz</span>` : ""}${s.flags ? `<span class="flag tone-bad">${icon("alert")}${plural(s.flags, "injection flag")}</span>` : ""}${s.stuck.length ? `<span class="flag tone-warn">Stuck on ${esc(s.stuck.join(", "))}</span>` : ""}${s.recheck ? '<span class="flag">Re-check due</span>' : ""}`;
}

// ---------- One student, one page: marks, the next step, gaps, skill route, attempts, then history folded
const SP = "/t/classes/:cid/students/:key";
// detail: "all" loads every attempt in full (the student page); an attempt id loads only that one (review); null loads none
async function withStudent(cid, key, draw, detail = "all") {
  const seq = SEQ;
  let rows;
  try { rows = await api(`/api/instructor/assessments?class_id=${enc(cid)}`); } catch (e) { if (!stale(seq)) tError(CLASSES_TRAIL, "Student", e); return; }
  if (stale(seq)) return;
  const s = groupStudents(rows).find((x) => x.key === key);
  if (!s) { redirect(`/t/classes/${enc(cid)}`); return; }
  let all;
  try {
    if (detail === "all") all = await Promise.all(s.items.map((r) => api(`/api/instructor/assessments/${r.id}`)));
    else if (detail && s.items.some((r) => r.id === detail)) {
      const d = await api(`/api/instructor/assessments/${detail}`);
      all = s.items.map((r) => (r.id === detail ? d : r));
    } else all = s.items;
  } catch (e) { if (!stale(seq)) tError(CLASSES_TRAIL, s.name, e); return; }
  if (stale(seq)) return;
  const prev = T.student?.key === key && T.student?.classId === cid ? T.student : {};
  const S = T.student = { classId: cid, key, s, all, rows, base: studentPath(cid, key), lastView: prev.lastView };
  S.trail = T.from === "review" ? [["To review", "/t"]] : [...CLASSES_TRAIL, [all[0].class_name || "Class", `/t/classes/${enc(cid)}`]];
  S.inner = [...S.trail, [s.name, S.base]];
  TREE = all.find((x) => x.skill_tree)?.skill_tree || CONFIG?.skill_tree;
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
// One student, one page: the record on the left, a side panel with the next step and marks on the right.
// The student page shows one submission at a time (the newest unless one is chosen), so marks, gaps and the skill route
// always belong to the quiz named at the top. The next step still looks across every submission.
route(SP, (cid, key) => withStudent(cid, key, (S) => studentPage(S, null)));
route(`${SP}/attempt/:aid`, (cid, key, aid) => withStudent(cid, key, (S) => studentPage(S, aid)));
function studentPage(S, aid) {
  // Only the essentials: who, how they did on this quiz, the one next step, and the skill route.
  // Other quizzes are tabs; practice history and the audit log are one link away.
  const s = S.s, all = S.all, shown = all.find((a) => a.id === aid) || all[0];
  const open = WAITING.includes(shown.status) ? shown : all.find((a) => WAITING.includes(a.status));
  const stuck = s.items.find((r) => isStuck(r));
  const m1 = shown.attempt1, m2 = shown.attempt2, gaps = shown.gaps || [];
  const go = open ? `${S.base}/review/${open.id}` : stuck ? `${S.base}/review/${stuck.id}` : "";
  const goLabel = open?.status === "awaiting_review" ? "Start review" : open ? "Continue review" : "Add practice";
  const marks = m2 ? `${m1.score}/${m1.out_of} → ${m2.score}/${m2.out_of} <span class="caption">${signed(m2.score - m1.score)} vs first attempt</span>` : `${m1.score}/${m1.out_of}`;
  const head = `<div class="student-strip">
      <div class="strip-facts"><span class="strip-score num">${marks}</span>
        <span>${plural(gaps.length, "learning gap")}</span>${statusChip(shown.status)}</div>
      ${go ? `<a class="button-link primary" href="#${esc(go)}">${goLabel}</a>` : ""}</div>
    ${studentAlerts(s) ? `<div class="row-alerts">${studentAlerts(s)}</div>` : ""}`;
  const tabs = all.length > 1 ? `<nav class="sub-tabs" aria-label="${esc(s.name)}'s quizzes">${all.map((a) =>
      `<a href="#${esc(S.base)}/attempt/${esc(a.id)}"${a.id === shown.id ? ' aria-current="page"' : ""}>${esc(a.quiz_title || "Quiz")}<span class="caption">${fmtDay(a.created)}${s.names.length > 1 ? ` · as ${esc(a.learner_alias)}` : ""}</span></a>`).join("")}</nav>` : "";
  const gapList = gaps.length ? `<h3>Learning gaps</h3><ul class="plain-list">${gaps.map((g) => `<li><b>${esc(skillName(g.skill_id))}</b> <span class="caption">${esc(g.misconception_desc || "Practise this skill")}</span></li>`).join("")}</ul>` : "";
  const route_ = skillRoute(shown);
  tView(pageTop({ trail: S.trail, title: s.name, purpose: [s.uid, shown.class_name].filter(Boolean).join(" · ") }) + head + tabs + gapList +
    `<h3>Skill route</h3>` + (route_ || `<p class="caption">Appears once the student has answered at least one question.</p>`) +
    `<p class="more-link"><a href="#${esc(S.base)}/attempt/${esc(shown.id)}/history">Practice history and audit log ${icon("next")}</a></p>`);
}
// practice progress, the learning plan, what the student saw and the audit log, for one quiz
route(`${SP}/attempt/:aid/history`, (cid, key, aid) => withStudent(cid, key, (S) => {
  const shown = S.all.find((a) => a.id === aid) || S.all[0];
  tView(pageTop({ trail: [...S.trail, [S.s.name, `${S.base}/attempt/${shown.id}`]], title: "History",
    purpose: `${shown.quiz_title || "Quiz"} · ${fmtDate(shown.created)}: practice, the learning plan and every decision` }) + studentHistory(shown));
}));
route(`${SP}/history`, (cid, key) => redirect(studentPath(cid, key)));
route(`${SP}/route`, (cid, key) => redirect(studentPath(cid, key)));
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

// ---------- Review: one page per submission. It starts with the child and moves through three stages with the work:
//   1 What went wrong (yes or no for each mistake) -> 2 Practice (remove any question you don't want) -> 3 Sent
const REVIEW_STAGES = ["What went wrong", "Practice", "Send"];
const stageOf = (a) => (a.status === "awaiting_review" ? 0 : a.status === "practice_review" ? 1 : 2);
const reviewPath = (a) => `${T.student.base}/review/${a.id}`;
route(`${SP}/review`, (cid, key) => withStudent(cid, key, (S) => {
  const a = S.all.find((x) => WAITING.includes(x.status)) || S.all[0];
  redirect(`${S.base}/review/${a.id}`);
}, null));
route(`${SP}/review/:aid/:step`, (cid, key, aid) => redirect(`${studentPath(cid, key)}/review/${enc(aid)}`));   // old step links
route(`${SP}/review/:aid`, (cid, key, aid) => withStudent(cid, key, (S) => {
  const a = S.all.find((x) => x.id === aid);
  if (!a) { redirect(S.base); return; }
  TREE = a.skill_tree || CONFIG?.skill_tree;
  tView(reviewPage(a));
  wireReview(a);
}, aid));

const initials = (n) => String(n || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
const misInfo = (sid, mid) => TREE?.skills.find((s) => s.id === sid)?.misconceptions.find((m) => m.id === mid);
const sureWords = (c) => (c >= 0.8 ? "AI is confident" : c >= 0.5 ? "AI is fairly sure" : "AI is unsure");
// a saved decision wins; otherwise a named mistake starts on Yes and an answer the AI couldn't explain on No
const keepByDefault = (f) => f.status === "confirmed" || (f.status === "pending" && !!f.misconception_id);
// the bar at the bottom of the window: what will happen, and the one button that does it
const reviewBar = (note, button) => `<div class="wiz-nav"><span class="caption wiz-note">${note}</span>${button}</div>`;

function reviewPage(a) {
  const st = stageOf(a), r = a.attempt1, name = a.learner_alias;
  return `<div class="review2" id="detail">
    <div class="child-card"><span class="avatar" aria-hidden="true">${esc(initials(name))}</span>
      <div class="child-who"><h2 class="page-title child-name">${esc(name)}</h2><span class="caption">${esc(a.class_name || "")} · ${esc(a.quiz_title || "Quiz")} · ${fmtDate(a.created)} · nothing reaches ${esc(name)} until you send it</span></div>
      <ol class="stages" aria-label="Review stages">${REVIEW_STAGES.map((l, i) => `<li class="${i < st ? "done" : i === st ? "current" : ""}"${i === st ? ' aria-current="step"' : ""}>
        <span class="dot" aria-hidden="true">${i < st || a.status !== "practice_review" && i === 2 && st === 2 ? icon("check") : i + 1}</span><span>${esc(i === 2 && st === 2 ? "Sent" : l)}</span></li>`).join("")}</ol>
      <div class="child-score"><b class="num">${r.score}/${r.out_of}</b><span class="caption">first attempt</span></div></div>
    ${[stageWrong, stagePractice, stageSent][st](a)}<div id="detailOut"></div></div>`;
}

// the child's answers at a glance: one chip per question, the answer they wrote and a tick or cross
function answersStrip(a) {
  const r = a.attempt1, name = a.learner_alias, given = {};
  r.graded.forEach((g) => { if (g.given && g.status !== "correct") given[g.given] = (given[g.given] || 0) + 1; });
  const [repeat, times] = Object.entries(given).sort((x, y) => y[1] - x[1])[0] || [];
  const WORD = { missing: "blank", unparseable: "unreadable", rapid_guess: "too fast" };
  let h = `<section class="r-sec"><h3>${esc(name)}'s answers</h3><ol class="ans-strip">${r.graded.map((g) => `<li class="ans ${g.status === "correct" ? "ok" : "no"}" title="${esc(g.expression)} = ${esc(g.expected)}">
      <b>${esc(g.question_id)}</b><span class="ans-line"><span class="num">${esc(g.given || "—")}</span>${g.status === "correct" ? mark(true) : g.status === "incorrect" ? mark(false) : `<span class="caption">${WORD[g.status] || ""}</span>`}</span>
      <span class="visually-hidden">${esc(g.expression)}, correct answer ${esc(g.expected)}</span></li>`).join("")}</ol>`;
  if (times >= 3) h += `<div class="notice"><span>Wrote <b class="num">${esc(repeat)}</b> for ${times} of ${r.graded.length} questions: may be guessing.</span></div>`;
  if (r.injection_flags.length) h += `<div class="error"><span>Something the student sent (the photo, recording or note) tried to give the AI instructions. They were ignored.</span></div>`;
  const work = [];
  if (r.working.provided) work.push(`<h4>Handwritten working</h4><ol class="working">${r.working.lines.map((l) => `<li>${esc(l)}</li>`).join("") || "<li>(nothing read)</li>"}</ol>`);
  if (r.reflection.provided) work.push(`<h4>What ${esc(name)} said</h4><pre>${esc(r.reflection.text || "(empty)")}</pre>`);
  if (r.note) work.push(`<h4>${esc(name)}'s note</h4><pre>${esc(r.note)}</pre>`);
  if (work.length) h += `<details class="change"><summary>See ${esc(name)}'s working${r.reflection.provided ? " and recording" : ""}${r.note ? " and note" : ""}</summary>${work.join("")}</details>`;
  return h + notices(r.notices) + `</section>`;
}

// yes or no: should the child practise this skill? Changing the skill or the mistake is folded away.
const yesNo = (f, name) => `<div class="finding-decide" data-fid="${esc(f.id)}">
    <span class="yn-q">Should ${esc(name)} practise this?</span>
    <div class="seg" role="radiogroup" aria-label="Should ${esc(name)} practise ${esc(f.question_id)}?">
      <label><input type="radio" name="d_${esc(f.id)}" value="confirm" ${keepByDefault(f) ? "checked" : ""}><span>Yes, practise</span></label>
      <label><input type="radio" name="d_${esc(f.id)}" value="reject" ${keepByDefault(f) ? "" : "checked"}><span>No</span></label></div></div>`;

// The child's answer and the correct one as two fraction bars on the same scale, so the size of the mistake shows at
// a glance. Only for plain fractions, mixed numbers and whole numbers up to 3 wholes; anything else shows no bars.
function parseFrac(t) {
  const v = normAnswer(t);
  let m = v.match(/^(\d+)\s+(\d+)\/(\d+)$/);
  if (m && +m[3]) return { n: +m[1] * +m[3] + +m[2], d: +m[3] };
  m = v.match(/^(\d+)\/(\d+)$/);
  if (m && +m[2]) return { n: +m[1], d: +m[2] };
  return /^\d+$/.test(v) ? { n: +v, d: 1 } : null;
}
function compareBars(given, expected, name) {
  const a = parseFrac(given), b = parseFrac(expected);
  if (!a || !b || a.d > 24 || b.d > 24) return "";
  const wholes = Math.max(1, Math.ceil(Math.max(a.n / a.d, b.n / b.d)));
  if (wholes > 3) return "";
  const W = 420, left = 112, barH = 24, gap = 12, unit = (W - left - 4) / wholes;
  const row = (p, y, label, cls) => `<text x="0" y="${y + barH * 0.7}" class="vis-label">${esc(label)}</text>` +
    Array.from({ length: wholes * p.d }, (_, k) => `<rect x="${(left + k * unit / p.d).toFixed(1)}" y="${y}" width="${(unit / p.d).toFixed(1)}" height="${barH}" class="${k < p.n ? cls : "vis-off"}"/>`).join("");
  return `<svg class="vis compare-bars" viewBox="0 0 ${W} ${2 * barH + gap + 2}" role="img" aria-label="${esc(name)} wrote ${esc(given)}; the correct answer is ${esc(expected)}">
    ${row(a, 1, `wrote ${given}`, "vis-res")}${row(b, 1 + barH + gap, `correct ${expected}`, "vis-on")}</svg>`;
}

// ---------- Review helpers (the right-hand panel): what the mistake means, who else made it, the question worked out,
// and quick decisions. Explanations exist for the built-in fractions mistakes; any other mistake shows its own description.
const MIS_EXPLAIN = {
  M_PARTS_SWAPPED: ["Reads the bottom number as the parts taken and the top as the parts in the whole.", "Calls 3/4 \"four out of three\".", "Shade 3 of 4 equal parts; say \"3 parts out of 4\"."],
  M_EQUIV_NUMERATOR_UNCHANGED: ["Changes the bottom number but forgets the top must change by the same factor.", "Writes 2/3 = 2/6.", "Multiply top and bottom by the same number: 2/3 = 4/6."],
  M_EQUIV_ADDITIVE: ["Adds the same number to top and bottom, thinking that keeps the fraction the same.", "Writes 1/2 = 2/3 (added 1 to both).", "Only multiplying or dividing both keeps the size; show 1/2 and 2/3 as bars."],
  M_NOT_SIMPLIFIED: ["Stops before the fraction is in lowest terms, or divides by a factor that isn't the largest.", "Leaves 12/18 as 6/9.", "Find the greatest common factor first: 12 and 18 share 6."],
  M_SIMPLIFY_SUBTRACT: ["Takes the same number away from top and bottom instead of dividing.", "12/18 → subtract 11 → 1/7, or writes 1/2.", "Simplifying means dividing both by a common factor: 12 ÷ 6 / 18 ÷ 6 = 2/3."],
  M_NO_COMMON_DENOMINATOR: ["Doesn't see why the pieces must be the same size before adding or taking away.", "Adds 1/2 and 1/3 without changing either.", "Show halves and thirds as bars: they only add once both are sixths."],
  M_ADD_ACROSS: ["Adds the tops together and the bottoms together, like two separate sums.", "1/2 + 1/3 = 2/5.", "Make the bottoms the same first: 3/6 + 2/6 = 5/6. 2/5 is less than 1/2, so it can't be right."],
  M_SUB_ACROSS: ["Takes away the tops and the bottoms separately.", "3/4 − 1/6 = 2/(−2) or 2/2.", "Find a common denominator: 9/12 − 2/12 = 7/12."],
  M_NUMERATORS_NOT_SCALED: ["Finds the common bottom number but leaves the tops as they were.", "1/2 + 1/3 = 1/6 + 1/6 = 2/6.", "Whatever multiplies the bottom must multiply the top: 1/2 = 3/6, 1/3 = 2/6."],
  M_MIXED_WHOLE_DROPPED: ["Ignores the whole number in a mixed number and works with the fraction only.", "1 1/2 + 2/3 worked as 1/2 + 2/3.", "Turn the mixed number into one fraction first: 1 1/2 = 3/2."],
  M_MIXED_CONVERSION: ["Turns a mixed number into a fraction the wrong way.", "1 1/2 = 2/2 or 3/1.", "Wholes × bottom + top, over the same bottom: 1 1/2 = (1×2 + 1)/2 = 3/2."],
  M_MULT_KEEP_DENOMINATOR: ["Multiplies the tops but keeps one of the bottom numbers.", "2/3 × 3/5 = 6/5.", "Multiply tops and bottoms: (2×3)/(3×5) = 6/15 = 2/5."],
  M_MULT_DIV_CONFUSION: ["Flips a fraction when multiplying, using the rule for dividing.", "2/3 × 3/5 worked as 2/3 × 5/3.", "Flip only when dividing; to multiply, go straight across."],
  M_DIV_NO_RECIPROCAL: ["Divides top by top and bottom by bottom instead of flipping the second fraction.", "3/4 ÷ 1/2 = 3/2 by luck, or 1/2 ÷ 1/4 = 1/2.", "Keep, change, flip: 3/4 × 2/1 = 6/4 = 3/2."],
  M_RECIPROCAL_WRONG_OPERAND: ["Flips the first fraction instead of the one being divided by.", "3/4 ÷ 1/2 worked as 4/3 × 1/2.", "Only the fraction after ÷ is flipped."],
  M_COMPARE_BY_DENOMINATOR: ["Thinks a bigger bottom number means a bigger fraction.", "Says 4/7 > 3/5 because 7 > 5.", "A bigger bottom number means smaller pieces; compare with a common denominator."],
  M_COMPARE_BY_NUMERATOR: ["Compares only the top numbers of fractions with different bottoms.", "Says 4/7 > 3/5 because 4 > 3.", "Rewrite both over the same bottom: 21/35 and 20/35."],
  M_OF_ONLY_DIVIDES: ["Divides by the bottom number but forgets to multiply by the top.", "3/4 of 20 = 5.", "Divide by the bottom, then multiply by the top: 20 ÷ 4 × 3 = 15."],
  M_OF_INVERTED: ["Multiplies by the bottom and divides by the top.", "3/4 of 20 worked as 20 × 4 ÷ 3.", "Fraction of: ÷ bottom, × top."],
};
const gcd = (x, y) => (y ? gcd(y, x % y) : Math.abs(x));
const fr = (n, d) => { const g = gcd(n, d) || 1; return d / g === 1 ? `${n / g}` : `${n / g}/${d / g}`; };
// the correct working, one line per step, for the question shapes the fractions quizzes use; null for anything else
function fractionSteps(expr) {
  const one = (t) => parseFrac(t.trim());
  const s = String(expr || "").trim();
  let m = s.match(/^max\((.+),(.+)\)$/);
  if (m) {
    const a = one(m[1]), b = one(m[2]);
    if (!a || !b) return null;
    const L = a.d * b.d / gcd(a.d, b.d);
    return [`Same bottom number: ${a.n}/${a.d} = ${a.n * L / a.d}/${L}, ${b.n}/${b.d} = ${b.n * L / b.d}/${L}`,
      `${a.n * L / a.d} ${a.n * L / a.d > b.n * L / b.d ? ">" : "<"} ${b.n * L / b.d}, so ${a.n * L / a.d > b.n * L / b.d ? m[1].trim() : m[2].trim()} is bigger`];
  }
  m = s.match(/^(.+?)\s([+\-*/])\s(.+)$/);
  if (!m) {
    const a = one(s);
    if (!a || a.d === 1) return null;
    const g = gcd(a.n, a.d);
    return g > 1 ? [`The largest number that divides ${a.n} and ${a.d} is ${g}`, `${a.n} ÷ ${g} = ${a.n / g}, ${a.d} ÷ ${g} = ${a.d / g}`, `So ${s} = ${fr(a.n, a.d)}`]
      : [`${s} is already in lowest terms`];
  }
  const a = one(m[1]), b = one(m[3]), op = m[2], steps = [];
  if (!a || !b) return null;
  [[m[1], a], [m[3], b]].forEach(([t, p]) => { if (/\s/.test(t.trim())) steps.push(`Mixed number: ${t.trim()} = ${p.n}/${p.d}`); });
  if (op === "+" || op === "-") {
    const L = a.d * b.d / gcd(a.d, b.d), an = a.n * L / a.d, bn = b.n * L / b.d, n = op === "+" ? an + bn : an - bn;
    if (a.d !== b.d) steps.push(`Same bottom number ${L}: ${a.n}/${a.d} = ${an}/${L}, ${b.n}/${b.d} = ${bn}/${L}`);
    steps.push(`${op === "+" ? "Add" : "Take away"} the tops: ${an} ${op === "+" ? "+" : "−"} ${bn} = ${n}, so ${n}/${L}`);
    if (gcd(n, L) > 1) steps.push(`Simplify: ${n}/${L} = ${fr(n, L)}`);
  } else {
    const c = op === "/" ? { n: b.d, d: b.n } : b;
    if (op === "/") steps.push(`Dividing: flip the second fraction, ${b.n}/${b.d} → ${b.d}/${b.n}, and multiply`);
    const n = a.n * c.n, d = a.d * c.d;
    steps.push(`Multiply the tops and the bottoms: ${a.n} × ${c.n} = ${n}, ${a.d} × ${c.d} = ${d}, so ${n}/${d}`);
    if (gcd(n, d) > 1) steps.push(`Simplify: ${n}/${d} = ${fr(n, d)}`);
  }
  return steps;
}
// classmates (other student IDs) whose submission has the same suggested mistake
function sameInClass(mid) {
  const S = T.student, seen = new Map();
  (S?.rows || []).forEach((r) => {
    const key = r.student_uid || `name:${r.learner_alias}`;
    if (key !== S.key && (r.mistakes || []).includes(mid)) seen.set(key, r.learner_alias);
  });
  return [...seen.values()];
}
function helpPanel(a, clear, unclear) {
  const r = a.attempt1, name = a.learner_alias;
  const per = clear.map((f, i) => {
    const g = r.graded.find((x) => x.question_id === f.question_id) || {};
    const ex = MIS_EXPLAIN[f.misconception_id], others = sameInClass(f.misconception_id), steps = fractionSteps(g.expression);
    return `<div class="help-for" data-for="${i}"${i ? " hidden" : ""}>
      <section><h4>What this mistake means</h4>${ex ? `<p>${esc(ex[0])}</p><p class="caption">For example: ${esc(ex[1])}</p><p class="caption">To teach it: ${esc(ex[2])}</p>`
        : `<p>${esc(misInfo(f.skill_id, f.misconception_id)?.description || f.description)}</p>`}</section>
      <section><h4>Same mistake in this class</h4>${others.length ? `<p><b>${plural(others.length, "other student")}</b>: ${esc(others.slice(0, 6).join(", "))}${others.length > 6 ? ` and ${others.length - 6} more` : ""}</p>
        <p class="caption">Worth teaching to the group, not just to ${esc(name)}.</p>` : `<p class="caption">Nobody else in this class so far.</p>`}</section>
      <section><h4>The question</h4><p><b>${esc(f.question_id)}</b>&nbsp; <span class="num">${esc(g.expression || "")}</span></p>
        ${steps ? `<ol class="steps-list">${steps.map((x) => `<li>${esc(x)}</li>`).join("")}</ol>` : ""}
        <p class="caption">Correct answer <b class="num">${esc(g.expected || "")}</b> · ${esc(name)} wrote <b class="num">${esc(g.given || "—")}</b></p>
        ${r.working.provided && r.working.lines.length ? `<details class="change"><summary>${esc(name)}'s working</summary><ol class="working">${r.working.lines.map((l) => `<li>${esc(l)}</li>`).join("")}</ol></details>` : ""}</section>
    </div>`;
  }).join("");
  return `<aside class="review-help" aria-label="Help with this review">${per}
    <section class="quick"><h4>Quick decisions</h4>
      <button type="button" class="secondary small" data-quick="all-yes">Practise every mistake</button>
      <button type="button" class="secondary small" data-quick="all-no">Practise none</button>
      <button type="button" class="secondary small" data-quick="guessing">Likely guessing: skip ${esc(name)}</button></section>
  </aside>`;
}

function stageWrong(a) {
  const r = a.attempt1, name = a.learner_alias;
  const order = a.findings_by_priority || r.findings.map((f) => f.id);
  const findings = order.map((fid) => r.findings.find((f) => f.id === fid)).filter(Boolean);
  const graded = (f) => r.graded.find((x) => x.question_id === f.question_id) || {};
  const clear = findings.filter((f) => f.misconception_id), unclear = findings.filter((f) => !f.misconception_id), n = clear.length;
  const where = (f) => { const g = graded(f); return `${esc(skillName(f.skill_id))} · ${esc(f.question_id)}: ${esc(g.expression || "")} · ${esc(name)} wrote <b class="num">${esc(g.given || "—")}</b>, correct <span class="num">${esc(g.expected || "")}</span>`; };
  let h = answersStrip(a) + `<div class="review-grid"><div class="review-main"><section class="r-sec one-at-a-time" data-count="${n}">`;
  // one card per mistake; only one is shown at a time. Choosing Yes or No moves on to the next one.
  h += clear.map((f, i) => { const m = misInfo(f.skill_id, f.misconception_id); return `<div class="mistake oat-card" data-i="${i}"${i ? " hidden" : ""}>
      <div class="oat-body"><p class="oat-count">Mistake ${i + 1} of ${n}</p>
      <p class="caption">${where(f)}</p>
      <p class="mistake-what">${esc(m?.description || f.description)}</p>
      <p class="caption">${esc(sureWords(f.confidence))}${f.evidence.length ? ` · seen in ${f.evidence.map((e) => `“${esc(e.quote)}”`).join(", ")}` : ""}</p></div>
      <div class="oat-side">${compareBars(graded(f).given, graded(f).expected, name)}${yesNo(f, name)}
      ${i ? `<button type="button" class="link-btn" data-go="${i - 1}">${icon("back")}<span>Previous mistake</span></button>` : ""}</div></div>`; }).join("");
  // the last page: what was decided (tap one to change it), and the answers the AI couldn't explain
  h += `<div class="oat-card oat-summary" data-i="${n}"${n ? " hidden" : ""}>
      <h3>${n ? "Your decisions" : "What went wrong"}</h3>
      ${n ? `<ul class="decisions">${clear.map((f, i) => `<li><button type="button" class="link-btn" data-go="${i}"><span>${esc(misInfo(f.skill_id, f.misconception_id)?.description || f.description)}</span>
        <span class="caption">${esc(f.question_id)} · ${esc(skillName(f.skill_id))}</span></button><b class="decision-word" data-word="${esc(f.id)}"></b></li>`).join("")}</ul>` : ""}
      ${unclear.length ? `<details class="unclear-box"><summary><span><b>${plural(unclear.length, "answer")} the AI couldn't explain</b>
        <span class="caption">Not practised unless you choose Yes</span></span></summary><ul class="unclear-rows">${unclear.map((f) => `<li>
        <span class="unclear-q caption">${where(f)}</span>${yesNo(f, name)}</li>`).join("")}</ul></details>` : ""}
      ${!findings.length ? `<p>No wrong answers to look at. Make the practice to move on.</p>` : ""}</div>`;
  h += `</section></div>` + helpPanel(a, clear, unclear) + `</div>`;
  return h + reviewBar(`<span id="keptCount"></span>`, `<button type="button" id="confirmFindings">Next: make the practice ${icon("next")}</button>`);
}

// practice, grouped by skill; everything checked in code goes, unless the teacher removes it
const practiceCard = (p) => `<div class="pq ${p.status}">
    <p class="pq-text">${esc(p.text)}</p>
    <div class="pq-foot"><span class="pq-answer">${p.verified ? `${mark(true)}<span>Answer <b class="num">${esc(p.answer)}</b></span>` : `${mark(false)}<span>Couldn't be checked, so it won't be sent</span>`}</span>
      ${p.status === "pending" && p.verified ? `<button class="small secondary" data-reject="${esc(p.id)}">Remove</button>`
        : p.status === "rejected" ? `<span class="caption">Removed</span>${p.verified ? ` <button class="small secondary" data-restore="${esc(p.id)}">Undo</button>` : ""}` : ""}</div>
    </div>`;
const OPEN_SKILLS = new Set();                          // practice folds the teacher opened stay open after a Remove
const bySkill = (items) => [...new Set(items.map((p) => p.skill_id))].map((sid) => {
  const mine = items.filter((p) => p.skill_id === sid), gone = mine.filter((p) => p.status === "rejected").length;
  return `<details class="skill-fold" data-skill="${esc(sid)}"${OPEN_SKILLS.has(sid) ? " open" : ""}><summary><b>${esc(skillName(sid))}</b>
    <span class="caption">${plural(mine.length - gone, "question")}${gone ? ` · ${gone} removed` : ""}</span></summary>${mine.map(practiceCard).join("")}</details>`;
}).join("");
function stagePractice(a) {
  const items = a.practice || [], name = a.learner_alias;
  const going = items.filter((p) => p.status !== "rejected" && p.verified).length;
  let h = `<section class="r-sec"><h3>${esc(name)}'s practice</h3>
    <p class="caption">Every answer below was worked out in code. Remove any question you don't want; the rest go to ${esc(name)} when you send.</p>` + notices(a.practice_notices);
  const short = (a.gaps || []).map((g) => g.skill_id)
    .filter((sid) => items.filter((p) => p.skill_id === sid && p.verified && p.status !== "rejected").length < 3);
  h += items.length ? bySkill(items)
    : short.length ? `<p>No questions could be written yet. Try again below, or send ${esc(name)} the feedback without practice.</p>`
    : `<p>No practice: no skill was chosen. You can still send ${esc(name)} the feedback.</p>`;
  if (short.length) h += `<p class="caption">These skills have fewer than 3 checked questions:</p><div class="row">${short.map((sid) =>
    `<button class="secondary" data-regen="${esc(sid)}">Write new questions for ${esc(skillName(sid))}</button>`).join("")}</div>`;
  h += `</section>`;
  return h + reviewBar(`${plural(going, "question")} will be sent`, `<button type="button" id="sendBtn">Send to ${esc(name)}</button>`);
}
function stageSent(a) {
  const items = a.practice || [], name = a.learner_alias, waiting = items.filter((p) => p.status === "pending");
  let h = `<section class="r-sec"><div class="success"><span>Sent to ${esc(name)}: ${plural((a.gaps || []).length, "skill")} to practise and ${plural(items.filter((p) => p.status === "approved").length, "question")}. ${a.status === "reassessed" ? "The second attempt is in; the updated plan is below." : "Waiting for practice and the second attempt."}</span></div>`;
  if (waiting.length) h += `<h3>New questions to check</h3><p class="caption">${esc(name)} ran out of questions, so new ones were written. Send the ones you want.</p>${bySkill(waiting)}
    <div class="row"><button type="button" id="sendNew">Send ${plural(waiting.filter((p) => p.verified).length, "new question")}</button></div>`;
  else {
    const out = a.needs_practice || Object.entries(a.mastery || {}).filter(([, m]) => m.stuck).map(([sid]) => sid);
    if (out.length) h += `<p>${esc(name)} needs new practice questions for ${esc(out.map(skillName).join(", "))}: they ran out, or the second attempt found a new gap.</p><div class="row">${out.map((sid) =>
      `<button class="secondary" data-regen="${esc(sid)}">Write new questions for ${esc(skillName(sid))}</button>`).join("")}</div>`;
  }
  if (a.plan) h += section("Updated learning plan", renderPlan(a.plan, a.plan_audio, { title: false }), a.status === "reassessed", arrow(a.plan.score_change));
  return h + `<div class="do-now" id="nextStudent" hidden></div></section>`;
}

function wireReview(a) {
  const box = $("#page-view");
  // errors appear right under the control that failed
  const out = (e, el) => {
    $$(".action-error", box).forEach((x) => x.remove());
    const host = el?.closest(".row, .suggest, .pq") || $("#detailOut");
    const msg = String(e.message || e).replace(/\.?$/, ".");
    const fix = /\b(first|approve|reject|wait|try again|choose|upload|check)\b/i.test(msg) ? "" : " Refresh this page to see the current status, then try again.";
    host.insertAdjacentHTML(host.id === "detailOut" ? "beforeend" : "afterend", `<div class="error action-error" role="alert"><span>${esc(msg + fix)}</span></div>`);
  };
  const toTop = async () => { await refresh(); window.scrollTo({ top: 0 }); };
  const kept = () => {
    const n = $$("[data-fid]", box).filter((row) => row.querySelector("input[value=confirm]").checked).length;
    if ($("#keptCount")) $("#keptCount").textContent = n ? `${plural(n, "mistake")} to practise` : "Nothing to practise yet";
  };
  $$("[data-fid] input[type=radio]", box).forEach((x) => x.addEventListener("change", kept));
  kept();
  const cards = $$(".oat-card", box);
  const word = () => $$("[data-word]", box).forEach((w) => {
    const yes = $(`[data-fid="${CSS.escape(w.dataset.word)}"] input[value=confirm]`, box)?.checked;
    w.textContent = yes ? "Practise" : "No";
  });
  const show = (i) => {
    cards.forEach((c) => { c.hidden = +c.dataset.i !== i; });
    const forI = $$(".help-for", box);
    forI.forEach((x) => { x.hidden = +x.dataset.for !== i; });
    word();
    const now = cards.find((c) => !c.hidden);
    (now?.querySelector("input:checked") || now?.querySelector("h3, .link-btn"))?.focus({ preventScroll: true });
  };
  $$("[data-go]", box).forEach((b) => b.addEventListener("click", () => show(+b.dataset.go)));
  $$("[data-quick]", box).forEach((b) => b.addEventListener("click", () => {
    const yes = b.dataset.quick === "all-yes";
    $$("[data-fid]", box).forEach((row) => {
      const named = !!row.closest(".oat-card.mistake");                 // "practise every mistake" means the named ones
      const want = yes && named ? "confirm" : yes ? null : "reject";
      if (want) row.querySelector(`input[value=${want}]`).checked = true;
    });
    kept();
    show(cards.length - 1);                                          // go to the summary to check and continue
  }));
  // "click", not "change": choosing the answer that is already selected still moves on
  $$(".oat-card:not(.oat-summary) input[type=radio]", box).forEach((x) => x.addEventListener("click", () => {
    const i = +x.closest(".oat-card").dataset.i;
    setTimeout(() => show(i + 1), 250);                   // a short beat so the choice is seen before moving on
  }));
  word();
  $$(".skill-fold", box).forEach((d) => d.addEventListener("toggle", () => {
    if (d.open) OPEN_SKILLS.add(d.dataset.skill); else OPEN_SKILLS.delete(d.dataset.skill);
  }));
  $("#confirmFindings")?.addEventListener("click", (ev) => busy(ev.target, async () => {
    const decisions = $$("[data-fid]", box).map((row) => ({ id: row.dataset.fid, action: row.querySelector("input[type=radio]:checked").value }));
    const done = progressNotes($("#detailOut"), ["Saving your decisions…", "Writing practice questions for each skill…", "Checking every answer in code…", "Almost done…"]);
    try { await api(`/api/instructor/assessments/${a.id}/findings`, { json: { decisions } }); done(); await toTop(); }
    catch (e) { done(); out(e, ev.target); }
  }));
  $$("[data-reject]", box).forEach((b) => b.addEventListener("click", () => busy(b, async () => {
    try { await api(`/api/instructor/assessments/${a.id}/practice`, { json: { decisions: [{ id: b.dataset.reject, action: "reject" }] } }); await refresh(); } catch (e) { out(e, b); }
  })));
  $$("[data-restore]", box).forEach((b) => b.addEventListener("click", () => busy(b, async () => {
    try { await api(`/api/instructor/assessments/${a.id}/practice`, { json: { decisions: [{ id: b.dataset.restore, action: "restore" }] } }); await refresh(); } catch (e) { out(e, b); }
  })));
  $$("[data-regen]", box).forEach((b) => b.addEventListener("click", () => busy(b, async () => {
    try { await api(`/api/instructor/assessments/${a.id}/practice/regenerate`, { json: { skill_id: b.dataset.regen } }); await refresh(); } catch (e) { out(e, b); }
  })));
  // sending decides every question still open (checked ones go, unchecked ones can't) and then releases
  const decideRest = async () => {
    const decisions = (a.practice || []).filter((p) => p.status === "pending").map((p) => ({ id: p.id, action: p.verified ? "approve" : "reject" }));
    if (decisions.length) await api(`/api/instructor/assessments/${a.id}/practice`, { json: { decisions } });
  };
  $("#sendBtn")?.addEventListener("click", (ev) => busy(ev.target, async () => {
    const done = progressNotes($("#detailOut"), ["Writing the explanations…", "Checking them against the practice answers…", "Recording the audio version…", "Almost done…"]);
    try { await decideRest(); await api(`/api/instructor/assessments/${a.id}/release`, { method: "POST" }); done(); await toTop(); }
    catch (e) { done(); out(e, ev.target); }
  }));
  $("#sendNew")?.addEventListener("click", (ev) => busy(ev.target, async () => {
    try { await decideRest(); await refresh(); } catch (e) { out(e, ev.target); }
  }));
  if ($("#nextStudent")) api("/api/instructor/assessments").then((rows) => {
    const next = queue(rows).find((r) => r.id !== a.id), el = $("#nextStudent");
    if (!el) return;
    el.innerHTML = next ? `<p class="caption">Next</p><h3>${esc(next.learner_alias)}</h3><p>${esc(next.class_name)} · ${esc(next.quiz_title)}</p>
      <a class="button-link primary" data-from="review" href="${reviewHref(next)}">Open ${esc(next.learner_alias)}'s work</a>`
      : `<p class="caption">Next</p><h3>All caught up</h3><p>Nobody else is waiting for a review.</p>`;
    el.hidden = false;
  }).catch(() => {});
}

// ---------- Class insights: a page of three cards, each view its own page
const INS = {
  heat: ["Reports", "Which skills each student is missing, and which small groups to teach together.", "target"],
  dis: ["AI and your decisions", "Every time you changed or rejected the AI's diagnosis. Use it to judge how far to trust the AI.", "compare"],
  usage: ["AI usage", "Tokens and time per prompt version and model, to keep cost and speed in check.", "gauge"],
};
route("/t/insights", () => insightsPage("heat"));
route("/t/insights/:part", (part) => insightsPage(part));
async function insightsPage(part) {
  const p = INS[part];
  if (!p) { redirect("/t/insights"); return; }
  $(`#page-ins-${part} .page-top`).innerHTML = pageTop({ trail: part === "heat" ? [] : [["Reports", "/t/insights"]], title: p[0], purpose: p[1] });
  showT(`ins-${part}`);
  const seq = SEQ;
  if (!CLASSES.length) await refreshClasses().catch(() => {});
  if (stale(seq)) return;
  ({ heat: loadHeat, dis: loadDis, usage: loadUsage })[part]();
}
async function loadHeat() {
  try {
    const cid = $("#heatClass").value;
    const d = await api(`/api/instructor/heatmap${cid ? `?class_id=${encodeURIComponent(cid)}` : ""}`);
    const cls = { gap: "bad", ok: "ok", no_evidence: "warn" };
    $("#heat").innerHTML = d.grid.length ? `<div class="scroll"><table class="heat"><tr><th>Student</th>${d.skills.map((s) => `<th title="${esc(d.names[s])}">${esc(s)}</th>`).join("")}</tr>${d.grid.map((r) =>
      `<tr><td>${esc(r.learner)} <span class="muted">${esc(r.student_uid || "")}</span></td>${d.skills.map((s) => `<td class="cell ${cls[r.cells[s]] || ""}" title="${esc(r.cells[s])}">${r.cells[s] === "gap" ? "gap" : r.cells[s] === "ok" ? icon("check") : r.cells[s] === "no_evidence" ? "?" : ""}</td>`).join("")}</tr>`).join("")}</table></div>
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
  const seq = SEQ;
  try { await refreshClasses(); } catch (e) { $(`#page-setup-${part} .page-top`).innerHTML = errBox(e); }
  if (stale(seq)) return;
  const cls = cid && CLASSES.find((c) => c.id === cid);
  if (cls) { $("#editClass").value = cid; $("#quizClass").value = cid; }
  const trail = cls ? [...CLASSES_TRAIL, [cls.name, `/t/classes/${enc(cid)}`]]
    : [...HOME, ["Set up", "/t/setup"], ...(part === "content" ? [["Add a quiz", "/t/setup/quiz"]] : [])];
  $(`#page-setup-${part} .page-top`).innerHTML = pageTop({ trail, title: p[0], purpose: p[1] });
  ["#createClassOut", "#saveClassOut", "#addQuizOut"].forEach((s) => { if (ENTER) $(s).innerHTML = ""; });
  if (part === "edit") await loadEditClass();
  if (stale(seq)) return;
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
    <dt><a href="#/t">To review</a></dt><dd>Everyone waiting for you, most urgent first. Each review is four steps: check answers, confirm misconceptions, approve practice, release.</dd>
    <dt><a href="#/t/classes">Classes</a></dt><dd>Each class with its students. Open a student for their marks, gaps, skill route, attempts and history, all on one page.</dd>
    <dt><a href="#/t/insights">Reports</a></dt><dd>A heatmap of missing skills with suggested small groups. The project team can also see where you disagreed with the AI and how much AI was used.</dd>
    <dt><a href="#/t/setup">Set up</a></dt><dd>Create classes, add lists of student IDs, and add quizzes.</dd>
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
>>>>>>> b8111aca38283017a86d5229cc53567fb3689b54
