# 13. 방별 관찰을 저장하고 실패 뒤 입력을 지키기

기준 커밋: `feat(inspections): add the room-by-room workspace`

기록·방 설정 화면에서 점검 링크를 누르면 이제 관찰을 입력할 화면이 열린다. 이 회차에서는 **방별 메모와 사진을 편집할 때 저장이 성공·실패·충돌한 뒤 입력이 어떻게 남는지**를 다룬다. 사용자가 항목 메모를 저장하면 `ObservationEditor`의 `save()` → `InspectionPage`의 `runChange` → `PATCH /observations/:id` → 06회차의 `updateObservation` → 새 `editVersion`과 다시 읽은 점검 데이터 순서로 이어진다. 점검 조회와 날짜 저장을 먼저 연결하고, 항목별 관찰 편집·사진 선택·업로드·재시도를 덧붙인다. 프로젝트 루트에서 `mkdir -p apps/web/src/features/inspections`로 편집기 폴더를 만든다. 점검 페이지가 아래에서 작성할 편집기를 import하므로 파일을 모두 만든 뒤 타입을 검사한다.

## 점검 데이터를 읽고 현재 버전을 유지한다

프로젝트 루트에서 `apps/web/src/pages/InspectionPage.tsx`를 다음 **전체 파일**로 작성한다.

```tsx
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { todayInZone, type InspectionView } from '@rental-record/contracts';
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
  if (query.error) return <ErrorPanel error={query.error} retry={() => void query.refetch()} />;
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
                <span className={s.muted}>{room.items.length} items</span>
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
                        to={`/inspections/${inspection.id}${room ? `?room=${room.id}` : ''}${issue.itemId ? `#item-${issue.itemId}` : ''}`}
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
```

`useQuery`가 `GET /inspections/:inspectionId`를 읽어 방·항목·관찰·사진과 완료 문제 목록을 받는다. URL의 `room` 검색 매개변수는 선택한 방을 유지한다. `version = useRef(0)`은 서버의 현재 `editVersion`을 저장하고, `locked = useRef(false)`는 저장·업로드 요청을 한 번에 하나만 보내게 한다. `useRef`의 `.current`는 바꿔도 화면을 다시 그리지 않으므로, 요청 직전에 읽을 버전처럼 화면 표시와 무관한 값에 맞는다. 또 비동기 함수가 `.current`를 읽으면 그 함수를 만들 때(화면을 그릴 때)의 값이 아니라 읽는 순간의 최신 값을 얻는다. 예를 들어 버전 3에서 메모를 저장해 응답으로 4를 받으면 `version.current`는 바로 4가 된다. 화면이 다시 그려지기 전에 업로드를 눌러도 `runChange`는 4를 보낸다. 이 값을 `useState`로 두었다면 이미 만들어진 함수는 이전에 화면을 그릴 때의 3을 읽을 수 있다. 로딩·오류·입력 표시는 `useState`와 `useQuery`가 담당한다.

`runChange`는 요청 함수에 `version.current`를 넘긴다. 성공하면 응답의 `editVersion`을 저장하고, `refresh()`로 서버 상태를 다시 받아 Query 캐시를 갱신한다. `refresh`는 `api`로 점검을 직접 다시 읽은 뒤 `queryClient.setQueryData(['inspection', inspectionId], next)`로 그 키의 캐시 값을 바로 바꾼다. 다시 요청하라고 표시만 하는 `invalidateQueries`와 달리 받은 값을 넣으므로, 같은 키를 쓰는 `useQuery` 화면이 새 값으로 곧바로 다시 그려진다. 실패해도 가능하면 서버 상태를 다시 읽어 오래된 버전을 바로잡고, 연결이 끊겨 읽지 못하면 로컬 폼을 그대로 둔다. 진행 중인 요청이 있으면 `locked.current` 때문에 새 요청은 시작되지 않는다. 버전을 저장하고 서버 상태를 다시 읽는 이 순서로, 연속 저장이나 다른 탭의 수정에서 생기는 버전 충돌을 다룬다. 날짜 입력은 `date`와 `savedDate`를 따로 두어 저장 전 변경(`dateDirty`)이 있는지 판단한다. 서버 데이터를 다시 받아도 `dateDirty`가 참이면 입력 칸을 덮어쓰지 않는다. 그사이 다른 곳에서 저장한 날짜가 `savedDate`와 다르면 `dateConflict`가 참이 되어 **The saved date changed elsewhere.** 안내와 **Use saved date**·**Keep my date to save** 선택지가 나타나고, 고르기 전에는 **Save date**가 비활성화된다. 입력 칸의 `max`는 `todayInZone(stay.timeZone)`으로 기록 시간대의 오늘을 상한으로 정하고, 빈 입력은 `null`로 보낸다. 미래 날짜는 완료할 때 06회차의 `FUTURE_DATE`로 다시 검사된다. 각 `ObservationEditor`는 `onDirty`로 저장 전 메모나 선택만 한 사진이 있는지 알려 준다. `onDirty`와 `refresh`는 11회차에서 본 `useCallback`으로 감싸, 의존값이 그대로인 동안 다시 그려도 같은 함수 객체를 유지한다. `ObservationEditor`의 `useEffect`는 의존 배열에 `onDirty`를 넣으므로, 화면을 그릴 때마다 함수가 새로 만들어지면 그 효과가 매번 정리되고 다시 실행된다. `setDirtyItems((previous) => ...)`도 11회차의 `setEntries`처럼 바뀐 것이 없으면 `previous`를 그대로 돌려주어 다시 그리지 않게 한다. 날짜나 항목 중 하나라도 저장 전이면(`dirty`) **Review and complete** 링크 대신 비활성 버튼이 보이므로 저장하지 않은 입력을 둔 채 완료 검토로 넘어갈 수 없다.

