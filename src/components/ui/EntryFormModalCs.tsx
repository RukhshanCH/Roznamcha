import { useState, useEffect } from 'react';
import { useAtom } from 'jotai';
import { X, User, Phone, Save, RotateCcw } from 'lucide-react';
import { isModalOpenAtomCs, editingEntryAtomCs, customerAtom, selectedDateAtom, alertMessageAtom, alertTypeAtom, alertAtom } from '@/store/atoms';
import { updateEntryCs, addEntryCs, getCustomers } from '@/db/customers';

const initialFormData = {
    name: '',
    mobileNumber: '',
};

export default function EntryFormModalCs() {
    const [isOpen, setIsOpen] = useAtom(isModalOpenAtomCs);
    const [editingEntry, setEditingEntry] = useAtom(editingEntryAtomCs);
    const [selectedDate] = useAtom(selectedDateAtom);
    const [, setCustomer] = useAtom(customerAtom);
    const [formData, setFormData] = useState(initialFormData);
    const [, setType] = useAtom(alertTypeAtom);
    const [, setMessage] = useAtom(alertMessageAtom);
    const [, setAlert] = useAtom(alertAtom);
    const [busy, setBusy] = useState(false);
    /* Item 51: inline validation error (see EntryFormModal). */
    const [formError, setFormError] = useState('');

    useEffect(() => {
        if (editingEntry) {
            setFormData({
                name: editingEntry.name || '',
                mobileNumber: editingEntry.mobileNumber || '',
            });
        } else {
            setFormData({
                name: '',
                mobileNumber: '',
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
        /* Item 51: validate on submit, error inside the modal. */
        if (!formData.name.trim()) {
            setFormError('نام درج کرنا ضروری ہے۔');
            document.getElementById('nameCs')?.focus();
            return;
        }
        setBusy(true);

        const entryData = {
            name: formData.name,
            mobileNumber: formData.mobileNumber,
            date: selectedDate,
            createdAt: editingEntry?.createdAt || Date.now(),
        };

        try {
            if (editingEntry?.id) {
                await updateEntryCs({
                    ...editingEntry,
                    ...entryData,
                    id: editingEntry.id,
                    serialNo: editingEntry.serialNo,
                });
                setType('success');
                setMessage('اندراج میں ترمیم کر دی گئی۔');
            } else {
                const entriesForDate = await getCustomers();

                const nextSerial =
                    entriesForDate.length === 0
                        ? 1
                        : Math.max(...entriesForDate.map(e => e.serialNo)) + 1;

                await addEntryCs({
                    ...entryData,
                    serialNo: nextSerial,
                });
                setType('success');
                setMessage('نیا اندراج شامل کر دیا گیا ہے۔');
            }

            const updated = await getCustomers();
            setCustomer(updated);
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
                        {editingEntry ? 'اندراج میں ترمیم کریں' : 'نیا اندراج'}
                    </h2>
                    <button type="button" aria-label="Close" className="modal-close" onClick={handleClose}>
                        <X />
                    </button>
                </div>

                <form onSubmit={handleSubmit} noValidate>
                    <div className="form-group">
                        <label htmlFor="nameCs" className="form-label">نام</label>
                        <div className="input-icon-wrap"><User size={18} /><input
                            type="text"
                            aria-label="Customer Name"
                            id="nameCs"
                            className="form-input"
                            value={formData.name}
                            onChange={(e) => handleChange('name', e.target.value)}
                            placeholder="گاہک کا نام"
                            autoFocus
                        /></div>
                    </div>

                    <div className="form-group">
                        <label htmlFor="mobileNumberCs" className="form-label">موبائل نمبر</label>
                        <div className="input-icon-wrap"><Phone size={18} /><input
                            type="tel"
                            aria-label="Customer Mobile Number"
                            id="mobileNumberCs"
                            className="form-input"
                            value={formData.mobileNumber}
                            onChange={(e) => handleChange('mobileNumber', e.target.value)}
                            placeholder="0300-1234567"
                        /></div>
                    </div>

                    {formError && <p role="alert" className="form-error">{formError}</p>}

                    <div className="form-actions">
                        <button type="button" className="btn btn-secondary" onClick={handleClose} aria-label="Cancel">
                            <RotateCcw size={16} />
<span className="urdu-btn-text">منسوخ</span>
                        </button>
                        <button type="submit" disabled={busy} data-loading={busy || undefined} className="btn btn-primary" aria-label={editingEntry ? 'Save Changes' : 'Add Entry'}>
                            <Save size={16} />
                            <span className="urdu-btn-text">{editingEntry ? 'محفوظ کریں' : 'شامل کریں'}</span>
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}
