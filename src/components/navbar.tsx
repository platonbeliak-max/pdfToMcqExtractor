"use client";

import { ClipboardCheck, ScanText } from "lucide-react";

export type PlatformTab = "test" | "upload";

interface NavbarProps {
  activeTab: PlatformTab;
  onSelectTab: (tab: PlatformTab) => void;
}

const TABS: { id: PlatformTab; label: string; icon: typeof ClipboardCheck }[] = [
  { id: "test", label: "Тест", icon: ClipboardCheck },
  { id: "upload", label: "Распознать", icon: ScanText },
];

export function Navbar({ activeTab, onSelectTab }: NavbarProps) {
  return (
    <header className="sticky top-0 z-40 w-full border-b border-slate-800 bg-slate-950/90 backdrop-blur-md">
      <div className="max-w-3xl mx-auto px-4 h-14 flex items-center justify-between gap-3">
        <span className="font-extrabold text-base tracking-tight text-slate-100">Коллоквиум</span>
        <nav aria-label="Разделы" className="flex items-center gap-1 p-1 rounded-xl bg-slate-900 text-sm font-bold">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              aria-current={activeTab === id ? "page" : undefined}
              onClick={() => onSelectTab(id)}
              className={`flex items-center gap-1.5 min-h-11 px-3 rounded-lg transition-colors ${
                activeTab === id ? "bg-blue-600 text-white" : "text-slate-400 hover:text-slate-100"
              }`}
            >
              <Icon className="w-4 h-4" aria-hidden="true" />
              {label}
            </button>
          ))}
        </nav>
      </div>
    </header>
  );
}