같은 파일의 `ReviewPage`는 완료 전 `completionIssues`를 보여 주고 완료 요청에 `requestId`와 버전을 넣는다. `attempt.current`에는 `{ id, version }`이 들어 있다. 점검 버전이 그대로인 동안에는 같은 요청 ID를 다시 쓰고, 버전이 바뀌었을 때만 `crypto.randomUUID()`로 새 ID를 만든다. 그래서 응답을 받지 못해 다시 누르면 같은 요청 ID가 다시 전송되고, 서버는 06회차의 재시도 처리로 같은 보고서를 돌려준다. **Complete record**는 `completionIssues`가 남아 있거나 점검을 고칠 수 없는 상태이면 비활성화된다. 성공하면 `navigate(..., { replace: true })`로 `/reports/:reportId`에 이동하므로, 뒤로 가기를 눌러도 이미 완료한 검토 화면으로 돌아가지 않는다. 다만 **보고서 상세 페이지는 다음 회차에 추가**된다. 이동 뒤의 화면은 이 회차에서 확인하지 않는다.

## 항목 메모와 사진을 로컬 상태로 편집한다

`apps/web/src/features/inspections/ObservationEditor.tsx`를 다음 **전체 파일**로 작성한다.

```tsx
import { useEffect, useRef, useState } from 'react';
import {
  CONDITIONS,
  CONDITION_LABELS,
  LIMITS,
  observationSchema,
  type Condition,
  type InspectionItem,
  type InspectionView,
  type Photo,
} from '@rental-record/contracts';
import { api, ApiError, errorMessage } from '../../api/client';
import { PhotoImage } from '../../components/PhotoImage';
import { useUnsavedChanges } from '../../hooks/useUnsavedChanges';
import { conditionLabel, dateTime } from '../reports/format';
import s from '../../styles/App.module.css';

export type RunInspectionChange = <T extends { editVersion: number }>(
  request: (version: number) => Promise<T>,
) => Promise<T>;
interface LocalPhoto {
  id: string;
  file: File;
  url: string;
  clientUploadId: string;
  serverId?: string;
  error: string;
}

export function ObservationEditor({
  item,
  timeZone,
  editable,
  busy,
  runChange,
  refresh,
  onDirty,
}: {
  item: InspectionItem;
  timeZone: string;
  editable: boolean;
  busy: boolean;
  runChange: RunInspectionChange;
  refresh: () => Promise<InspectionView>;
  onDirty: (id: string, dirty: boolean) => void;
}) {
  const observation = item.observation;
  const [condition, setCondition] = useState<Condition>(observation.condition);
  const [notes, setNotes] = useState(observation.notes);
  const [saved, setSaved] = useState({
    condition: observation.condition,
    notes: observation.notes,
  });
  const [status, setStatus] = useState('Saved');
  const [error, setError] = useState('');
  const [localPhotos, setLocalPhotos] = useState<LocalPhoto[]>([]);
  const photosRef = useRef<LocalPhoto[]>([]);
  const [uploading, setUploading] = useState('');
  const [retryPhoto, setRetryPhoto] = useState<Photo | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const dirty = condition !== saved.condition || notes !== saved.notes;
  const latestDiffers =
    observation.condition !== saved.condition || observation.notes !== saved.notes;
  useUnsavedChanges(dirty || localPhotos.length > 0);
  useEffect(() => {
    onDirty(item.id, dirty || localPhotos.length > 0);
    return () => onDirty(item.id, false);
  }, [dirty, localPhotos.length, item.id, onDirty]);
  useEffect(() => {
    if (!dirty) {
      setCondition(observation.condition);
      setNotes(observation.notes);
      setSaved({ condition: observation.condition, notes: observation.notes });
    }
  }, [observation.condition, observation.notes]);
  useEffect(() => {
    photosRef.current = localPhotos;
  }, [localPhotos]);
  useEffect(
    () => () => {
      for (const photo of photosRef.current) URL.revokeObjectURL(photo.url);
    },
    [],
  );

  const removeLocal = (id: string) =>
    setLocalPhotos((previous) => {
      const photo = previous.find((value) => value.id === id);
      if (photo) URL.revokeObjectURL(photo.url);
      return previous.filter((value) => value.id !== id);
    });

  async function save() {
    setError('');
    const submittedNotes = notes;
    const submittedCondition = condition;
    const parsed = observationSchema.safeParse({ condition, notes, expectedEditVersion: 1 });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Check this entry.');
      return;
    }
    setStatus('Saving');
    try {
      await runChange((version) =>
        api<{ editVersion: number }>(`/observations/${observation.id}`, {
          method: 'PATCH',
          body: { condition, notes, expectedEditVersion: version },
        }),
      );
      setNotes((current) => (current === submittedNotes ? submittedNotes.trim() : current));
      setSaved({ condition: submittedCondition, notes: submittedNotes.trim() });
      setStatus('Saved');
    } catch (reason) {
      setError(errorMessage(reason));
      setStatus('Could not save');
    }
  }

  function selectFiles(files: FileList | null) {
    setError('');
    if (!files) return;
    const selected: LocalPhoto[] = [];
    for (const file of Array.from(files)) {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
        setError('Choose a JPEG, PNG, or WebP image.');
        continue;
      }
      if (file.size > LIMITS.photoBytes) {
        setError('Each photo must be 10 MiB or smaller.');
        continue;
      }
      const replacing = retryPhoto ? 1 : 0;
      if (
        observation.photos.length +
          localPhotos.filter((value) => !value.serverId).length +
          selected.length -
          replacing >=
        LIMITS.photosPerItem
      ) {
        setError('Each item can have up to 5 current photos.');
        break;
      }
      selected.push({
        id: crypto.randomUUID(),
        file,
        url: URL.createObjectURL(file),
        clientUploadId: crypto.randomUUID(),
        serverId: retryPhoto?.id,
        error: '',
      });
      if (retryPhoto) break;
    }
    setLocalPhotos((previous) => [...previous, ...selected]);
    setRetryPhoto(null);
    if (fileInput.current) fileInput.current.value = '';
  }

  async function upload(photo: LocalPhoto) {
    setUploading(photo.id);
    setError('');
    let submittedUploadId = photo.clientUploadId;
    try {
      let clientUploadId = photo.clientUploadId;
      let currentServerPhoto: Photo | undefined;
      if (photo.error || photo.serverId) {
        const current = await refresh();
        currentServerPhoto = current.rooms
          .flatMap((room) => room.items)
          .find((value) => value.id === item.id)
          ?.observation.photos.find(
            (value) => value.id === photo.serverId || value.clientUploadId === photo.clientUploadId,
          );
      }
      if (
        currentServerPhoto?.status === 'ready' &&
        currentServerPhoto.clientUploadId === photo.clientUploadId
      ) {
        removeLocal(photo.id);
        return;
      }
      if (currentServerPhoto) {
        await runChange((version) =>
          api<{ editVersion: number }>(`/photos/${currentServerPhoto.id}`, {
            method: 'DELETE',
            body: { expectedEditVersion: version },
          }),
        );
        clientUploadId = crypto.randomUUID();
        submittedUploadId = clientUploadId;
        setLocalPhotos((previous) =>
          previous.map((value) =>
            value.id === photo.id ? { ...value, clientUploadId, serverId: undefined } : value,
          ),
        );
      }
      const result = await runChange((version) => {
        const data = new FormData();
        data.set('file', photo.file);
        data.set('clientUploadId', clientUploadId);
        data.set('expectedEditVersion', String(version));
        return api<{ photo: Photo; editVersion: number }>(
          `/observations/${observation.id}/photos`,
          { method: 'POST', body: data },
        );
      });
      if (result.photo.status === 'ready') removeLocal(photo.id);
      else
        setLocalPhotos((previous) =>
          previous.map((value) =>
            value.id === photo.id
              ? {
                  ...value,
                  clientUploadId,
                  serverId: result.photo.id,
                  error:
                    result.photo.lastError ??
                    'This upload has not finished. Check its status or retry.',
                }
              : value,
          ),
        );
    } catch (reason) {
      let serverPhoto: Photo | undefined;
      if (!(reason instanceof ApiError && reason.status === 401)) {
        try {
          const current = await refresh();
          serverPhoto = current.rooms
            .flatMap((room) => room.items)
            .find((value) => value.id === item.id)
            ?.observation.photos.find((value) => value.clientUploadId === submittedUploadId);
        } catch {
          /* Keep the selected file until the connection returns. */
        }
      }
      if (serverPhoto?.status === 'ready') removeLocal(photo.id);
      else
        setLocalPhotos((previous) =>
          previous.map((value) =>
            value.id === photo.id
              ? {
                  ...value,
                  serverId: serverPhoto?.id ?? value.serverId,
                  error: errorMessage(reason),
                }
              : value,
          ),
        );
    } finally {
      setUploading('');
    }
  }

  async function removePhoto(photoId: string) {
    setError('');
    try {
      await runChange((version) =>
        api<{ editVersion: number }>(`/photos/${photoId}`, {
          method: 'DELETE',
          body: { expectedEditVersion: version },
        }),
      );
    } catch (reason) {
      setError(errorMessage(reason));
    }
  }

  return (
    <article id={`item-${item.id}`} className={s.observationCard}>
      <div className={s.sectionHeader}>
        <h3>{item.name}</h3>
        <span className={`${s.statusPill} ${s[condition ?? 'unrecorded']}`}>
          {conditionLabel(observation.condition)}
        </span>
      </div>
      <fieldset className={s.conditionPicker} disabled={!editable}>
        <legend>Condition</legend>
        <div className={s.conditionOptions}>
          {CONDITIONS.map((value) => (
            <label key={value} className={condition === value ? s.selectedCondition : ''}>
              <input
                type="radio"
                name={`condition-${item.id}`}
                value={value}
                checked={condition === value}
                onChange={() => {
                  setCondition(value);
                  setStatus('Unsaved changes');
                }}
              />
              <span>{CONDITION_LABELS[value]}</span>
            </label>
          ))}
        </div>
        {condition !== null && editable && (
          <button
            type="button"
            className={s.textButton}
            onClick={() => {
              setCondition(null);
              setStatus('Unsaved changes');
            }}
          >
            Clear selection
          </button>
        )}
      </fieldset>
      <label className={s.field}>
        Notes{' '}
        {condition === null || condition === 'no_issue' ? (
          <span className={s.optional}>Optional</span>
        ) : (
          <span className={s.required}>Required</span>
        )}
        <textarea
          value={notes}
          onChange={(event) => {
            setNotes(event.target.value);
            setStatus('Unsaved changes');
          }}
          maxLength={LIMITS.notes}
          rows={3}
          readOnly={!editable}
          placeholder={
            condition === 'not_checked'
              ? 'Explain why you could not inspect this item.'
              : condition === 'not_applicable'
                ? 'Explain why this item does not apply.'
                : 'Describe the location and what you observed.'
          }
        />
        <span className={s.characterCount}>
          {notes.length} / {LIMITS.notes}
        </span>
      </label>
      {latestDiffers && dirty && (
        <div className={s.notice}>
          <strong>The saved entry changed elsewhere.</strong>
          <p>Latest condition: {conditionLabel(observation.condition)}</p>
          <p>{observation.notes || 'No saved notes.'}</p>
          <div className={s.actions}>
            <button
              className={s.secondary}
              onClick={() => {
                setCondition(observation.condition);
                setNotes(observation.notes);
                setSaved({ condition: observation.condition, notes: observation.notes });
                setError('');
              }}
            >
              Use latest entry
            </button>
            <button
              className={s.secondary}
              onClick={() => {
                setSaved({ condition: observation.condition, notes: observation.notes });
                setError('');
              }}
            >
              Keep my entry to save
            </button>
          </div>
        </div>
      )}
      {error && (
        <p className={s.error} role="alert">
          {error}
        </p>
      )}
      {editable && (
        <div className={s.saveRow}>
          <button
            className={s.primary}
            disabled={!dirty || busy || Boolean(uploading) || latestDiffers}
            onClick={() => void save()}
          >
            {status === 'Saving' ? 'Saving…' : 'Save entry'}
          </button>
          <span role="status" className={dirty ? s.unsaved : s.muted}>
            {dirty && status !== 'Could not save' ? 'Unsaved changes' : status}
          </span>
        </div>
      )}
      <div className={s.photoSection}>
        <div className={s.sectionHeader}>
          <h4>
            Photos <span className={s.muted}>({observation.photos.length}/5)</span>
          </h4>
          {editable && (
            <button
              className={s.secondary}
              disabled={busy || Boolean(uploading)}
              onClick={() => {
                setRetryPhoto(null);
                fileInput.current?.click();
              }}
            >
              + Choose photos
            </button>
          )}
        </div>
        <input
          ref={fileInput}
          className="sr-only"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple={!retryPhoto}
          aria-label={`Choose photos for ${item.name}`}
          onChange={(event) => selectFiles(event.target.files)}
        />
        {editable && (
          <p className={s.smallNote}>
            JPEG, PNG, or WebP, up to 10 MiB each. Saved copies are resized and metadata is removed.
            Keep your originals.
          </p>
        )}
        <div className={s.photoGrid}>
          {observation.photos
            .filter((photo) => !localPhotos.some((local) => local.serverId === photo.id))
            .map((photo) => (
              <figure key={photo.id} className={s.photoTile}>
                {photo.status === 'ready' ? (
                  <PhotoImage photoId={photo.id} alt={`${item.name} condition photo`} />
                ) : (
                  <div className={s.photoPlaceholder}>
                    {photo.status === 'pending' ? 'Upload processing' : 'Upload failed'}
                  </div>
                )}
                <figcaption>
                  {photo.status === 'ready'
                    ? `Uploaded ${dateTime(photo.uploadedAt, timeZone, true)}`
                    : (photo.lastError ?? 'This upload has not finished.')}
                </figcaption>
                {editable && (
                  <div className={s.actions}>
                    {photo.status === 'failed' && (
                      <button
                        className={s.textButton}
                        disabled={busy || Boolean(uploading)}
                        onClick={() => {
                          setRetryPhoto(photo);
                          fileInput.current?.click();
                        }}
                      >
                        Retry
                      </button>
                    )}
                    <button
                      className={s.dangerLink}
                      disabled={busy || Boolean(uploading)}
                      onClick={() => void removePhoto(photo.id)}
                    >
                      Remove
                    </button>
                  </div>
                )}
              </figure>
            ))}
          {localPhotos.map((photo) => (
            <figure key={photo.id} className={s.photoTile}>
              <img src={photo.url} alt={`Selected ${item.name} photo, not saved`} />
              <figcaption>
                {photo.file.name}
                <span className={s.muted}>
                  {uploading === photo.id
                    ? 'Uploading…'
                    : photo.error
                      ? 'Not saved'
                      : 'Selected, not uploaded'}
                </span>
              </figcaption>
              {photo.error && (
                <p className={s.photoFailure} role="alert">
                  {photo.error}
                </p>
              )}
              <div className={s.actions}>
                <button
                  className={s.textButton}
                  disabled={busy || Boolean(uploading)}
                  onClick={() => void upload(photo)}
                >
                  {photo.error || photo.serverId ? 'Retry upload' : 'Upload'}
                </button>
                <button
                  className={s.dangerLink}
                  disabled={busy || Boolean(uploading)}
                  onClick={async () => {
                    try {
                      let serverId = photo.serverId;
                      if (photo.error && !serverId) {
                        const current = await refresh();
                        serverId = current.rooms
                          .flatMap((room) => room.items)
                          .find((value) => value.id === item.id)
                          ?.observation.photos.find(
                            (value) => value.clientUploadId === photo.clientUploadId,
                          )?.id;
                      }
                      if (serverId)
                        await runChange((version) =>
                          api<{ editVersion: number }>(`/photos/${serverId}`, {
                            method: 'DELETE',
                            body: { expectedEditVersion: version },
                          }),
                        );
                      removeLocal(photo.id);
                    } catch (reason) {
                      setError(errorMessage(reason));
                    }
                  }}
                >
                  Remove
                </button>
              </div>
            </figure>
          ))}
        </div>
        {editable && observation.photos.length > 0 && (
          <p className={s.smallNote}>
            Removing a photo here keeps it in any report that already includes it.
          </p>
        )}
      </div>
    </article>
  );
}
```

