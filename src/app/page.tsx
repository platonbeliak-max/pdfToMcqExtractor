"use client";

import { useEffect, useState } from "react";
import { Navbar, type PlatformTab } from "@/components/navbar";
import { PdfUploader } from "@/components/pdf-uploader";
import { ExtractionProgressView } from "@/components/extraction-progress";
import { ReviewPanel } from "@/components/review-panel";
import { TestView } from "@/components/test-view";
import { useToast } from "@/components/toast";
import { dedupeMcq, mergeIntoBank } from "@/lib/dedupe";
import { extractFiles } from "@/lib/ingestion/extract-files";
import { loadSavedQuestions, persistQuestions } from "@/lib/question-store";
import { type MCQQuestion, type StructuredQuestion, type ExtractionProgress, toStructuredQuestion } from "@/types/question";

const SESSION_KEY = "colloq-review-session";

interface ReviewSession {
  questions: MCQQuestion[];
  filename: string;
  duplicates: number;
}

export default function Home() {
  const [tab, setTab] = useState<PlatformTab>("test");
  const [bank, setBank] = useState<StructuredQuestion[]>([]);
  const [session, setSession] = useState<ReviewSession | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<ExtractionProgress>({ step: "idle", message: "", percent: 0 });
  const { showToast } = useToast();

  useEffect(() => {
    setBank(loadSavedQuestions());
    try {
      const saved = localStorage.getItem(SESSION_KEY);
      if (saved) setSession(JSON.parse(saved) as ReviewSession);
    } catch {
      localStorage.removeItem(SESSION_KEY);
    }
  }, []);

  const updateSession = (next: ReviewSession | null) => {
    setSession(next);
    if (next) localStorage.setItem(SESSION_KEY, JSON.stringify(next));
    else localStorage.removeItem(SESSION_KEY);
  };

  const handleFiles = async (files: File[], opts: { useOcr: string }) => {
    if (!files.length) return;
    setBusy(true);
    setTab("upload");
    try {
      const result = await extractFiles(files, { ocr: opts.useOcr === "force" ? "force" : "auto", onProgress: setProgress });
      const questions = dedupeMcq(result.questions).map((q, i) => ({ ...q, number: i + 1 }));
      for (const f of result.failed) showToast(`«${f.name}»`, f.reason, "error");
      if (questions.length === 0) {
        showToast("Вопросы не найдены", "Проверьте, что в файле есть нумерованные вопросы с вариантами ответа.", "info");
        return;
      }
      updateSession({
        questions,
        filename: files.length === 1 ? files[0].name : `Файлов: ${files.length}`,
        duplicates: Math.max(0, result.totalFound - questions.length),
      });
    } catch (err) {
      console.error("Extraction failed:", err);
      showToast("Не удалось обработать файл", "Попробуйте другой файл или режим распознавания скана.", "error");
    } finally {
      setBusy(false);
      setProgress({ step: "idle", message: "", percent: 0 });
    }
  };

  const handleSave = () => {
    if (!session) return;
    const items = session.questions.map((q) => toStructuredQuestion(q, undefined, session.filename));
    const { bank: next } = mergeIntoBank(bank, items);
    const added = next.length - bank.length;
    setBank(next);
    persistQuestions(next);
    updateSession(null);
    showToast("Сохранено в «Мои распознанные»", `Новых вопросов: ${added}. Повторов пропущено: ${items.length - added}.`, "success");
    setTab("test");
  };

  const handleDiscard = () => {
    if (confirm("Удалить результат распознавания без сохранения?")) updateSession(null);
  };

  return (
    <div className="min-h-dvh flex flex-col bg-slate-950 text-slate-100">
      <Navbar activeTab={tab} onSelectTab={setTab} />
      <main className="flex-1 w-full max-w-3xl mx-auto px-4 py-5 sm:py-8">
        {tab === "test" && <TestView questions={bank} onGoUpload={() => setTab("upload")} />}

        {tab === "upload" && busy && (
          <div className="py-12">
            <ExtractionProgressView progress={progress} totalExtracted={0} />
          </div>
        )}

        {tab === "upload" && !busy && !session && <PdfUploader onFilesSelect={handleFiles} isLoading={busy} />}

        {tab === "upload" && !busy && session && (
          <ReviewPanel
            filename={session.filename}
            duplicates={session.duplicates}
            questions={session.questions}
            onChange={(questions) => updateSession({ ...session, questions })}
            onSave={handleSave}
            onDiscard={handleDiscard}
          />
        )}
      </main>
    </div>
  );
}
