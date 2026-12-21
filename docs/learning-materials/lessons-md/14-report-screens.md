# 14. 완료본을 비교·공유·인쇄하기

기준 커밋: `feat(reports): add printable reports and sharing`

점검을 완료하면 보고서 ID가 생기지만 앞 회차의 화면에는 이를 읽을 페이지가 없다. 이 회차에서는 **저장된 완료본을 상세·비교·공유·인쇄 화면에서 읽는 경로**를 만든다. 사용자가 완료 검토에서 완료를 누르면 `/reports/:reportId`로 이동하고, `ReportPage`가 `GET /reports/:reportId`로 저장된 스냅샷을 읽어 `ReportDocument`로 표시한다. 보고서 목록과 상세부터 만들고, 같은 문서 구성 요소로 퇴거 비교와 링크 조회도 표시한다. 이때 원본 점검의 현재 값과 완료 시점에 저장된 스냅샷을 구분한다. 보고서 페이지가 아래의 문서·공유 구성 요소를 import하므로 파일을 모두 만든 뒤 타입을 검사한다.

## 완료본과 현재 비교의 진입 경로를 만든다

프로젝트 루트에서 `apps/web/src/pages/ReportsPage.tsx`를 다음 **전체 파일**로 작성한다.

```tsx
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
```

`ReportsPage`는 `GET /stays/:stayId/reports`로 기록의 보고서 요약 목록을 읽어 각 보고서를 `Version` 번호와 함께 보여 주고, `ReportPage`는 `/reports/:reportId`에서 소유자의 완료본을 읽는다. `SharedReportPage`는 `/shared/:token`에서 `api(..., { anonymous: true })`로 토큰에 해당하는 완료본을 **인증 없이** 읽는다. 주소에서 꺼낸 토큰은 `encodeURIComponent`로 감싸 API 경로에 넣는다. 11회차의 API 클라이언트는 `anonymous`일 때 토큰을 붙이지 않고, 401이 와도 로그인 만료 대화상자를 띄우지 않는다. 링크가 만료·취소됐거나 원본 기록이 삭제됐으면 API가 거부한다. `CompletedReport`는 소유자 상세와 공유 상세가 함께 쓰지만 `sharedToken`이 없을 때만 `SharePanel`을 보여 준다. 공유 링크를 받은 사람은 링크를 다시 발급하거나 취소할 화면을 갖지 않는다.

`ComparisonPage`는 `/stays/:stayId/comparison`에서 저장된 입주 기준선과 현재 퇴거 점검을 읽는다. 응답의 `current`는 퇴거 초안이 수정되면 달라지므로, 화면의 안내문도 이 비교를 미리보기라고 밝힌다. 완료 보고서의 JSON 스냅샷은 고정돼 있지만, 이 비교 화면의 퇴거 쪽 값은 고정돼 있지 않다.

비교 화면에는 저장된 보고서가 없으므로 `snapshot={{ schemaVersion: 1, stay, capturedAt: '', baseline, current }}`처럼 API 응답으로 스냅샷 모양의 객체를 만들어 `ReportDocument`에 넘긴다. 바깥 중괄호는 JSX 안에 JavaScript 식을 넣는 표시이고, 안쪽 중괄호가 객체이다.

## 스냅샷의 조건·메모·사진을 표시한다

`apps/web/src/features/reports/ReportDocument.tsx`를 다음 **전체 파일**로 작성한다.