`condition`·`notes`는 현재 입력이고 `saved`는 마지막으로 저장했다고 아는 값이다. 둘이 다르면 `dirty`가 참이다. `save()`는 공유 `observationSchema`로 입력을 먼저 확인하고 `runChange`를 거쳐 `PATCH /observations/:id`를 보낸다. 이 로컬 검사에서는 버전이 의미가 없으므로 `expectedEditVersion: 1`을 임시로 넣고, 실제 요청에는 `runChange`가 넘긴 버전을 쓴다. 성공한 값만 `saved`로 옮긴다. 실패하면 `error`와 상태를 바꾸지만 `condition`·`notes`를 지우지 않는다. `useEffect`도 `!dirty`일 때만 새 서버 값을 폼에 반영한다. `latestDiffers`는 다시 읽은 서버 값 `observation`이 `saved`와 다를 때 참이다. 다른 탭에서 먼저 저장돼 이 값이 참이고 입력도 바뀐 상태라면 **The saved entry changed elsewhere.** 안내와 함께 서버의 최신 값을 보여 준다. **Use latest entry**는 서버 값으로 입력을 바꾸고, **Keep my entry to save**는 서버 값을 새 기준으로 삼되 입력은 남겨 다시 저장할 수 있게 한다. 둘 중 하나를 고르기 전에는 **Save entry** 버튼이 비활성화된다.

