/** npx tsx tests/audit/verify-detail.mts bankId 90,499,... pages.json... — per-attempt marks for chosen bank questions. */
import fs from "node:fs";
import { __internals } from "../../src/lib/ingestion/moodle-review";

const [bankId, nums, ...files] = process.argv.slice(2);
const want = new Set(nums.split(",").map(Number));
const bank = JSON.parse(fs.readFileSync(`public/banks/${bankId}.json`, "utf8")).questions as any[];
const norm = (s: string) => (s ?? "").toLowerCase().replace(/ё/g, "е").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

for (const q of bank.filter((x) => want.has(x.questionNumber))) {
  console.log(`\n=== #${q.questionNumber} ${q.question.text}\n  ключ: ${q.answer.key}  [${q.status}] ${q.explanation ?? ""}`);
  q.options.forEach((o: any) => console.log(`   ${o.key}. ${o.text.slice(0, 90)}`));
  for (const f of files) {
    const pages = JSON.parse(fs.readFileSync(f, "utf8"));
    const sorted = [...pages].sort((a: any, b: any) => a.pageNumber - b.pageNumber);
    const insts = __internals.readInstances(sorted);
    __internals.annotate(insts, sorted);
    for (const inst of insts) {
      const p: any = __internals.interpret(inst);
      if (p.kind !== "choice" || norm(p.stem) !== norm(q.question.text)) continue;
      const letter = (i: number) => q.options.find((o: any) => norm(o.text) === norm(p.options[i]))?.key ?? "?";
      const L = (s: Set<number>) => [...s].map(letter).sort().join("");
      console.log(`  ${f.split("/").pop()} в.${inst.number} стр.${inst.page} ${inst.earned}/${inst.max} state=${inst.state} multi=${inst.multi} выбрано=${L(p.selected)} ✓=${L(p.correct)} ✗=${L(p.incorrect)} stamps=${inst.options.filter((o: any) => o.stamped).length} hand=${inst.handMarked} fb=${(inst.feedback ?? "").slice(0,400)}`);
    }
  }
}
