import { PRESET_INVOICE_CATEGORIES } from "./ledger.ts";

export const CUSTOM_CATEGORY_LIMIT = 50;

export type CustomCategoryMap = Record<string, string[]>;

function normalizeCategory(value: string): string {
  return String(value || "").trim();
}

export function addCategoryForClient(
  map: CustomCategoryMap,
  clientId: string,
  category: string
): CustomCategoryMap {
  const name = normalizeCategory(category);
  if (!name || !clientId) return map;
  const current = map[clientId] || [];
  if (current.some((item) => item === name)) return map;
  return { ...map, [clientId]: [...current, name].slice(0, CUSTOM_CATEGORY_LIMIT) };
}

export function removeCategoryForClient(
  map: CustomCategoryMap,
  clientId: string,
  category: string
): CustomCategoryMap {
  const name = normalizeCategory(category);
  const current = (map[clientId] || []).filter((item) => item !== name);
  return { ...map, [clientId]: current };
}

export function mergeCategoryOptions(custom: string[]): string[] {
  const options = new Set<string>(PRESET_INVOICE_CATEGORIES);
  for (const category of custom) {
    const name = normalizeCategory(category);
    if (name) options.add(name);
  }
  return Array.from(options).sort((a, b) => a.localeCompare(b, "ja"));
}
