import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAtom, useAtomValue } from 'jotai';
import { Link } from '@/router';
import { Printer, FileDown, Share2, Trash2 } from 'lucide-react';
import TransactionTable from '@/components/ui/TransactionTable';
import { alertAtom, alertMessageAtom, alertTypeAtom, editingEntryAtom, entriesAtom, searchAtom, selectedDateAtom } from '@/store/atoms';
import { deleteEntry, getAllEntries, renumberEntries } from '@/db/roznamcha';
import EntryFormModal from '@/components/ui/EntryFormModal';
import Modal from '@/components/ui/Modal';
import { matchesSearch } from '@/lib/forgivingInput';
import { withExpandedTables } from '@/lib/pagination';

export default function Remainings() {
    const [entries, setEntries] = useAtom(entriesAtom);
    const pdfRef = useRef<HTMLTableElement | null>(null);
    const search = useAtomValue(searchAtom);
    const [selectedDate,] = useAtom(selectedDateAtom);
    const editingEntry = useAtomValue(editingEntryAtom);
    const [, setAlert] = useAtom(alertAtom);
    const [, setType] = useAtom(alertTypeAtom);
    const [, setMessage] = useAtom(alertMessageAtom);

    const filteredRemainings = useMemo(() => entries.filter((e) => {

        const matchesQuery = matchesSearch([e.name, e.mobileNumber], search);

        return Number(e.remaining) > 0 && matchesQuery && !e.note.includes("Dated");
    }), [entries, search]);

    // Load data
    useEffect(() => {
        const loadData = async () => {
            setLoading(true);
            try {
                const allData = await getAllEntries();
                setEntries(allData);
            } finally {
                setLoading(false);
            }
        };
        void loadData();
        window.addEventListener('roznamcha:data-changed', loadData);
        return () => window.removeEventListener('roznamcha:data-changed', loadData);
    }, [setEntries]);

    const handlePrint = useCallback(() => {
        window.print();
    }, []);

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

            pdf.save("بقیہ جات.pdf");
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
            const file = new File([pdfBlob], "Remainings.pdf", {
                type: "application/pdf",
            });

            if (navigator.canShare && navigator.canShare({ files: [file] })) {
                await navigator.share({
                    title: "Remainings",
                    files: [file],
                });
            } else {
                pdf.save("بقیہ جات.pdf");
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
            await deleteEntry(editingEntry.id);
            await renumberEntries(selectedDate);

            const updated = await getAllEntries();
            setEntries(updated);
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
        <div>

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

            <h1 className="page-title">بقیہ جات</h1>
            {/* Page Title Section */}
            <div className="page-title-section">
                <div className="page-title-left">
                    <div className="breadcrumb">
                        <Link to="/dashboard">ڈیش بورڈ</Link>
                        {' / روزنامچہ رجسٹر'}
                    </div>
                </div>
                <div className="page-title-right">
                    <button type="button" aria-label="Print" className="print-btn" onClick={handlePrint}>
                        <Printer />
                        <span>پرنٹ کریں</span>
                    </button>
                </div>
            </div>

            {/* Add Entry Button */}
            <div className="actions-section" style={{ paddingBottom: "10px" }}>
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

            {/* Transaction Table */}
            <TransactionTable ref={pdfRef} transactions={filteredRemainings} pageName={"بقیہ جات"} isRemaining={true} loading={loading} />

            {/* Entry Form Modal */}
            <EntryFormModal isRemaining={true} />
        </div>
    );
}