파일 선택은 `LocalPhoto`에 `File`, 미리보기 URL, `clientUploadId`를 보관하는 단계이다. 화면의 **Selected, not uploaded**는 서버에 저장됐다는 뜻이 아니다. 사용자가 **Upload**를 누르면 `FormData`에 `file`, `clientUploadId`, `expectedEditVersion`을 넣어 `POST /observations/:id/photos`를 보낸다. 폼 필드는 문자열로 전송되므로 버전도 `String(version)`으로 바꿔 넣고, 04회차의 `photoBody`가 이 문자열을 다시 숫자로 바꾼다. `FormData`는 파일 바이트와 텍스트 필드를 함께 보내는 값이며 JSON 본문으로 바꾸지 않는다. `runChange`가 응답 버전과 점검 조회를 갱신하고, 응답 사진이 `ready`이면 로컬 사진을 지운다. 실패하거나 연결이 끊기면 로컬 사진에 오류를 표시하고 버튼이 **Retry upload**로 바뀐다. 다시 누르면 점검을 새로 읽어 같은 업로드 ID의 서버 사진을 찾는다. 이미 `ready`이면 로컬 사진만 지우고 끝내며, 실패했거나 처리 중인 행이 있으면 `DELETE /photos/:id`로 제거한 뒤 `crypto.randomUUID()`로 만든 새 업로드 ID로 다시 보낸다. 07회차에서 본 대로 같은 업로드 ID로는 실패한 행이 다시 처리되지 않기 때문이다. 선택한 파일의 미리보기는 `URL.createObjectURL(file)`로 만든 주소로 보여 준다. 파일 입력이 넘겨주는 `FileList`는 배열이 아니라 배열 비슷한 목록이므로, `Array.from(files)`로 진짜 배열로 바꾼 뒤 하나씩 형식을 검사한다. 로컬 파일과 메모는 이 화면이 열려 있는 동안 사용자가 버리기 전까지 남는다. 이 값은 구성 요소의 상태이므로 다른 화면으로 이동해 편집기가 사라지면 함께 사라지고, 그때 정리 함수가 `photosRef`에 모아 둔 미리보기 주소를 `URL.revokeObjectURL`로 해제한다. 로그인 만료 대화상자는 화면을 바꾸지 않고 위에 뜨므로, 다시 로그인하는 동안에는 입력이 남는다.

