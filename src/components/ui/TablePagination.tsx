import type { ChangeEvent, MouseEvent } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { PAGE_SIZE_OPTIONS } from '@/lib/pagination';

interface Props {
  page: number;
  totalPages: number;
  totalItems: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  className?: string;
}

// Pager shown under a data table (item 52, replacing the numbered
// button pager and the old top pager): a rows-per-page dropdown
// on the start side, and on the end side a page dropdown with
// "از N" plus previous/next chevron buttons — the functionality
// of the reference pagination, in the app's own Urdu RTL styling.
// It renders even for a single page, because the rows-per-page
// choice still applies. Changing anything also scrolls the table
// back into view, aligned to its first entry (under the sticky
// header).
export default function Pagination({ page, totalPages, pageSize, onPageChange, onPageSizeChange, className }: Props) {
  const scrollToTable = (target: HTMLElement) => {
    const container = target.closest('.table-container');
    requestAnimationFrame(() => {
      container?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  const goTo = (next: number) => (event: MouseEvent<HTMLElement>) => {
    if (next === page) return;
    onPageChange(next);
    scrollToTable(event.currentTarget);
  };

  const changePage = (event: ChangeEvent<HTMLSelectElement>) => {
    const next = Number(event.target.value);
    if (next === page) return;
    onPageChange(next);
    scrollToTable(event.currentTarget);
  };

  const changeSize = (event: ChangeEvent<HTMLSelectElement>) => {
    onPageSizeChange(Number(event.target.value));
    scrollToTable(event.currentTarget);
  };

  return (
    <nav className={`pagination${className ? ` ${className}` : ''}`} dir="rtl" aria-label="صفحات">
      <label className="pagination-group">
        <span>فی صفحہ</span>
        <select
          className="pagination-select"
          value={pageSize}
          onChange={changeSize}
          aria-label="فی صفحہ اندراج"
        >
          {PAGE_SIZE_OPTIONS.map((size) => (
            <option key={size} value={size}>{size}</option>
          ))}
        </select>
        <span>اندراج</span>
      </label>
      <div className="pagination-group">
        <label className="pagination-group">
          <span>صفحہ</span>
          <select
            className="pagination-select"
            value={page}
            onChange={changePage}
            aria-label="صفحہ منتخب کریں"
          >
            {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (
              <option key={p} value={p}>{p}</option>
            ))}
          </select>
        </label>
        <span>از <bdi>{totalPages}</bdi></span>
        <button
          type="button"
          className="page-btn"
          disabled={page <= 1}
          aria-label="پچھلا صفحہ"
          onClick={goTo(page - 1)}
        >
          <ChevronRight size={16} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="page-btn"
          disabled={page >= totalPages}
          aria-label="اگلا صفحہ"
          onClick={goTo(page + 1)}
        >
          <ChevronLeft size={16} aria-hidden="true" />
        </button>
      </div>
    </nav>
  );
}
