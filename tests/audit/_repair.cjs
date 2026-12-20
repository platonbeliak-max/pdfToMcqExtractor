// node tests/audit/_repair.cjs  -> /tmp/k/out/repaired.json + report
const fs = require("fs");
const O = "/tmp/k/out/";
const all = require(O + "all.json");
const FILES = ["a1", "a2", "a3", "a4", "b1", "b2", "b3"];
const n = (s) => (s || "").toLowerCase().replace(/ё/g, "е").replace(/ĸ/g, "к").replace(/[^а-яa-z0-9]/g, "");
const kind = (x) => x.tags?.[0] ?? (Object.keys(x.options).length ? "choice" : "text");
const L = "ABCDEFGHIJ";

const FOOT = [
  /\s*Стр\.\s*\d+\s*из\s*\d+[\s\S]*$/,
  /\s*\d{2}\.\d{2}\.\d{4},\s*\d{1,2}:\d{2}[\s\S]*$/,
  /\s*(Обучающий|Контролирующий) тест[\s\S]*$/,
  /\s*https?:\/\/\S+[\s\S]*$/,
];
const strip = (s) => { let t = (s || "").replace(/ĸ/g, "к"); for (const r of FOOT) t = t.replace(r, ""); return t.replace(/\s+/g, " ").trim(); };
const JUNK = /(Выберите один|Вопрос \d|Баллов|Балл:|Отметить вопрос|https?:|Стр\. \d|Обучающий тест|Контролирующий тест|Перейти на|Ваш ответ|→ \?)/;
const truncatedHead = (q) => /^[а-яё]/.test(q) && !/^(в|во|на|при|для|из|к|с|у|о|об|по|от|до|за|под|над|как|какой|какая|какие|каким|что|чем|где|куда|сколько)\s/i.test(q);

// ---- 1. b1 hand-drawn ticks ----
const ink = {};
for (const p of require(O + "b1.ink.json")) ink[p.page] = p.inks.filter((k) => !k.f && k.lw >= 3 && k.col === "#000000" && /^[a-h]\.\s*\S/.test((k.text || "").replace(/ĸ/g, "к")));
const b1items = require(O + "b1.json").filter((x) => Object.keys(x.options).length >= 2);
function inkAnswer(x) {
  const B1_OFFSET = 1693;
  if (x.pageNumber <= B1_OFFSET) return null;
  const page = x.pageNumber - B1_OFFSET, got = new Set();
  const optSet = Object.values(x.options).map(n).sort().join(",");
  const printed = b1items.find((b) => Math.abs(b.pageNumber - page) <= 1 && Object.values(b.options).map(n).sort().join(",") === optSet);
  if (!printed) return null;
  const keyByText = Object.fromEntries(Object.entries(x.options).map(([k2, v]) => [n(v), k2]));
  for (const pg of [page, page + 1]) for (const k of ink[pg] || []) {
    const m = k.text.replace(/ĸ/g, "к").match(/^([a-h])\.\s*(.+)$/);
    const pre = n(m[2]).slice(0, 14);
    const po = printed.options[m[1].toUpperCase()];
    if (pre.length < 3 || !po || !n(po).startsWith(pre)) continue;
    got.add(keyByText[n(po)]);
  }
  return got.size ? [...got].sort() : null;
}