## 사진 바이트를 비공개 경로에서 읽는다

`apps/web/src/components/PhotoImage.tsx`를 다음 **전체 파일**로 작성한다.

```tsx
import { useEffect, useState } from 'react';
import { photoBlob, errorMessage } from '../api/client';
import { Modal } from './Modal';
import s from '../styles/App.module.css';

export function PhotoImage({
  photoId,
  alt,
  sharedToken,
  variant = 'preview',
  onReady,
  onFailure,
  zoom = true,
}: {
  photoId: string;
  alt: string;
  sharedToken?: string;
  variant?: 'preview' | 'full';
  onReady?: (id: string) => void;
  onFailure?: (id: string) => void;
  zoom?: boolean;
}) {
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    let objectUrl = '';
    setUrl('');
    setError('');
    const path = sharedToken
      ? `/shared/${encodeURIComponent(sharedToken)}/photos/${photoId}?variant=${variant}`
      : `/photos/${photoId}/content?variant=${variant}`;
    void photoBlob(path, Boolean(sharedToken), controller.signal)
      .then((blob) => {
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      })
      .catch((reason) => {
        if (!controller.signal.aborted) {
          setError(errorMessage(reason));
          onFailure?.(photoId);
        }
      });
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [photoId, sharedToken, variant, attempt]);
  if (error)
    return (
      <div className={s.photoError}>
        <p>{error}</p>
        <button
          className={s.textButton}
          type="button"
          onClick={() => setAttempt((value) => value + 1)}
        >
          Retry photo
        </button>
      </div>
    );
  if (!url)
    return (
      <div className={s.photoPlaceholder} role="status">
        Loading photo…
      </div>
    );
  const image = (
    <img
      src={url}
      alt={alt}
      loading="eager"
      onLoad={() => onReady?.(photoId)}
      onError={() => {
        setError('This photo could not be displayed.');
        onFailure?.(photoId);
      }}
    />
  );
  return (
    <>
      {zoom ? (
        <button
          type="button"
          className={s.photoButton}
          onClick={() => setExpanded(true)}
          aria-label={`Enlarge ${alt}`}
        >
          {image}
        </button>
      ) : (
        image
      )}
      {expanded && (
        <Modal title="Photo" onClose={() => setExpanded(false)}>
          <div className={s.largePhoto}>
            <PhotoImage
              photoId={photoId}
              alt={alt}
              sharedToken={sharedToken}
              variant="full"
              zoom={false}
            />
          </div>
        </Modal>
      )}
    </>
  );
}
```

