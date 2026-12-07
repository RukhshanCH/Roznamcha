import { describe, expect, it } from 'vitest';
import { formatSettingValue, settingDisplayName } from '@/lib/settingDisplay';

describe('settings conflict display (item 50)', () => {
  it('names settings recognizably', () => {
    expect(settingDisplayName('localStorage:backupFirstVisitSeen')).toBe('Backup reminder start date');
    expect(settingDisplayName('localStorage:lastBackup')).toBe('Last backup time');
    expect(settingDisplayName('companyName')).toBe('Company name');
    expect(settingDisplayName('profilePic')).toBe('Company logo');
    expect(settingDisplayName('someCustomKey')).toBe('Some Custom Key');
  });

  it('renders epoch timestamps as dates, not raw numbers', () => {
    const shown = formatSettingValue('localStorage:backupFirstVisitSeen', '1785964506893');
    expect(shown).not.toContain('1785964506893');
    expect(shown).toMatch(/2026/);
  });

  it('summarizes the logo instead of dumping base64', () => {
    const pic = `data:image/png;base64,${'A'.repeat(5000)}`;
    expect(formatSettingValue('profilePic', pic)).toBe('Company logo image');
  });

  it('keeps ordinary values readable', () => {
    expect(formatSettingValue('companyName', 'ABC Traders')).toBe('ABC Traders');
    expect(formatSettingValue('companyName', null)).toBe('Not set');
    expect(formatSettingValue('invoiceExtraCharges', ['Designing', 'Delivery'])).toBe('2 items');
    expect(formatSettingValue('invoicePricingMode', 'piece')).toBe('piece');
  });
});
