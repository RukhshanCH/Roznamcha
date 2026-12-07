import { useAtom, useAtomValue } from 'jotai';
import { Pencil, Trash2, ClipboardList, LoaderCircle } from 'lucide-react';
import { customerAtom, editingEntryAtomCs, isModalOpenAtomCs, searchAtom, showModalAtom } from '@/store/atoms';
import type { CustomerEntry } from '@/types';
import { forwardRef } from "react";
import { usePaginatedList } from "@/lib/pagination";
import Pagination from "@/components/ui/TablePagination";

interface Props {
    transactions: CustomerEntry[];
    pageName: String;
    /* Item 51: centred loader while the page loads with no rows yet. */
    loading?: boolean;
}

const TransactionTableCs = forwardRef<HTMLTableElement, Props>(
    ({ transactions, pageName, loading }, ref) => {
        const [entries] = useAtom(customerAtom);
        const [, setEditingEntry] = useAtom(editingEntryAtomCs);
        const [, setIsModalOpen] = useAtom(isModalOpenAtomCs);
        const [, setShowModal] = useAtom(showModalAtom);
        const search = useAtomValue(searchAtom);
        const pagination = usePaginatedList(transactions);

        const handleEdit = (entry: CustomerEntry) => {
            setEditingEntry(entry);
            setIsModalOpen(true);
        };

        const onDeleteClick = (entry: CustomerEntry) => {
            setEditingEntry(entry);
            setShowModal(true);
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
                <Pagination
                    className="pagination-top"
                    page={pagination.page}
                    totalPages={pagination.totalPages}
                    totalItems={pagination.totalItems}
                    pageSize={pagination.pageSize}
                    onPageChange={pagination.setPage}
                />
                <table className="data-table" ref={ref}>
                    <thead>
                        <tr>
                            <th colSpan={5} style={{ margin: 0, fontSize: "20px" }}><span className="table-title"><span className="table-title-text">{pageName}</span></span></th>
                        </tr>
                        <tr>
                            <th>نمبر شمار</th>
                            <th>نام</th>
                            <th>موبائل نمبر</th>
                            <th>تاریخ</th>
                            <th>عمل</th>
                        </tr>
                    </thead>
                    <tbody>
                        {pagination.pageItems.map((entry, index) => (
                            <tr key={entry.id}>
                                <td className="serial">{pagination.startIndex + index + 1}</td>
                                <td className="name-cell">
                                    {highlightText(entry.name, search)}
                                </td>
                                <td className="phone">
                                    {highlightText(entry.mobileNumber, search)}
                                </td>
                                <td className="phone">
                                    {entry.date}
                                </td>
                                <td>
                                    {entry.name && (
                                        <div className="action-btns">
                                            <button
                                                className="action-btn edit"
                                                onClick={() => handleEdit(entry)}
                                            >
                                                <Pencil />
                                                <span className="tooltip">ترمیم</span>
                                            </button>
                                            <button
                                                className="action-btn delete"
                                                onClick={() => onDeleteClick(entry)}
                                            >
                                                <Trash2 />
                                                <span className="tooltip">حذف</span>
                                            </button>
                                        </div>
                                    )}
                                </td>
                            </tr>
                        ))}

                        {loading && entries.length === 0 && (
                            <tr>
                                <td colSpan={11} className="empty-state-cell" style={{ padding: '40px', textAlign: 'center' }}>
                                    <div className="table-loader"><LoaderCircle className="table-loader-spinner" size={30} /><span>لوڈ ہو رہا ہے...</span></div>
                                </td>
                            </tr>
                        )}

                        {!loading && entries.length === 0 && (
                            <tr>
                                <td colSpan={11} className="empty-state-cell" style={{ padding: '40px', textAlign: 'center' }}>
                                    <div className="empty-state"><span className="empty-state-icon"><ClipboardList size={22} /></span><span>کوئی اندراج نہیں۔ نیا اندراج شامل کرنے کے لیے "نیا اندراج" بٹن دبائیں۔</span></div>
                                </td>
                            </tr>
                        )}

                        {entries.length > 0 && transactions.length === 0 && (
                            <tr>
                                <td colSpan={11} className="empty-state-cell" style={{ padding: '40px', textAlign: 'center' }}>
                                    <div className="empty-state"><span className="empty-state-icon"><ClipboardList size={22} /></span><span>کوئی اندراج نہی۔</span></div>
                                </td>
                            </tr>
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
        );
    })

export default TransactionTableCs;
