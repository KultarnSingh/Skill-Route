// Runs the front end's decision logic for real (not a text search): pulls single functions out of static/app.js
// and runs them in a small sandbox. Called by tests/test_frontend_logic.py; exits 1 with a message on the first failure.
import { readFileSync } from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";

const src = readFileSync(new URL("../static/app.js", import.meta.url), "utf8");

// the source of one top-level statement: "function name(...) {...}" or "const name = ...;"
function pick(name) {
  const m = new RegExp(`^(?:async )?(?:function ${name}\\(|const ${name} = )`, "m").exec(src);
  if (!m) throw new Error(`${name} not found in app.js`);
  let i = m.index, depth = 0, seenBody = false;
  const stack = [];                               // open quotes and template literals
  for (; i < src.length; i++) {
    const c = src[i], top = stack[stack.length - 1];
    if (top === "'" || top === '"') { if (c === "\\") i++; else if (c === top) stack.pop(); continue; }
    if (top === "`") {
      if (c === "\\") i++;
      else if (c === "`") stack.pop();
      else if (c === "$" && src[i + 1] === "{") { stack.push("${"); depth++; i++; }
      continue;
    }
    if (c === "'" || c === '"' || c === "`") { stack.push(c); continue; }
    if (c === "/" && src[i + 1] === "/") { i = src.indexOf("\n", i) - 1; continue; }
    if ("([{".includes(c)) { depth++; if (c === "{") seenBody = true; continue; }
    if (")]}".includes(c)) {
      depth--;
      if (c === "}" && top === "${") { stack.pop(); continue; }
      if (depth === 0 && c === "}" && src.startsWith("function", m.index + (m[0].startsWith("async") ? 6 : 0)) && seenBody) return src.slice(m.index, i + 1);
      continue;
    }
    if (c === ";" && depth === 0) return src.slice(m.index, i + 1);
  }
  throw new Error(`could not read ${name}`);
}

