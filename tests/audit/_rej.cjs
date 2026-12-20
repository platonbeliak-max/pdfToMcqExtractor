const fs = require("fs");
const q = require("/tmp/k/out/all.json");
const kind = (x) => x.tags?.[0] ?? (Object.keys(x.options).length ? "choice" : "text");
const junk = /(Выберите один|Вопрос \d|Баллов|Балл:|Отметить вопрос|https?:|Стр\. \d|Обучающий тест|Контролирующий тест|Перейти на|Правильн(ый|ые) ответ|Ваш ответ|___|□|→ \?)/;
const n = (s) => (s || "").toLowerCase().replace(/ё/g, "е").replace(/[^а-яa-z0-9]/g, "");
const rej = {};
function why(x) {
  if (x.status !== "answered") return "unresolved:" + x.status;
  const k = kind(x), opts = Object.values(x.options), a = (x.answerText || "").trim();
  if (x.question.trim().length < 15) return "shortQ";
  if (junk.test(x.question)) return "junk:q";
  if (junk.test(a)) return "junk:a";
  if (opts.some((o) => junk.test(o))) return "junk:o";
  if (opts.some((o) => o.trim().length < 2)) return "tinyOpt";
  if (k === "choice" && (opts.length < 2 || !x.correctAnswer)) return "choice";
  if (k === "matching") {
    const ch = x.matching?.choices || [];
    if (opts.length < 2 || ch.some((c) => !c || c.length < 2) || opts.some((o) => /^\d+\.?$|^(и|в|на|до|от)\b/i.test(o.trim()) || o.length < 4)) return "blankMatch";
  }
  if (k === "text") {
    if (a.length < 2 || n(a) === n(x.question) || (n(x.question).includes(n(a)) && a.length > 25)) return "textEcho";
  }
  if (/(^|\s)[a-g]\.\s?[А-ЯA-Z]/.test(x.question)) return "leakedOpts";
  return null;
}
for (const x of q) {
  const r = why(x);
  if (r) (rej[r] = rej[r] || []).push(x);
}
fs.writeFileSync("/tmp/k/out/rej.json", JSON.stringify(rej, null, 1));
const show = process.argv[2];
const per = Number(process.argv[3] || 5);
for (const k of Object.keys(rej).sort()) {
  console.log("\n######", k, rej[k].length);
  if (show && !k.startsWith(show)) continue;
  const step = Math.max(1, Math.floor(rej[k].length / per));
  for (const x of rej[k].filter((_, i) => i % step === 0).slice(0, per)) {
    console.log("--", x.sourceFile ?? x.source ?? "", x.sourcePage ?? "", kind(x), "Q:", x.question.slice(0, 260).replace(/\n/g, " / "));
    console.log("   O:", JSON.stringify(x.options).slice(0, 320));
    console.log("   A:", JSON.stringify(x.correctAnswer), "T:", (x.answerText || "").slice(0, 160), x.matching ? "M:" + JSON.stringify(x.matching).slice(0, 240) : "");
  }
}
