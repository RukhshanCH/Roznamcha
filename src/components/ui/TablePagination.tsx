import type { MouseEvent } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { pageWindow } from '@/lib/pagination';

interface Props {
  page: number;
  totalPages: number;
  totalItems: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  className?: string;
}

// Pager shown under a data table when the list spans more than one
// page. The app is Urdu-first and right-to-left, so the pager is
// RTL too: پچھلا (previous) on the right, page numbers ascending
// right-to-left, اگلا (next) on the left, and the range reads
// "51–75 از 200". The numbers are wrapped in <bdi> so the browser's
// bidi algorithm can never flip them into "75–51".
// Changing the page also scrolls the table back into view, aligned
// to its first entry (under the sticky header).
export default function Pagination({ page, totalPages, totalItems, pageSize, onPageChange, className }: Props) {
  if (totalPages <= 1) return null;

  const start = (page - 1) * pageSize + 1;
  const end = Math.min(totalItems, page * pageSize);

  const goTo = (next: number) => (event: MouseEvent<HTMLElement>) => {
    if (next === page) return;
    const container = event.currentTarget.closest('.table-container');
    onPageChange(next);
    requestAnimationFrame(() => {
      container?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  return (
    <nav className={`pagination${className ? ` ${className}` : ''}`} dir="rtl" aria-label="صفحات">
      <span className="pagination-info">
        <bdi>{start}–{end}</bdi> از <bdi>{totalItems}</bdi>
      </span>
      <div className="pagination-buttons">
        <button
          type="button"
          className="page-btn"
          disabled={page <= 1}
          aria-label="پچھلا صفحہ"
          onClick={goTo(page - 1)}
        >
          <ChevronRight size={16} aria-hidden="true" />
          <span className="urdu-btn-text">پچھلا</span>
        </button>
        {pageWindow(page, totalPages).map((entry, index) =>
          entry === '…' ? (
            <span key={`ellipsis-${index}`} className="page-ellipsis">…</span>
          ) : (
            <button
              key={entry}
              type="button"
              className={`page-btn${entry === page ? ' active' : ''}`}
              aria-current={entry === page ? 'page' : undefined}
              onClick={goTo(entry)}
            >
              <span className="page-num">{entry}</span>
            </button>
          ),
        )}
        <button
          type="button"
          className="page-btn"
          disabled={page >= totalPages}
          aria-label="اگلا صفحہ"
          onClick={goTo(page + 1)}
        >
          <span className="urdu-btn-text">اگلا</span>
          <ChevronLeft size={16} aria-hidden="true" />
        </button>
      </div>
    </nav>
  );
}
