import { useAtom, useAtomValue } from "jotai";
import { alertAtom, alertMessageAtom, alertTypeAtom, customerAtom, editingEntryAtomCs, isModalOpenAtomCs, searchAtom, selectedDateAtom } from "@/store/atoms";
import { FileDown, Plus, Share2, Trash2 } from "lucide-react";
import TransactionTableCs from "@/components/ui/TransactionTableCs";
import EntryFormModalCs from "@/components/ui/EntryFormModalCs";
import { useEffect, useMemo, useRef, useState } from "react";
import { deleteEntryCs, getCustomers, renumberEntriesCs } from '@/db/customers';
import Modal from "@/components/ui/Modal";
import { matchesSearch } from "@/lib/forgivingInput";
import { withExpandedTables } from "@/lib/pagination";

export default function CustomersPage() {
  const [, setIsModalOpen] = useAtom(isModalOpenAtomCs);
  const [editingEntry, setEditingEntry] = useAtom(editingEntryAtomCs);
  const [customers, setCustomers] = useAtom(customerAtom);
  const [selectedDate] = useAtom(selectedDateAtom);
  const search = useAtomValue(searchAtom);
  const pdfRef = useRef<HTMLTableElement | null>(null);
  const [, setAlert] = useAtom(alertAtom);
  const [, setType] = useAtom(alertTypeAtom);
  const [, setMessage] = useAtom(alertMessageAtom);

  const filteredTransactions = useMemo(
    () =>
      customers.filter((t) => matchesSearch([t.name, t.mobileNumber], search)),
    [customers, search]
  );

  // Load data
  useEffect(() => {
    const loadData = async () => {
      setLoading(true);
      try {
        const allData = await getCustomers();
        setCustomers(allData);
      } finally {
        setLoading(false);
      }
    };
    void loadData();
    window.addEventListener('roznamcha:data-changed', loadData);
    return () => window.removeEventListener('roznamcha:data-changed', loadData);
  }, [setCustomers]);

  const handleAddNew = () => {
    setEditingEntry(null);
    setIsModalOpen(true);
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

      pdf.save("گاہک.pdf");
    }
    catch {
      setType("error");
      setMessage("PDF ڈاؤن لوڈ کرنے میں خرابی۔ براہ کرم دوبارہ کوشش کریں۔");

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
      const file = new File([pdfBlob], "Customers.pdf", {
        type: "application/pdf",
      });

      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: "Customers",
          files: [file],
        });
      } else {
        pdf.save("گاہک.pdf");
      }
    }
    catch {
      setType("error");
      setMessage("PDF  شیئر  کرنے میں خرابی۔ براہ کرم دوبارہ کوشش کریں۔");

      setAlert(true);
      setTimeout(() => {
        setAlert(false);
      }, 3000);
    }
  };

  const handleDelete = async () => {
    if (!editingEntry?.id) return;

    try {
      await deleteEntryCs(editingEntry.id);
      await renumberEntriesCs(selectedDate);

      const updated = await getCustomers();
      setCustomers(updated);

      setType("success");
      setMessage("اندراج حذف کر دیا گیا ہے۔");

    } catch (err) {
      setType("error");
      setMessage(err instanceof Error ? err.message : "اندراج حذف کرنے میں خرابی۔ براہ کرم دوبارہ کوشش کریں۔");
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
        گاہک (کسٹمرز)
      </h1>

      {/* Add Entry Button */}
      <div className="actions-section">
        <button type="button" className="add-entry-btn" onClick={handleAddNew}>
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
      <TransactionTableCs transactions={filteredTransactions} ref={pdfRef} pageName={"گاہک"} loading={loading} />

      {/* Entry Form Modal */}
      <EntryFormModalCs />
    </div>
  );
}
