import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { InspectionView, todayInZone } from '@rental-record/contracts';
import { api, ApiError, errorMessage } from '../api/client';
import { ErrorPanel, Loading } from '../components/Feedback';
import { PageHeading } from '../components/PageHeading';
import {
    ObservationEditor,
    type RunInspectionChange,
} from '../features/inspections/ObservationEditor';
import { kindLabel } from '../features/reports/format';
import { useUnsavedChanges } from '../hooks/useUnsavedChanges';
import s from '../styles/App.module.css';

export function InspectionPage() {
    const { inspectionId } = useParams();
    const [params, setParams] = useSearchParams();
    const queryClient = useQueryClient();
    const query = useQuery({
        queryKey: ['inspection', inspectionId],
        queryFn: () => api<InspectionView>(`/inspections/${inspectionId}`),
    });
    const version = useRef(0);
    const locked = useRef(false);
    const [busy, setBusy] = useState(false);
    const [dirtyItems, setDirtyItems] = useState<Set<string>>(() => new Set());
    const [date, setDate] = useState('');
    const [savedDate, setSavedDate] = useState('');
    const [error, setError] = useState('');
    const [dateMessage, setDateMessage] = useState('');
    const dateDirty = date !== savedDate;
    useUnsavedChanges(dateDirty);
    useEffect(() => {
        if (!query.data) return;
        version.current = query.data.inspection.editVersion;
        if (!dateDirty) {
            const nextDate = query.data.inspection.inspectionDate ?? '';
            setDate(nextDate);
            setSavedDate(nextDate);
        }
    }, [query.data]);
    const onDirty = useCallback(
        (id: string, changed: boolean) =>
            setDirtyItems((previous) => {
                if (previous.has(id) === changed) return previous;
                const next = new Set(previous);
                if (changed) next.add(id);
                else next.delete(id);
                return next;
            }),
        [],
    );
    const refresh = useCallback(async () => {
        const next = await api<InspectionView>(`/inspections/${inspectionId}`);
        version.current = next.inspection.editVersion;
        queryClient.setQueryData(['inspection', inspectionId], next);
        return next;
    }, [inspectionId, queryClient]);

    const runChange: RunInspectionChange = async (request) => {
        if (locked.current) throw new Error('Wait for the current save or upload to finish.');
        locked.current = true;
        setBusy(true);
        try {
            const result = await request(version.current);
            version.current = result.editVersion;
            await refresh();
            return result;
        } catch (reason) {
            if (!(reason instanceof ApiError && reason.status === 401)) {
                try {
                    await refresh();
                } catch {
                    /* The form remains intact while offline. */
                }
            }
            throw reason;
        } finally {
            locked.current = false;
            setBusy(false);
        }
    };

    if (query.isPending) return <Loading />;
    if (query.error) return <ErrorPanel error={query.error} retry={() => void query.refetch()} />
    const { stay, inspection, rooms, editable } = query.data;
    const room = rooms.find((value) => value.id === params.get('room')) ?? rooms[0];
    const allItems = rooms.flatMap((value) => value.items);
    const recorded = allItems.filter((item) => item.observation.condition !== null).length;
    const unavailable = allItems.filter(
        (item) => item.observation.condition === 'not_checked',
    ).length;
    const dirty = dateDirty || dirtyItems.size > 0;
    const latestDate = inspection.inspectionDate ?? '';
    const dateConflict = dateDirty && latestDate !== savedDate;

    return (
        <>
          <PageHeading
            eyebrow={stay.title}
            title={`${kindLabel(inspection.kind)} ${inspection.reportCount > 0 && inspection.status === 'draft' ? 'revision' : 'record'}`}
            description="Work through each room. Save notes and upload photos before completing the record."
            back={{ to: `/stays/${stay.id}`, label: 'Record overview' }}
        >
            {editable ? (
                dirty || busy ? (
                    <button className={s.primary} disabled>
                        Review and complete
                    </button>
            ) : (
                    <Link className={s.primary} to={`/inspections/${inspection.id}/review`}>
                        Review and complete →
                    </Link>
                )
            ) : (
                inspection.latestReportId && (
                    <Link className={s.primary} to={`/reports/${inspection.latestReportId}`}>
                        View completed report
                    </Link>
                )
            )}
        </PageHeading>
        {!editable && (
            <p className={s.notice}>
                This record is read-only. Start a new revision from the record overview when editing is
                available.
            </p>
        )}
        {dirty && (
            <p className={s.unsavedNotice} role="status">
                Save your entries and upload or remove selected photos before reviewing.
            </p>
        )}
        <div className={s.inspectionHeader}>
            <div className={s.progressBlock}>
                <div className={s.sectionHeader}>
                    <strong>
                        {recorded} of {allItems.length} items recorded
                    </strong>
                    <span>{allItems.length ? Math.round((recorded / allItems.length) * 100) : 0}%</span>
            </div>
            <progress value={recorded} max={allItems.length || 1} aria-label="Items recorded" />
            <p className={s.smallNote}>{unavailable} marked unable to inspect</p>
        </div>
        <form
            className={s.dateForm}
            onSubmit={(event) => {
                event.preventDefault();
                setError('');
                setDateMessage('');
                void runChange((nextVersion) =>
                    api<{ editVersion: number }>(`/inspections/${inspection.id}`, {
                        method: 'PATCH',
                        body: { inspectionDate: date || null, expectedEditVersion: nextVersion },
                    }),
                )
                    .then(() => {
                        setSavedDate(date);
                        setDateMessage('Date saved');
                    })
                    .catch((reason) => setError(errorMessage(reason)));
            }}
        >
            <label className={s.field}>
                Inspection date
                <input
                    type="date"
                    value={date}
                    max={todayInZone(stay.timeZone)}
                    onChange={(event) => setDate(event.target.value)}
                    readOnly={!editable}
                />
            </label>
            {editable && (
                <button className={s.secondary} disabled={!dateDirty || busy || dateConflict}>
                    Save date
                </button>
            )}
            <span className={s.smallNote} role="status">
                {dateMessage}
            </span>
        </form>
      </div>
      {error && (
        <p role="alert" className={s.error}>
            {error}
        </p>
      )}
       {dateConflict && (
        <div className={s.notice}>
            <strong>The saved date changed elsewhere.</strong>
            <p>
                Latest saved date: {latestDate || 'Not set'}. Your entry is still in the date field.
            </p>
            <div className={s.actions}>
                <button
                    className={s.secondary}
                    onClick={() => {
                        setDate(latestDate);
                        setSavedDate(latestDate);
                        setError('');
                    }}
                >
                    Use saved date
                </button>
                <button
                 className={s.secondary}
                 onClick={() => {
                    setSavedDate(latestDate);
                    setError('');
                 }}
                >
                    Keep my date to save
                </button>
            </div>
        </div>
       )}
       <div className={s.inspectionLayout}>
         <aside className={s.roomNav}>
            <h2>Rooms</h2>
            <nav aria-label="Inspection rooms">
                {rooms.map((value) => {
                    const done = value.items.filter((item) => item.observation.condition !== null).length;
                    return (
                        <button
                            key={value.id}
                            className={value.id === room?.id ? s.activeRoom : ''}
                            aria-current={value.id === room?.id ? 'step' : undefined}
                            onClick={() => setParams({ room: value.id })}
                        >
                            <span>{value.name}</span>
                            <small>
                                {done}/{value.items.length}
                            </small>
                        </button>
                    );
                })}
            </nav>
            {inspection.kind === 'move_out' && (
                <Link className={s.textLink} to={`/stays/${stay.id}/compare`}>
                    View move-in comparison →
                </Link>
            )}
         </aside>
         <div className={s.observationList}>
            {room ? (
                <>
                    <div className={s.sectionHeader}>
                        <h2>{room.name}</h2>
                        <span className={s.muted}>{room.items.length}</span>
                    </div>
                    {room.items.length === 0 ? (
                        <p className={s.notice}>
                            Add at least one item in{' '}
                            <Link to={`/stays/${stay.id}/setup`}>record details</Link>.
                        </p>
                    ) : (
                        room.items.map((item) => (
                            <ObservationEditor
                                key={item.id}
                                item={item}
                                timeZone={stay.timeZone}
                                editable={editable}
                                busy={busy}
                                runChange={runChange}
                                refresh={refresh}
                                onDirty={onDirty}
                            />
                        ))
                    )}
                </>
            ) : (
                <p className={s.notice}>
                    Add a room in <Link to={`/stays/${stay.id}/setup`}>record details</Link> to start.
                </p>
            )}
            {room && rooms.indexOf(room) < rooms.length - 1 && (
                <div className={s.nextRoom}>
                    <button
                        className={s.secondary}
                        disabled={busy}
                        onClick={() => setParams({ room: rooms[rooms.indexOf(room) + 1].id })}
                    >
                        Next room: {rooms[rooms.indexOf(room) + 1].name} →
                    </button>
                </div>
            )}
         </div>
       </div>
        </>
    );
}

