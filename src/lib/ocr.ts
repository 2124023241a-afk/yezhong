export interface OcrLanguageOption {
  id: string;
  label: string;
}

export const OCR_LANGUAGE_OPTIONS: OcrLanguageOption[] = [
  { id: "jpn", label: "日本語" },
  { id: "eng", label: "English" },
  { id: "chi_sim", label: "中文" },
];

export const DEFAULT_OCR_LANGS = "jpn";

export function joinOcrLangs(ids: string[]): string {
  const unique = Array.from(new Set(ids.map((id) => id.trim()).filter(Boolean)));
  return unique.length ? unique.join("+") : DEFAULT_OCR_LANGS;
}