```tsx
import { useSearchParams } from 'react-router-dom';
import {
  conditionComparison,
  type Condition,
  type ReportSnapshot,
  type SnapshotItem,
} from '@rental-record/contracts';
import { PhotoImage } from '../../components/PhotoImage';
import { conditionLabel, dateTime, inspectionDate, summarize } from './format';
import s from '../../styles/App.module.css';

export function ReportDocument({
  snapshot,
  sharedToken,
  onPhotoReady,
  onPhotoFailure,
}: {
  snapshot: ReportSnapshot;
  sharedToken?: string;
  onPhotoReady?: (id: string) => void;
  onPhotoFailure?: (id: string) => void;
}) {
  const [params, setParams] = useSearchParams();
  const filter = params.get('filter') ?? 'all';
  const roomFilter = params.get('room') ?? 'all';
  const baseline = snapshot.baseline?.inspection;
  const beforeItems = new Map(
    baseline?.rooms.flatMap((room) => room.items).map((item) => [item.id, item]),
  );
  const setFilter = (name: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value === 'all') next.delete(name);
    else next.set(name, value);
    setParams(next);
  };
  function matches(current: SnapshotItem, before?: SnapshotItem) {
    if (filter === 'issues') return current.condition === 'issue' || before?.condition === 'issue';
    if (filter === 'changed') return Boolean(before) && current.condition !== before?.condition;
    if (filter === 'unavailable')
      return current.condition === 'not_checked' || before?.condition === 'not_checked';
    if (filter === 'not-applicable')
      return current.condition === 'not_applicable' || before?.condition === 'not_applicable';
    if (filter === 'unrecorded') return current.condition === null || before?.condition === null;
    return true;
  }
  const visibleCount = snapshot.current.rooms
    .filter((room) => roomFilter === 'all' || room.id === roomFilter)
    .flatMap((room) => room.items)
    .filter((item) => matches(item, beforeItems.get(item.id))).length;
  return (
    <div className={s.reportDocument}>
      <div className={s.reportSummary}>
        {baseline && (
          <Summary
            title={`Move-in · Version ${snapshot.baseline?.reportVersion}`}
            inspection={baseline}
          />
        )}
        <Summary title={baseline ? 'Move-out' : 'Move-in'} inspection={snapshot.current} />
      </div>
      <div className={`${s.reportFilters} no-print`}>
        <label className={s.field}>
          Room
          <select value={roomFilter} onChange={(event) => setFilter('room', event.target.value)}>
            <option value="all">All rooms</option>
            {snapshot.current.rooms.map((room) => (
              <option key={room.id} value={room.id}>
                {room.name}
              </option>
            ))}
          </select>
        </label>
        <label className={s.field}>
          Show
          <select value={filter} onChange={(event) => setFilter('filter', event.target.value)}>
            <option value="all">All items</option>
            <option value="issues">Issues noted</option>
            {baseline && <option value="changed">Status changed</option>}
            <option value="unavailable">Unable to inspect</option>
            <option value="not-applicable">Not applicable</option>
            <option value="unrecorded">Not recorded</option>
          </select>
        </label>
        <span className={s.muted}>
          {visibleCount} matching {visibleCount === 1 ? 'item' : 'items'}
        </span>
        {(roomFilter !== 'all' || filter !== 'all') && (
          <button className={s.textButton} onClick={() => setParams({})}>
            Clear filters
          </button>
        )}
      </div>
      {visibleCount === 0 && (
        <p className={`${s.notice} no-print`}>No items match these filters.</p>
      )}
      {snapshot.current.rooms.map((room) => {
        const roomVisible =
          (roomFilter === 'all' || roomFilter === room.id) &&
          room.items.some((item) => matches(item, beforeItems.get(item.id)));
        return (
          <section
            key={room.id}
            className={`${s.reportRoom} ${!roomVisible ? s.filteredOut : ''}`}
            data-print-room
          >
            <h2>{room.name}</h2>
            {room.items.map((item) => {
              const before = beforeItems.get(item.id);
              return (
                <article
                  key={item.id}
                  className={`${s.reportItem} ${!matches(item, before) ? s.filteredOut : ''}`}
                  data-print-item
                >
                  <div className={s.reportItemHeading}>
                    <h3>{item.name}</h3>
                    {before && (
                      <span className={s.comparisonLabel}>
                        {comparisonText(before.condition, item.condition)}
                      </span>
                    )}
                  </div>
                  <div className={baseline ? s.comparisonColumns : s.singleColumn}>
                    {before && (
                      <ObservationColumn
                        item={before}
                        label="Move-in"
                        date={baseline?.inspectionDate ?? null}
                        timeZone={snapshot.stay.timeZone}
                        roomName={room.name}
                        sharedToken={sharedToken}
                        onPhotoReady={onPhotoReady}
                        onPhotoFailure={onPhotoFailure}
                      />
                    )}
                    <ObservationColumn
                      item={item}
                      label={baseline ? 'Move-out' : 'Move-in'}
                      date={snapshot.current.inspectionDate}
                      timeZone={snapshot.stay.timeZone}
                      roomName={room.name}
                      sharedToken={sharedToken}
                      onPhotoReady={onPhotoReady}
                      onPhotoFailure={onPhotoFailure}
                    />
                  </div>
                </article>
              );
            })}
          </section>
        );
      })}
      <p className={s.reportDisclaimer}>
        This report contains the user's observations. Photo times show when a file was uploaded. The
        record does not establish when a condition began or who caused it.
      </p>
    </div>
  );
}

function Summary({ title, inspection }: { title: string; inspection: ReportSnapshot['current'] }) {
  const counts = summarize(inspection);
  return (
    <section className={s.summaryCard}>
      <h2>{title}</h2>
      <p className={s.muted}>{inspectionDate(inspection.inspectionDate)}</p>
      <dl>
        <div>
          <dt>Items</dt>
          <dd>{counts.total}</dd>
        </div>
        <div>
          <dt>Issues noted</dt>
          <dd>{counts.issues}</dd>
        </div>
        <div>
          <dt>Unable to inspect</dt>
          <dd>{counts.unavailable}</dd>
        </div>
        <div>
          <dt>Not applicable</dt>
          <dd>{counts.notApplicable}</dd>
        </div>
      </dl>
    </section>
  );
}

function ObservationColumn({
  item,
  label,
  date,
  timeZone,
  roomName,
  sharedToken,
  onPhotoReady,
  onPhotoFailure,
}: {
  item: SnapshotItem;
  label: string;
  date: string | null;
  timeZone: string;
  roomName: string;
  sharedToken?: string;
  onPhotoReady?: (id: string) => void;
  onPhotoFailure?: (id: string) => void;
}) {
  return (
    <section className={s.observationColumn}>
      <p className={s.columnLabel}>
        {label} <span>{inspectionDate(date)}</span>
      </p>
      <span className={`${s.statusPill} ${s[item.condition ?? 'unrecorded']}`}>
        {conditionLabel(item.condition)}
      </span>
      <p className={item.notes ? s.observationNotes : s.muted}>
        {item.notes || 'No notes recorded.'}
      </p>
      <div className={s.reportPhotos}>
        {item.photos.map((photo) => (
          <figure key={photo.id}>
            <PhotoImage
              photoId={photo.id}
              alt={`${roomName}, ${item.name}, ${label.toLowerCase()}`}
              sharedToken={sharedToken}
              onReady={onPhotoReady}
              onFailure={onPhotoFailure}
            />
            <figcaption>Uploaded {dateTime(photo.uploadedAt, timeZone)}</figcaption>
          </figure>
        ))}
      </div>
    </section>
  );
}

function comparisonText(before: Condition, after: Condition) {
  const result = conditionComparison(before, after);
  if (result === 'unrecorded') return 'A visit is not yet recorded';
  if (result === 'unavailable') return 'An inspection was unavailable';
  if (result === 'changed') return 'Different condition selections';
  if (result === 'review_notes') return 'Issues noted at both visits; review notes and photos';
  return before === 'not_applicable'
    ? 'Not applicable at both visits'
    : 'No issues recorded at either visit';
}
```

