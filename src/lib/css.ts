const DANGEROUS_CSS =
  /url\s*\(|@import|expression\s*\(|behavior\s*:|-moz-binding|javascript:/i;

export function sanitizeCssValue(value: string): string {
  return DANGEROUS_CSS.test(value) ? "" : value;
}