이 구성 요소는 `photoBlob`으로 API의 사진 바이트를 받고, `URL.createObjectURL(blob)`로 만든 브라우저 안의 임시 주소로 표시한다. Blob은 브라우저에서 파일 같은 바이트 덩어리를 담는 객체이다. 사진 경로는 로그인 토큰을 헤더로 보내야 하므로 `<img src="/api/...">`로 바로 읽을 수 없고, `fetch`로 받은 Blob에 임시 주소를 붙여 `<img>`에 넘긴다. `AbortController`는 `fetch`에 넘긴 `controller.signal`을 통해 진행 중인 요청을 취소하게 해 주는 브라우저 객체이다. `useEffect`가 돌려주는 정리 함수는 사진 ID가 바뀌거나 구성 요소가 사라질 때 실행된다. 이때 끝나지 않은 요청을 `AbortController`의 `controller.abort()`로 취소하고, 만든 주소를 `URL.revokeObjectURL`로 해제한다. 사진 ID를 안다고 파일을 읽을 수 있는 것은 아니며, API가 요청마다 소유자 또는 공유 토큰을 검사한다. 이 회차의 점검 화면은 소유자 사진 경로를 사용한다.

기존 `apps/web/src/router.tsx`에는 다음 **부모 대비 변경**을 적용한다. 점검·완료 검토 주소만 추가한다.

```diff
diff --git a/apps/web/src/router.tsx b/apps/web/src/router.tsx
index 5ea587a..73ef926 100644
--- a/apps/web/src/router.tsx
+++ b/apps/web/src/router.tsx
@@ -20,0 +21 @@ import { SetupPage } from './pages/SetupPage';
+import { InspectionPage, ReviewPage } from './pages/InspectionPage';
@@ -124,0 +126,2 @@ export const router = createBrowserRouter([
+          { path: '/inspections/:inspectionId', element: <InspectionPage /> },
+          { path: '/inspections/:inspectionId/review', element: <ReviewPage /> },
```

기존 `apps/web/src/styles/App.module.css`에도 다음 **부모 대비 변경**을 적용한다. 방 목록, 항목 편집, 사진 미리보기와 충돌 안내에 쓰는 클래스가 들어 있다. 두 diff의 `@@` 위치에서 `-` 줄을 제거하고 `+` 줄을 추가한다.

