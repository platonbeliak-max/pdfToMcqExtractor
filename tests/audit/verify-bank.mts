/**
 * Independent check of a published bank against every attempt in the source printouts:
 *   npx tsx tests/audit/verify-bank.mts bankId pages1.json pages2.json ...
 * For each attempt of a choice question it replays Moodle's own verdict (✓/✗ marks, full/zero score,
 * partial-credit formula) against the bank's key and lists every contradiction.
 */
import fs from "node:fs";
import { __internals } from "../../src/lib/ingestion/moodle-review";

const [bankId, ...files] = process.argv.slice(2);
const bank = JSON.parse(fs.readFileSync(`public/banks/${bankId}.json`, "utf8")).questions as any[];
const norm = (s: string) => (s ?? "").toLowerCase().replace(/ё/g, "е").replace(/[^\p{L}\p{N}]+/gu, "");

const byStem = new Map<string, any[]>();
for (const q of bank) {
  const k = norm(q.question.text);
  byStem.set(k, [...(byStem.get(k) ?? []), q]);
}

let attempts = 0;
let matched = 0;
const problems: string[] = [];
const unmatched = new Set<string>();
const evidence = new Map<number, { numeric: number; state: number }>();

for (const f of files) {
  const pages = JSON.parse(fs.readFileSync(f, "utf8"));
  const sorted = [...pages].sort((a: any, b: any) => a.pageNumber - b.pageNumber);
  const insts = __internals.readInstances(sorted);
  __internals.annotate(insts, sorted);
  for (const inst of insts) {
    const p: any = __internals.interpret(inst);
    if (p.kind !== "choice") continue;
    attempts++;
    const optSet = (xs: string[]) => [...new Set(xs.map(norm))].sort().join("|");
    const mine = optSet(p.options);
    const all = byStem.get(norm(p.stem)) ?? [];
    let cands = all.filter((q) => optSet(q.options.map((o: any) => o.text)) === mine);
    if (cands.length === 0)
      cands = all.filter((q) => {
        const a = new Set(q.options.map((o: any) => norm(o.text)));
        return p.options.filter((t: string) => a.has(norm(t))).length >= p.options.length - 1 && p.options.length >= 3;
      });
    if (cands.length === 0) {
      unmatched.add(`${f}#${inst.number}: ${p.stem.slice(0, 80)}`);
      continue;
    }
    const q = cands[0];
    matched++;
    const keyTexts = new Set<string>(
      String(q.answer.key)
        .split(",")
        .filter(Boolean)
        .map((k) => norm(q.options.find((o: any) => o.key === k)?.text)),
    );
    const idxKey = (i: number) => keyTexts.has(norm(p.options[i]));
    const sel = [...p.selected] as number[];
    const tag = `${bankId}#${q.questionNumber} (${f.split("/").pop()} в.${inst.number}, ${inst.earned}/${inst.max})`;
    const err = (m: string) => problems.push(`${tag}: ${m} :: ${q.question.text.slice(0, 70)}`);

    const reliable = true;
    for (const i of p.correct as Set<number>) if (reliable && !idxKey(i)) err(`отмечено верным ✓, но нет в ключе: «${p.options[i].slice(0, 50)}»`);
    for (const i of p.incorrect as Set<number>) if (reliable && idxKey(i)) err(`отмечено неверным ✗, но есть в ключе: «${p.options[i].slice(0, 50)}»`);

    const st = String(inst.state ?? "");
    const hasMax = inst.earned !== null && !!inst.max;
    const full = hasMax ? inst.earned! >= inst.max! - 1e-6 : /^Верно/i.test(st);
    const zero = hasMax ? inst.earned! <= 1e-6 : /^Неверно/i.test(st);
    const partial = hasMax ? !full && !zero : /Частично/i.test(st);
    const keySize = keyTexts.size;
    const nOpt = p.options.length;
    const right = sel.filter(idxKey).length;
    const wrongN = sel.length - right;
    const grade = keySize === nOpt ? right / keySize : right / keySize - wrongN / (nOpt - keySize);
    if (full && sel.length) {
      if (sel.length === keySize && sel.every(idxKey)) {
        const e = evidence.get(q.questionNumber) ?? { numeric: 0, state: 0 };
        if (hasMax) e.numeric++;
        else e.state++;
        evidence.set(q.questionNumber, e);
      }
      const wrong = sel.filter((i) => !idxKey(i));
      const missed = [...Array(nOpt).keys()].filter((i) => idxKey(i) && !sel.includes(i));
      if (wrong.length || missed.length) err(`полный балл, но выбор ≠ ключу (лишние ${wrong.length}, пропущено ${missed.length})`);
    } else if (zero && sel.length) {
      if (grade > 1e-6) err(`ноль баллов, но по ключу выбор дал бы ${grade.toFixed(2)}`);
    } else if (partial && sel.length) {
      if (hasMax) {
        if (Math.abs(Math.max(0, grade) - inst.earned! / inst.max!) > 0.02) err(`частичный балл ${inst.earned}/${inst.max}: по ключу вышло бы ${grade.toFixed(2)}`);
      } else if (grade >= 1 - 1e-6 || grade <= 1e-6) err(`«Частично», но по ключу выбор давал бы ${grade.toFixed(2)}`);
    }
  }
}

const uniq = [...new Set(problems)];
console.log(JSON.stringify({ attempts, matched, unmatched: unmatched.size, problems: uniq.length }));
const weak = bank
  .filter((q) => !(evidence.get(q.questionNumber)?.numeric))
  .filter((q) => q.answer.key)
  .map((q) => `#${q.questionNumber} [${q.status}] key=${q.answer.key} state-full=${evidence.get(q.questionNumber)?.state ?? 0} :: ${q.question.text.slice(0, 90)}`);
fs.writeFileSync("/tmp/k/verify-weak.txt", weak.join("\n"));
fs.writeFileSync("/tmp/k/verify-problems.txt", uniq.join("\n"));
fs.writeFileSync("/tmp/k/verify-unmatched.txt", [...unmatched].join("\n"));
