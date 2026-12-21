import { useEffect, useMemo, useState } from 'react';

// Client-side pagination for the data tables: 25 rows per page.
// Print and PDF export must always see EVERY row, so the hook also
// tracks an "expanded" state — set by beforeprint and by the
// capture helper below — in which the full list is rendered.

export const PAGE_SIZE = 25;

/* Item 52: the pager now offers a rows-per-page choice, matched
   to the reference pagination (5/10/20/30/40/50, default 30). */
export const PAGE_SIZE_OPTIONS = [5, 10, 20, 30, 40, 50] as const;
export const DEFAULT_PAGE_SIZE = 30;

export function pageCount(total: number, pageSize: number = PAGE_SIZE): number {
  return Math.max(1, Math.ceil(total / pageSize));
}

export function clampPage(page: number, total: number, pageSize: number = PAGE_SIZE): number {
  return Math.min(Math.max(1, page), pageCount(total, pageSize));
}

export function slicePage<T>(items: readonly T[], page: number, pageSize: number = PAGE_SIZE): T[] {
  const safe = clampPage(page, items.length, pageSize);
  return items.slice((safe - 1) * pageSize, safe * pageSize);
}

// Compact page-number list for the pager: all numbers when there
// are few pages, otherwise 1 … window around current … last.
export function pageWindow(current: number, total: number): Array<number | '…'> {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const pages = new Set<number>([1, total, current - 1, current, current + 1]);
  const sorted = [...pages].filter((p) => p >= 1 && p <= total).sort((a, b) => a - b);
  const windowed: Array<number | '…'> = [];
  for (let i = 0; i < sorted.length; i++) {
    if (i > 0 && sorted[i] - sorted[i - 1] > 1) windowed.push('…');
    windowed.push(sorted[i]);
  }
  return windowed;
}

// Expand every paginated table, run the capture, then restore.
// Used around html2canvas calls so PDFs keep containing all rows.
export async function withExpandedTables<T>(capture: () => Promise<T>): Promise<T> {
  window.dispatchEvent(new Event('roznamcha:expand-tables'));
  // Let React render the expanded tables before capturing, and
  // let the rows' entrance fade (item 60: 220ms + up to 105ms
  // stagger) finish so the PDF never captures faded rows.
  await new Promise((resolve) => setTimeout(resolve, 420));
  try {
    return await capture();
  } finally {
    window.dispatchEvent(new Event('roznamcha:collapse-tables'));
  }
}

export function usePaginatedList<T>(items: readonly T[]) {
  const [page, setPage] = useState(1);
  /* Item 52: page size is user-selectable from the pager. */
  const [pageSize, setPageSizeState] = useState<number>(DEFAULT_PAGE_SIZE);
  const [expanded, setExpanded] = useState(false);

  const setPageSize = (size: number) => {
    setPageSizeState(size);
    setPage(1);
  };

  // A different list (new date, new search, All Data, reload)
  // always starts back on page 1.
  useEffect(() => { setPage(1); }, [items]);

  useEffect(() => {
    const expand = () => setExpanded(true);
    const collapse = () => setExpanded(false);
    window.addEventListener('beforeprint', expand);
    window.addEventListener('afterprint', collapse);
    window.addEventListener('roznamcha:expand-tables', expand);
    window.addEventListener('roznamcha:collapse-tables', collapse);
    return () => {
      window.removeEventListener('beforeprint', expand);
      window.removeEventListener('afterprint', collapse);
      window.removeEventListener('roznamcha:expand-tables', expand);
      window.removeEventListener('roznamcha:collapse-tables', collapse);
    };
  }, []);

  const totalPages = pageCount(items.length, pageSize);
  const safePage = clampPage(page, items.length, pageSize);
  const pageItems = useMemo(
    () => (expanded ? [...items] : slicePage(items, safePage, pageSize)),
    [items, safePage, pageSize, expanded],
  );

  return {
    page: safePage,
    setPage,
    totalPages,
    pageItems,
    totalItems: items.length,
    pageSize,
    setPageSize,
    startIndex: expanded ? 0 : (safePage - 1) * pageSize,
    expanded,
  };
}
