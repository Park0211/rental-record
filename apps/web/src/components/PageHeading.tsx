import { Link } from 'react-router-dom';
import type { ReactNode } from 'react';
import s from '../styles/App.module.css';

export function PageHeading({
    eyebrow,
    title,
    description,
    back,
    children,
}: {
    eyebrow?: string;
    title: string;
    description?: string;
    back?: { to: string; label: string };
    children?: ReactNode;
}) {
    return(
        <header className={s.pageHeading}>
            <div>
                {back && (
                    <Link className={s.backLink} to={back.to}>
                        ← {back.label}
                    </Link>
                )}
                {eyebrow && <p className={s.eyebrow}>{eyebrow}</p>}
                <h1>{title}</h1>
                {description && <p className={s.lead}>{description}</p>}
            </div>
                {children && <div className={s.actions}>{children}</div>}
        </header>
    );
}