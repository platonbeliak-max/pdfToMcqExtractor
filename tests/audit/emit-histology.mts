/**
 * Validates the curated histology set and writes it for build-bank:
 *   npx tsx tests/audit/emit-histology.mts out.json figDir
 * Fails on duplicates, missing figures, broken keys or blanks that don't line up with the answer.
 */
import fs from "node:fs";
import path from "node:path";
import { HISTOLOGY as FULL, HISTOLOGY_OPEN } from "./histology.mts";

const [outFile, figDir, set = "full"] = process.argv.slice(2);
const HISTOLOGY = set === "open" ? HISTOLOGY_OPEN : FULL;
const norm = (s: string) => s.toLowerCase().replace(/ё/g, "е").replace(/\s+/g, " ").trim();
const errors: string[] = [];
const seen = new Map<string, string>();

for (const q of HISTOLOGY) {
  const opts = Object.values(q.options ?? {});
  const key = `${norm(q.question)}|${opts.map(norm).sort().join("|")}|${q.imageId ?? ""}`;
  if (seen.has(key)) errors.push(`duplicate: ${q.question}`);
  seen.set(key, q.question);
  if (q.imageId && !fs.existsSync(path.join(figDir, `${q.imageId}.webp`))) errors.push(`missing figure ${q.imageId}: ${q.question}`);
  if (new Set(opts.map(norm)).size !== opts.length) errors.push(`repeated option: ${q.question}`);
  if (q.matching) {
    const answers = Object.values(q.matching.pairs);
    if (answers.some((a) => !q.matching!.choices.includes(a))) errors.push(`pair not in choices: ${q.question}`);
  } else if (opts.length) {
    const keys = (q.correctAnswer ?? "").split(",").filter(Boolean);
    if (!keys.length || keys.some((k) => !q.options[k])) errors.push(`bad key: ${q.question}`);
  } else {
    const blanks = (q.question.match(/___/g) ?? []).length;
    const parts = (q.answerText ?? "").split(";").filter((s) => s.trim()).length;
    if (!parts) errors.push(`no answer: ${q.question}`);
    if (blanks > 1 && blanks !== parts) errors.push(`blanks ${blanks} vs answers ${parts}: ${q.question}`);
  }
}

if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
const numbered = HISTOLOGY.map((q, i) => ({ ...q, id: `h${i + 1}`, number: i + 1 }));
fs.writeFileSync(outFile, JSON.stringify(numbered, null, 1));
const per: Record<string, number> = {};
for (const q of numbered) per[q.category ?? ""] = (per[q.category ?? ""] ?? 0) + 1;
console.log({ total: numbered.length, per, matching: numbered.filter((q) => q.matching).length, figures: numbered.filter((q) => q.imageId).length });