11회차에서 본 것처럼 prop은 부모 구성 요소가 자식에게 넘기는 입력 값이다. 보고서 상세는 `ReportDocument`에 `snapshot={snapshot}`과 `sharedToken={sharedToken}`을 넘긴다. `ReportDocument`의 `snapshot: ReportSnapshot` prop은 완료 시점에 저장한 기록·점검 데이터를 받는다. `baseline`이 있으면 항목 ID로 입주·퇴거 항목을 맞춰 두 열로 보여 준다. `new Map(...)`은 `[항목 ID, 항목]` 쌍의 배열로 ID를 키로 하는 모음을 만들고, `beforeItems.get(item.id)`는 같은 ID의 입주 항목을 바로 찾는다. 없는 키를 찾으면 `undefined`를 돌려준다. 기준선의 항목 ID는 06회차의 `startMoveOut`이 기존 체크리스트 항목을 그대로 써서 퇴거 관찰을 만들었기 때문에 맞출 수 있다. `conditionComparison`이 `changed`, `unavailable`, `review_notes` 등을 구분한다. 둘 다 `issue`라고 해서 같은 손상이나 수리를 단정하지 않고, 사용자가 메모·사진을 다시 읽게 한다. 각 항목은 조건, 메모, 사진을 `ObservationColumn`에 표시한다. `PhotoImage`에 `sharedToken`을 넘기면 공유 사진 경로를, 없으면 소유자 사진 경로를 사용한다.