```diff
diff --git a/apps/web/src/styles/App.module.css b/apps/web/src/styles/App.module.css
index 5a64187..16cae60 100644
--- a/apps/web/src/styles/App.module.css
+++ b/apps/web/src/styles/App.module.css
@@ -727,0 +728,330 @@
+.inspectionHeader {
+  display: flex;
+  gap: 35px;
+  justify-content: space-between;
+  align-items: flex-start;
+  background: #fffdf8;
+  border: 1px solid var(--line);
+  border-top: 3px solid var(--ink);
+  border-radius: 1px;
+  padding: 23px 26px;
+  margin-bottom: 30px;
+}
+.progressBlock {
+  width: 380px;
+  max-width: 100%;
+}
+.progressBlock .sectionHeader {
+  font-size: 0.83rem;
+  margin-bottom: 10px;
+}
+.progressBlock progress {
+  width: 100%;
+  height: 7px;
+  display: block;
+  border: 0;
+  border-radius: 6px;
+  background: #e7ede8;
+  accent-color: var(--green);
+}
+.progressBlock progress::-webkit-progress-bar {
+  background: #e7ede8;
+  border-radius: 6px;
+}
+.progressBlock progress::-webkit-progress-value {
+  background: #4d7b69;
+  border-radius: 6px;
+}
+.dateForm {
+  display: flex;
+  flex-wrap: wrap;
+  gap: 10px;
+  align-items: flex-end;
+}
+.dateForm .field {
+  margin: 0;
+  min-width: 170px;
+}
+.dateForm .smallNote {
+  width: 100%;
+  margin: 0;
+}
+.inspectionLayout {
+  display: grid;
+  grid-template-columns: 210px minmax(0, 1fr);
+  gap: 28px;
+  align-items: start;
+}
+.roomNav {
+  position: sticky;
+  top: 25px;
+}
+.roomNav h2 {
+  font-size: 0.75rem;
+  color: var(--muted);
+  text-transform: uppercase;
+  letter-spacing: 0.08em;
+  margin: 0 12px 16px;
+}
+.roomNav nav {
+  display: grid;
+  gap: 4px;
+}
+.roomNav nav button {
+  width: 100%;
+  display: flex;
+  justify-content: space-between;
+  align-items: center;
+  text-align: left;
+  background: none;
+  border: 1px solid transparent;
+  padding: 12px;
+  border-radius: 7px;
+  font-size: 0.84rem;
+  color: #5b706c;
+}
+.roomNav nav button small {
+  color: #81908b;
+}
+.roomNav nav .activeRoom {
+  background: #e4e0d6;
+  border-color: #aaa397;
+  color: #2b5746;
+  font-weight: 650;
+}
+.roomNav > a {
+  display: block;
+  font-size: 0.8rem;
+  margin: 25px 12px;
+}
+.observationList > .sectionHeader {
+  margin-bottom: 20px;
+}
+.observationCard {
+  background: #fffdf8;
+  border: 1px solid var(--line);
+  border-top: 3px solid #6d716a;
+  border-radius: 1px;
+  padding: 24px;
+  margin-bottom: 22px;
+  scroll-margin-top: 20px;
+}
+.observationCard > .sectionHeader h3 {
+  font-size: 1.15rem;
+}
+.statusPill {
+  display: inline-block;
+  padding: 5px 8px;
+  border-radius: 1px;
+  font-size: 0.71rem;
+  line-height: 1.35;
+  font-weight: 600;
+}
+.no_issue {
+  color: #3a6a4c;
+  background: #eaf3eb;
+}
+.issue {
+  color: #946332;
+  background: #faf0df;
+}
+.not_applicable {
+  color: #586c82;
+  background: #eaf0f7;
+}
+.not_checked {
+  color: #866356;
+  background: #f6eae5;
+}
+.unrecorded {
+  color: #74817d;
+  background: #f0f3f0;
+}
+.conditionPicker {
+  margin-bottom: 22px;
+}
+.conditionPicker legend {
+  font-size: 0.81rem;
+  font-weight: 600;
+  margin-bottom: 9px;
+}
+.conditionOptions {
+  display: grid;
+  grid-template-columns: 1fr 1fr;
+  gap: 8px;
+}
+.conditionOptions label {
+  border: 1px solid var(--line);
+  display: flex;
+  align-items: center;
+  gap: 9px;
+  border-radius: 1px;
+  padding: 10px 11px;
+  font-size: 0.78rem;
+  cursor: pointer;
+  min-height: 45px;
+}
+.conditionOptions .selectedCondition {
+  background: #e2e8e1;
+  border-color: #65766d;
+}
+.conditionPicker > button {
+  font-size: 0.7rem;
+  margin-top: 6px;
+}
+.characterCount {
+  font-size: 0.66rem;
+  color: #7e8a86;
+  text-align: right;
+  font-weight: 400;
+}
+.saveRow {
+  display: flex;
+  align-items: center;
+  gap: 15px;
+  font-size: 0.77rem;
+  margin: 0 0 24px;
+}
+.saveRow .primary {
+  padding: 9px 15px;
+  min-height: 40px;
+  font-size: 0.8rem;
+}
+.unsaved {
+  color: #9a743d;
+}
+.photoSection {
+  padding-top: 20px;
+  border-top: 1px solid var(--line);
+}
+.photoSection > .sectionHeader {
+  margin-bottom: 5px;
+}
+.photoSection .secondary {
+  font-size: 0.75rem;
+  min-height: 37px;
+  padding: 8px 10px;
+}
+.photoGrid {
+  display: grid;
+  grid-template-columns: repeat(3, minmax(0, 1fr));
+  gap: 13px;
+  margin-top: 17px;
+}
+.photoTile {
+  margin: 0;
+  min-width: 0;
+}
+.photoTile > img,
+.photoTile .photoButton,
+.photoTile .photoPlaceholder {
+  height: 130px;
+  object-fit: cover;
+  width: 100%;
+  border-radius: 6px;
+}
+.photoTile figcaption {
+  font-size: 0.67rem;
+  line-height: 1.5;
+  margin: 7px 0 4px;
+  overflow-wrap: anywhere;
+}
+.photoTile figcaption span {
+  display: block;
+}
+.photoTile .actions {
+  gap: 12px;
+}
+.photoTile .textButton,
+.photoTile .dangerLink {
+  font-size: 0.7rem;
+}
+.photoButton {
+  display: block;
+  padding: 0;
+  background: #eef2eb;
+  border: 0;
+  overflow: hidden;
+  width: 100%;
+}
+.photoButton img {
+  width: 100%;
+  height: 100%;
+  object-fit: cover;
+}
+.photoPlaceholder {
+  background: #eff2ec;
+  border: 1px dashed #c5d3c6;
+  padding: 14px;
+  display: grid;
+  place-items: center;
+  text-align: center;
+  font-size: 0.76rem;
+  color: #708472;
+  min-height: 110px;
+}
+.photoError {
+  min-height: 110px;
+  background: #f9ede7;
+  color: #9a6250;
+  padding: 13px;
+  font-size: 0.73rem;
+  border-radius: 5px;
+}
+.photoError p {
+  margin-bottom: 4px;
+}
+.photoFailure {
+  font-size: 0.7rem;
+  line-height: 1.4;
+  color: var(--red);
+  margin: 5px 0;
+}
+.largePhoto {
+  background: #eff2ee;
+  margin-top: 20px;
+}
+.largePhoto img {
+  max-height: 70dvh;
+  object-fit: contain;
+  margin: auto;
+}
+.nextRoom {
+  text-align: right;
+}
+.reviewGrid {
+  display: grid;
+  grid-template-columns: 1fr 1fr;
+  gap: 25px;
+}
+.detailList {
+  margin: 18px 0;
+}
+.detailList div {
+  display: grid;
+  grid-template-columns: 145px 1fr;
+  gap: 15px;
+  padding: 12px 0;
+  border-bottom: 1px solid #e5ece6;
+  font-size: 0.84rem;
+}
+.detailList dt {
+  color: var(--muted);
+}
+.detailList dd {
+  margin: 0;
+  overflow-wrap: anywhere;
+}
+.issueList {
+  padding-left: 20px;
+  font-size: 0.86rem;
+  line-height: 1.7;
+}
+.issueList li {
+  margin-bottom: 13px;
+}
+.printNotice {
+  margin: -10px 0 27px;
+  font-size: 0.8rem;
+  color: var(--muted);
+}
```

