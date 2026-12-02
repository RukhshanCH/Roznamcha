import { describe, expect, it } from 'vitest';
import { matchesSearch, normalizeDigits, parseAmountInput } from '../src/lib/forgivingInput';

describe('normalizeDigits', () => {
  it('converts Urdu digits to Latin', () => {
    expect(normalizeDigits('۰۱۲۳۴۵۶۷۸۹')).toBe('0123456789');
  });
  it('converts Arabic-Indic digits to Latin', () => {
    expect(normalizeDigits('٠١٢٣٤٥٦٧٨٩')).toBe('0123456789');
  });
  it('leaves Latin text unchanged', () => {
    expect(normalizeDigits('Rs 100')).toBe('Rs 100');
  });
});

describe('parseAmountInput (Postel)', () => {
  it('parses plain and decimal amounts', () => {
    expect(parseAmountInput('1000')).toBe(1000);
    expect(parseAmountInput('1000.50')).toBe(1000.5);
  });
  it('accepts thousands separators and spaces', () => {
    expect(parseAmountInput('1,000')).toBe(1000);
    expect(parseAmountInput(' 2,50,000 ')).toBe(250000);
  });
  it('accepts Urdu digits', () => {
    expect(parseAmountInput('۱,۰۰۰')).toBe(1000);
  });
  it('accepts currency words', () => {
    expect(parseAmountInput('Rs 500')).toBe(500);
    expect(parseAmountInput('PKR 750')).toBe(750);
  });
  it('falls back to 0 like the old parsers', () => {
    expect(parseAmountInput('')).toBe(0);
    expect(parseAmountInput('abc')).toBe(0);
    expect(parseAmountInput(null)).toBe(0);
    expect(parseAmountInput(undefined)).toBe(0);
  });
  it('passes numbers through', () => {
    expect(parseAmountInput(42)).toBe(42);
    expect(parseAmountInput(NaN)).toBe(0);
  });
});

describe('matchesSearch (Postel)', () => {
  it('matches case-insensitively and trims', () => {
    expect(matchesSearch(['Ahmed Raza'], '  ahmed ')).toBe(true);
    expect(matchesSearch(['Ahmed Raza'], 'raza')).toBe(true);
    expect(matchesSearch(['Ahmed Raza'], 'bilal')).toBe(false);
  });
  it('empty query matches everything', () => {
    expect(matchesSearch(['anything'], '')).toBe(true);
    expect(matchesSearch(['anything'], '   ')).toBe(true);
  });
  it('finds a phone number however it was spaced or dashed', () => {
    expect(matchesSearch(['0300 1234567'], '03001234567')).toBe(true);
    expect(matchesSearch(['03001234567'], '0300-123 4567')).toBe(true);
    expect(matchesSearch(['03001234567'], '1234567')).toBe(true);
  });
  it('finds a phone number typed in Urdu digits', () => {
    expect(matchesSearch(['03001234567'], '۰۳۰۰۱۲۳۴۵۶۷')).toBe(true);
  });
  it('does not digit-match very short queries', () => {
    // '01' only matches once spaces are stripped — a 2-digit query
    // is too weak for that, but the same digits at length 3 match.
    expect(matchesSearch(['0300 1234567'], '01')).toBe(false);
    expect(matchesSearch(['0300 1234567'], '001')).toBe(true);
  });
  it('matches amounts as text', () => {
    expect(matchesSearch(['dukan', 1500], '1500')).toBe(true);
  });
});
