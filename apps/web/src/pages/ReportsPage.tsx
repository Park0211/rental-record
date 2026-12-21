import { useCallback, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import type { Comparison, Report, ReportSummary, StayDetail } from '@rental-record/contracts';
import { api, ApiError } from '../api/client';
import { EmptyState, ErrorPanel, Loading } from '../components/Feedback';
import { PageHeading } from '../components/PageHeading';
import { ReportDocument } from '../features/reports/ReportDocument';
import { SharePanel } from '../features/reports/SharePanel';
import { dateTime, kindLabel } from '../features/reports/format';
import s from '../styles/App.module.css';

export function ReportsPage() {
  const { stayId } = useParams();
  const query = useQuery({
    queryKey: ['reports', stayId],
    queryFn: () => api<{ reports: ReportSummary[] }>(`/stays/${stayId}/reports`),
  });
  const details = useQuery({
    queryKey: ['stay', stayId],
    queryFn: () => api<StayDetail>(`/stays/${stayId}`),
  });
  return (
    <>
      <PageHeading
        eyebrow={details.data?.stay.title}
        title="Completed reports"
        description="Each version keeps the information recorded when it was completed."
        back={{ to: `/stays/${stayId}`, label: 'Record overview' }}
      />
      {query.isPending || details.isPending ? (
        <Loading />
      ) : query.error || details.error ? (
        <ErrorPanel
          error={query.error ?? details.error}
          retry={() => {
            void query.refetch();
            void details.refetch();
          }}
        />
      ) : query.data.reports.length === 0 ? (
        <EmptyState title="No completed reports yet">
          <p>Finish the move-in checklist to create the first report.</p>
          <Link className={s.primary} to={`/stays/${stayId}`}>
            Open record
          </Link>
        </EmptyState>
      ) : (
        <section className={s.panel}>
          <div className={s.reportList}>
            {query.data.reports.map((report) => (
              <Link key={report.id} className={s.reportRow} to={`/reports/${report.id}`}>
                <span>
                  <strong>{kindLabel(report.kind)} report</strong>
                  <span className={s.muted}>Version {report.reportVersion}</span>
                </span>
                <span>
                  {dateTime(report.createdAt, details.data!.stay.timeZone)}{' '}
                  <span aria-hidden="true">→</span>
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}
    </>
  );
}

export function ReportPage() {
  const { reportId } = useParams();
  const query = useQuery({
    queryKey: ['report', reportId],
    queryFn: () => api<Report>(`/reports/${reportId}`),
  });
  if (query.isPending) return <Loading label="Loading report…" />;
  if (query.error) return <ErrorPanel error={query.error} retry={() => void query.refetch()} />;
  return <CompletedReport key={query.data.id} report={query.data} />;
}

export function SharedReportPage() {
  const { token } = useParams();
  const query = useQuery({
    queryKey: ['shared', token],
    queryFn: () => api<Report>(`/shared/${encodeURIComponent(token ?? '')}`, { anonymous: true }),
    staleTime: 0,
    retry: false,
    refetchOnWindowFocus: true,
  });
  if (query.isPending) return <Loading label="Loading shared report…" />;
  if (query.error) {
    if (query.error instanceof ApiError && query.error.status === 404)
      return (
        <section className={s.empty}>
          <h1>This link is no longer available</h1>
          <p>It may have expired or the owner may have stopped sharing it.</p>
        </section>
      );
    return <ErrorPanel error={query.error} retry={() => void query.refetch()} />;
  }
  return <CompletedReport key={query.data.id} report={query.data} sharedToken={token} />;
}

function CompletedReport({ report, sharedToken }: { report: Report; sharedToken?: string }) {
  const [photos, setPhotos] = useState<Record<string, 'ready' | 'failed'>>({});
  const onReady = useCallback(
    (id: string) =>
      setPhotos((previous) =>
        previous[id] === 'ready' ? previous : { ...previous, [id]: 'ready' },
      ),
    [],
  );
  const onFailure = useCallback(
    (id: string) =>
      setPhotos((previous) =>
        previous[id] === 'failed' ? previous : { ...previous, [id]: 'failed' },
      ),
    [],
  );
  const snapshot = report.snapshot;
  const photoIds = [
    ...new Set(
      [snapshot.current, ...(snapshot.baseline ? [snapshot.baseline.inspection] : [])].flatMap(
        (inspection) =>
          inspection.rooms.flatMap((room) =>
            room.items.flatMap((item) => item.photos.map((photo) => photo.id)),
          ),
      ),
    ),
  ];
  const ready = photoIds.every((id) => photos[id] === 'ready');
  const failed = photoIds.some((id) => photos[id] === 'failed');
  const { stay } = snapshot;
  return (
    <>
      <PageHeading
        eyebrow={sharedToken ? 'Shared report · Read only' : 'Completed report'}
        title={`${kindLabel(report.kind)} report`}
        description={`${stay.title} · Version ${report.reportVersion}`}
        back={
          sharedToken ? undefined : { to: `/stays/${report.stayId}/reports`, label: 'All reports' }
        }
      >
        <button className={s.primary} disabled={!ready} onClick={() => window.print()}>
          Print / Save as PDF
        </button>
      </PageHeading>
      <div className={`${s.printNotice} no-print`} role="status">
        {failed
          ? 'Some photos could not be loaded. Retry the marked photos before printing.'
          : ready
            ? 'Printing includes every item and photo, regardless of the filters below.'
            : `Loading report photos (${photoIds.filter((id) => photos[id] === 'ready').length}/${photoIds.length})…`}
      </div>
      <section className={s.reportAddress}>
        <h2>{stay.title}</h2>
        <p>
          {[
            stay.street,
            stay.unit && `Unit ${stay.unit}`,
            `${stay.city}, ${stay.state} ${stay.zipCode}`.trim(),
          ]
            .filter(Boolean)
            .join(', ')}
        </p>
        <p className={s.muted}>
          Created {dateTime(report.createdAt, stay.timeZone)}
          <br />
          Report version {report.reportVersion}
          {snapshot.baseline
            ? ` · Move-in baseline version ${snapshot.baseline.reportVersion}`
            : ''}
        </p>
      </section>
      <ReportDocument
        snapshot={snapshot}
        sharedToken={sharedToken}
        onPhotoReady={onReady}
        onPhotoFailure={onFailure}
      />
      {!sharedToken && <SharePanel reportId={report.id} timeZone={stay.timeZone} />}
    </>
  );
}

export function ComparisonPage() {
  const { stayId } = useParams();
  const query = useQuery({
    queryKey: ['comparison', stayId],
    queryFn: () => api<Comparison>(`/stays/${stayId}/comparison`),
    staleTime: 0,
  });
  if (query.isPending) return <Loading label="Loading comparison…" />;
  if (query.error) return <ErrorPanel error={query.error} retry={() => void query.refetch()} />;
  const { stay, baseline, current } = query.data;
  return (
    <>
      <PageHeading
        eyebrow={stay.title}
        title="Compare visits"
        description="The completed move-in baseline beside the currently saved move-out record."
        back={{ to: `/stays/${stay.id}`, label: 'Record overview' }}
      >
        <Link className={s.secondary} to={`/inspections/${current.inspectionId}`}>
          Open move-out checklist
        </Link>
      </PageHeading>
      <p className={`${s.notice} no-print`}>
        This is a preview of the saved working record. Complete the move-out record to keep or share
        a fixed report.
      </p>
      <ReportDocument snapshot={{ schemaVersion: 1, stay, capturedAt: '', baseline, current }} />
    </>
  );
}
