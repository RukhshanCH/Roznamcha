import { useAtom, useAtomValue } from "jotai";
import { Link } from '@/router';
import { paymentsAtom, editingEntryAtomPy, isModalOpenAtomPy, selectedDateAtom, searchAtom, showAllAtom, alertAtom, alertMessageAtom, alertTypeAtom } from "@/store/atoms";
import { CalendarDays, FileDown, Plus, Printer, Share2, Files } from "lucide-react";
import TransactionTablePy from "@/components/ui/TransactionTablePy";
import EntryFormModalPy from "@/components/ui/EntryFormModalPy";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { deleteEntryPy, getEntriesByDatePy, getPayments, renumberEntriesPy } from '@/db/payments';
import Modal from "@/components/ui/Modal";

export default function PaymentsPage() {
  const [, setIsModalOpen] = useAtom(isModalOpenAtomPy);
  const [editingEntry, setEditingEntry] = useAtom(editingEntryAtomPy);
  const [, setPayments] = useAtom(paymentsAtom);
  const [selectedDate, setSelectedDate] = useAtom(selectedDateAtom);
  const payments = useAtomValue(paymentsAtom);
  const pdfRef = useRef<HTMLTableElement | null>(null);
  const [showAll, setShowAll] = useAtom(showAllAtom);
  const [, setAlert] = useAtom(alertAtom);
  const [, setType] = useAtom(alertTypeAtom);
  const [, setMessage] = useAtom(alertMessageAtom);


  const search = useAtomValue(searchAtom);

  const filteredTransactions = useMemo(() => payments.filter((t) => {
    const query = search.toLowerCase();

    return (
      t.name.toLowerCase().includes(query) ||
      t.description.toLowerCase().includes(query) ||
      String(t.amount).includes(query)
    );
  }), [payments, search]);

  const refreshEntries = async () => {
    if (showAll) {
      setPayments(await getPayments());
    } else {
      setPayments(await getEntriesByDatePy(selectedDate));
    }
  };

  // Load data
  useEffect(() => {
    const loadEntries = async () => {
      if (search.trim() !== "") {
        setPayments(await getPayments());
        return;
      }

      await refreshEntries();
    };

    loadEntries();
    window.addEventListener('roznamcha:data-changed', loadEntries);
    return () => window.removeEventListener('roznamcha:data-changed', loadEntries);
  }, [selectedDate, showAll, search, setPayments, refreshEntries]);

  const handleAddNew = () => {
    setEditingEntry(null);
    setIsModalOpen(true);
  };

  const handlePrint = useCallback(() => {
    window.print();
  }, []);

  const handlegetAll = async () => {
    setShowAll(true);
    setPayments(await getPayments())
  }

  const handleDateChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setShowAll(false);
    setSelectedDate(e.target.value);
  };

  // All Data leaves the date field showing its old value (usually today),
  // so picking that same date in the calendar fires no change event and
  // the page stays stuck on all records. Clicking or focusing the field
  // while All Data is on therefore exits All Data immediately and loads
  // the records for the date the field already shows.
  const handleDateClick = async () => {
    if (!showAll) return;
    setShowAll(false);
    setPayments(await getEntriesByDatePy(selectedDate));
  };

  const downloadPDF = async () => {
    if (!pdfRef.current) return;

    const [{ default: html2canvas }, { default: jsPDF }] = await Promise.all([
      import("html2canvas"),
      import("jspdf"),
    ]);

    const canvas = await html2canvas(pdfRef.current, {
      scale: window.devicePixelRatio > 1 ? 2 : 1,
      useCORS: true,
      backgroundColor: "#F5F0E8",
    });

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
    pdf.save("ادائیگیاں__" + selectedDate + ".pdf");
  };

  const handleSharePDF = async () => {
    if (!pdfRef.current) return;

    const [{ default: html2canvas }, { default: jsPDF }] = await Promise.all([
      import("html2canvas"),
      import("jspdf"),
    ]);

    const canvas = await html2canvas(pdfRef.current, {
      scale: window.devicePixelRatio > 1 ? 2 : 1,
      useCORS: true,
      backgroundColor: "#F5F0E8",
    });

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
    const file = new File([pdfBlob], "Payments.pdf", {
      type: "application/pdf",
    });

    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({
        title: "Payments",
        files: [file],
      });
    } else {
      pdf.save("ادائیگیاں__" + selectedDate + ".pdf");
    }
  };

  const handleDelete = async () => {
    if (!editingEntry?.id) return;

    try {
      await deleteEntryPy(editingEntry.id);
      await renumberEntriesPy(selectedDate);

      const updated = await getEntriesByDatePy(selectedDate);
      setPayments(updated);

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
    <div style={{ padding: '40px', textAlign: 'center' }}>

      <Modal
        title="کیا آپ واقعی اس اندراج کو حذف کرنا چاہتے ہیں؟"
        submitText="حذف کریں"
        handleSubmit={() => handleDelete()}
        type="button"
        aria-label="Delete Entry"
      />

      <h1 style={{ fontFamily: 'var(--font-primary)', fontSize: '2rem', marginBottom: '16px' }}>
        ادائیگیاں
      </h1>
      <div className="page-title-section">
        <div className="page-title-left">
          <div className="breadcrumb">
            <Link to="/dashboard">ڈیش بورڈ</Link>
            {' / ادائیگیاں'}
          </div>
        </div>
        <div className="page-title-right">
          <div className="date-picker-btn">
            <label htmlFor="datePickerPy">
              <CalendarDays />
            </label>
            <input
              type="date"
              aria-label="Select Date"
              id="datePickerPy"
              value={selectedDate}
              onChange={handleDateChange}
              onClick={handleDateClick}
              onFocus={handleDateClick}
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
            onClick={() => downloadPDF()}
          >
            <FileDown className="pdf-icon" size={18} />
            <span className="tooltip">Download PDF</span>
          </button>

          <button
            className="pdf-btn share-btn"
            type="button"
            aria-label="Share PDF"
            onClick={() => handleSharePDF()}
          >
            <Share2
              className="pdf-icon" size={18} />
            <span className="tooltip">Share PDF</span>
          </button>

        </div>
      </div>

      {/* Transaction Table */}
      <TransactionTablePy transactions={filteredTransactions} ref={pdfRef} pageName={"ادائیگیاں"} />

      {/* Entry Form Modal */}
      <EntryFormModalPy />
    </div>
  );
}