// ---- 2. options leaked into stem ----
function splitLeaked(q) {
  const start = q.search(/(^|\s)a\.\s/);
  if (start < 0) return null;
  const stem = q.slice(0, start).trim();
  const parts = []; let pos = start + (q[start] === " " ? 1 : 0) + 3;
  for (let i = 1; i <= 9; i++) {
    const tag = " " + "abcdefghij"[i] + ". ";
    const at = q.indexOf(tag, pos);
    if (at < 0) { parts.push(q.slice(pos)); break; }
    parts.push(q.slice(pos, at)); pos = at + tag.length;
  }
  const opts = parts.map((p) => strip(p)).filter(Boolean);
  if (opts.length < 2 || opts.some((o) => o.length < 2)) return null;
  return { stem, opts };
}
function matchAnswer(opts, ans) {
  const a = strip(ans), hit = [];
  let rest = a;
  const sorted = opts.map((o, i) => [o, i]).sort((p, q) => q[0].length - p[0].length);
  for (const [o, i] of sorted) {
    const re = new RegExp("(^|,\\s*)" + o.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(?=\\s*,|\\s*$)");
    if (re.test(rest)) { hit.push(i); rest = rest.replace(re, "$1"); }
  }
  if (!hit.length || n(rest).length) return null;
  return hit.sort((p, q) => p - q);
}

// full stems from every attempt, keyed by option set, to heal cut-off beginnings
const stemsByOpts = {};
const addStem = (stem, opts) => { if (!stem || truncatedHead(stem)) return; const k = opts.map(n).sort().join(","); (stemsByOpts[k] ||= []).push(stem); };
for (const x of all) {
  const o = Object.values(x.options);
  if (kind(x) === "choice" && o.length >= 2) addStem(strip(x.question), o.map(strip));
  const sp = !o.length && splitLeaked(strip(x.question)); if (sp) addStem(sp.stem, sp.opts);
}
function healStem(stem, opts) {
  if (!truncatedHead(stem)) return stem;
  const c = stemsByOpts[opts.map(n).sort().join(",")] || [];
  const full = c.find((s) => n(s).endsWith(n(stem)) && n(s).length > n(stem).length);
  return full || null;
}

// ---- 3/4. cloze ----
function cloze(x) {
  const q = strip(x.question), a = strip(x.answerText || "");
  const blanks = (q.match(/___/g) || []).length;
  const fills = [...a.matchAll(/«([^»]+)»/g)].map((m) => m[1].trim());
  if (blanks && fills.length === blanks) return { q: q.replace(/\s*□\s*/g, " ").replace(/\s+/g, " ").trim(), a: fills.join(" ") };
  if (blanks && !fills.length && a && a.split(/\s+/).length === blanks && !/___/.test(a)) return { q: q.replace(/\s*□\s*/g, " ").trim(), a };
  return null;
}
function matchingAsCloze(x) {
  const keys = Object.keys(x.options), pairs = x.matching?.pairs || {};
  if (!keys.length || keys.some((k) => !pairs[k])) return null;
  const labels = keys.map((k) => strip(x.options[k]));
  const fragmenty = labels.every((l) => l === "" || /^[а-яё(]/.test(l) || l.split(/\s+/).length <= 2);
  const stem = strip(x.question);
  if (!fragmenty || !stem || /[?:]$/.test(stem) || truncatedHead(stem)) return null;
  if (labels.some((l) => /\d+\./.test(l)) || /цифрами|обозначенн/i.test(stem)) return null;
  const qt = (stem + " " + labels.map((l) => ("___ " + l).trim()).join(" ")).replace(/\s+/g, " ").trim();
  return { q: qt, a: keys.map((k) => pairs[k]).join(" ") };
}

const out = [], rep = {};
const bump = (k) => (rep[k] = (rep[k] || 0) + 1);
const asText = (x, q, a, why) => ({ ...x, question: q, options: {}, correctAnswer: null, answerText: a, status: "answered", confidence: "high", tags: ["text"], matching: undefined, repaired: why });
for (const x of all) {
  const k = kind(x), opts = Object.values(x.options);
  const inked = k === "choice" && opts.length >= 2 ? inkAnswer(x) : null;
  if (inked) {
    const known = (x.correctAnswer || "").split(",").filter(Boolean);
    if (known.some((c) => !inked.includes(c))) { bump("ink:conflict"); out.push(x); continue; }
    out.push({ ...x, question: strip(x.question), correctAnswer: inked.join(","), answerText: inked.map((c) => x.options[c]).join("; "), status: "answered", confidence: "high", repaired: "ink" });
    bump(x.status === "answered" ? "ink:confirmed" : "ink:filled"); continue;
  }
  if (!opts.length && /(^|\s)a\.\s/.test(x.question) && x.answerText) {
    const sp = splitLeaked(strip(x.question));
    const hit = sp && matchAnswer(sp.opts, x.answerText);
    const stem = sp && hit && healStem(sp.stem, sp.opts);
    if (stem && stem.length >= 12) {
      const options = {}; sp.opts.forEach((o, i) => (options[L[i]] = o));
      out.push({ ...x, question: stem, options, correctAnswer: hit.map((i) => L[i]).join(","), answerText: hit.map((i) => sp.opts[i]).join("; "), status: "answered", confidence: "high", tags: undefined, repaired: "leaked" });
      bump("leaked:fixed"); continue;
    }
    bump(!sp ? "leaked:nosplit" : !hit ? "leaked:noanswer" : "leaked:truncated"); out.push(x); continue;
  }
  if (k === "text" && x.status === "answered" && /___/.test(x.question)) {
    const c = cloze(x);
    if (c && !truncatedHead(c.q) && !JUNK.test(c.q) && !JUNK.test(c.a)) { out.push(asText(x, c.q, c.a, "cloze")); bump("cloze:fixed"); continue; }
    bump("cloze:skip"); out.push(x); continue;
  }
  if (k === "matching" && x.status === "answered" && Object.values(x.options).some((o) => strip(o).length < 4 || /^[а-яё(]/.test(strip(o)))) {
    const c = matchingAsCloze(x);
    if (c && !JUNK.test(c.q)) { out.push(asText(x, c.q, c.a, "matchCloze")); bump("matchCloze:fixed"); continue; }
    bump("matchCloze:skip"); out.push(x); continue;
  }
  if (x.status === "answered") {
    const q = strip(x.question), a = strip(x.answerText);
    if (q !== x.question || a !== (x.answerText || "")) { bump("footer:stripped"); out.push({ ...x, question: q, answerText: a, options: Object.fromEntries(Object.entries(x.options).map(([k2, v]) => [k2, strip(v)])) }); continue; }
  }
  out.push(x);
}
fs.writeFileSync(O + "repaired.json", JSON.stringify(out, null, 1));
console.log(rep);
const samples = {};
for (const x of out) if (x.repaired && (samples[x.repaired] ||= []).length < 4) samples[x.repaired].push({ q: x.question.slice(0, 200), o: x.options, a: x.answerText.slice(0, 120), c: x.correctAnswer, p: x.pageNumber });
for (const [k, v] of Object.entries(samples)) { console.log("== " + k); for (const s of v) console.log(JSON.stringify(s)); }
