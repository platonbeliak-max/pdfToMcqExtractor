/**
 * Builds the "Обмен веществ, пищеварение, выделение" bank from two sources:
 *   1. the exam key printout (marker format: "+{00}" correct / "-{00}" wrong option, "[0N]" matching or ordering),
 *   2. the Moodle review printout (parsed beforehand with moodle-stats.mts).
 *
 *   npx tsx tests/audit/dump-stream.mts exam.pdf > exam.s.txt
 *   npx tsx tests/audit/build-metabolism.mts exam.s.txt etest.parsed.json out.json
 *   npx tsx tests/audit/build-bank.mts out.json figDir metabolism "Обмен веществ, пищеварение, выделение"
 *
 * Every question must come out with a provable answer and a self-consistent structure, otherwise the build fails.
 */
import fs from "node:fs";
import type { MCQQuestion } from "../../src/types/question";

const [streamFile, moodleFile, outFile] = process.argv.slice(2);

const TOPICS: Record<string, string> = {
  "25": "Обмен веществ и энергии. Терморегуляция",
  "26": "Пищеварение в полости рта и желудка. Пищеварение в двенадцатиперстной кишке",
  "27": "Роль печени в пищеварении. Пищеварение в тонком и толстом кишечнике. Питание",
  "28": "Физиология выделения",
};
const topicLabel = (n: string) => `Тема ${n}. ${TOPICS[n]}`;

const norm = (s: string) => s.toLowerCase().replace(/ё/g, "е").replace(/[^a-zа-я0-9]+/gi, " ").trim();

/** Rebuilds super/subscripts the printout split into separate glyph runs. */
function clean(s: string): string {
  return s
    .replace(/\s+/g, " ")
    .replace(/\(\s*о\s*С\s*\)/g, "(°C)")
    .replace(/(\d)\s*о\s*С\b/g, "$1 °C")
    .replace(/HCI\b/g, "HCl")
    .replace(/\bCI-/g, "Cl⁻")
    .replace(/НСО\s*3\s*-/g, "HCO₃⁻")
    .replace(/Na\s*\+/g, "Na⁺")
    .replace(/(^|[\s,])К\s*\+/g, "$1K⁺")
    .replace(/\bK\+/g, "K⁺")
    .replace(/Cl\s*-(?=\s|,|$)/g, "Cl⁻")
    .replace(/Н\s*\+/g, "H⁺")
    .replace(/С[аa]\s*\+\+/g, "Ca²⁺")
    .replace(/Mg\s*\+\+/g, "Mg²⁺")
    .replace(/\s+([,:;)])/g, "$1")
    .trim();
}

const letter = (i: number) => String.fromCharCode(65 + i);

interface Draft {
  topic: string;
  question: string;
  options: { mark: string; text: string }[];
}

