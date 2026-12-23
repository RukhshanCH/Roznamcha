import { useState, useEffect } from 'react';
import { useAtom } from 'jotai';
import { X, User, Phone, Wallet, CreditCard, Banknote, StickyNote, Save, RotateCcw } from 'lucide-react';
import { entriesAtom, selectedDateAtom, isModalOpenAtom, editingEntryAtom, remainingPlusAtom, alertAtom, alertMessageAtom, alertTypeAtom } from '@/store/atoms';
import { addEntry, updateEntry, getEntriesByDate, getAllEntries } from '@/db/roznamcha';
import { parseAmountInput } from '@/lib/forgivingInput';
import { loadLastPaymentMethod, saveLastPaymentMethod } from '@/lib/frequencyPrefs';

interface Props {
  isRemaining: Boolean
}

const initialFormData = {
  name: '',
  mobileNumber: '',
  total: '',
  advance: '',
  remaining: '',
  remainingPlus: '',
  note: '',
  paymentMethod: 'cash' as 'cash' | 'online',
};

export default function EntryFormModal({ isRemaining }: Props) {
  const [isOpen, setIsOpen] = useAtom(isModalOpenAtom);
  const [editingEntry, setEditingEntry] = useAtom(editingEntryAtom);
  const [selectedDate] = useAtom(selectedDateAtom);
  const [, setEntries] = useAtom(entriesAtom);
  const [remainingPlusValue,] = useAtom(remainingPlusAtom);
  const [formData, setFormData] = useState(initialFormData);
  const [, setAlert] = useAtom(alertAtom);
  const [, setType] = useAtom(alertTypeAtom);
  const [, setMessage] = useAtom(alertMessageAtom);
  const [busy, setBusy] = useState(false);
  /* Item 51: inline validation error. The submit button is NOT
     disabled for an invalid form any more (a grey button never
     said why); it stays enabled, and clicking it shows the
     reason here. It is disabled only while a save is running. */
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (editingEntry) {
      setFormData({
        name: editingEntry.name || '',
        mobileNumber: editingEntry.mobileNumber || '',
        total: editingEntry.total ? String(editingEntry.total) : '',
        advance: editingEntry.advance ? String(editingEntry.advance) : '',
        remaining: editingEntry.remaining ? String(editingEntry.remaining) : '',
        remainingPlus: editingEntry.remainingPlus ? String(editingEntry.remainingPlus) : '',
        note: editingEntry.note || '',
        paymentMethod: editingEntry.paymentMethod || 'cash',
      });
    } else {
      setFormData({
        name: '',
        mobileNumber: '',
        total: '',
        advance: '',
        remaining: '',
        remainingPlus: '',
        note: '',
        // Frequency of Use: a new entry starts with the payment
        // method picked last time, not always cash.
        paymentMethod: loadLastPaymentMethod(),
      });
    }
  }, [editingEntry]);

  const handleClose = () => {
    setIsOpen(false);
    setEditingEntry(null);
    setFormError('');
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsOpen(false);
        setEditingEntry(null);
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [setIsOpen, setEditingEntry]);

  if (!isOpen) return null;

  const handleChange = (field: string, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    if (formError) setFormError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;

    const total = parseAmountInput(formData.total);
    const advance = parseAmountInput(formData.advance);
    const remainingPlus = parseAmountInput(formData.remainingPlus);

    /* Item 51: validate on submit and say what is wrong,
       inside the modal, focusing the field at fault. */
    let validationError = '';
    let invalidField: string | null = null;
    if (remainingPlusValue) {
      if (!(remainingPlus > 0)) {
        validationError = 'براہ کرم ادائیگی کی رقم درج کریں۔';
        invalidField = 'remainingPlus';
      } else if (remainingPlus > (editingEntry?.remaining ?? 0)) {
        validationError = 'ادائیگی کی رقم بقیہ رقم سے زیادہ نہیں ہو سکتی۔';
        invalidField = 'remainingPlus';
      }
    } else if (!formData.name.trim()) {
      validationError = 'نام درج کرنا ضروری ہے۔';
      invalidField = 'name';
    } else if (total < 0) {
      validationError = 'کل رقم منفی نہیں ہو سکتی۔';
      invalidField = 'total';
    } else if (advance < 0) {
      validationError = 'پیشگی رقم منفی نہیں ہو سکتی۔';
      invalidField = 'advance';
    } else if (advance > total) {
      validationError = 'پیشگی رقم کل رقم سے زیادہ نہیں ہو سکتی۔';
      invalidField = 'advance';
    }
    if (validationError) {
      setFormError(validationError);
      if (invalidField) document.getElementById(invalidField)?.focus();
      return;
    }
    setBusy(true);
    const entryData = {
      name: formData.name,
      mobileNumber: formData.mobileNumber,
      total: total,
      advance: !remainingPlusValue ? advance : advance + remainingPlus,
      remaining: !remainingPlusValue ? total - advance : total - advance - remainingPlus,
      remainingPlus,
      note: formData.note,
      paymentMethod: formData.paymentMethod,
      date: editingEntry?.date ?? selectedDate,
      createdAt: editingEntry?.createdAt ?? Date.now(),
    };

    try {
      if (editingEntry?.id) {
        const updatedEntry = {
          ...editingEntry,
          ...entryData,
          id: editingEntry.id,
          serialNo: editingEntry.serialNo,
          date: editingEntry.date,
          createdAt: editingEntry.createdAt
        };

        await updateEntry(updatedEntry);

        setType('success');
        setMessage('اندراج میں ترمیم کر دی گئی۔');

        // Create automatic entry only when updating remaining payment
        if (remainingPlusValue && remainingPlus > 0) {
          const today = new Date();
          today.setMinutes(today.getMinutes() - today.getTimezoneOffset());

          const todayStr = today.toISOString().split('T')[0];

          const todayEntries = await getEntriesByDate(todayStr);

          const nextSerial =
            todayEntries.length === 0
              ? 1
              : Math.max(...todayEntries.map(e => e.serialNo)) + 1;

          const newRemaining = editingEntry.remaining - remainingPlus;
          const isNill = newRemaining === 0;

          await updateEntry({
            ...editingEntry,
            note: isNill ? "Nil" + "\nDated: " + todayStr : String(editingEntry.remaining) + '-' + String(remainingPlus) + '=' + String(editingEntry.remaining - remainingPlus) + "\nDated: " + todayStr,
          });

          setType('success');
          setMessage('اندراج میں ترمیم کر دی گئی۔');

          await addEntry({
            serialNo: nextSerial,
            name: editingEntry.name,
            mobileNumber: editingEntry.mobileNumber,

            total: editingEntry.remaining,            // previous remaining
            advance: remainingPlus,                  // amount paid today
            remaining: editingEntry.remaining - remainingPlus,
            remainingPlus: 0,

            note: " بقیہ رقم۔ تاریخ: " + editingEntry.date,
            paymentMethod: formData.paymentMethod,
            date: todayStr,
            createdAt: Date.now(),

            debtId: editingEntry.debtId,
          });
        }

        setType('success');
        setMessage('اندراج میں ترمیم کر دی گئی۔');
      }
      else {
        const entriesForDate = await getEntriesByDate(selectedDate);

        const nextSerial =
          entriesForDate.length === 0
            ? 1
            : Math.max(...entriesForDate.map(e => e.serialNo)) + 1;

        await addEntry({
          ...entryData,
          serialNo: nextSerial,
          debtId: crypto.randomUUID(),
        });

        saveLastPaymentMethod(formData.paymentMethod);

        setType('success');
        setMessage('اندراج محفوظ کر دیا گیا ہے۔');
      }

      const updated = isRemaining ? await getAllEntries() : await getEntriesByDate(selectedDate);
      setEntries(updated);
      handleClose();

    } catch (err) {
      setType('error');
      setMessage(err instanceof Error ? err.message : editingEntry?.id ? 'اندراج محفوظ کرنے میں خرابی۔ براہ کرم دوبارہ کوشش کریں۔' : 'اندراج شامل کرنے میں خرابی۔ براہ کرم دوبارہ کوشش کریں۔');
    }
    setBusy(false);
    setFormData(initialFormData);

    setAlert(true);

    setTimeout(() => {
      setAlert(false);
    }, 3000);
  };

  return (
    <div
      className="modal-overlay"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) {
          handleClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="modal-content"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2 className="modal-title">
            {remainingPlusValue ? 'بقیہ رقم کی ادائیگی' : editingEntry ? 'اندراج میں ترمیم کریں' : 'نیا اندراج'}
          </h2>
          <button type="button" className="modal-close" onClick={handleClose} aria-label="Close Modal">
            <X />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate>
          {!remainingPlusValue ? (
            <>
              <div className="form-group">
                <label htmlFor="name" className="form-label">نام</label>
                <div className="input-icon-wrap"><User size={18} /><input
                  type="text"
                  aria-label="Customer Name"
                  id="name"
                  className="form-input"
                  value={formData.name}
                  onChange={(e) => handleChange('name', e.target.value)}
                  placeholder="گاہک کا نام"
                  autoFocus
                /></div>
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="mobileNumber">
                  موبائل نمبر
                </label>
                <div className="input-icon-wrap"><Phone size={18} /><input
                  type="tel"
                  aria-label="Customer Mobile Number"
                  id="mobileNumber"
                  className="form-input"
                  value={formData.mobileNumber}
                  onChange={(e) => handleChange('mobileNumber', e.target.value)}
                  placeholder="0300-1234567"
                /></div>
              </div>
            </>
          ) : (
            <div className="form-group">
              <label className="form-label">نام</label>
              <div className="form-input" style={{ display: 'flex', alignItems: 'center', gap: '8px', background: 'var(--bg-primary)', color: 'var(--text-secondary)' }}>
                <User size={18} style={{ color: '#94A3B8', flexShrink: 0 }} />
                {formData.name}
                {formData.mobileNumber ? ` — ${formData.mobileNumber}` : ''}
              </div>
            </div>
          )}

          {
            !remainingPlusValue ?
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label" htmlFor="total">
                    کل رقم
                  </label>
                  <div className="input-icon-wrap"><Wallet size={18} /><input
                    type="number"
                    aria-label="Total Amount"
                    id="total"
                    className="form-input"
                    value={formData.total}
                    onChange={(e) => handleChange('total', e.target.value)}
                    placeholder="0"
                    min="0"
                  /></div>
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="advance">
                    ادائیگی
                  </label>
                  <div className="input-icon-wrap"><CreditCard size={18} /><input
                    type="number"
                    aria-label="Advance Payment"
                    id="advance"
                    className="form-input"
                    value={formData.advance}
                    onChange={(e) => handleChange('advance', e.target.value)}
                    placeholder="0"
                    min="0"
                    max={formData.total}
                  /></div>
                </div>
              </div>
              :
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label" htmlFor="remaining">
                    بقیہ رقم
                  </label>
                  <div className="input-icon-wrap"><Banknote size={18} /><input
                    type="number"
                    aria-label="Remaining Amount"
                    id="remaining"
                    className="form-input"
                    value={editingEntry?.remaining ?? 0}
                    placeholder="0"
                    readOnly
                  /></div>
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="remainingPlus">
                    ادائیگی
                  </label>
                  <div className="input-icon-wrap"><Banknote size={18} /><input
                    type="number"
                    aria-label="Additional Payment"
                    id="remainingPlus"
                    className="form-input"
                    autoFocus
                    onChange={(e) => handleChange('remainingPlus', e.target.value)}
                    placeholder="0"
                    min="0"
                    max={editingEntry?.remaining}
                  /></div>
                </div>
              </div>
          }

          {!remainingPlusValue && (
            <div className="form-group">
              <label className="form-label" htmlFor="note">
                نوٹ
              </label>
              <div className="input-icon-wrap"><StickyNote size={18} /><input
                type="text"
                aria-label="Additional Note"
                id="note"
                className="form-input"
                value={formData.note}
                onChange={(e) => handleChange('note', e.target.value)}
                placeholder="اضافی نوٹ"
              /></div>
            </div>
          )}

          <div className="modal-footer">
          <div className="form-group">
            <label className="form-label">ادائیگی کا طریقہ</label>
            <div style={{ display: 'flex', gap: '20px', marginTop: '6px' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', color: '#0B5BF5' }}>
                <input
                  type="radio"
                  name="paymentMethod"
                  value="cash"
                  checked={formData.paymentMethod === 'cash'}
                  onChange={(e) => handleChange('paymentMethod', e.target.value)}
                  style={{ accentColor: '#0B5BF5' }}
                  aria-label="Cash Payment"
                />
                <span>نقد (Cash)</span>
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', color: '#E65100' }}>
                <input
                  type="radio"
                  name="paymentMethod"
                  value="online"
                  checked={formData.paymentMethod === 'online'}
                  onChange={(e) => handleChange('paymentMethod', e.target.value)}
                  style={{ accentColor: '#0B5BF5' }}
                  aria-label="Online Payment"
                />
                <span>آن لائن (Online)</span>
              </label>
            </div>
          </div>

          {formError && <p role="alert" className="form-error">{formError}</p>}

          <div className="form-actions">
            <button type="button" className="btn btn-secondary" onClick={handleClose} aria-label="Cancel">
              <RotateCcw size={16} />
<span className="urdu-btn-text">منسوخ</span>
            </button>
            <button disabled={busy} data-loading={busy || undefined} type="submit" className="btn btn-primary" aria-label={editingEntry ? 'Save Changes' : 'Add Entry'}>
              <Save size={16} />
              <span className="urdu-btn-text">{editingEntry ? 'محفوظ کریں' : 'شامل کریں'}</span>
            </button>
          </div>
          </div>
        </form>
      </div>
    </div>
  );
}