필터는 URL 검색 매개변수 `room`과 `filter`로 방과 문제 종류를 고른다. `setFilter`는 `new URLSearchParams(params)`로 현재 검색 매개변수를 복사한 뒤, `all`을 고르면 `delete`로 그 매개변수를 지우고 아니면 `set`으로 값을 바꿔 `setParams`에 넘긴다. **Status changed** 선택지는 기준선이 있을 때만 나타나고, 입주·퇴거 조건이 다른 항목을 남긴다. **Issues noted**, **Unable to inspect** 같은 나머지 필터는 `matches` 함수에서 입주·퇴거 중 한쪽만 해당해도 항목을 보여 준다. JSX의 `{baseline && ...}`는 기준선이 있을 때만 입주 요약을 그리고, 항목마다 `{before && ...}`가 입주 쪽 열을 그린다. 11회차에서 본 것처럼 `&&` 앞의 값이 없으면 React는 아무것도 그리지 않는다. `{item.notes || 'No notes recorded.'}`는 메모가 빈 문자열이면 안내 문구를 보여 준다. 화면 필터는 읽기 편하게 일부를 가릴 뿐 저장된 스냅샷을 바꾸지 않는다. 걸러진 방·항목도 DOM에서 빼지 않고 `filteredOut` 클래스로 화면에서만 숨기며, `data-print-room`·`data-print-item` 속성을 그대로 둔다. 그래서 인쇄할 때 인쇄 CSS가 이 속성으로 가려진 방·항목도 모두 다시 표시할 수 있다.

## 소유자만 링크를 발급·취소한다

`apps/web/src/features/reports/SharePanel.tsx`를 다음 **전체 파일**로 작성한다.

```tsx
import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { ShareLink } from '@rental-record/contracts';
import { api, errorMessage } from '../../api/client';
import { Modal } from '../../components/Modal';
import { dateTime } from './format';
import s from '../../styles/App.module.css';

export function SharePanel({ reportId, timeZone }: { reportId: string; timeZone: string }) {
  const query = useQuery({
    queryKey: ['shares', reportId],
    queryFn: () => api<{ shareLinks: ShareLink[] }>(`/reports/${reportId}/share-links`),
  });
  const [open, setOpen] = useState(false);
  const [days, setDays] = useState(7);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [newLink, setNewLink] = useState('');
  const [copied, setCopied] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const active = query.data?.shareLinks.find(
    (link) => !link.revokedAt && new Date(link.expiresAt).getTime() > Date.now(),
  );
  return (
    <section className={`${s.sharePanel} no-print`}>
      <div className={s.sectionHeader}>
        <div>
          <h2>Share this version</h2>
          <p className={s.muted}>
            {active
              ? `Link expires ${dateTime(active.expiresAt, timeZone)}.`
              : 'A link gives read-only access to this report and its photos.'}
          </p>
        </div>
        <div className={s.actions}>
          <button
            className={s.secondary}
            disabled={busy || query.isPending || Boolean(query.error)}
            onClick={() => {
              setOpen(true);
              setConfirmed(false);
              setError('');
            }}
          >
            {active ? 'Replace share link' : 'Create share link'}
          </button>
          {active && (
            <button
              className={s.dangerLink}
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setError('');
                try {
                  await api(`/share-links/${active.id}`, { method: 'DELETE' });
                  setNewLink('');
                  await query.refetch();
                } catch (reason) {
                  setError(errorMessage(reason));
                } finally {
                  setBusy(false);
                }
              }}
            >
              Stop sharing
            </button>
          )}
        </div>
      </div>
      {query.error && (
        <p role="alert" className={s.error}>
          {errorMessage(query.error)}{' '}
          <button className={s.textButton} onClick={() => void query.refetch()}>
            Retry
          </button>
        </p>
      )}
      {error && (
        <p className={s.error} role="alert">
          {error}
        </p>
      )}
      {newLink && (
        <div className={s.copyLink}>
          <label className={s.field}>
            New share link
            <input
              ref={input}
              value={newLink}
              readOnly
              onFocus={(event) => event.target.select()}
            />
          </label>
          <button
            className={s.secondary}
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(newLink);
                setCopied(true);
              } catch {
                input.current?.focus();
                input.current?.select();
                setCopied(false);
              }
            }}
          >
            {copied ? 'Copied' : 'Copy link'}
          </button>
          <p className={s.smallNote}>
            Copy this link now. To retrieve a link later, create a replacement.
          </p>
        </div>
      )}
      {active && (
        <p className={s.smallNote}>
          Stopping sharing blocks new requests. Copies already downloaded by someone else remain
          with them.
        </p>
      )}
      {open && (
        <Modal title="Create a share link" onClose={() => setOpen(false)}>
          <p>Anyone with this link can read this version and view its photos.</p>
          <form
            onSubmit={async (event) => {
              event.preventDefault();
              setBusy(true);
              setError('');
              try {
                const result = await api<{ shareLink: ShareLink; token: string; url: string }>(
                  `/reports/${reportId}/share-links`,
                  { method: 'POST', body: { expiresInDays: days } },
                );
                setNewLink(result.url);
                setCopied(false);
                await query.refetch();
                setOpen(false);
              } catch (reason) {
                setError(errorMessage(reason));
              } finally {
                setBusy(false);
              }
            }}
          >
            <label className={s.field}>
              Link expires after
              <select value={days} onChange={(event) => setDays(Number(event.target.value))}>
                <option value={1}>1 day</option>
                <option value={7}>7 days</option>
                <option value={30}>30 days</option>
              </select>
            </label>
            <label className={s.confirmCheck}>
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(event) => setConfirmed(event.target.checked)}
                required
              />
              <span>I have checked the address, notes, and photos included in this report.</span>
            </label>
            {active && <p>The current link will stop working when the new one is created.</p>}
            {error && (
              <p role="alert" className={s.error}>
                {error}
              </p>
            )}
            <div className={s.actions}>
              <button className={s.primary} disabled={!confirmed || busy}>
                {busy ? 'Creating…' : 'Create link'}
              </button>
              <button type="button" className={s.secondary} onClick={() => setOpen(false)}>
                Cancel
              </button>
            </div>
          </form>
        </Modal>
      )}
    </section>
  );
}
```

