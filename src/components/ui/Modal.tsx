import { useAtom } from 'jotai';
import { showModalAtom } from '@/store/atoms';
import "@/styles/backup.css"
import { useEffect, useState } from 'react';

interface ModalProps {
    title: string;
    submitText: string;
    handleSubmit: () => void | Promise<void>;
    children?: React.ReactNode;
    type?: "button" | "submit" | "reset";
    ariaLabel?: string;
    /* Confirmation-dialog badge (reference design): an icon in a
       soft tinted circle above the title. */
    badge?: React.ReactNode;
    badgeTone?: "red" | "blue";
    submitClassName?: string;
    submitIcon?: React.ReactNode;
}

const Modal = ({ title, submitText, handleSubmit, children, type = "button", ariaLabel, badge, badgeTone = "red", submitClassName = "export-btn", submitIcon }: ModalProps) => {
    const [showModal, setShowModal] = useAtom(showModalAtom);
    const [busy, setBusy] = useState(false);

    const onSubmit = async () => {
        if (busy) return;
        setBusy(true);
        try {
            await handleSubmit();
            setShowModal(false);
        } finally {
            setBusy(false);
        }
    };

    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === "Escape") {
                setShowModal(false);
            }
        };

        document.addEventListener("keydown", handleKeyDown);
        return () => document.removeEventListener("keydown", handleKeyDown);
    }, [setShowModal]);

    return (
        <>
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
                        {badge && (
                            <div className={`confirm-badge${badgeTone === "blue" ? " blue" : ""}`}>{badge}</div>
                        )}
                        <h4>{title}</h4>
                        {children}

                        <div className="modal-actions urdu">
                            <button
                                className="btn cancel-btn"
                                onClick={() => setShowModal(false)}
                                type="button"
                                aria-label="Cancel"
                                disabled={busy}
                            >
                                <span className="urdu-btn-text">منسوخ</span>
                            </button>

                            <button
                                className={`btn ${submitClassName}`}
                                onClick={onSubmit}
                                type={type}
                                aria-label={ariaLabel}
                                autoFocus
                                disabled={busy}
                                data-loading={busy || undefined}
                            >
                                {submitIcon}
                                <span className="urdu-btn-text">{submitText}</span>
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </>
    );
};

export default Modal;