import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthProvider';
import s from '../styles/App.module.css';

export function LandingPage() {
    const { user, config } = useAuth();
    return (
       <>
        <section className={s.hero}>
            <div className={s.heroCopy}>
                <p className={s.eyebrow}>Private condition records for renters</p>
                <h1>
                    Write down what was there
                    <br />
                    before memory gets fuzzy.
                </h1>
                <p className={s.heroDescription}>
                    Make a room-by-room record when you move in. Return to the same checklist when you move
                    out, with the old notes and photos still beside it.
                </p>
                <div className={s.actions}>
                    <Link className={s.primary} to={user ? '/stays' : '/login'}>
                        {user
                          ? 'Open my records'
                          : config?.authMode === 'demo'
                              ? 'Open the demo'
                              : 'Start a record'}{' '}
                        <span aria-hidden="true">→</span>
                    </Link>
                    <a className={s.textLink} href="#how-it-works">
                        How it works
                    </a>
                </div>
                <p className={s.smallNote}>
                    Your photos and notes stay private until you share a report.
                </p>
            </div>
            <div className={s.sampleReport} aria-label="Example condition record">
                <div className={s.sampleHeader}>
                    <span>CONDITION RECORD / 0042</span>
                    <span>Living room</span>
                </div>
                <div className={s.sampleTitle}>
                    <div>
                        <span className={s.meta}>ITEM</span>
                        <h2>Walls</h2>
                    </div>
                    <span className={s.sampleStatus}>Issue noted</span>
                </div>
                <div className={s.samplePair}>
                    <div className={s.sampleVisit}>
                        <span className={s.meta}>MOVE-IN · AUG 14, 2026</span>
                        <p>Small scuff below the window.</p>
                        <span className={s.photoReference}>PHOTO 01 · SAVED</span>
                    </div>
                    <div className={s.sampleVisit}>
                        <span className={s.meta}>MOVE-OUT · MAY 31, 2027</span>
                        <p>Scuff photographed at the same location.</p>
                        <span className={s.photoReference}>PHOTO 02 · SAVED</span>
                    </div>
                </div>
                <div className={s.sampleFooter}>
                    <span>Same checklist item</span>
                    <span>Two dated visits</span>
                </div>
            </div>
        </section>
        <section id="how-it-works" className={s.howSection}>
            <div className={s.howHeading}>
                <p className={s.eyebrow}>What belongs in the record</p>
                <h2>Enough detail to recognize the place later.</h2>
            </div>
            <div className={s.workflow}>
                <ol className={s.recordFields}>
                    <li>
                        <span>01</span>
                        <strong>The room and item</strong>
                        <small>Kitchen · Countertop</small>
                    </li>
                    <li>
                        <span>02</span>
                        <strong>What you observed</strong>
                        <small>Condition and a plain-language note</small>
                    </li>
                    <li>
                        <span>03</span>
                        <strong>Useful evidence</strong>
                        <small>Visit date and up to five photos</small>
                    </li>
                </ol>
                <aside className={s.processNote}>
                    <span className={s.meta}>USE THE RECORD TWICE</span>
                    <h3>Move in first. Move out later.</h3>
                    <p>
                        Completed reports stay fixed. When it is time to leave, the move-in report becomes the
                        reference instead of a fresh blank form.
                    </p>
                    <p>Print a copy or share one report with a link you can revoke.</p>
                </aside>
            </div>
        </section>
       </> 
    );
}