`SharePanel`은 소유자의 보고서 상세에서만 나타난다. `GET /reports/:reportId/share-links`로 이 보고서의 링크 목록을 읽고, 그중 취소되지 않았고 만료 전인 링크를 `active`로 고른다. 활성 링크가 없으면 **Create share link**, 있으면 **Replace share link**와 **Stop sharing**을 보여 준다. 새 링크를 만드는 대화상자에서는 1·7·30일 중 하나를 고르고, 보고서의 주소·메모·사진을 확인했다는 체크박스를 선택해야 **Create link**가 활성화된다. 요청은 고른 기간을 `expiresInDays`로 보내고, 응답의 URL을 **Copy link**로 복사할 수 있게 표시한다. `navigator.clipboard.writeText`가 실패하면 링크 입력 칸을 선택해 사용자가 직접 복사할 수 있게 한다. 원문 토큰은 새 링크를 만든 응답에서만 받는다. 목록 행에는 토큰이 없으므로 새로고침한 뒤에는 이전 링크 URL을 다시 만들 수 없다. 화면의 **Copy this link now. To retrieve a link later, create a replacement.** 안내가 이 제약을 알린다. 링크를 교체하면 이전 링크가 취소되고, **Stop sharing**은 `DELETE /share-links/:shareId`로 그 링크를 즉시 사용 중지한다. 실제 권한 검사는 08~09회차의 공유 서비스·라우트가 한다.

## 인쇄 규칙과 라우트를 적용한다

11회차부터 화면 확인에 사용한 빈 `apps/web/src/styles/print.css`를 다음 **전체 파일**로 채운다. 처음부터 새로 따라 하는 학생은 같은 경로에 새 파일을 만든다. 이 파일은 이번 커밋에 포함한다.

```css
@page {
  size: letter portrait;
  margin: 0.6in;
}

@media print {
  :root,
  body {
    background: white !important;
    color: #111 !important;
    font-size: 10pt;
  }
  body > #root > header,
  body > #root > footer,
  .skip-link,
  .no-print,
  nav,
  dialog {
    display: none !important;
  }
  #main {
    max-width: none;
    margin: 0;
    padding: 0;
    min-height: 0;
  }
  #main > header {
    display: block;
    margin-bottom: 18pt;
  }
  #main > header a,
  #main > header button {
    display: none !important;
  }
  #main h1 {
    font-size: 24pt;
  }
  #main h2 {
    font-size: 15pt;
    break-after: avoid;
  }
  #main h3 {
    font-size: 12pt;
    break-after: avoid;
  }
  [data-print-room],
  [data-print-item] {
    display: block !important;
  }
  [data-print-item] {
    border: 1px solid #ccd4ce;
    break-inside: avoid;
    margin-bottom: 12pt;
  }
  [data-print-room] {
    margin-top: 20pt;
  }
  figure {
    break-inside: avoid;
  }
  img {
    max-height: 2.3in !important;
    object-fit: contain !important;
    print-color-adjust: exact;
  }
  button:has(img) {
    height: auto !important;
    border: none !important;
    background: transparent !important;
  }
  a {
    color: inherit !important;
    text-decoration: none !important;
  }
  p,
  li {
    orphans: 3;
    widows: 3;
  }
}
```

