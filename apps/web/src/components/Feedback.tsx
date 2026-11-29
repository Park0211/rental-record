import { errorMessage } from "../api/client";
import s from '../styles/App.module.css';

export function Loading({ label = 'Loading your record...'}: { label?: string }) {
    return (
        <div className={s.loading} role="status">
            <span className={s.spinner} />
            {label}
        </div>
    );
}

export function ErrorPanel({ error, retry }: { error: unknown; retry?: () => void }) {
    return (
        <div className={s.errorPanel} role="alert">
            <h2>This could not be loaded</h2>
            <p>{errorMessage(error)}</p>
            {retry && (
                <button className={s.secondary} onClick={retry}>
                    Try again
                </button>
            )}
        </div>
    );
}

export function EmptyState({ title, children }: { title: string; children: React.ReactNode }) {
    return (
        <div className={s.empty}>
         <div className={s.emptyIcon} aria-hidden="true">
           ⌂
         </div>
         <h2>{title}</h2>
         {children}
      </div>
    );
}