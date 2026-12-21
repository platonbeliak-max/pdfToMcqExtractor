"use client";

import { Loader2 } from "lucide-react";
import { BUILT_IN_BANKS, MINE, type BaseId } from "@/lib/built-in-banks";

interface BaseSwitcherProps {
  active: BaseId;
  onChange: (id: BaseId) => void;
  /** `null` = loading, missing = not loaded yet (no badge). */
  counts: Partial<Record<BaseId, number | null>>;
  showMine: boolean;
}

export function BaseSwitcher({ active, onChange, counts, showMine }: BaseSwitcherProps) {
  const items: { id: BaseId; label: string }[] = [
    ...BUILT_IN_BANKS.map((b) => ({ id: b.id, label: b.label })),
    ...(showMine ? [{ id: MINE, label: "Мои распознанные" }] : []),
  ];
  if (items.length < 2) return null;

  return (
    <div role="radiogroup" aria-label="База вопросов" className="flex flex-wrap gap-2">
      {items.map((it) => {
        const selected = active === it.id;
        const n = counts[it.id];
        return (
          <button
            key={it.id}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(it.id)}
            className={`inline-flex items-center gap-2 min-h-11 px-3 rounded-xl text-sm font-bold border transition-colors ${
              selected ? "bg-blue-600 border-blue-600 text-white" : "border-slate-700 text-slate-300 hover:border-blue-500"
            }`}
          >
            {it.label}
            {n === null ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-label="Загрузка" />
            ) : n === undefined ? null : (
              <span className={`px-1.5 rounded-full text-xs font-extrabold ${selected ? "bg-white/20" : "bg-slate-800"}`}>{n}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
