import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { InspectionSummary, StayDetail } from '@rental-record/contracts';
import { api, errorMessage } from '../api/client';
import { ErrorPanel, Loading } from '../components/Feedback';
import { Modal } from '../components/Modal';
import { PageHeading } from '../components/PageHeading';
import { dateTime, inspectionDate, kindLabel } from '../features/reports/format';
import s from '../styles/App.module.css';

export function StayPage() {
    const { stayId } = useParams();
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const query = useQuery({
        queryKey: ['stay', stayId],
        queryFn: () => api<StayDetail>(`/stays/${stayId}`),
    });
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [dialog, setDialog] = useState<'moveout' | 'delete' | null>(null);
    const [confirmation, setConfirmation] = useState('');
    if (query.isPending) return <Loading />;
    if (query.error) return <ErrorPanel error={query.error} retry={() => void query.refetch()} />
    const { stay, inspections, reports } = query.data;
    const moveIn = inspections.find((inspection) => inspection.kind === 'move_in');
    const moveOut = inspections.find((inspection) => inspection.kind === 'move_out')
    const baselineReport = reports.find((report) => report.id === moveIn?.latestReportId);

    async function action(callback: () => Promise<void>) {
        setBusy(true);
        setError('');
        try {
            await callback();
            await queryClient.invalidateQueries({ queryKey: ['stay', stayId] });
            await queryClient.invalidateQueries({ queryKey: ['stays'] });
        } catch (reason) {
            setError(errorMessage(reason));
        } finally {
            setBusy(false);
        }
    }

    return (
        <>
            <PageHeading
              eyebrow={stay.archivedAt ? 'Archived record' : 'Record overview'}
              title={stay.title}
              description={[
                stay.street,
                stay.unit && `Unit ${stay.unit}`,
                `${stay.city}, ${stay.state} ${stay.zipCode}`.trim(),
              ]
                .filter(Boolean)
                .join(' · ')}
              back={{ to: '/stays', label: 'My records' }}
            >
                {!stay.archivedAt && (
                    <Link className={s.secondary} to={`/stays/${stay.id}/setup`}>
                        Record details
                    </Link>
                )}
                <Link className={s.secondary} to={`/stays/${stay.id}/reports`}>
                    All reports
                </Link>
            </PageHeading>
            {error && (
                <p role="alert" className={s.error}>
                    {error}
                </p>
            )}
            {stay.archivedAt && (
                <div className={s.notice}>
                    This record is archived. Reports can still be viewed, printed, and shared.{' '}
                    <button 
                        className={s.textButton}
                        disabled={busy}
                        onClick={() =>
                            void action(async () => {
                                await api(`/stays/${stay.id}/unarchive`, { method: 'POST' });
                            })
                        }
                    >
                        Unarchive record
                    </button>
                </div>
            )}
            <div className={s.inspectionGrid}>
                {[moveIn, moveOut].map((inspection, index) => (
                    <section className={s.panel} key={index}>
                        <div className={s.sectionHeader}>
                            <span className={s.stepNumber}>{index === 0 ? '01' : '02'}</span>
                            <span className={s.badge}>
                                {inspection
                                  ? inspection.status === 'completed'
                                    ? 'Completed'
                                    : inspection.reportCount > 0
                                      ? 'Revising'
                                      : 'In progress'
                                  : 'Not started'}
                            </span>
                        </div>
                        <h2>{index === 0 ? 'Move-in record' : 'Move-out record'}</h2>
                        <p className={s.muted}>
                            {inspection
                              ? inspectionDate(inspection.inspectionDate)
                              : 'Compare your final visit with the completed move-in report.'}
                        </p>
                          {inspection ? (
                            <>
                                <p>
                                    {inspection.reportCount === 0
                                      ? 'Record the condition of each item, then complete a report.'
                                      : `${inspection.reportCount} completed ${inspection.reportCount === 1 ? 'version' : 'versions'} kept with this record.`}
                                </p>
                                <div className={s.actions}>
                                    {inspection.status === 'draft' && !stay.archivedAt && (
                                        <Link className={s.primary} to={`/inspections/${inspection.id}`}>
                                            {inspection.reportCount > 0
                                              ? 'Continue revision'
                                              : `Continue ${index === 0 ? 'move-in' : 'move-out'}`}
                                        </Link>
                                    )}
                                    {inspection.latestReportId && (
                                        <Link
                                            className={inspection.status === 'completed' ? s.primary : s.secondary}
                                            to={`/reports/${inspection.latestReportId}`}
                                        >
                                            View report
                                        </Link>
                                    )}
                                    {inspection.status === 'completed' &&
                                        !stay.archivedAt &&
                                        (index === 1 || !moveOut) && (
                                            <button
                                                className={s.secondary}
                                                disabled={busy}
                                                onClick={() =>
                                                    void action(async () => {
                                                        await api(`/inspections/${inspection.id}/reopen`, {
                                                            method: 'POST',
                                                            body: { expectedEditVersion: inspection.editVersion },
                                                        });
                                                        await queryClient.invalidateQueries({
                                                            queryKey: ['inspection', inspection.id],
                                                        });
                                                        navigate(`/inspections/${inspection.id}`);
                                                    })
                                                }
                                            >
                                                Edit a new version
                                            </button>
                                        )}
                                </div>
                                {index === 0 && moveOut && (
                                    <p className={s.smallNote}>
                                        Move-in is fixed because the move-out record has started.
                                    </p>
                                )}
                            </>
                          ) : (
                            <button
                                className={s.primary}
                                disabled={busy || moveIn?.status !== 'completed' || Boolean(stay.archivedAt)}
                                onClick={() => setDialog('moveout')}
                            >
                                Start move-out
                            </button>
                          )}
                    </section>
                ))}
            </div>
            {moveOut && (
                <section className={s.comparisonCallout}>
                    <div>
                        <p className={s.eyebrow}>Both visits, side by side</p>
                        <h2>Review the same items together</h2>
                        <p>
                            Compare notes, photos, and conditions with the move-in report used as your baseline.
                        </p>
                    </div>
                    <Link className={s.secondary} to={`/stays/${stay.id}/compare`}>
                       Compare records →
                    </Link>
                </section>
            )}
            <section className={s.panel}>
                <div className={s.sectionHeader}>
                    <h2>Recent reports</h2>
                    <Link to={`/stays/${stay.id}/reports`}>View all</Link>
                </div>
                {reports.length === 0 ? (
                    <p className={s.muted}>
                        Completed reports will appear here. Start with the move-in checklist.
                    </p>
                ) : (
                    <div className={s.reportList}>
                        {reports.slice(0, 4).map((report) => (
                            <Link key={report.id} to={`/reports/${report.id}`} className={s.reportRow}>
                                <span>
                                    <strong>{kindLabel(report.kind)} report</strong>
                                    <span className={s.muted}>Version {report.reportVersion}</span>
                                </span>
                                <span>
                                    {dateTime(report.createdAt, stay.timeZone)} <span aria-hidden="true">→</span>
                                </span>
                            </Link>
                        ))}
                    </div>
                )}
            </section>
            <section className={s.recordSettings}>
                <div>
                    <h2>Record settings</h2>
                    <p className={s.muted}>Times use {stay.timeZone.replaceAll('_', ' ')}.</p>
                </div>
                <div className={s.actions}>
                    {!stay.archivedAt && moveOut?.status === 'completed' && (
                        <button
                            className={s.secondary}
                            disabled={busy}
                            onClick={() =>
                                void action(async () => {
                                    await api(`/stays/${stay.id}/archive`, { method: 'POST' });
                                })
                            }
                        >
                            Archive record
                        </button>
                    )}
                    <button
                        className={s.dangerLink}
                        onClick={() => {
                            setDialog('delete');
                            setConfirmation('');
                        }}
                    >
                        Delete record
                    </button>
                </div>
            </section>
            {dialog === 'moveout' && (
                <Modal title="start the move-out record?" onClose={() => setDialog(null)}>
                    <p>
                        This will use move-in report version{' '}
                        {baselineReport?.reportVersion ?? moveIn?.reportCount} from{' '}
                        {inspectionDate(moveIn?.inspectionDate ?? null)}.
                    </p>
                    <p>
                        The move-in record will be fixed. Your move-out checklist will start with empty
                        conditions and notes.
                    </p>
                    {error && (
                        <p role="alert" className={s.error}>
                            {error}
                        </p>
                    )}
                    <div className={s.actions}>
                        <button
                            className={s.primary}
                            disabled={busy}
                            onClick={() =>
                                void action(async () => {
                                    const result = await api<{ inspection: InspectionSummary }>(
                                        `/stays/${stay.id}/move-out`,
                                        { method: 'POST', body: { baselineReportId: moveIn?.latestReportId } },
                                    );
                                    navigate(`/inspections/${result.inspection.id}`);
                                })
                            }
                        >
                            {busy ? 'Starting...' : 'Start move-out'}
                        </button>
                        <button className={s.secondary} onClick={() => setDialog(null)}>
                            Cancel
                        </button>
                    </div>
                </Modal>
            )}
            {dialog === 'delete' && (
                <Modal title="Delete this record?" onClose={() => setDialog(null)}>
                    <p>
                        This removes the drafts, every report version, and their photos. Shared links will stop
                        working.
                    </p>
                    <label className={s.field}>
                        Type {stay.title} to confirm
                        <input 
                            value={confirmation}
                            onChange={(event) => setConfirmation(event.target.value)}
                            autoComplete="off"
                        />
                    </label>
                    {error && (
                        <p role="alert" className={s.error}>
                            {error}
                        </p>
                    )}
                    <div className={s.actions}>
                        <button
                            className={s.danger}
                            disabled={confirmation !== stay.title || busy}
                            onClick={() =>
                                void action(async () => {
                                    await api(`/stays/${stay.id}`, {
                                        method: 'DELETE',
                                        body: { confirmationTitle: confirmation },
                                    });
                                    navigate(`/stays`);
                                })
                            }
                        >
                            {busy ? 'Deleting...' : 'Delete record'}
                        </button>
                        <button className={s.secondary} onClick={() => setDialog(null)}>
                            Cancel
                        </button>
                    </div>
                </Modal>
            )}
        </>
    );
}