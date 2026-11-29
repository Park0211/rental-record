import { useEffect, useId, useRef, type ReactNode } from 'react';
import s from '../styles/App.module.css';

export function Modal({
    title,
    children,
    onClose,
}: {
    title: string;
    children: ReactNode;
    onClose?: () => void;
}) {
    const ref = useRef<HTMLDialogElement>(null);
    const titleId = useId();
    useEffect(() => {
        const dialog = ref.current;
        dialog?.showModal();
        return () => {
            if (dialog?.open) dialog.close();
        };
    }, []);
    return (
        <dialog
            ref={ref}
            className={s.modal}
            aria-labelledby={titleId}
            onCancel={(event) => {
                event.preventDefault();
                onClose?.();
            }}
        >
            <div className={s.sectionHeader}>
                <h2 id={titleId}>{title}</h2>
                {onClose && (
                    <button className={s.iconButton} onClick={onClose} aria-label="Close dialog">
                        ×
                    </button>
                )}
            </div>
            {children}
        </dialog>
    );
}