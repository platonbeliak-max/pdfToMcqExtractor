import type { PageInput, RawTextItem } from "./types";
import type { DocumentPart } from "./to-mcq";

export type SourceKind = "pdf" | "docx" | "doc-legacy" | "sheet" | "text" | "unsupported";

const EXT: Record<string, SourceKind> = {
  pdf: "pdf",
  docx: "docx",
  doc: "doc-legacy",
  xlsx: "sheet",
  xlsm: "sheet",
  xls: "sheet",
  ods: "sheet",
  csv: "sheet",
  txt: "text",
  md: "text",
  rtf: "text",
  html: "text",
  htm: "text",
};

export const ACCEPT_ATTR = Object.keys(EXT)
  .map((e) => `.${e}`)
  .join(",");

export function sourceKind(name: string): SourceKind {
  const ext = name.toLowerCase().split(".").pop() ?? "";
  return EXT[ext] ?? "unsupported";
}

const LINE_H = 14;
const LINES_PER_PAGE = 60;
const PAGE_W = 595;

/** Lays plain text out as synthetic pages so the same engine that reads PDFs can parse it. */
export function textToPages(text: string): PageInput[] {
  const lines = text
    .replace(/\r\n?/g, "\n")
    .replace(/\u00a0/g, " ")
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").trim());
  const pages: PageInput[] = [];
  for (let start = 0; start < lines.length; start += LINES_PER_PAGE) {
    const chunk = lines.slice(start, start + LINES_PER_PAGE);
    const items: RawTextItem[] = [];
    chunk.forEach((str, i) => {
      if (!str) return;
      items.push({ str, x: 40, y: 40 + i * LINE_H, w: Math.min(PAGE_W - 80, str.length * 5.5), h: 11 });
    });
    pages.push({
      pageNumber: pages.length + 1,
      width: PAGE_W,
      height: 80 + LINES_PER_PAGE * LINE_H,
      source: "TEXT_LAYER",
      items,
      images: [],
      textLayerChars: chunk.join("").length,
    });
  }
  return pages;
}

const HEADER = {
  question: /^(вопрос|question|задани|текст)/i,
  answer: /^(правильн|ответ|answer|correct|ключ|key)/i,
  option: /^(вариант|option|[a-eа-д]$|[1-9]$)/i,
};

/** Turns spreadsheet rows into test text. Recognised header columns become question / options / answer. */
export function sheetRowsToText(rows: unknown[][]): string {
  const cells = rows.map((r) => r.map((c) => String(c ?? "").trim()));
  const head = cells[0] ?? [];
  const qCol = head.findIndex((h) => HEADER.question.test(h));
  const aCol = head.findIndex((h) => HEADER.answer.test(h));
  const optCols = head.map((h, i) => (i !== qCol && i !== aCol && HEADER.option.test(h) ? i : -1)).filter((i) => i >= 0);

  if (qCol >= 0 && (optCols.length > 0 || aCol >= 0)) {
    const out: string[] = [];
    cells.slice(1).forEach((r, n) => {
      const q = r[qCol];
      if (!q) return;
      out.push(`${n + 1}. ${q}`);
      optCols.forEach((c, i) => {
        if (r[c]) out.push(`${String.fromCharCode(65 + i)}) ${r[c]}`);
      });
      if (aCol >= 0 && r[aCol]) out.push(`Ответ: ${r[aCol]}`);
      out.push("");
    });
    return out.join("\n");
  }
  return cells.map((r) => r.filter(Boolean).join("\n")).join("\n\n");
}

export async function readText(file: File, kind: SourceKind): Promise<string> {
  if (kind === "docx") {
    const mammoth = (await import("mammoth")).default;
    const { value } = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
    return value;
  }
  if (kind === "sheet") {
    const { read, utils } = await import("xlsx");
    const wb = read(await file.arrayBuffer(), { type: "array" });
    return wb.SheetNames.map((name) =>
      sheetRowsToText(utils.sheet_to_json<unknown[]>(wb.Sheets[name], { header: 1, blankrows: false, defval: "" })),
    ).join("\n\n");
  }
  const raw = await file.text();
  if (/\.(html?)$/i.test(file.name)) {
    const doc = new DOMParser().parseFromString(raw, "text/html");
    doc.querySelectorAll("br").forEach((br) => br.replaceWith("\n"));
    doc.querySelectorAll("p,div,li,tr,h1,h2,h3,h4").forEach((el) => el.append("\n"));
    return doc.body.textContent ?? "";
  }
  if (/\.rtf$/i.test(file.name)) {
    return raw
      .replace(/\\par[d]?/g, "\n")
      .replace(/\\'([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
      .replace(/\\[a-z]+-?\d* ?|[{}]/gi, "");
  }
  return raw;
}

/** Reads a non-PDF file into the same raw instances a PDF produces. */
export async function extractTextDocumentPart(file: File, fileIndex: number): Promise<DocumentPart> {
  const kind = sourceKind(file.name);
  if (kind === "doc-legacy") throw new Error("legacy-doc");
  const text = await readText(file, kind);
  if (!text.trim()) throw new Error("empty");
  const pages = textToPages(text);
  const { analyzeDocument } = await import("./pipeline");
  const analysis = analyzeDocument(pages, { documentId: `file-${fileIndex}` });
  const instances = analysis.instances.map((i) => ({
    ...i,
    id: `f${fileIndex}:${i.id}`,
    sequence: fileIndex * 1_000_000 + i.sequence,
  }));
  return { instances, figureQs: [], pageCount: pages.length };
}