`@media print`는 화면 내 탐색·공유 버튼·필터처럼 종이에 필요 없는 요소를 숨긴다. `data-`로 시작하는 속성은 HTML 요소에 원하는 표시를 붙이는 사용자 정의 속성이며, CSS에서는 `[data-print-room]`처럼 대괄호 선택자로 고른다. `ReportDocument`는 모든 방 `<section>`과 항목 `<article>`에 `data-print-room`, `data-print-item`을 붙인다. `print.css`의 `[data-print-room]`, `[data-print-item]` 규칙은 화면 필터로 가렸던(`filteredOut`) 방·항목도 인쇄에서 다시 표시한다. 사진과 항목이 페이지 중간에서 끊어지지 않도록 `break-inside`를 사용한다. `@page`는 용지를 레터(Letter, 미국 표준 용지) 세로, 여백 0.6인치로 정하고, `.no-print` 클래스가 붙은 필터·공유 영역은 인쇄에서 빠진다. `ReportsPage.tsx`는 `PhotoImage`가 알려 주는 사진별 `ready`·`failed` 상태를 모아, 아직 읽지 못했거나 실패한 사진이 있으면 **Print / Save as PDF** 버튼을 비활성화한다. 버튼은 `window.print()`로 브라우저 인쇄 창을 연다. 그래서 **인쇄 미리보기에서 모든 항목과 사진이 보이는지** 확인한다. `global.css`의 `@import './print.css'`는 11회차 원문에 이미 있으므로 이 커밋에서 다시 수정하지 않는다.

기존 `apps/web/src/router.tsx`와 `apps/web/src/styles/App.module.css`에는 각각 다음 **부모 대비 변경**을 적용한다. 두 diff의 `@@` 위치에서 `-` 줄을 제거하고 `+` 줄을 추가한다.

`router.tsx`:

```diff
diff --git a/apps/web/src/router.tsx b/apps/web/src/router.tsx
index 73ef926..8a06ba9 100644
--- a/apps/web/src/router.tsx
+++ b/apps/web/src/router.tsx
@@ -21,0 +22 @@ import { InspectionPage, ReviewPage } from './pages/InspectionPage';
+import { ComparisonPage, ReportPage, ReportsPage, SharedReportPage } from './pages/ReportsPage';
@@ -36,4 +37 @@ function AppLayout() {
-            <svg viewBox="0 0 24 24" fill="none">
-              <path d="M4 10 12 4l8 6v10H4V10Z" stroke="currentColor" strokeWidth="1.6" />
-              <path d="m8 13 3 3 5-5" stroke="currentColor" strokeWidth="1.6" />
-            </svg>
+            RR
@@ -79 +77 @@ function AppLayout() {
-        <span>Photos, notes, and the details you want to keep.</span>
+        <span>Private by default. Shared only when you choose.</span>
@@ -118,0 +117 @@ export const router = createBrowserRouter([
+      { path: '/shared/:token', element: <SharedReportPage /> },
@@ -125,0 +125,2 @@ export const router = createBrowserRouter([
+          { path: '/stays/:stayId/compare', element: <ComparisonPage /> },
+          { path: '/stays/:stayId/reports', element: <ReportsPage /> },
@@ -127,0 +129 @@ export const router = createBrowserRouter([
+          { path: '/reports/:reportId', element: <ReportPage /> },
```

`App.module.css`:

