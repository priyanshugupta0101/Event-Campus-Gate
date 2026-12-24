export function isSafeExternalUrl(rawUrl: string): boolean {
  if (!rawUrl || !rawUrl.trim()) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function sanitizeSpreadsheetCell(value: string): string {
  if (!value) return '';
  const trimmed = String(value);
  // Allow plain international phone numbers like +91 98765 43210
  if (/^[+-][\d\s()-]{6,}$/.test(trimmed)) {
    return trimmed;
  }
  if (/^[=+\-@\t\r]/.test(trimmed)) {
    return `'${trimmed}`;
  }
  return trimmed;
}
