import { describe, expect, it } from 'vitest';
import { clampPage, pageCount, pageWindow, slicePage } from '../src/lib/pagination';

describe('pageCount / clampPage', () => {
  it('counts pages with a minimum of 1', () => {
    expect(pageCount(0)).toBe(1);
    expect(pageCount(1)).toBe(1);
    expect(pageCount(25)).toBe(1);
    expect(pageCount(26)).toBe(2);
    expect(pageCount(621)).toBe(25);
  });
  it('clamps out-of-range pages', () => {
    expect(clampPage(0, 100)).toBe(1);
    expect(clampPage(99, 100)).toBe(4);
    expect(clampPage(2, 100)).toBe(2);
    expect(clampPage(5, 0)).toBe(1);
  });
});

describe('slicePage', () => {
  const items = Array.from({ length: 60 }, (_, i) => i + 1);
  it('returns the requested page of 25', () => {
    expect(slicePage(items, 1)).toHaveLength(25);
    expect(slicePage(items, 1)[0]).toBe(1);
    expect(slicePage(items, 2)[0]).toBe(26);
    expect(slicePage(items, 3)).toHaveLength(10);
    expect(slicePage(items, 3)[9]).toBe(60);
  });
  it('clamps instead of returning an empty page', () => {
    expect(slicePage(items, 99)).toHaveLength(10);
  });
});

describe('pageWindow', () => {
  it('lists all pages when there are few', () => {
    expect(pageWindow(1, 1)).toEqual([1]);
    expect(pageWindow(3, 5)).toEqual([1, 2, 3, 4, 5]);
    expect(pageWindow(4, 7)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });
  it('windows with ellipses when there are many', () => {
    expect(pageWindow(1, 25)).toEqual([1, 2, '…', 25]);
    expect(pageWindow(13, 25)).toEqual([1, '…', 12, 13, 14, '…', 25]);
    expect(pageWindow(25, 25)).toEqual([1, '…', 24, 25]);
  });
});