export function ReviewPage() {
    const { inspectionId } = useParams();
    const queryClient = useQueryClient();
    const navigate = useNavigate();
    const query = useQuery({
        queryKey: ['inspection', inspectionId],
        queryFn: () => api<InspectionView>(`/inspections/${inspectionId}`),
        staleTime: 0,
    });
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const attempt = useRef<{ id: string; version: number } | null>(null);
    if (query.isPending) return <Loading />;
    if (query.error) return <ErrorPanel error={query.error} retry={() => void query.refetch()} />;
    const { stay, inspection, rooms, completionIssues } = query.data;
    const items = rooms.flatMap((room) => room.items);
    const unavailable = items.filter((item) => item.observation.condition === 'not_checked').length;
    const issues = items.filter((item) => item.observation.condition === 'issue').length;
    return (
        <>
          <PageHeading
            eyebrow={stay.title}
            title={`Review ${kindLabel(inspection.kind).toLowerCase()} record`}
            description="Check the saved information before creating a completed report."
            back={{ to: `/inspections/${inspection.id}`, label: 'Back to checklist' }}
        />
        <div className={s.reviewGrid}>
            <section className={s.panel}>
                <h2>Record details</h2>
                <dl className={s.detailList}>
                    <div>
                        <dt>Record</dt>
                        <dd>{stay.title}</dd>
                    </div>
                    <div>
                        <dt>Address</dt>
                        <dd>
                            {[stay.street, stay.unit, `${stay.city}, ${stay.state} ${stay.zipCode}`]
                               .filter(Boolean)
                               .join(', ')}
                        </dd>
                    </div>
                    <div>
                        <dt>Time zone</dt>
                        <dd>{stay.timeZone}</dd>
                    </div>
                    <div>
                        <dt>Inspection date</dt>
                        <dd>{inspection.inspectionDate ?? 'Not set'}</dd>
                    </div>
                    <div>
                        <dt>Rooms and items</dt>
                        <dd>
                            {rooms.length} rooms, {items.length} items
                        </dd>
                    </div>
                    <div>
                        <dt>Issues noted</dt>
                        <dd>{issues}</dd>
                    </div>
                    <div>
                        <dt>Unable to inspect</dt>
                        <dd>{unavailable}</dd>
                    </div>
                </dl>
                {inspection.reportCount === 0 && inspection.kind === 'move_in' && (
                    <p className={s.smallNote}>
                        The address, time zone, rooms, and items will be fixed after the first report.
                    </p>
                )}
            </section>
            <section className={s.panel}>
                <h2>{completionIssues.length ? 'Items to finish' : 'Ready for a report'}</h2>
                {completionIssues.length ? (
                    <>
                        <p>Resolve these items in the checklist.</p>
                        <ul className={s.issueList}>
                            {completionIssues.map((issue, index) => {
                                const room = rooms.find(
                                    (value) =>
                                        value.id === issue.roomId ||
                                        value.items.some((item) => item.id === issue.itemId),
                                );
                                const item = room?.items.find((value) => value.id === issue.itemId);
                                return (
                                    <li key={`${issue.code}-${index}`}>
                                        <Link
                                            to={`/inspections/${inspection.id}${room ? `?room=${room.id}` : ''}${issue.itemId ? `#item-${issue.itemId}`: ''}`}
                                        >
                                            {room ? `${room.name}${item ? ` / ${item.name}` : ''}: ` : ''}
                                            {issue.message}
                                        </Link>
                                    </li>
                                );
                            })}
                        </ul>
                    </>
                ) : (
                    <>
                        <p>All saved items meet the completion requirements.</p>
                        {unavailable > 0 && (
                            <p className={s.notice}>
                                {unavailable} {unavailable === 1 ? 'item was' : 'items were'} marked unable to
                                inspect. The reasons will appear in the report.
                            </p>
                        )}
                        <p>
                            Completed reports keep this version of the notes and photos. Later revisions create
                            another version.
                        </p>
                    </>
                )}
                {error && (
                    <p role="alert" className={s.error}>
                        {error}
                    </p>
                )}
                {inspection.status === 'completed' && inspection.latestReportId ? (
                    <Link className={s.primary} to={`/reports/${inspection.latestReportId}`}>
                        Open completed report
                    </Link>
                ) : (
                    <button
                        className={s.primary}
                        disabled={busy || completionIssues.length > 0 || !query.data.editable}
                        onClick={async () => {
                            setBusy(true);
                            setError('');
                            if (!attempt.current || attempt.current.version !== inspection.editVersion)
                                attempt.current = { id: crypto.randomUUID(), version: inspection.editVersion };
                            try {
                                const result = await api<{ reportId: string; editVersion: number }>(
                                    `/inspections/${inspection.id}/complete`,
                                    {
                                        method: 'POST',
                                        body: {
                                            requestId: attempt.current.id,
                                            expectedEditVersion: attempt.current.version,
                                        },
                                    },
                                );
                                await queryClient.invalidateQueries({ queryKey: ['inspection', inspection.id] });
                                await queryClient.invalidateQueries({ queryKey: ['stay', stay.id] });
                                await queryClient.invalidateQueries({ queryKey: ['reports', stay.id] });
                                navigate(`/reports/${result.reportId}`, { replace: true });
                            } catch (reason) {
                                setError(errorMessage(reason));
                                await query.refetch();
                            } finally {
                                setBusy(false);
                            }
                        }}
                    >
                        {busy ? 'Creating report…' : 'Complete record'}
                    </button>
                )}
            </section>
        </div>
        </>
    );
}