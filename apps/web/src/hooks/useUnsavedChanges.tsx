import {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useId,
    useState,
    type ReactNode,
} from 'react';
import { useBlocker } from 'react-router-dom';
import { Modal } from '../components/Modal';
import s from '../styles/App.module.css';

const DirtyContext = createContext<((id: string, dirty: boolean) => void) | null>(null);

export function UnsavedChangesProvider({ children }: { children: ReactNode }) {
    const [entries, setEntries] = useState<Set<string>>(() => new Set());
    const update = useCallback((id: string, changed: boolean) => {
        setEntries((previous) => {
            if (previous.has(id) === changed) return previous;
            const next = new Set(previous);
            if (changed) next.add(id);
            else next.delete(id);
            return next;
        });
    }, []);
    const dirty = entries.size > 0;
    const blocker = useBlocker(
        ({ currentLocation, nextLocation }) =>
            dirty &&
        currentLocation.pathname + currentLocation.search !==
            nextLocation.pathname + nextLocation.search,
    );
    useEffect(() => {
        if (!dirty) return;
        const warn = (event: BeforeUnloadEvent) => {
            event.preventDefault();
            event.returnValue = '';
        };
        const signOut = (event: Event) => {
            if (!window.confirm('Discard unsaved changes and sign out?')) event.preventDefault();
        };
        window.addEventListener('beforeunload', warn);
        window.addEventListener('rental:beforeSignOut', signOut);
        return () => {
            window.removeEventListener('beforeunload', warn);
            window.removeEventListener('rental:beforeSignOut', signOut);
        };        
    }, [dirty]);
    return (
        <DirtyContext.Provider value={update}>
            {children}
            {blocker.state === 'blocked' && (
                <Modal title="Leave without saving?" onClose={() => blocker.reset()}>
                    <p>Some entries or selected photos have not been saved.</p>
                    <div className={s.actions}>
                        <button className={s.primary} onClick={() => blocker.reset()}>
                            Stay and save
                        </button>
                        <button className={s.secondary} onClick={() => blocker.proceed()}>
                            Discard and leave
                        </button>
                    </div>
                </Modal>
            )}
        </DirtyContext.Provider>
    );
}

export function useUnsavedChanges(dirty: boolean) {
    const id = useId();
    const update = useContext(DirtyContext);
    useEffect(() => {
        update?.(id, dirty);
        return () => update?.(id, false);
    }, [id, dirty, update]);
    return null;
}