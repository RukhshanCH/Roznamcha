/* Item 50: human-readable rendering for the settings-conflict
   screen. The gate used to dump JSON.stringify(value), which for
   a backup-reminder timestamp showed "1785964506893" — a number
   nobody can choose between — and for the company logo would
   have dumped a screen of base64. These helpers give every
   setting a recognizable name and value. */

const SETTING_NAMES: Record<string, string> = {
  companyName: 'Company name',
  businessName: 'Business name',
  profilePic: 'Company logo',
  invoiceItems: 'Invoice items',
  invoicePricingMode: 'Invoice pricing mode',
  invoiceExtraCharges: 'Invoice extra charges',
  displayPreferences: 'Display preferences',
  'localStorage:lastBackup': 'Last backup time',
  'localStorage:backupFirstVisitSeen': 'Backup reminder start date',
};

export function settingDisplayName(key: string): string {
  if (SETTING_NAMES[key]) return SETTING_NAMES[key];
  const bare = key.replace(/^localStorage:/, '');
  const spaced = bare.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ');
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

/* Epoch timestamps arrive as digit strings (milliseconds) from
   the backup bookkeeping settings. Returns the millisecond
   value when the input looks like one, else null. */
function asEpochMs(value: unknown): number | null {
  const numeric = typeof value === 'number'
    ? value
    : typeof value === 'string' && /^\d+$/.test(value.trim())
      ? Number(value)
      : null;
  if (numeric === null || !Number.isFinite(numeric)) return null;
  if (numeric >= 1e12 && numeric < 1e13) return numeric;
  if (numeric >= 1e9 && numeric < 1e10) return numeric * 1000;
  return null;
}

export function formatSettingValue(key: string, value: unknown): string {
  if (value === null || value === undefined) return 'Not set';
  if (key === 'profilePic' || (typeof value === 'string' && value.startsWith('data:image'))) {
    return 'Company logo image';
  }
  const epoch = asEpochMs(value);
  if (epoch !== null && (key.startsWith('localStorage:') || String(value).length >= 12)) {
    return new Date(epoch).toLocaleString();
  }
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'number') return String(value);
  if (typeof value === 'string') {
    return value.length > 300 ? `${value.slice(0, 300)}…` : value;
  }
  if (Array.isArray(value)) {
    return `${value.length} item${value.length === 1 ? '' : 's'}`;
  }
  if (typeof value === 'object') {
    const fields = Object.keys(value as Record<string, unknown>).length;
    return `A group of ${fields} field${fields === 1 ? '' : 's'}`;
  }
  return String(value);
}
