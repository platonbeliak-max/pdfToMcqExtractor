import type { MCQQuestion } from "@/types/question";
import { stripScoreNoise } from "./noise";

/**
 * Parser for hand-written test files (Word, Excel, TXT): numbered questions,
 * lettered options, and answers given as "Ответ: а, в", "+"/"*" marks on
 * options, or an answer key like "1-а 2-б" anywhere in the document.
 */

const KEYS = "ABCDEFGHIJ";
const CYR = "абвгдеёжзи";
const LAT = "abcdefghij";

const QUESTION_RE = /^\s*(?:(?:Вопрос|Задание|Question)\s*№?\s*)?(\d{1,4})\s*[.)]\s*(\S.*)$/i;
const QUESTION_HEADER_RE = /^\s*(?:Вопрос|Задание|Question)\s*№?\s*(\d{1,4})\s*[.:]?\s*$/i;
const OPTION_RE = /^\s*([+*✓✔]\s*)?([A-Ja-jА-Иа-иЁё])\s*[.)]\s+(\S.*?)\s*$/;
const ANSWER_RE = /^\s*(?:Правильн\p{L}*\s+)?(?:ответ\p{L}*|answer|ключ|верн\p{L}*\s+ответ\p{L}*)\s*[:\-–—=]\s*(.+)$/iu;
const INLINE_ANSWER_RE = /\s+(?:Правильн\p{L}*\s+)?ответ\p{L}*\s*[:\-–—]\s*(\S.*)$/iu;
const KEY_SECTION_RE = /^\s*(?:ответы|ключ(?:\s+к\s+тесту)?|ключи|answers?|answer\s+key|правильные\s+ответы)\s*:?\s*$/i;
const KEY_PAIR_RE = /(\d{1,4})\s*[-–—.:)]\s*([A-Ja-jА-Иа-иЁё](?:\s*[,;и]\s*[A-Ja-jА-Иа-иЁё])*)(?![A-Za-zА-Яа-яЁё])/g;
const TRAILING_MARK_RE = /\s*[+*✓✔]\s*$/;

interface Draft {
  number: number;
  stem: string[];
  options: { label: string; text: string; marked: boolean }[];
  answerRaw: string | null;
}

function letterIndex(token: string): number {
  const t = token.toLowerCase();
  const c = CYR.indexOf(t === "ё" ? "е" : t);
  if (c >= 0) return c;
  return LAT.indexOf(t);
}

function resolveAnswer(raw: string, d: Draft): number[] {
  const text = raw.replace(/[.\s]+$/, "").trim();
  const tokens = text.split(/\s*(?:[,;/]|\s+и\s+|\s+)\s*/).filter(Boolean);
  const allLetters = tokens.length > 0 && tokens.every((t) => /^[A-Ja-jА-Иа-иЁё]\)?$/.test(t));
  if (allLetters) {
    const out = new Set<number>();
    for (const t of tokens.map((x) => x.replace(")", ""))) {
      const exact = d.options.findIndex((o) => o.label.toLowerCase() === t.toLowerCase());
      const idx = exact >= 0 ? exact : letterIndex(t);
      if (idx >= 0 && idx < d.options.length) out.add(idx);
    }
    return [...out];
  }
  const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const target = norm(text);
  const hits = d.options.map((o, i) => (norm(o.text) === target ? i : -1)).filter((i) => i >= 0);
  if (hits.length) return hits;
  return d.options
    .map((o, i) => (target.includes(norm(o.text)) && norm(o.text).length > 2 ? i : -1))
    .filter((i) => i >= 0);
}

export function parsePlainTest(text: string): MCQQuestion[] {
  const lines = text.replace(/\r\n?/g, "\n").replace(/\t/g, " ").split("\n");
  const drafts: Draft[] = [];
  const keyTable = new Map<number, string>();
  let cur: Draft | null = null;
  let inKey = false;

  const startQuestion = (n: number, stem: string) => {
    cur = { number: n, stem: stem ? [stem] : [], options: [], answerRaw: null };
    drafts.push(cur);
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    if (KEY_SECTION_RE.test(line)) {
      inKey = true;
      continue;
    }
    const pairs = [...line.matchAll(KEY_PAIR_RE)];
    const pairsCover = pairs.reduce((s, m) => s + m[0].length, 0) >= line.replace(/\s/g, "").length * 0.6;
    if ((inKey && pairs.length > 0) || (pairs.length >= 2 && pairsCover)) {
      for (const m of pairs) keyTable.set(Number(m[1]), m[2]);
      continue;
    }
    if (inKey && !QUESTION_RE.test(line)) continue;
    inKey = false;

    const answer = line.match(ANSWER_RE);
    if (answer && cur) {
      (cur as Draft).answerRaw = answer[1];
      continue;
    }

    const header = line.match(QUESTION_HEADER_RE);
    if (header) {
      startQuestion(Number(header[1]), "");
      continue;
    }

    const opt = line.match(OPTION_RE);
    const d = cur as Draft | null;
    // A lettered line right after a stem is an option; a numbered line is a new question.
    if (opt && d && (d.stem.length > 0 || d.options.length > 0)) {
      let body = opt[3];
      const inline = body.match(INLINE_ANSWER_RE);
      if (inline) {
        d.answerRaw = inline[1];
        body = body.slice(0, inline.index).trim();
      }
      const marked = !!opt[1] || TRAILING_MARK_RE.test(body);
      d.options.push({ label: opt[2], text: body.replace(TRAILING_MARK_RE, ""), marked });
      continue;
    }

    const q = line.match(QUESTION_RE);
    if (q) {
      startQuestion(Number(q[1]), q[2]);
      continue;
    }

    if (!d) continue;
    if (d.options.length > 0) d.options[d.options.length - 1].text += ` ${line}`;
    else d.stem.push(line);
  }

  const stamp = Date.now().toString(36);
  return drafts
    .filter((d) => d.stem.join(" ").trim() && d.options.length >= 2)
    .map((d, i): MCQQuestion => {
      const raw = d.answerRaw ?? keyTable.get(d.number) ?? null;
      let correct = raw ? resolveAnswer(raw, d) : [];
      if (correct.length === 0) correct = d.options.map((o, idx) => (o.marked ? idx : -1)).filter((x) => x >= 0);
      const options: Record<string, string> = {};
      d.options.forEach((o, idx) => {
        options[KEYS[idx] ?? String(idx + 1)] = stripScoreNoise(o.text);
      });
      const correctAnswer = correct.sort((a, b) => a - b).map((x) => KEYS[x]).join(",") || null;
      const answered = !!correctAnswer;
      return {
        id: `p${stamp}${i.toString(36)}`,
        number: i + 1,
        question: stripScoreNoise(d.stem.join(" ")),
        options,
        correctAnswer,
        answerText: correctAnswer ? correct.map((x) => options[KEYS[x]]).join("; ") : undefined,
        confidence: answered ? "high" : "needs-review",
        status: answered ? "answered" : "missing_answer",
        questionType: correct.length > 1 ? "multiple" : "single",
      } as MCQQuestion;
    });
}

export const answeredCount = (qs: MCQQuestion[]) => qs.filter((q) => !!q.correctAnswer).length;