/* ---------------- 1. exam key printout ---------------- */
function parseExam(text: string): MCQQuestion[] {
  const lines = text
    .split("\n")
    .filter((l) => !l.startsWith("@@PAGE"))
    .join("\n")
    .replace(/([+-]\{\d\d\}|\[\d\d\])/g, "\n$1")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  const drafts: Draft[] = [];
  let topic = "";
  let header = "";
  let cur: Draft | null = null;
  for (const line of lines) {
    const t = /^Тема (\d+)\s*(.*)$/.exec(line);
    if (t) {
      topic = t[1];
      header = norm(t[2]);
      cur = null;
      continue;
    }
    if (header && TOPICS[topic] && norm(TOPICS[topic]).startsWith(`${header} ${norm(line)}`.trim())) {
      header = `${header} ${norm(line)}`;
      continue;
    }
    header = "";
    const m = /^([+-]\{\d\d\}|\[\d\d\])\s*(.*)$/.exec(line);
    if (m) {
      if (!cur) throw new Error(`Option without question: ${line}`);
      cur.options.push({ mark: m[1], text: m[2] });
      continue;
    }
    const last = cur?.options.at(-1);
    if (cur && last && (!last.text || /^[a-zа-яё0-9(]/.test(line))) {
      last.text = `${last.text} ${line}`.trim();
      continue;
    }
    if (cur && !cur.options.length) {
      cur.question += ` ${line}`;
      continue;
    }
    cur = { topic, question: line, options: [] };
    drafts.push(cur);
  }

  const out: MCQQuestion[] = [];
  for (const d of drafts) {
    if (!TOPICS[d.topic]) continue; // the spirogram item before Тема 25 (no picture) and the cut-off Тема 29 item
    const question = clean(d.question);
    const base = { id: "", number: 0, question, category: topicLabel(d.topic), confidence: "high" as const, status: "answered" as const };
    const coded = d.options.filter((o) => o.mark.startsWith("["));
    if (coded.length === 0) {
      const options = Object.fromEntries(d.options.map((o, i) => [letter(i), clean(o.text)]));
      const keys = d.options.flatMap((o, i) => (o.mark.startsWith("+") ? [letter(i)] : []));
      if (!keys.length) throw new Error(`No correct option: ${question}`);
      out.push({ ...base, options, correctAnswer: keys.join(","), answerText: keys.map((k) => options[k]).join("; ") });
      continue;
    }
    if (coded.length !== d.options.length) throw new Error(`Mixed markers: ${question}`);
    const items = d.options.filter((o) => o.mark !== "[00]");
    const answers = d.options.filter((o) => o.mark === "[00]").map((o) => clean(o.text));
    const options = Object.fromEntries(items.map((o, i) => [letter(i), clean(o.text)]));
    if (!answers.length) {
      const sequence = Object.fromEntries(items.map((o, i) => [letter(i), Number(o.mark.slice(1, 3))]));
      const steps = Object.values(sequence).sort((a, b) => a - b);
      if (steps.some((s, i) => s !== i + 1)) throw new Error(`Broken sequence: ${question}`);
      const answerText = Object.entries(sequence)
        .sort((a, b) => a[1] - b[1])
        .map(([l, n]) => `${n}) ${options[l]}`)
        .join("; ");
      out.push({ ...base, options, correctAnswer: null, sequence, answerText, tags: ["ordering"] });
      continue;
    }
    const pairs: Record<string, string> = {};
    items.forEach((o, i) => {
      const answer = answers[Number(o.mark.slice(1, 3)) - items.length - 1];
      if (!answer) throw new Error(`Matching code out of range: ${o.mark} in ${question}`);
      pairs[letter(i)] = answer;
    });
    const answerText = Object.entries(options).map(([k, v]) => `${v} → ${pairs[k]}`).join("; ");
    out.push({ ...base, options, correctAnswer: null, matching: { pairs, choices: answers }, answerText, tags: ["matching"] });
  }
  return out;
}

/* ---------------- 2. Moodle review printout ---------------- */
type Fix = (q: MCQQuestion) => MCQQuestion | null;
const appendTo = (keys: string[], tail: string): Fix => (q) => {
  const options = { ...q.options };
  for (const k of keys) options[k] = `${options[k]} ${tail}`;
  return { ...q, options };
};
const setQuestion = (text: string, then: Fix = (q) => q): Fix => (q) => then({ ...q, question: text });

/** Corrections for what the review printout garbles: wrapped option tails leaking into the stem, cut free-text answers, partially-scored items. */
const MOODLE_FIXES: Record<number, Fix> = {
  13: () => null, // second copy of №12 with both option tails cut off
  22: setQuestion("Основные черты анаболизма и катаболизма:", appendTo(["C"], "организма")),
  28: setQuestion("Специфически-динамическое действие пищи отражает:", appendTo(["A"], "обмена")),
  32: setQuestion("Укажите основные принципы рационального питания:", appendTo(["A"], "веществ, витаминов, минеральных веществ, воды")),
  37: (q) => ({ ...q, answerText: "Непроизвольным сократительным" }),
  45: (q) => ({
    // scored 0,75 of 4 rows: the duplicated "Соматических нервов" row was right twice, so the wrong row is the vagus one
    ...q,
    options: { A: "Соматических нервов", B: "Симпатического нерва", C: "Блуждающего нерва" },
    matching: { pairs: { A: "Не влияет", B: "Стимулирует", C: "Не влияет" }, choices: ["Стимулирует", "Тормозит", "Не влияет"] },
    status: "answered",
  }),
  // scored 0,67 for ГИП + Мотилин with nothing wrong selected: one more correct option is missing — ВИП
  74: (q) => ({ ...q, correctAnswer: "B,C,D", status: "answered" }),
  88: setQuestion("Энтеральная (метасимпатическая) нервная система принимает участие в:", appendTo(["A", "C"], "системы")),
  102: setQuestion("Какие вещества относятся к пороговым?", appendTo(["B"], "плазме крови")),
  103: (q) => ({
    ...q,
    question: "Какие компоненты первичной мочи практически полностью реабсорбируются в проксимальных извитых канальцах?",
    options: { ...q.options, E: "Аминокислоты" },
  }),
};

function moodleTopic(n: number): string {
  if (n <= 40) return "25";
  if (n <= 63) return "26";
  if (n <= 88) return "27";
  return "28";
}

function prepareMoodle(list: MCQQuestion[]): MCQQuestion[] {
  const out: MCQQuestion[] = [];
  for (const raw of list) {
    const n = Number(raw.number);
    const fixed = MOODLE_FIXES[n] ? MOODLE_FIXES[n](raw) : raw;
    if (!fixed) continue;
    const options = Object.fromEntries(Object.entries(fixed.options ?? {}).map(([k, v]) => [k, clean(v)]));
    const q: MCQQuestion = {
      ...fixed,
      question: clean(fixed.question),
      options,
      category: topicLabel(moodleTopic(n)),
      confidence: "high",
      status: "answered",
      explanation: undefined,
    };
    if (q.matching) {
      const pairs = Object.fromEntries(Object.entries(q.matching.pairs).map(([k, v]) => [k, clean(v)]));
      q.matching = { pairs, choices: [...new Set(q.matching.choices.map(clean))] };
      q.answerText = Object.entries(options).map(([k, v]) => `${v} → ${pairs[k]}`).join("; ");
    } else if (q.sequence) {
      q.answerText = Object.entries(q.sequence)
        .sort((a, b) => a[1] - b[1])
        .map(([l, s]) => `${s}) ${options[l]}`)
        .join("; ");
    } else if (Object.keys(options).length) {
      q.answerText = (q.correctAnswer ?? "").split(",").map((k) => options[k.trim()]).join("; ");
    } else {
      q.answerText = clean(q.answerText ?? "");
    }
    out.push(q);
  }
  return out;
}

/* ---------------- validation + merge ---------------- */
function validate(q: MCQQuestion): string | null {
  const keys = Object.keys(q.options ?? {});
  const texts = Object.values(q.options ?? {});
  if (!q.question || q.question.length < 8) return "stem too short";
  if (texts.some((t) => !t)) return "empty option";
  if (new Set(texts.map(norm)).size !== texts.length) return "duplicate option";
  if (/:\s+[а-яё,\s]+$/.test(q.question) || /(\S+)\s+\1\s*$/.test(q.question)) return "stem has a leaked option tail";
  if (q.matching) {
    if (keys.some((k) => !q.matching!.pairs[k])) return "matching row without answer";
    if (Object.values(q.matching.pairs).some((v) => !q.matching!.choices.includes(v))) return "matching answer not offered";
    return null;
  }
  if (q.sequence) {
    const s = Object.values(q.sequence).sort((a, b) => a - b);
    if (s.length !== keys.length || s.some((v, i) => v !== i + 1)) return "sequence is not 1..n";
    return null;
  }
  if (!keys.length) return q.answerText?.trim() ? null : "free-text answer missing";
  const ans = (q.correctAnswer ?? "").split(",").filter(Boolean);
  if (!ans.length) return "no correct option";
  if (ans.some((a) => !keys.includes(a))) return "answer key not among options";
  return null;
}

const exam = parseExam(fs.readFileSync(streamFile, "utf8"));
const moodle = prepareMoodle(JSON.parse(fs.readFileSync(moodleFile, "utf8")) as MCQQuestion[]);

const problems: string[] = [];
const merged: MCQQuestion[] = [];
const seen = new Map<string, MCQQuestion>();
const answerSig = (q: MCQQuestion) =>
  q.matching
    ? Object.entries(q.options).map(([k, v]) => `${norm(v)}=${norm(q.matching!.pairs[k])}`).sort().join("|")
    : q.sequence
      ? Object.entries(q.options).map(([k, v]) => `${norm(v)}=${q.sequence![k]}`).sort().join("|")
      : Object.keys(q.options).length
        ? (q.correctAnswer ?? "").split(",").map((k) => norm(q.options[k])).sort().join("|")
        : norm(q.answerText ?? "");
let duplicates = 0;
for (const q of [...exam, ...moodle]) {
  const err = validate(q);
  if (err) problems.push(`${err}: ${q.question.slice(0, 90)}`);
  const key = `${norm(q.question)}#${Object.values(q.options).map(norm).sort().join("|")}`;
  const prev = seen.get(key);
  if (prev) {
    duplicates++;
    if (answerSig(prev) !== answerSig(q)) problems.push(`conflicting keys between sources: ${q.question.slice(0, 90)}`);
    continue;
  }
  seen.set(key, q);
  merged.push(q);
}

if (problems.length) {
  console.error(`${problems.length} problems:\n${problems.join("\n")}`);
  process.exit(1);
}

const topicOrder = (q: MCQQuestion) => Object.keys(TOPICS).findIndex((t) => q.category === topicLabel(t));
merged.sort((a, b) => topicOrder(a) - topicOrder(b));
fs.writeFileSync(outFile, JSON.stringify(merged, null, 1));
const count = (f: (q: MCQQuestion) => boolean) => merged.filter(f).length;
console.log({
  exam: exam.length,
  moodle: moodle.length,
  duplicates,
  unique: merged.length,
  perTopic: Object.fromEntries(Object.keys(TOPICS).map((t) => [t, count((q) => q.category === topicLabel(t))])),
  matching: count((q) => !!q.matching),
  ordering: count((q) => !!q.sequence),
  freeText: count((q) => !Object.keys(q.options).length),
  multi: count((q) => (q.correctAnswer ?? "").includes(",")),
});
