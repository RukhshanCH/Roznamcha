// Frequency-of-Use preferences, kept per device in localStorage:
// what this user reaches for most often, so the app can surface it
// first instead of making them hunt for it every time.
//
// - The invoice item dropdown grows a "Frequently used" group
//   (which is also the Hick's Law win: the common decision becomes
//   a short list instead of a full-catalogue scan).
// - A new journal entry starts with the payment method the user
//   picked last time instead of always resetting to cash.

export type ItemUsage = Record<string, number>;

const USAGE_KEY = 'roznamcha:invoiceItemUsage';
const PAYMENT_KEY = 'roznamcha:lastPaymentMethod';

function storage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export function loadItemUsage(): ItemUsage {
  const store = storage();
  if (!store) return {};
  try {
    const parsed = JSON.parse(store.getItem(USAGE_KEY) ?? '{}') as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    const usage: ItemUsage = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
        usage[key] = Math.floor(value);
      }
    }
    return usage;
  } catch {
    return {};
  }
}

export function recordItemUsage(value: string): ItemUsage {
  const usage = loadItemUsage();
  if (value) usage[value] = (usage[value] ?? 0) + 1;
  const store = storage();
  if (store) {
    try { store.setItem(USAGE_KEY, JSON.stringify(usage)); } catch { /* quota/private mode */ }
  }
  return usage;
}

// Most-used first: items used at least `minCount` times, highest
// count first (ties broken by value for stability), capped.
export function frequentItemValues(
  usage: ItemUsage,
  knownValues: ReadonlySet<string>,
  limit = 5,
  minCount = 2,
): string[] {
  return Object.entries(usage)
    .filter(([value, count]) => count >= minCount && knownValues.has(value))
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([value]) => value);
}

export function loadLastPaymentMethod(): 'cash' | 'online' {
  const store = storage();
  try {
    return store?.getItem(PAYMENT_KEY) === 'online' ? 'online' : 'cash';
  } catch {
    return 'cash';
  }
}

export function saveLastPaymentMethod(method: 'cash' | 'online'): void {
  const store = storage();
  if (!store) return;
  try { store.setItem(PAYMENT_KEY, method); } catch { /* quota/private mode */ }
}