```diff
diff --git a/apps/web/src/styles/App.module.css b/apps/web/src/styles/App.module.css
index 16cae60..1fec05e 100644
--- a/apps/web/src/styles/App.module.css
+++ b/apps/web/src/styles/App.module.css
@@ -1058 +1058,234 @@
-
+.reportAddress {
+  border-bottom: 1px solid #cfdcd1;
+  margin-bottom: 25px;
+  padding-bottom: 21px;
+}
+.reportAddress h2 {
+  font-size: 1.4rem;
+  margin-bottom: 7px;
+}
+.reportAddress p {
+  margin-bottom: 9px;
+  font-size: 0.9rem;
+}
+.reportAddress .muted {
+  font-size: 0.77rem;
+}
+.reportSummary {
+  display: grid;
+  grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
+  gap: 28px;
+  margin-bottom: 32px;
+}
+.summaryCard {
+  display: grid;
+  grid-template-columns: 160px minmax(0, 1fr);
+  align-items: center;
+  background: transparent;
+  border-top: 2px solid var(--ink);
+  border-bottom: 1px solid #918a7d;
+  border-radius: 0;
+  padding: 17px 0;
+}
+.summaryCard h2 {
+  font-size: 1rem;
+  margin-bottom: 4px;
+}
+.summaryCard > p {
+  font-size: 0.78rem;
+  margin-bottom: 0;
+}
+.summaryCard dl {
+  display: grid;
+  grid-template-columns: repeat(4, 1fr);
+  gap: 0;
+  grid-column: 2;
+  grid-row: 1 / span 2;
+  margin: 0;
+}
+.summaryCard dl div {
+  display: flex;
+  flex-direction: column;
+  gap: 5px;
+  min-height: 48px;
+  padding-left: 16px;
+  border-left: 1px solid var(--line);
+}
+.summaryCard dt {
+  font-size: 0.67rem;
+  color: var(--muted);
+  order: 2;
+}
+.summaryCard dd {
+  font-size: 1.05rem;
+  font-weight: 750;
+  color: #456b57;
+  margin: 0;
+}
+.reportFilters {
+  display: flex;
+  align-items: flex-end;
+  flex-wrap: wrap;
+  gap: 16px;
+  padding-bottom: 26px;
+  margin-bottom: 12px;
+  border-bottom: 1px solid var(--line);
+}
+.reportFilters .field {
+  width: 205px;
+  margin: 0;
+}
+.reportFilters > span {
+  font-size: 0.8rem;
+  padding-bottom: 10px;
+}
+.reportFilters > button {
+  margin-bottom: 5px;
+}
+.reportRoom {
+  margin: 30px 0 37px;
+}
+.reportRoom > h2 {
+  font-size: 1.35rem;
+  padding-bottom: 12px;
+}
+.reportItem {
+  background: #fffdf8;
+  border: 1px solid var(--line);
+  border-top: 2px solid #64675f;
+  border-radius: 0;
+  margin-bottom: 16px;
+  overflow: hidden;
+}
+.reportItemHeading {
+  display: flex;
+  align-items: center;
+  justify-content: space-between;
+  gap: 20px;
+  background: #ebe7de;
+  border-bottom: 1px solid var(--line);
+  padding: 14px 22px;
+}
+.reportItemHeading h3 {
+  font-size: 1rem;
+  margin: 0;
+}
+.comparisonLabel {
+  font-size: 0.71rem;
+  color: #6d7c71;
+  text-align: right;
+}
+.comparisonColumns {
+  display: grid;
+  grid-template-columns: 1fr 1fr;
+}
+.singleColumn {
+  max-width: 850px;
+}
+.observationColumn {
+  padding: 20px 22px;
+  min-width: 0;
+}
+.comparisonColumns .observationColumn + .observationColumn {
+  border-left: 1px solid var(--line);
+}
+.columnLabel {
+  font-size: 0.75rem;
+  color: #3d6457;
+  font-weight: 650;
+  margin-bottom: 13px;
+}
+.columnLabel span {
+  margin-left: 10px;
+  color: var(--muted);
+  font-weight: 400;
+  font-size: 0.69rem;
+}
+.observationNotes {
+  font-size: 0.85rem;
+  white-space: pre-wrap;
+  overflow-wrap: anywhere;
+  margin: 16px 0;
+}
+.observationColumn > .muted {
+  font-size: 0.8rem;
+  margin: 16px 0;
+}
+.reportPhotos {
+  display: grid;
+  grid-template-columns: repeat(2, minmax(0, 1fr));
+  gap: 12px;
+}
+.reportPhotos figure {
+  margin: 0;
+}
+.reportPhotos .photoButton {
+  height: 155px;
+  border-radius: 5px;
+}
+.reportPhotos .photoButton img {
+  object-fit: contain;
+}
+.reportPhotos figcaption {
+  font-size: 0.61rem;
+  color: #7d8982;
+  line-height: 1.4;
+  margin-top: 6px;
+}
+.reportDisclaimer {
+  font-size: 0.75rem;
+  color: #718176;
+  border-top: 1px solid var(--line);
+  padding-top: 21px;
+  margin-top: 30px;
+}
+.filteredOut {
+  display: none;
+}
+.reportDocument {
+  min-width: 0;
+}
+.sharePanel {
+  border: 0;
+  border-left: 4px solid var(--accent);
+  border-radius: 0;
+  background: #e8e2d6;
+  padding: 24px 26px;
+  margin-top: 37px;
+}
+.sharePanel .sectionHeader {
+  margin-bottom: 0;
+}
+.sharePanel h2 {
+  margin-bottom: 7px;
+  font-size: 1.15rem;
+}
+.sharePanel .muted {
+  font-size: 0.83rem;
+}
+.copyLink {
+  display: flex;
+  flex-wrap: wrap;
+  align-items: flex-end;
+  gap: 12px;
+  margin-top: 25px;
+}
+.copyLink .field {
+  flex: 1;
+  min-width: 180px;
+  margin-bottom: 0;
+}
+.copyLink .smallNote {
+  width: 100%;
+  margin: 0;
+}
+.confirmCheck {
+  display: flex;
+  gap: 11px;
+  align-items: flex-start;
+  font-size: 0.85rem;
+  margin: 22px 0;
+}
+.confirmCheck input {
+  margin-top: 4px;
+}
```

