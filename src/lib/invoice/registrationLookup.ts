export interface RegistrationLookupResult {
  registered: number;
  notFound: number;
  skipped: number;
  itemResults: Record<string, "registered" | "not_found">;
}

function normalizeRegistrationNumber(value: string): string {
  return String(value || "")
    .normalize("NFKC")
    .replace(/[Ａ-Ｚ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/[ａ-ｚ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/[\s\-－]/g, "")
    .toUpperCase();
}

export function parseRegistrationList(csvText: string): Set<string> {
  const list = new Set<string>();
  for (const line of csvText.split(/\r?\n/)) {
    const matches = line.match(/T\d{13}/g) || [];
    for (const match of matches) list.add(match.toUpperCase());
  }
  return list;
}

export function matchRegistrationNumbers(
  items: Array<{ id: string; registrationNumber: string }>,
  list: Set<string>
): RegistrationLookupResult {
  const result: RegistrationLookupResult = {
    registered: 0,
    notFound: 0,
    skipped: 0,
    itemResults: {},
  };
  for (const item of items) {
    const normalized = normalizeRegistrationNumber(item.registrationNumber);
    if (!/^T\d{13}$/.test(normalized)) {
      result.skipped++;
      continue;
    }
    if (list.has(normalized)) {
      result.registered++;
      result.itemResults[item.id] = "registered";
    } else {
      result.notFound++;
      result.itemResults[item.id] = "not_found";
    }
  }
  return result;
}
