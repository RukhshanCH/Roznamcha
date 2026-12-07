import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, MouseEvent } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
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

// A fully custom dropdown for the pager (item 56): the native
// <select> popup cannot be styled, so the control and its
// option list are built here — button with the current value
// centred and a chevron, and a panel that opens UPWARD (the
// pager sits at the bottom of the table card) with hover,
// keyboard and selected states in the app's own design.
function PagerSelect({
  value,
  options,
  onChange,
  ariaLabel,
}: {
  value: number;
  options: readonly number[];
  onChange: (next: number, anchor: HTMLElement) => void;
  ariaLabel: string;
}) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const openList = () => {
    const idx = options.indexOf(value);
    setActiveIndex(idx >= 0 ? idx : 0);
    setOpen(true);
  };

  // Close on any click outside the control.
  useEffect(() => {
    if (!open) return;
    const onDown = (event: globalThis.MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open ]);

  // Keep the current value visible when the list opens (the
  // page list can hold dozens of entries).
  useEffect(() => {
    if (!open || !listRef.current) return;
    listRef.current
      .querySelector('[data-selected="true"]')
      ?.scrollIntoView({ block: 'center' });
  }, [open ]);

  const pick = (next: number) => {
    setOpen(false);
    if (next !== value && rootRef.current) onChange(next, rootRef.current);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!open) {
      if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        openList();
      }
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      setOpen(false);
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((i) => Math.min(i + 1, options.length - 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((i) => Math.max(i - 1, 0));
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      pick(options[activeIndex]);
    } else if (event.key === 'Home') {
      event.preventDefault();
      setActiveIndex(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      setActiveIndex(options.length - 1);
    }
  };

  // Follow the keyboard-active option while arrowing through
  // a long list.
  useEffect(() => {
    if (!open || !listRef.current) return;
    listRef.current
      .querySelector(`[data-index="${activeIndex}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, open]);

  return (
    <div className="pager-select" ref={rootRef} onKeyDown={onKeyDown}>
      <button
        type="button"
        className="pager-select-btn"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={() => (open ? setOpen(false) : openList())}
      >
        <span className="pager-select-value">{value}</span>
        <ChevronDown
          size={14}
          aria-hidden="true"
          className={open ? 'pager-select-chevron open' : 'pager-select-chevron'}
        />
      </button>
      {open && (
        <div className="pager-select-panel" role="listbox" aria-label={ariaLabel} ref={listRef}>
          {options.map((option, index) => (
            <button
              key={option}
              type="button"
              role="option"
              aria-selected={option === value}
              data-selected={option === value}
              data-index={index}
              className={
                'pager-select-option' +
                (option === value ? ' selected' : '') +
                (index === activeIndex ? ' active' : '')
              }
              onClick={() => pick(option)}
              onMouseEnter={() => setActiveIndex(index)}
            >
              {option}
            </button>
          ))}
        </div>
      )}
    </div>
  );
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

  const changePage = (next: number, anchor: HTMLElement) => {
    if (next === page) return;
    onPageChange(next);
    scrollToTable(anchor);
  };

  const changeSize = (next: number, anchor: HTMLElement) => {
    onPageSizeChange(next);
    scrollToTable(anchor);
  };

  return (
    <nav className={`pagination${className ? ` ${className}` : ''}`} dir="rtl" aria-label="صفحات">
      <div className="pagination-group">
        <span>فی صفحہ</span>
        <PagerSelect
          value={pageSize}
          options={PAGE_SIZE_OPTIONS}
          onChange={changeSize}
          ariaLabel="فی صفحہ اندراج"
        />
        <span>اندراج</span>
      </div>
      <div className="pagination-group">
        <div className="pagination-group">
          <span>صفحہ</span>
          <PagerSelect
            value={page}
            options={Array.from({ length: totalPages }, (_, i) => i + 1)}
            onChange={changePage}
            ariaLabel="صفحہ منتخب کریں"
          />
        </div>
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
