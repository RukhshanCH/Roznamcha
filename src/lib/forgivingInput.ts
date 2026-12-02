// Postel's Law helpers: be liberal in what the app accepts.
// Users type amounts as "1,000", "1000.50", with Urdu digits
// (۱۲۳), or with a stray "Rs"; they search for phone numbers with
// or without spaces/dashes and in either digit script. These
// helpers normalize at the boundary so the rest of the app keeps
// working with clean values. Stored data is never rewritten —
// only parsing and matching are forgiving.

// Arabic-Indic digits (٠١٢٣٤٥٦٧٨٩) and Extended Arabic-Indic /
// Urdu digits (۰۱۲۳۴۵۶۷۸۹) -> Latin 0-9.
export function normalizeDigits(text: string): string {
  return text.replace(/[٠-٩۰-۹]/g, (ch) => {
    const code = ch.charCodeAt(0);
    const zero = code >= 0x6f0 ? 0x6f0 : 0x660;
    return String(code - zero);
  });
}

// Parse a user-typed amount. Accepts thousands separators, spaces,
// Urdu/Arabic digits and currency words; anything unparseable
// becomes 0 (the same fallback the old Number()/parseFloat() call
// sites had with `|| 0`).
export function parseAmountInput(raw: string | number | null | undefined): number {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0;
  if (raw == null) return 0;
  const normalized = normalizeDigits(String(raw))
    .replace(/,/g, '')
    .replace(/rs\.?|pkr|روپے/gi, ' ')
    .trim();
  // Keep only digits, the first decimal point and a leading minus.
  let cleaned = '';
  let dotSeen = false;
  for (const ch of normalized) {
    if (ch >= '0' && ch <= '9') cleaned += ch;
    else if (ch === '.' && !dotSeen) { cleaned += ch; dotSeen = true; }
    else if (ch === '-' && cleaned === '') cleaned += ch;
  }
  const value = parseFloat(cleaned);
  return Number.isFinite(value) ? value : 0;
}

export function normalizeSearchText(text: string | number | null | undefined): string {
  if (text == null) return '';
  return normalizeDigits(String(text)).toLowerCase().replace(/\s+/g, ' ').trim();
}

function digitsOnly(text: string): string {
  return normalizeDigits(text).replace(/\D/g, '');
}

// True when the query matches any of the values. Text matching is
// case/space/digit-script insensitive; a query containing at
// least 3 digits ALSO matches on digits alone, so a phone number
// finds its record however either side was spaced or dashed.
export function matchesSearch(
  values: Array<string | number | null | undefined>,
  rawQuery: string,
): boolean {
  const query = normalizeSearchText(rawQuery);
  if (!query) return true;
  if (values.some((value) => normalizeSearchText(value).includes(query))) return true;
  const queryDigits = digitsOnly(rawQuery);
  if (queryDigits.length >= 3) {
    return values.some((value) => {
      const valueDigits = digitsOnly(String(value ?? ''));
      return valueDigits.includes(queryDigits) || queryDigits.includes(valueDigits) && valueDigits.length >= 3;
    });
  }
  return false;
}
