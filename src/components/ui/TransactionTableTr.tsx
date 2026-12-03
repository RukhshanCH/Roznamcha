import { useAtom, useAtomValue } from 'jotai';
import { alertAtom, alertMessageAtom, alertTypeAtom, searchAtom, showModalAtom } from '@/store/atoms';
import { useEffect, useMemo, useState } from "react";
import { usePaginatedList } from "@/lib/pagination";
import Pagination from "@/components/ui/TablePagination";
import { getTrashEntries, restoreEntry, permanentlyDeleteEntry, getTrashEntriesCs, getTrashEntriesPy, getTrashEntriesEx, restoreEntryEx, restoreEntryPy, restoreEntryCs, permanentlyDeleteEntryEx, permanentlyDeleteEntryCs, permanentlyDeleteEntryPy } from '@/db/trash';
import type { CustomerEntry, ExpensesEntry, JournalEntry, PaymentsEntry, TrashItem } from "@/types";
import { RotateCcw, Undo2, ClipboardList, Trash2 } from "lucide-react";
import Modal from './Modal';

export default function TransactionTableTr() {
    const [, setShowModal] = useAtom(showModalAtom);
    const [editingEntry, setEditingEntry] = useState<TrashItem | null>(null);
    const [handleState, setHandleState] = useState("");
    const [entries, setEntries] = useState<JournalEntry[]>([]);
    const [entriesCs, setEntriesCs] = useState<CustomerEntry[]>([]);
    const [entriesEx, setEntriesEx] = useState<ExpensesEntry[]>([]);
    const [entriesPy, setEntriesPy] = useState<PaymentsEntry[]>([]);
    const [, setAlert] = useAtom(alertAtom);
    const [, setType] = useAtom(alertTypeAtom);
    const [, setMessage] = useAtom(alertMessageAtom);

    const loadTrash = async () => {
        const [data, dataCs, dataEx, dataPy] = await Promise.all([
            getTrashEntries(),
            getTrashEntriesCs(),
            getTrashEntriesEx(),
            getTrashEntriesPy(),
        ]);

        setEntries(data);
        setEntriesCs(dataCs);
        setEntriesEx(dataEx);
        setEntriesPy(dataPy);
    };

    useEffect(() => {
        void loadTrash();
        window.addEventListener('roznamcha:data-changed', loadTrash);
        return () => window.removeEventListener('roznamcha:data-changed', loadTrash);
    }, [setEntries, setEntriesCs, setEntriesEx, setEntriesPy]);

    // Memoized on the four source lists: the pagination hook resets
    // to page 1 when its list changes identity, and this array is
    // rebuilt on every render otherwise.
    const allTrash: TrashItem[] = useMemo(() => [
        ...entries.map(item => ({
            id: item.id!,
            serialNo: item.serialNo,
            store: "journal" as const,
            type: "Journal" as const,
            name: item.name,
            mobileNumber: item.mobileNumber,
            amount: item.total,
            date: item.date,
            deletedAt: item.deletedAt,
            original: item,
        })),

        ...entriesCs.map(item => ({
            id: item.id!,
            serialNo: item.serialNo,
            store: "customers" as const,
            type: "Customer" as const,
            name: item.name,
            mobileNumber: item.mobileNumber,
            date: item.date,
            deletedAt: item.deletedAt,
            original: item,
        })),

        ...entriesEx.map(item => ({
            id: item.id!,
            serialNo: item.serialNo,
            store: "expenses" as const,
            type: "Expense" as const,
            name: item.name,
            description: item.description,
            amount: item.amount,
            date: item.date,
            deletedAt: item.deletedAt,
            original: item,
        })),

        ...entriesPy.map(item => ({
            id: item.id!,
            serialNo: item.serialNo,
            store: "payments" as const,
            type: "Payment" as const,
            name: item.name,
            description: item.description,
            amount: item.amount,
            date: item.date,
            deletedAt: item.deletedAt,
            original: item,
        })),
    ], [entries, entriesCs, entriesEx, entriesPy]);

    const pagination = usePaginatedList(allTrash);

    const handleClick = (entry: TrashItem) => {
        setEditingEntry(entry);
        setShowModal(true);
    };

    const handleRestore = async (item: TrashItem) => {
        if (!editingEntry?.id) return;

        switch (item.store) {
            case "journal":
                await restoreEntry(item.id);
                break;

            case "customers":
                await restoreEntryCs(item.id);
                break;

            case "expenses":
                await restoreEntryEx(item.id);
                break;

            case "payments":
                await restoreEntryPy(item.id);
                break;
        }

        setType("success");
        setMessage("اندراج بحال کر دیا گیا ہے۔");

        loadTrash();

        setAlert(true)
        setTimeout(() => {
            setAlert(false);
        }, 3000);
    };

    const handlePermanentDelete = async (item: TrashItem) => {
        if (!editingEntry?.id) return;

        switch (item.store) {
            case "journal":
                await permanentlyDeleteEntry(item.id);
                break;

            case "customers":
                await permanentlyDeleteEntryCs(item.id);
                break;

            case "expenses":
                await permanentlyDeleteEntryEx(item.id);
                break;

            case "payments":
                await permanentlyDeleteEntryPy(item.id);
                break;
        }

        setType("success");
        setMessage("اندراج مستقل طور پر حذف کر دیا گیا ہے۔");

        loadTrash();

        setAlert(true)
        setTimeout(() => {
            setAlert(false);
        }, 3000);
    };

    const search = useAtomValue(searchAtom);

    const formatAmount = (value?: number): string => {
        if (value === 0 || value == null) return '---';
        return value.toLocaleString('en-US') + '/-';
    };

    const highlightText = (text = "", query = "") => {
        if (!query.trim()) return text;

        const escapedQuery = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const regex = new RegExp(`(${escapedQuery})`, "gi");

        return text.split(regex).map((part, index) =>
            part.toLowerCase() === query.toLowerCase() ? (
                <mark key={index} className="bg-yellow-300 text-black px-0.5 rounded">
                    {part}
                </mark>
            ) : (
                part
            )
        );
    };

    return (
        <div className="table-container">

            <Modal
                title={handleState === "restore" ? "کیا آپ واقعی اس اندراج کو بحال کرنا چاہتے ہیں؟" : "کیا آپ واقعی اس اندراج کو مستقل طور پر حذف کرنا چاہتے ہیں؟"}
                submitText={handleState === "restore" ? "بحال کریں" : "حذف کریں"}
                handleSubmit={() => handleState === "restore" ? handleRestore(editingEntry!) : handlePermanentDelete(editingEntry!)}
                type="button"
                aria-label="Delete Entry"
                badge={handleState === "restore" ? <RotateCcw /> : <Trash2 />}
                badgeTone={handleState === "restore" ? "blue" : "red"}
                submitClassName={handleState === "restore" ? "export-btn" : "danger-btn"}
                submitIcon={handleState === "restore" ? <RotateCcw size={16} /> : <Trash2 size={16} />}
            />

            <Pagination
                className="pagination-top"
                page={pagination.page}
                totalPages={pagination.totalPages}
                totalItems={pagination.totalItems}
                pageSize={pagination.pageSize}
                onPageChange={pagination.setPage}
            />

            <table className="data-table">
                <thead>
                    <tr>
                        <th colSpan={10} style={{ margin: 0, fontSize: "20px" }}><span className="table-title"><span className="table-title-text">ری سائیکل بن</span></span></th>
                    </tr>
                    <tr>
                        <th>نمبر شمار</th>
                        <th>سیریل نمبر</th>
                        <th>قسم</th>
                        <th>نام</th>
                        <th>موبائل نمبر</th>
                        <th>رقم</th>
                        <th>تاریخ</th>
                        <th colSpan={3}>عمل</th>
                    </tr>
                </thead>
                <tbody>
                    {allTrash.length === 0 ? (
                        <tr>
                            <td colSpan={8} className="empty-state-cell" style={{ padding: '40px', textAlign: 'center' }}>
                                <div className="empty-state"><span className="empty-state-icon"><ClipboardList size={22} /></span><span>ری سائیکل بن خالی ہے۔</span></div>
                            </td>
                        </tr>
                    ) : (
                        pagination.pageItems.map((entry, index) => (
                            <tr key={`${entry.type}-${entry.id}`}>
                                <td className="serial">{String(pagination.startIndex + index + 1).padStart(2, '0')}</td>
                                <td className="serial">{String(entry.serialNo).padStart(2, '0')}</td>
                                <td className="name-cell">
                                    {highlightText(entry.type, search)}
                                </td>
                                <td className="name-cell">
                                    {highlightText(entry.name, search)}
                                </td>
                                <td className="phone">
                                    {highlightText(entry.mobileNumber, search)}
                                </td>
                                <td className={!entry.amount ? 'empty-cell' : ''}>
                                    {formatAmount(entry.amount)}
                                </td>
                                <td className="phone">
                                    {highlightText(entry.date, search)}
                                </td>
                                <td className='action-btns'>
                                    <button
                                        onClick={() => {
                                            setHandleState("restore");
                                            handleClick(entry);
                                        }}
                                        className="action-btn edit"
                                        aria-label="restore"
                                    >
                                        <RotateCcw />
                                        <span className="tooltip">بحال کریں</span>
                                    </button>

                                    <button
                                        onClick={() => {
                                            setHandleState("permanent-delete");
                                            handleClick(entry);
                                        }}
                                        className="action-btn delete"
                                        aria-label="permanent-delete"
                                    >
                                        <Undo2 />
                                        <span className="tooltip">مستقل حذف کریں</span>
                                    </button>
                                </td>
                            </tr>
                        ))
                    )}
                </tbody>
            </table>
            <Pagination
                page={pagination.page}
                totalPages={pagination.totalPages}
                totalItems={pagination.totalItems}
                pageSize={pagination.pageSize}
                onPageChange={pagination.setPage}
            />
        </div>
    )
}