const field = () => ({ value: "typed", innerHTML: "shown" });
const els = {};
const ctx = {
  $: (sel) => (els[sel] ||= field()),
  esc: (v) => String(v ?? ""), enc: encodeURIComponent,
  plural: (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`,
  WAITING: ["awaiting_review", "practice_review"],
  LEARNER: { name: "A" }, CURRENT: { id: "x" }, SUBMITTED: { id: "x" }, QUIZ_ID: "QZ",
};
vm.createContext(ctx);
for (const name of ["forgetStudent", "keepByDefault", "isStuck", "queue", "journeyStops", "groupStudents", "normAnswer", "parseFrac", "gcd", "fr", "fractionSteps"]) vm.runInContext(pick(name), ctx);
const run = (code) => vm.runInContext(code, ctx);
// arrays made inside the sandbox are compared as JSON text (strict equality also compares the array's origin)
const same = (a, b, msg) => assert.equal(JSON.stringify(a), JSON.stringify(b), msg);

// 1. opening the start page forgets the last student on a shared computer
run("forgetStudent()");
assert.equal(ctx.LEARNER, null, "the student is forgotten");
assert.equal(ctx.CURRENT, null, "their results are forgotten");
assert.equal(ctx.SUBMITTED, null);
for (const sel of ["#alias", "#uid", "#lookupId"]) assert.equal(els[sel].value, "", `${sel} is cleared`);
assert.equal(els["#results"].innerHTML, "", "the results page is emptied");

// 2. a named misconception starts on Keep; an answer the AI couldn't explain starts on Reject; a saved decision wins
const keep = (f) => run(`keepByDefault(${JSON.stringify(f)})`);
assert.equal(keep({ status: "pending", misconception_id: "M_ADD_ACROSS" }), true);
assert.equal(keep({ status: "pending", misconception_id: null }), false);
assert.equal(keep({ status: "confirmed", misconception_id: null }), true);
assert.equal(keep({ status: "rejected", misconception_id: "M_ADD_ACROSS" }), false);

// 3. the review list: reviews by attention (oldest first on a tie), then students stuck in practice; finished work is left out
const rows = [
  { id: "stuck", status: "released", needs_practice: ["S6"], attention: 0, created: 1 },
  { id: "low", status: "awaiting_review", attention: 0.5, created: 2 },
  { id: "high", status: "awaiting_review", attention: 2, created: 9 },
  { id: "practice", status: "practice_review", attention: 0.5, created: 1 },
  { id: "done", status: "reassessed", attention: 0, created: 3 },
];
same(run(`queue(${JSON.stringify(rows)}).map((r) => r.id)`), ["high", "practice", "low", "stuck"]);

// 4. the student's route has exactly one "You are here", in the right place
const stops = (data, route) => { ctx.CURRENT = { route, justFixed: new Set() }; return run(`journeyStops(${JSON.stringify(data)})`); };
const here = (s) => s.filter((x) => x.state === "current").map((x) => x.title);
const base = { score: 6, out_of: 10 };
same(here(stops({ ...base, status: "awaiting_review" }, [])), ["Your teacher checks your work"], "before release");
const route = [{ skill_id: "S5", name: "Add fractions", state: "fixed" }, { skill_id: "S10", name: "Divide fractions", state: "detour", fresh_items: 3 }];
same(here(stops({ ...base, status: "released", learning_gaps: [{}] }, route)), ["Practise: Divide fractions"], "the open gap");
route[1].state = "fixed";
same(here(stops({ ...base, status: "released", learning_gaps: [{}] }, route)), ["Take your second attempt"], "after every gap is fixed");
same(here(stops({ ...base, status: "reassessed", learning_gaps: [{}], plan: { score_change: "6->9" } }, route)), [], "all done");

// 5. one student ID submitted under two names shows both names, so the teacher never reviews one child under another's name
const grouped = run(`groupStudents(${JSON.stringify([
  { student_uid: "S2003", learner_alias: "Zoya Khan", created: 1, status: "awaiting_review", attention: 1, flags: 0, stuck: [] },
  { student_uid: "S2003", learner_alias: "Motion Test", created: 2, status: "awaiting_review", attention: 1, flags: 0, stuck: [] },
])})`);
assert.equal(grouped.length, 1);
assert.equal(grouped[0].name, "Motion Test / Zoya Khan", "every name used with the ID is shown");

// 6. the review's answer bars read plain fractions, mixed numbers and whole numbers, and nothing else
const frac = (t) => JSON.stringify(run(`parseFrac(${JSON.stringify(t)})`));
assert.equal(frac("1/2"), '{"n":1,"d":2}');
assert.equal(frac("1 1/2"), '{"n":3,"d":2}', "a mixed number becomes an improper fraction");
assert.equal(frac("½"), '{"n":1,"d":2}', "the ½ character is read too");
assert.equal(frac("3"), '{"n":3,"d":1}');
assert.equal(frac("2/0"), "null", "no bar for a zero denominator");
assert.equal(frac("0.5"), "null", "decimals get no bars");

// 7. the review panel's worked steps end on the right answer for every question shape in the fractions quizzes
const last = (e) => { const s = run(`fractionSteps(${JSON.stringify(e)})`); return s ? s[s.length - 1] : null; };
assert.match(last("1/2 + 1/3"), /5\/6$/);
assert.match(last("3/4 - 1/6"), /7\/12$/);
assert.match(last("12/18"), /= 2\/3$/);
assert.match(last("2/3 * 3/5"), /= 2\/5$/);
assert.match(last("3/4 / 1/2"), /= 3\/2$/);
assert.match(last("max(3/5, 4/7)"), /3\/5 is bigger$/);
assert.match(last("1 1/2 + 2/3"), /13\/6$/);
assert.match(last("3/4 * 20"), /= 15$/);
assert.equal(last("0.5 + 1"), null, "shapes it can't work out show no steps");

console.log("front-end logic: ok");
