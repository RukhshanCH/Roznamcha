import { useAtom, useAtomValue } from "jotai";
import { expensesAtom, editingEntryAtomEx, isModalOpenAtomEx, selectedDateAtom, searchAtom, showAllAtom, alertAtom, alertMessageAtom, alertTypeAtom } from "@/store/atoms";
import { Link } from '@/router';
import { CalendarDays, FileDown, Plus, Printer, Share2, Files, Trash2 } from "lucide-react";
import TransactionTableEx from "@/components/ui/TransactionTableEx";
import EntryFormModalEx from "@/components/ui/EntryFormModalEx";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { deleteEntryEx, getEntriesByDateEx, getExpenses, renumberEntriesEx } from '@/db/expenses';
import Modal from "@/components/ui/Modal";
import { matchesSearch } from "@/lib/forgivingInput";
import { withExpandedTables } from "@/lib/pagination";

export default function ExpensesPage() {
  const [, setExpenses] = useAtom(expensesAtom);
  const [, setIsModalOpen] = useAtom(isModalOpenAtomEx);
  const [editingEntry, setEditingEntry] = useAtom(editingEntryAtomEx);
  const [selectedDate, setSelectedDate] = useAtom(selectedDateAtom);
  const [search] = useAtom(searchAtom);
  const expenses = useAtomValue(expensesAtom);
  const pdfRef = useRef<HTMLTableElement | null>(null);
  const [showAll, setShowAll] = useAtom(showAllAtom);
  const [, setAlert] = useAtom(alertAtom);
  const [, setType] = useAtom(alertTypeAtom);
  const [, setMessage] = useAtom(alertMessageAtom);

  const filteredTransactions = useMemo(() => expenses.filter((t) =>
    matchesSearch([t.name, t.description, t.amount], search)
  ), [expenses, search]);

  // See RoznamchaPage: must stay useCallback — it is a dependency of the
  // load effect; a plain function recreates every render and loops
  // fetch -> setState -> render -> fetch (visible as table/card flicker).
  const refreshEntries = useCallback(async () => {
    if (showAll) {
      setExpenses(await getExpenses());
    } else {
      setExpenses(await getEntriesByDateEx(selectedDate));
    }
  }, [showAll, selectedDate, setExpenses]);

  // Load data
  useEffect(() => {
    const loadEntries = async () => {
      setLoading(true);
      try {
        if (search.trim() !== "") {
          setExpenses(await getExpenses());
          return;
        }

        await refreshEntries();
      } finally {
        setLoading(false);
      }
    };

    loadEntries();
    window.addEventListener('roznamcha:data-changed', loadEntries);
    return () => window.removeEventListener('roznamcha:data-changed', loadEntries);
  }, [selectedDate, showAll, search, setExpenses, refreshEntries]);

  const handleAddNew = () => {
    setEditingEntry(null);
    setIsModalOpen(true);
  };

  const handlePrint = useCallback(() => {
    window.print();
  }, []);

  const handlegetAll = async () => {
    setShowAll(true);
    setExpenses(await getExpenses())
  }

  // While All Data is on, the date field is rendered EMPTY
  // (value={showAll ? "" : selectedDate}). That way, picking any date in
  // the calendar — even the same date that was showing before — is a real
  // value change and fires onChange below. (Picking the already-shown
  // date would otherwise fire nothing, leaving the page stuck on all
  // records; and loading on field-click would fire before the user has
  // picked anything.)
  const handleDateChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setShowAll(false);
    setSelectedDate(e.target.value);
  };


  const [pdfBusy, setPdfBusy] = useState(false);
  /* Item 51: table loader state — true until a load lands. */
  const [loading, setLoading] = useState(true);

  const downloadPDF = async () => {
    if (!pdfRef.current) return;

    try {
      const [{ default: html2canvas }, { default: jsPDF }] = await Promise.all([
        import("html2canvas"),
        import("jspdf"),
      ]);

      const canvas = await withExpandedTables(() => html2canvas(pdfRef.current as HTMLElement, {
        scale: window.devicePixelRatio > 1 ? 2 : 1,
        useCORS: true,
        backgroundColor: "#F5F0E8",
      }));

      const imgData = canvas.toDataURL("image/png");

      const pdf = new jsPDF("p", "mm", "a4");

      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = pdf.internal.pageSize.getHeight();

      const imgHeight = (canvas.height * pdfWidth) / canvas.width;

      let heightLeft = imgHeight;
      let position = 0;

      pdf.addImage(imgData, "PNG", 0, position, pdfWidth, imgHeight);
      heightLeft -= pdfHeight;

      while (heightLeft > 0) {
        position = heightLeft - imgHeight;

        pdf.addPage();
        pdf.addImage(imgData, "PNG", 0, position, pdfWidth, imgHeight);

        heightLeft -= pdfHeight;
      }
      pdf.save("اخراجات__" + selectedDate + ".pdf");
    }
    catch (error) {
      setType("error");
      setMessage(error instanceof Error ? error.message : "PDF ڈاؤن لوڈ کرنے میں خرابی۔ براہ کرم دوبارہ کوشش کریں۔");

      setAlert(true);
      setTimeout(() => {
        setAlert(false);
      }, 3000);
    }
  };

  const handleSharePDF = async () => {
    if (!pdfRef.current) return;

    try {
      const [{ default: html2canvas }, { default: jsPDF }] = await Promise.all([
        import("html2canvas"),
        import("jspdf"),
      ]);

      const canvas = await withExpandedTables(() => html2canvas(pdfRef.current as HTMLElement, {
        scale: window.devicePixelRatio > 1 ? 2 : 1,
        useCORS: true,
        backgroundColor: "#F5F0E8",
      }));

      const imgData = canvas.toDataURL("image/png");

      const pdf = new jsPDF("p", "mm", "a4");

      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = pdf.internal.pageSize.getHeight();

      const imgHeight = (canvas.height * pdfWidth) / canvas.width;

      let heightLeft = imgHeight;
      let position = 0;

      pdf.addImage(imgData, "PNG", 0, position, pdfWidth, imgHeight);
      heightLeft -= pdfHeight;

      while (heightLeft > 0) {
        position = heightLeft - imgHeight;

        pdf.addPage();
        pdf.addImage(imgData, "PNG", 0, position, pdfWidth, imgHeight);

        heightLeft -= pdfHeight;
      }

      const pdfBlob = pdf.output("blob");
      const file = new File([pdfBlob], "Akhrajaat.pdf", {
        type: "application/pdf",
      });

      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: "Akhrajaat",
          files: [file],
        });
      } else {
        pdf.save("اخراجات__" + selectedDate + ".pdf");
      }
    }
    catch (error) {
      setType("error");
      setMessage(error instanceof Error ? error.message : "PDF ڈاؤن لوڈ کرنے میں خرابی۔ براہ کرم دوبارہ کوشش کریں۔");

      setAlert(true);
      setTimeout(() => {
        setAlert(false);
      }, 3000);
    }
  };

  const handleDelete = async () => {
    if (!editingEntry?.id) return;

    try {
      await deleteEntryEx(editingEntry.id);
      await renumberEntriesEx(selectedDate);

      const updated = await getEntriesByDateEx(selectedDate);
      setExpenses(updated);

      setType("success");
      setMessage("اندراج حذف کر دیا گیا ہے۔");
    } catch (err) {
      setType("error");
      setMessage("اندراج حذف کرنے میں خرابی۔ براہ کرم دوبارہ کوشش کریں۔");
    }

    setAlert(true);

    setTimeout(() => {
      setAlert(false);
    }, 3000);
  };

  return (
    <div style={{ textAlign: 'center' }}>

      <Modal
        title="کیا آپ واقعی اس اندراج کو حذف کرنا چاہتے ہیں؟"
        submitText="حذف کریں"
        handleSubmit={() => handleDelete()}
        type="button"
        aria-label="Delete Entry"
        badge={<Trash2 />}
        submitClassName="danger-btn"
        submitIcon={<Trash2 size={16} />}
      />

      <h1 style={{ fontFamily: 'var(--font-primary)', fontSize: '2rem', marginBottom: '16px' }}>
        اخراجات
      </h1>
      <div className="page-title-section">
        <div className="page-title-left">
          <div className="breadcrumb">
            <Link to="/dashboard">ڈیش بورڈ</Link>
            {' / اخراجات'}
          </div>
        </div>
        <div className="page-title-right">
          <div className="date-picker-btn">
            <label htmlFor="datePickerEx">
              <CalendarDays />
            </label>
            <input
              type="date"
              aria-label="Select Date"
              id="datePickerEx"
              value={showAll ? "" : selectedDate}
              onChange={handleDateChange}
            />
          </div>
          <button type="button" aria-label="Download All Data" className="print-btn" onClick={handlegetAll}>
            <Files />
            <span>تمام ڈیٹا</span>
          </button>
          <button type="button" aria-label="Print" className="print-btn" onClick={handlePrint}>
            <Printer />
            <span>پرنٹ کریں</span>
          </button>
        </div>
      </div>
      {/* Add Entry Button */}
      <div className="actions-section">
        <button type="button" aria-label="Add New Entry" className="add-entry-btn" onClick={handleAddNew}>
          <Plus />
          <span>نیا اندراج</span>
        </button>

        <div className="pdf-actions">
          <button
            className="pdf-btn download-btn"
            type="button"
            aria-label="Download PDF"
            disabled={pdfBusy}
            data-loading={pdfBusy || undefined}
            onClick={async () => { setPdfBusy(true); try { await downloadPDF(); } finally { setPdfBusy(false); } }}
          >
            <FileDown className="pdf-icon" size={18} />
            <span className="tooltip">Download PDF</span>
          </button>

          <button
            className="pdf-btn share-btn"
            type="button"
            aria-label="Share PDF"
            disabled={pdfBusy}
            data-loading={pdfBusy || undefined}
            onClick={async () => { setPdfBusy(true); try { await handleSharePDF(); } finally { setPdfBusy(false); } }}
          >
            <Share2
              className="pdf-icon" size={18} />
            <span className="tooltip">Share PDF</span>
          </button>

        </div>
      </div>

      {/* Transaction Table */}
      <TransactionTableEx transactions={filteredTransactions} ref={pdfRef} pageName={"اخراجات"} loading={loading} />

      {/* Entry Form Modal */}
      <EntryFormModalEx />
    </div>
  );
}
