"use client";

import useSWR from "swr";
import type { StructuredQuestion } from "@/types/question";

export interface BuiltInBank {
  id: string;
  label: string;
}

/** Shared banks shipped with the app (`public/banks/<id>.json`), prepared and checked from source files. */
export const BUILT_IN_BANKS: readonly BuiltInBank[] = [
  { id: "metabolism", label: "Обмен, пищеварение, выделение" },
  { id: "histology", label: "Гистология" },
  { id: "histology-open", label: "Гистология — открытые вопросы" },
];

export type BaseId = string;
export const MINE: BaseId = "mine";

const fetchBank = async (url: string): Promise<StructuredQuestion[]> => {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Не удалось загрузить базу (HTTP ${res.status})`);
  return ((await res.json()) as { questions: StructuredQuestion[] }).questions;
};

const SWR_OPTS = { revalidateOnFocus: false, revalidateIfStale: false } as const;

export function useBuiltInBank(id: BaseId) {
  return useSWR(id === MINE ? null : `/banks/${id}.json`, fetchBank, SWR_OPTS);
}
