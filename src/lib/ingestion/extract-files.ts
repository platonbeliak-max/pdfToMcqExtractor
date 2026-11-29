import type { ExtractionProgress, MCQQuestion } from "@/types/question";
import type { DocumentPart } from "./to-mcq";
import { extractTextDocumentPart, sourceKind } from "./text-input";

export interface ExtractFilesResult {
  questions: MCQQuestion[];
  totalFound: number;
  failed: { name: string; reason: string }[];
}

function failureReason(err: unknown): string {
  const msg = err instanceof Error ? err.message : "";
  if (msg === "legacy-doc") return "Старый формат .doc — сохраните файл как .docx или PDF.";
  if (msg === "empty") return "В файле нет текста.";
  if (/password|encrypt/i.test(msg)) return "Файл защищён паролем.";
  return "Не удалось прочитать файл.";
}

/** Reads PDFs, Word, spreadsheets and plain text into one deduplicated list of questions. */
export async function extractFiles(
  files: File[],
  opts: { ocr: "auto" | "force"; onProgress: (p: ExtractionProgress) => void },
): Promise<ExtractFilesResult> {
  const { extractDocumentPart, mergeDocumentParts } = await import("./to-mcq");
  const total = files.length;
  const parts: DocumentPart[] = [];
  const legacy: MCQQuestion[] = [];
  const failed: ExtractFilesResult["failed"] = [];
  const pct = (done: number) => Math.min(92, Math.round(4 + (done / total) * 88));

  for (let i = 0; i < total; i++) {
    const file = files[i];
    const label = total > 1 ? `Файл ${i + 1} из ${total}: ${file.name}` : file.name;
    opts.onProgress({ step: "extracting", message: label, percent: pct(i) });
    try {
      if (sourceKind(file.name) !== "pdf") {
        const part = await extractTextDocumentPart(file, i);
        if (part.instances.length === 0) failed.push({ name: file.name, reason: "Вопросы не распознаны." });
        else parts.push(part);
        continue;
      }
      const bytes = await file.arrayBuffer();
      const part = await extractDocumentPart(bytes.slice(0), i, {
        ocr: opts.ocr,
        onProgress: (n, pages) =>
          opts.onProgress({
            step: opts.ocr === "force" ? "ocr" : "extracting",
            message: `${label} — страница ${n} из ${pages}`,
            percent: pct(i + n / Math.max(1, pages)),
          }),
      }).catch(() => null);
      if (part && (part.instances.length > 0 || part.figureQs.length > 0)) {
        parts.push(part);
        continue;
      }
      // Fallback for unusual layouts the main engine finds nothing in.
      const [{ extractTextFromPDFClient }, { parseMCQDocument }] = await Promise.all([
        import("../client-pdf-parser"),
        import("../question-parser"),
      ]);
      const res = await extractTextFromPDFClient(bytes, () => undefined, { forceOcr: opts.ocr === "force", lang: "rus+eng" });
      const found = res.success ? parseMCQDocument(res.pages, res.fullText) : [];
      if (found.length) legacy.push(...found);
      else failed.push({ name: file.name, reason: "Вопросы не распознаны. Если это скан, включите режим «Скан»." });
    } catch (err) {
      failed.push({ name: file.name, reason: failureReason(err) });
    }
  }

  opts.onProgress({ step: "detecting_questions", message: "Объединение и удаление повторов", percent: 96 });
  const merged = mergeDocumentParts(parts);
  return {
    questions: [...merged.questions, ...legacy],
    totalFound: merged.totalFound + legacy.length,
    failed,
  };
}
