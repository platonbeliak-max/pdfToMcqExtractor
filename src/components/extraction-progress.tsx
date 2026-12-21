"use client";

import { Loader2 } from "lucide-react";
import type { ExtractionProgress } from "@/types/question";

interface ExtractionProgressProps {
  progress: ExtractionProgress;
  totalExtracted?: number;
}

export function ExtractionProgressView({ progress }: ExtractionProgressProps) {
  const percent = Math.max(3, Math.min(100, progress.percent));
  return (
    <div role="status" aria-live="polite" className="flex flex-col gap-4 p-5 rounded-2xl border border-slate-800 bg-slate-900">
      <div className="flex items-center gap-3">
        <Loader2 className="w-5 h-5 text-blue-400 animate-spin shrink-0" aria-hidden="true" />
        <p className="font-bold text-slate-100">Распознаём тест</p>
        <span className="ml-auto text-sm font-mono text-slate-400">{Math.round(percent)}%</span>
      </div>
      <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
        <div className="h-full bg-blue-500 transition-all duration-300" style={{ width: `${percent}%` }} />
      </div>
      <p className="text-sm text-slate-400 leading-relaxed break-words">{progress.message || "Подготовка…"}</p>
    </div>
  );
}