라우터의 `/shared/:token`은 `Protected` 밖에 두고, 보고서 목록·상세·비교는 보호된 경로에 둔다. 같은 문서 구성 요소를 쓰더라도 화면 진입은 라우터가, 실제 접근 권한은 API가 정한다.

## 화면을 확인하고 커밋·푸시한다

Node.js 24와 로컬 데모 모드를 전제로 프로젝트 루트에서 실행한다.

```sh
npx tsc --noEmit -p apps/web/tsconfig.json
npm run dev
```

예상 결과는 타입 검사 종료 코드 0이다. Jordan의 샘플 `Demo Apartment`에는 입주·퇴거 보고서가 모두 있으므로 이 기록으로 확인을 시작할 수 있다. 데스크톱에서 보고서 목록의 버전을 골라 상세로 들어가는지, 퇴거 보고서에 입주 기준선·조건·메모·사진이 함께 보이는지 확인한다. 새 링크를 만들어 별도 비로그인 창에서 열고 그 보고서의 사진만 보이는지 확인한다. 링크를 취소한 뒤 다시 열면 사용할 수 없어야 한다. 폭 390px에서는 비교 열과 사진의 가로 넘침을, 키보드로는 필터·링크·인쇄 버튼의 초점 순서를 확인한다. 인쇄 미리보기에서 화면 필터와 공유 조작은 숨고 모든 항목이 표시되는지 확인한다. 공유 링크를 인쇄할 때는 브라우저의 URL 머리글·바닥글을 끄고, 확인용 캡처에 토큰이 드러나지 않게 한다. 이 항목들은 학생이 확인할 예상 결과이며, 작성자는 브라우저에서 실행하지 않았다. 자동 E2E 테스트는 다음 회차에 작성한다.

| 기준 커밋                                          | 추가                                                                                                                                                                      | 수정                                                            | 삭제 |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- | ---- |
| `feat(reports): add printable reports and sharing` | `apps/web/src/features/reports/ReportDocument.tsx`, `apps/web/src/features/reports/SharePanel.tsx`, `apps/web/src/pages/ReportsPage.tsx`, `apps/web/src/styles/print.css` | `apps/web/src/router.tsx`, `apps/web/src/styles/App.module.css` | 없음 |

화면을 확인한 뒤 커밋한다. 메시지는 기준 커밋과 같은 `feat(reports): add printable reports and sharing`이다.

```sh
git add apps/web/src/features/reports/ReportDocument.tsx apps/web/src/features/reports/SharePanel.tsx apps/web/src/pages/ReportsPage.tsx apps/web/src/styles/print.css apps/web/src/router.tsx apps/web/src/styles/App.module.css
git diff --cached --check
git commit -m "feat(reports): add printable reports and sharing"
```

화면 흐름을 모두 확인했으므로 11~14회차의 커밋을 푸시한다. 원격 저장소가 연결된 경우에만 실행한다.

```sh
git push origin main
```

다음 회차에서는 이 사용자 여정을 브라우저 자동 테스트로 남기고, 빌드·CI로 다시 실행할 수 있게 한다.
