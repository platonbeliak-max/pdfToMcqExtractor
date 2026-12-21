"use client";

import { useRef, useState, type DragEvent } from "react";
import { AlertCircle, FileText, Plus, UploadCloud, X } from "lucide-react";
import { ACCEPT_ATTR, sourceKind } from "@/lib/ingestion/text-input";

type OcrMode = "auto" | "force";

interface PdfUploaderProps {
  onFilesSelect: (files: File[], options: { useOcr: OcrMode }) => void;
  isLoading: boolean;
}

const MAX_SIZE = 150 * 1024 * 1024;
const fileId = (f: File) => `${f.name}:${f.size}:${f.lastModified}`;

function rejectReason(file: File): string | null {
  const kind = sourceKind(file.name);
  if (kind === "unsupported") return `«${file.name}» — формат не поддерживается.`;
  if (kind === "doc-legacy") return `«${file.name}» — старый формат .doc. Сохраните как .docx или PDF.`;
  if (file.size === 0) return `«${file.name}» — пустой файл.`;
  if (file.size > MAX_SIZE) return `«${file.name}» — больше 150 МБ.`;
  return null;
}

export function PdfUploader({ onFilesSelect, isLoading }: PdfUploaderProps) {
  const [dragActive, setDragActive] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [ocr, setOcr] = useState<OcrMode>("auto");
  const inputRef = useRef<HTMLInputElement>(null);

  const addFiles = (list: FileList | null) => {
    if (!list?.length) return;
    const nextErrors: string[] = [];
    const accepted: File[] = [];
    for (const file of Array.from(list)) {
      const reason = rejectReason(file);
      if (reason) nextErrors.push(reason);
      else accepted.push(file);
    }
    setErrors(nextErrors);
    setFiles((prev) => {
      const seen = new Set(prev.map(fileId));
      return [...prev, ...accepted.filter((f) => !seen.has(fileId(f)))];
    });
    if (inputRef.current) inputRef.current.value = "";
  };

  const onDrag = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(e.type === "dragenter" || e.type === "dragover");
  };

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    addFiles(e.dataTransfer.files);
  };

  return (
    <section aria-labelledby="upload-title" className="flex flex-col gap-4">
      <header className="flex flex-col gap-1">
        <h1 id="upload-title" className="text-xl font-extrabold text-balance">
          Распознать тест
        </h1>
        <p className="text-sm text-slate-400 leading-relaxed text-pretty">
          PDF (текст или скан), Word .docx, Excel .xlsx/.xls/.csv, TXT, HTML. После распознавания вы проверите каждый вопрос перед сохранением.
        </p>
      </header>

      <input
        ref={inputRef}
        type="file"
        multiple
        accept={ACCEPT_ATTR}
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => addFiles(e.target.files)}
        disabled={isLoading}
      />

      {files.length === 0 ? (
        <div
          onDragEnter={onDrag}
          onDragLeave={onDrag}
          onDragOver={onDrag}
          onDrop={onDrop}
          className={`flex flex-col items-center gap-3 p-8 rounded-2xl border-2 border-dashed text-center transition-colors ${
            dragActive ? "border-blue-500 bg-blue-500/10" : "border-slate-700 bg-slate-900"
          }`}
        >
          <UploadCloud className="w-9 h-9 text-blue-400" aria-hidden="true" />
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="inline-flex items-center gap-2 min-h-12 px-6 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold"
          >
            <FileText className="w-4 h-4" aria-hidden="true" />
            Выбрать файлы
          </button>
          <p className="text-xs text-slate-500">Можно несколько — повторы объединятся</p>
        </div>
      ) : (
        <ul className="flex flex-col gap-2">
          {files.map((f) => (
            <li key={fileId(f)} className="flex items-center gap-3 p-3 rounded-xl bg-slate-900 border border-slate-800">
              <FileText className="w-5 h-5 text-blue-400 shrink-0" aria-hidden="true" />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold truncate">{f.name}</p>
                <p className="text-xs text-slate-500">{(f.size / 1048576).toFixed(1)} МБ</p>
              </div>
              <button
                type="button"
                onClick={() => setFiles((prev) => prev.filter((p) => fileId(p) !== fileId(f)))}
                aria-label={`Убрать ${f.name}`}
                className="inline-flex items-center justify-center size-11 shrink-0 rounded-lg text-slate-400 hover:bg-slate-800"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </li>
          ))}
          <li>
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="w-full inline-flex items-center justify-center gap-2 min-h-11 rounded-xl border border-dashed border-slate-700 text-sm font-bold text-slate-300"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              Добавить ещё
            </button>
          </li>
        </ul>
      )}

      {errors.length > 0 && (
        <div role="alert" className="flex gap-3 p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-sm text-red-200">
          <AlertCircle className="w-5 h-5 text-red-400 shrink-0" aria-hidden="true" />
          <ul className="flex flex-col gap-1 min-w-0 break-words">
            {errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </div>
      )}

      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-bold text-slate-300 mb-2">Тип PDF</legend>
        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-900 text-sm font-bold">
          {(
            [
              ["auto", "Обычный"],
              ["force", "Скан / фото"],
            ] as const
          ).map(([value, label]) => (
            <label
              key={value}
              className={`flex items-center justify-center min-h-11 rounded-lg cursor-pointer transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-blue-500 ${
                ocr === value ? "bg-slate-700 text-slate-50" : "text-slate-400"
              }`}
            >
              <input type="radio" name="ocr" value={value} checked={ocr === value} onChange={() => setOcr(value)} className="sr-only" />
              {label}
            </label>
          ))}
        </div>
        <p className="text-xs text-slate-500 leading-relaxed">
          «Обычный» сам включит распознавание для страниц без текста. «Скан» — принудительно для всех страниц (медленнее).
        </p>
      </fieldset>

      <button
        type="button"
        onClick={() => onFilesSelect(files, { useOcr: ocr })}
        disabled={isLoading || files.length === 0}
        className="min-h-12 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white font-bold"
      >
        Распознать
      </button>
    </section>
  );
}
