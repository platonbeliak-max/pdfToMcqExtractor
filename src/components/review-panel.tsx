"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, Check, Pencil, Trash2 } from "lucide-react";
import type { MCQQuestion } from "@/types/question";
import { QuestionEditor } from "./question-editor";

interface ReviewPanelProps {
  filename: string;
  duplicates: number;
  questions: MCQQuestion[];
  onChange: (questions: MCQQuestion[]) => void;
  onSave: () => void;
  onDiscard: () => void;
}

const correctKeys = (q: MCQQuestion) =>
  new Set((q.correctAnswer ?? "").toUpperCase().split(/[\s,;]+/).filter(Boolean));

function needsCheck(q: MCQQuestion): boolean {
  if (q.verificationStatus === "verified") return false;
  const hasKey = correctKeys(q).size > 0 || !!q.sequence || !!q.matching;
  return !hasKey || q.confidence === "needs-review" || Object.keys(q.options ?? {}).length < 2;
}

export function ReviewPanel({ filename, duplicates, questions, onChange, onSave, onDiscard }: ReviewPanelProps) {
  const [onlyFlagged, setOnlyFlagged] = useState(false);
  const [editing, setEditing] = useState<MCQQuestion | null>(null);
  const flagged = useMemo(() => questions.filter(needsCheck).length, [questions]);
  const shown = onlyFlagged ? questions.filter(needsCheck) : questions;

  const replace = (next: MCQQuestion) => onChange(questions.map((q) => (q.id === next.id ? next : q)));
  const remove = (id: string) => onChange(questions.filter((q) => q.id !== id));

  return (
    <section aria-labelledby="review-title" className="flex flex-col gap-4 pb-28">
      <header className="flex flex-col gap-1">
        <h1 id="review-title" className="text-xl font-extrabold text-balance">
          Проверка: {questions.length} вопр.
        </h1>
        <p className="text-sm text-slate-400 break-words">
          {filename}
          {duplicates > 0 && ` · повторов объединено: ${duplicates}`}
        </p>
      </header>

      <div role="radiogroup" aria-label="Фильтр" className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-900 text-sm font-bold">
        {[
          [false, `Все (${questions.length})`],
          [true, `Проверить (${flagged})`],
        ].map(([value, label]) => (
          <button
            key={String(value)}
            type="button"
            role="radio"
            aria-checked={onlyFlagged === value}
            onClick={() => setOnlyFlagged(value as boolean)}
            className={`min-h-11 rounded-lg transition-colors ${
              onlyFlagged === value ? "bg-slate-700 text-slate-50" : "text-slate-400"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {shown.length === 0 && (
        <p className="p-6 text-center text-sm text-slate-400 rounded-2xl border border-dashed border-slate-800">
          Сомнительных вопросов нет.
        </p>
      )}

      <ol className="flex flex-col gap-3">
        {shown.map((q) => (
          <ReviewCard
            key={q.id}
            q={q}
            flagged={needsCheck(q)}
            onEdit={() => setEditing(q)}
            onDelete={() => remove(q.id)}
            onConfirm={() => replace({ ...q, verificationStatus: "verified" })}
          />
        ))}
      </ol>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-800 bg-slate-950/95 backdrop-blur-md">
        <div className="max-w-3xl mx-auto px-4 py-3 flex gap-2">
          <button
            type="button"
            onClick={onDiscard}
            className="min-h-12 px-4 rounded-xl border border-slate-700 text-slate-300 font-bold"
          >
            Отменить
          </button>
          <button
            type="button"
            onClick={onSave}
            disabled={questions.length === 0}
            className="flex-1 min-h-12 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-bold"
          >
            Сохранить в базу
          </button>
        </div>
      </div>

      {editing && (
        <QuestionEditor
          question={editing}
          isOpen
          onSave={(next) => {
            replace({ ...next, isEdited: true, verificationStatus: "verified" });
            setEditing(null);
          }}
          onClose={() => setEditing(null)}
        />
      )}
    </section>
  );
}

function ReviewCard({
  q,
  flagged,
  onEdit,
  onDelete,
  onConfirm,
}: {
  q: MCQQuestion;
  flagged: boolean;
  onEdit: () => void;
  onDelete: () => void;
  onConfirm: () => void;
}) {
  const keys = correctKeys(q);
  const options = Object.entries(q.options ?? {}).sort(([a], [b]) => a.localeCompare(b));
  return (
    <li
      className={`flex flex-col gap-3 p-4 rounded-2xl border bg-slate-900 ${
        flagged ? "border-amber-500/60" : "border-slate-800"
      }`}
    >
      <div className="flex items-center gap-2 text-xs font-bold">
        <span className="text-slate-400">№ {q.number}</span>
        {q.pageNumber ? <span className="text-slate-500">стр. {q.pageNumber}</span> : null}
        {flagged ? (
          <span className="inline-flex items-center gap-1 text-amber-400">
            <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
            {keys.size === 0 && !q.sequence && !q.matching ? "нет ответа" : "проверить"}
          </span>
        ) : q.verificationStatus === "verified" ? (
          <span className="inline-flex items-center gap-1 text-emerald-400">
            <Check className="w-3.5 h-3.5" aria-hidden="true" />
            проверен
          </span>
        ) : null}
      </div>

      <p className="font-semibold leading-relaxed text-pretty break-words">{q.question}</p>

      {options.length > 0 && (
        <ul className="flex flex-col gap-1.5">
          {options.map(([key, text]) => {
            const right = keys.has(key.toUpperCase());
            return (
              <li
                key={key}
                className={`flex gap-2 px-3 py-2 rounded-lg text-sm leading-relaxed break-words ${
                  right ? "bg-emerald-500/15 text-emerald-200" : "bg-slate-800/60 text-slate-300"
                }`}
              >
                <span className="font-mono font-bold shrink-0">{key}</span>
                <span className="min-w-0">{text}</span>
                {right && <Check className="w-4 h-4 ml-auto shrink-0 mt-0.5" aria-label="верный" />}
              </li>
            );
          })}
        </ul>
      )}

      {options.length === 0 && q.answerText && (
        <p className="text-sm text-emerald-200 break-words">Ответ: {q.answerText}</p>
      )}

      <div className="flex gap-2">
        {flagged && (
          <button
            type="button"
            onClick={onConfirm}
            className="flex-1 inline-flex items-center justify-center gap-1.5 min-h-11 rounded-xl bg-emerald-600/20 text-emerald-300 text-sm font-bold"
          >
            <Check className="w-4 h-4" aria-hidden="true" />
            Верно
          </button>
        )}
        <button
          type="button"
          onClick={onEdit}
          className="flex-1 inline-flex items-center justify-center gap-1.5 min-h-11 rounded-xl bg-slate-800 text-slate-200 text-sm font-bold"
        >
          <Pencil className="w-4 h-4" aria-hidden="true" />
          Исправить
        </button>
        <button
          type="button"
          onClick={onDelete}
          aria-label={`Удалить вопрос ${q.number}`}
          className="inline-flex items-center justify-center size-11 rounded-xl bg-slate-800 text-slate-400 hover:text-red-400"
        >
          <Trash2 className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>
    </li>
  );
}
