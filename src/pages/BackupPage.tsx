import { exportAllData, exportByDateRange, exportMonthlyData, exportWeeklyData, importBackup } from '@/db/backup';
import { X, Download, Upload, CloudUpload, Info, CalendarDays, Users, ReceiptText } from 'lucide-react';
import { alertAtom, alertTypeAtom, alertMessageAtom } from "@/store/atoms";
import { useAtom } from "jotai";
import { useState } from "react";
import { useModalKeyboard } from "@/lib/useModalKeyboard";

export default function BackupPage() {
  const [showModal, setShowModal] = useState(false);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [, setAlert] = useAtom(alertAtom);
  const [, setType] = useAtom(alertTypeAtom);
  const [, setMessage] = useAtom(alertMessageAtom);

  const isDisabled = (!startDate || !endDate) || startDate > endDate;

  const notify = (type: "success" | "error", message: string) => {
    setType(type);
    setMessage(message);
    setAlert(true);
    setTimeout(() => {
      setAlert(false);
    }, 3000);
  };

  /* Export and import run only after the confirmation modal
     (item 28.8): the buttons and the file picker set a pending
     action, and the modal's confirm button executes it. */
  type ImportCounts = {
    total: number;
    entries: number;
    customers: number;
    expenses: number;
  };
  type PendingAction =
    | { kind: "weekly" | "monthly" | "all" | "range" }
    | { kind: "import"; file: File; counts: ImportCounts | null };
  const [pending, setPending] = useState<PendingAction | null>(null);

  const runExport = async (kind: "weekly" | "monthly" | "all" | "range") => {
    try {
      if (kind === "weekly") await exportWeeklyData();
      else if (kind === "monthly") await exportMonthlyData();
      else if (kind === "all") await exportAllData();
      else await exportByDateRange(startDate, endDate);

      notify(
        "success",
        kind === "weekly"
          ? "ہفتہ وار بیک اپ کامیابی سے ڈاؤن لوڈ ہو گیا!"
          : kind === "monthly"
            ? "ماہانہ بیک اپ کامیابی سے ڈاؤن لوڈ ہو گیا!"
            : kind === "all"
              ? "مکمل بیک اپ کامیابی سے ڈاؤن لوڈ ہو گیا!"
              : "منتخب مدت کا بیک اپ کامیابی سے ڈاؤن لوڈ ہو گیا!"
      );

      if (kind === "range") {
        setStartDate("");
        setEndDate("");
      }
    } catch {
      notify("error", "کچھ غلط ہو گیا! براہ کرم دوبارہ کوشش کریں۔");
    }
  };

  const handleExportClick = () => {
    if (!startDate || !endDate) {
      notify("error", "براہ کرم دونوں تاریخیں منتخب کریں۔");
      return;
    }

    if (startDate > endDate) {
      notify("error", "آغاز کی تاریخ، اختتامی تاریخ سے پہلے کی ہونی چاہیے۔");
      return;
    }

    setShowModal(false);
    setPending({ kind: "range" });
  };

  const runImport = async (file: File) => {
    try {
      const result = await importBackup(file);
      notify("success", `درآمد شدہ: ${result.imported}، چھوڑے گئے: ${result.skipped}`);
    } catch (error) {
      notify("error", "بیک اپ درآمد ناکام ہو گیا۔\n" + (error instanceof Error ? error.message : ""));
    }
  };

  const [busy, setBusy] = useState(false);

  const confirmPending = async () => {
    const action = pending;
    if (!action || busy) return;
    setBusy(true);
    try {
      if (action.kind === "import") await runImport(action.file);
      else await runExport(action.kind);
    } finally {
      setBusy(false);
      setPending(null);
    }
  };

  useModalKeyboard(
    pending !== null,
    () => { setShowModal(false); setPending(null); },
    () => void confirmPending(),
  );

  /* Item 84: the custom-range dialog is a modal too — Escape
     closes it and Enter (e.g. from a date field) proceeds to
     the export confirmation, same as its Export button. */
  useModalKeyboard(
    showModal && pending === null,
    () => setShowModal(false),
    () => handleExportClick(),
  );

  return (
    <div className="backup-page" style={{ padding: '40px', textAlign: 'center' }}>
      <span style={{position: "fixed", bottom: "10px", left: "10px", color: "var(--text-secondary)"}}>
        Note: Refresh Page once after a Download
      </span>
      <h1 style={{ fontFamily: 'var(--font-primary)', fontSize: '2rem', marginBottom: '30px' }}>
        بیک اپ
      </h1>

      <div className="actions">
        <button
          className="btn export-btn"
          onClick={() => setPending({ kind: "weekly" })}
        >
          Weekly Backup
        </button>

        <button
          className="btn export-btn"
          onClick={() => setPending({ kind: "monthly" })}
        >
          Monthly Backup
        </button>

        <button
          className="btn export-btn"
          onClick={() => setPending({ kind: "all" })}
        >
          All Backup
        </button>

        <div>
          <button
            className="btn export-btn"
            onClick={() => setShowModal(true)}
          >
            Export Custom Range
          </button>

          {showModal && (
            <div
              className="modal-overlay"
              onPointerDown={(e) => {
                if (e.target === e.currentTarget) {
                  setShowModal(false);
                }
              }}
            >
              <div
                className="modal"
                onClick={(e) => e.stopPropagation()}
              >
                <button type="button" className="modal-close-x" onClick={() => setShowModal(false)} aria-label="Close">
                  <X size={18} />
                </button>
                <h2>Export Custom Range</h2>

                <div className="date-group">
                  <label htmlFor="startDate">Start Date</label>
                  <input
                    id="startDate"
                    type="date"
                    aria-label="Select start date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                  />
                </div>

                <div className="date-group">
                  <label htmlFor="endDate">End Date</label>
                  <input
                    id="endDate"
                    type="date"
                    aria-label="Select end date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                  />
                </div>

                <div className="modal-actions">
                  <button
                    className="btn cancel-btn"
                    onClick={() => setShowModal(false)}
                    type="button"
                    aria-label="Cancel"
                  >
                    Cancel
                  </button>

                  <button
                    className={`btn ${isDisabled ? "btn-disabled" : "export-btn"}`}
                    onClick={handleExportClick}
                    type="button"
                    aria-label="Export"
                    autoFocus
                  >
                    Export
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        <label className="btn import-btn" htmlFor="file">
          Import Backup
        </label>

        <input
          hidden
          id="file"
          type="file"
          aria-label="Import Backup"
          accept=".json,application/json"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            /* Read the file up front so the confirmation can show
               how many records it holds (items 29.4 + 30). An
               unreadable file still goes to the confirmation; the
               import itself will report the problem. */
            let counts: ImportCounts | null = null;
            try {
              const data = JSON.parse(await file.text());
              const len = (list: unknown) => (Array.isArray(list) ? list.length : 0);
              const parsed = {
                entries: len(data.entries),
                customers: len(data.customers),
                expenses: len(data.expenses),
              };
              counts = {
                ...parsed,
                total: parsed.entries + parsed.customers + parsed.expenses,
              };
            } catch {
              counts = null;
            }
            setPending({ kind: "import", file, counts });
          }}
        />
      </div>

      {pending && (
        <div
          className="modal-overlay"
          onPointerDown={(e) => {
            if (e.target === e.currentTarget) {
              setPending(null);
            }
          }}
        >
          {pending.kind === "import" ? (
            <div
              className="modal import-modal"
              role="dialog"
              aria-modal="true"
              onClick={(e) => e.stopPropagation()}
            >
              <button type="button" className="modal-close-x" onClick={() => setPending(null)} aria-label="Close">
                <X size={18} />
              </button>
              <div className="confirm-badge blue">
                <CloudUpload />
              </div>
              <h4>بیک اپ درآمد کریں</h4>
              {pending.counts ? (
                <div className="import-panel">
                  <div className="import-total-line">
                    <span>
                      اس بیک اپ فائل میں کل <strong className="import-total-num">{pending.counts.total}</strong> ریکارڈ موجود ہیں۔
                    </span>
                    <span className="import-info-badge">
                      <Info size={15} />
                    </span>
                  </div>
                  {(() => {
                    const stats = [
                      { label: "روزنامچہ", value: pending.counts.entries, Icon: CalendarDays },
                      { label: "گاہک", value: pending.counts.customers, Icon: Users },
                      { label: "اخراجات", value: pending.counts.expenses, Icon: ReceiptText },
                    ].filter((stat) => stat.value > 0);
                    return stats.length > 0 ? (
                      <div className="import-stats">
                        {stats.map(({ label, value, Icon }) => (
                          <div className="import-stat" key={label}>
                            <span className="import-stat-chip">
                              <Icon size={24} />
                            </span>
                            <span className="import-stat-text">
                              <span className="import-stat-num">{value}</span>
                              <span className="import-stat-label">{label}</span>
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : null;
                  })()}
                  <div className="import-note">
                    <Info size={20} />
                    <span>درآمد شدہ ڈیٹا آپ کے موجودہ ڈیٹا میں شامل ہو جائے گا۔</span>
                  </div>
                </div>
              ) : (
                <p>کیا آپ واقعی اس بیک اپ کو درآمد کرنا چاہتے ہیں؟ درآمد شدہ ڈیٹا آپ کے موجودہ ڈیٹا میں شامل ہو جائے گا۔</p>
              )}
              <div className="modal-actions">
                <button type="button" className="btn cancel-btn" disabled={busy} onClick={() => setPending(null)}>
                  <span className="urdu-btn-text">منسوخ</span>
                </button>
                <button type="button" className="btn export-btn" autoFocus disabled={busy} data-loading={busy || undefined} onClick={confirmPending}>
                  <span className="urdu-btn-text">درآمد کریں</span>
                  <Upload size={16} />
                </button>
              </div>
            </div>
          ) : (
            <div
              className="modal"
              role="dialog"
              aria-modal="true"
              onClick={(e) => e.stopPropagation()}
            >
              <button type="button" className="modal-close-x" onClick={() => setPending(null)} aria-label="Close">
                <X size={18} />
              </button>
              <div className="confirm-badge blue">
                <Download />
              </div>
              <h4>بیک اپ ڈاؤن لوڈ کریں</h4>
              <p>کیا آپ واقعی بیک اپ ڈاؤن لوڈ کرنا چاہتے ہیں؟</p>
              <div className="modal-actions">
                <button type="button" className="btn cancel-btn" disabled={busy} onClick={() => setPending(null)}>
                  <span className="urdu-btn-text">منسوخ</span>
                </button>
                <button type="button" className="btn export-btn" autoFocus disabled={busy} data-loading={busy || undefined} onClick={confirmPending}>
                  <Download size={16} />
                  <span className="urdu-btn-text">ڈاؤن لوڈ کریں</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