## 저장·충돌을 확인하고 커밋한다

Node.js 24와 로컬 데모 모드를 사용하고 프로젝트 루트에서 실행한다. 11회차에서 만든 빈 `apps/web/src/styles/print.css`는 이번 커밋에도 포함하지 않는다.

```sh
npx tsc --noEmit -p apps/web/tsconfig.json
npm run dev
```

예상 결과는 타입 검사 종료 코드 0이다. 브라우저에서 Jordan의 샘플 초안 `New place checklist`나 12회차에서 만든 기록의 입주 점검을 열고, 한 항목에 메모를 입력해 저장한 뒤 새로고침해 같은 값이 보이는지 확인한다. 사진을 고른 직후 **Selected, not uploaded**가 보이고, 업로드 성공 뒤에만 서버 사진으로 바뀌어야 한다. 두 탭에서 같은 항목을 연 뒤 한쪽에서 먼저 저장하고 다른 쪽에서 다른 메모를 저장한다. 데모 토큰은 탭마다 `sessionStorage`에 저장되므로, 새 탭에서 로그인 화면이 나오면 같은 계정으로 다시 로그인한다. 두 번째 탭은 오래된 버전을 보내므로 충돌 오류가 표시되고, 다시 읽은 서버 값과 함께 **The saved entry changed elsewhere.** 안내가 나타나며, 입력한 메모는 그대로 남아야 한다. 개발자 도구에서 폭 390px로 방 목록·사진 타일의 가로 넘침을 보고, Tab·Shift+Tab으로 항목 선택과 버튼·오류 안내의 초점 순서를 확인한다. API 연결을 끊는 실습은 로컬 환경에서만 한다. 완료 검토 화면은 볼 수 있지만 보고서 상세 화면 확인은 14회차로 넘긴다. 이 항목들은 학생이 확인할 예상 결과이며, 작성자는 브라우저에서 실행하지 않았다.

| 기준 커밋                                           | 추가                                                                                                                                         | 수정                                                            | 삭제 |
| --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- | ---- |
| `feat(inspections): add the room-by-room workspace` | `apps/web/src/components/PhotoImage.tsx`, `apps/web/src/features/inspections/ObservationEditor.tsx`, `apps/web/src/pages/InspectionPage.tsx` | `apps/web/src/router.tsx`, `apps/web/src/styles/App.module.css` | 없음 |

화면을 확인한 뒤 커밋한다. 메시지는 기준 커밋과 같은 `feat(inspections): add the room-by-room workspace`이다.

```sh
git add apps/web/src/components/PhotoImage.tsx apps/web/src/features/inspections/ObservationEditor.tsx apps/web/src/pages/InspectionPage.tsx apps/web/src/router.tsx apps/web/src/styles/App.module.css
git diff --cached --check
git commit -m "feat(inspections): add the room-by-room workspace"
```

푸시는 다음 회차에 한다. 다음 회차에서는 완료본 조회·비교·공유·인쇄 화면을 연결한다.
