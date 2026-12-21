# 12. 기록 입력을 저장 요청과 다시 읽기로 연결하기

기준 커밋: `feat(stays): add record setup screens`

로그인 뒤의 `/stays`가 이제 실제 기록 목록이 된다. 이 회차에서는 **주소와 방·항목 입력이 어떤 요청이 되고, 저장하거나 새로고침한 뒤 화면이 무엇을 다시 읽는지**를 따라간다. 사용자가 새 기록 폼을 제출하면 `StayForm`의 입력 검사 → `NewStayPage`의 `POST /stays` → 05회차의 `createStay` → 목록 캐시 무효화와 상세 화면 이동 → 서버에서 다시 읽은 화면 순서로 이어진다. 기록이 있어야 상세·설정 화면에 들어갈 수 있으므로 목록·새 기록 폼을 먼저 연결하고, 그다음 상세·방 설정으로 넓힌다. 앞 회차의 인증 공급자와 API 클라이언트를 그대로 사용한다. 프로젝트 루트에서 `mkdir -p apps/web/src/features/reports`로 새 도움 함수 폴더를 만든다.

## 목록에서 새 기록 폼으로 이동한다

프로젝트 루트에서 `apps/web/src/components/PageHeading.tsx`를 다음 **전체 파일**로 작성한다. 이 구성 요소는 목록과 상세 화면에서 제목과 뒤로 가기 링크의 위치를 같게 맞춘다.

```tsx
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
  return (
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
```

`apps/web/src/components/StayForm.tsx`를 다음 **전체 파일**로 작성한다.

```tsx
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import {
  createStaySchema,
  ROOM_LABELS,
  ROOM_TYPES,
  STATE_CODES,
  TIME_ZONES,
  updateStaySchema,
  type CreateStayInput,
  type Stay,
} from '@rental-record/contracts';
import { errorMessage } from '../api/client';
import { useUnsavedChanges } from '../hooks/useUnsavedChanges';
import s from '../styles/App.module.css';

export function StayForm({
  stay,
  frozen = false,
  readOnly = false,
  onSave,
}: {
  stay?: Stay;
  frozen?: boolean;
  readOnly?: boolean;
  onSave: (values: CreateStayInput) => Promise<void>;
}) {
  const fieldsLocked = frozen || readOnly;
  const browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const defaultZone = (TIME_ZONES as readonly string[]).includes(browserZone)
    ? browserZone
    : 'America/New_York';
  const { register, handleSubmit, setError, reset, formState } = useForm<CreateStayInput>({
    defaultValues: {
      title: stay?.title ?? '',
      city: stay?.city ?? '',
      state: (stay?.state ?? 'MA') as CreateStayInput['state'],
      street: stay?.street ?? '',
      unit: stay?.unit ?? '',
      zipCode: stay?.zipCode ?? '',
      timeZone: stay?.timeZone ?? defaultZone,
      roomTypes: ['living_room', 'bedroom', 'kitchen', 'bathroom'],
    },
  });
  const [error, setFormError] = useState('');
  const [saved, setSaved] = useState(false);
  const guard = useUnsavedChanges(formState.isDirty && !formState.isSubmitting);
  const fieldError = (field: keyof CreateStayInput) =>
    formState.errors[field]?.message && (
      <span className={s.fieldError} role="alert">
        {String(formState.errors[field]?.message)}
      </span>
    );
  const submit = handleSubmit(async (values) => {
    if (readOnly) return;
    setFormError('');
    setSaved(false);
    const { roomTypes: _rooms, ...fields } = values;
    const parsed = stay ? updateStaySchema.safeParse(fields) : createStaySchema.safeParse(values);
    if (!parsed.success) {
      for (const issue of parsed.error.issues)
        setError(issue.path[0] as keyof CreateStayInput, { message: issue.message });
      return;
    }
    try {
      await onSave(values);
      reset(values);
      setSaved(true);
    } catch (reason) {
      setFormError(errorMessage(reason));
    }
  });
  return (
    <form onSubmit={submit} className={s.form}>
      <label className={s.field}>
        Record name
        <input
          {...register('title')}
          maxLength={80}
          placeholder="e.g. Boston apartment"
          readOnly={readOnly}
          required
        />
        {fieldError('title')}
      </label>
      {readOnly ? (
        <p className={s.notice}>This record is archived and its details are read-only.</p>
      ) : (
        frozen && (
          <p className={s.notice}>
            The address and time zone are fixed because this record has a completed report. You can
            still rename the record.
          </p>
        )
      )}
      <div className={s.formGrid}>
        <label className={`${s.field} ${s.wideField}`}>
          Street address <span className={s.optional}>Optional</span>
          <input
            {...register('street')}
            maxLength={160}
            autoComplete="street-address"
            readOnly={fieldsLocked}
          />
          {fieldError('street')}
        </label>
        <label className={s.field}>
          Unit <span className={s.optional}>Optional</span>
          <input
            {...register('unit')}
            maxLength={30}
            autoComplete="address-line2"
            readOnly={fieldsLocked}
          />
          {fieldError('unit')}
        </label>
        <label className={s.field}>
          City
          <input
            {...register('city')}
            maxLength={80}
            autoComplete="address-level2"
            readOnly={fieldsLocked}
            required
          />
          {fieldError('city')}
        </label>
        <label className={s.field}>
          State
          <select {...register('state')} disabled={fieldsLocked}>
            {STATE_CODES.map((code) => (
              <option key={code}>{code}</option>
            ))}
          </select>
          {fieldError('state')}
        </label>
        <label className={s.field}>
          ZIP code <span className={s.optional}>Optional</span>
          <input
            {...register('zipCode')}
            placeholder="02110"
            maxLength={10}
            autoComplete="postal-code"
            readOnly={fieldsLocked}
          />
          {fieldError('zipCode')}
        </label>
        <label className={`${s.field} ${s.wideField}`}>
          Time zone
          <select {...register('timeZone')} disabled={fieldsLocked}>
            {[...new Set([...TIME_ZONES, ...(stay ? [stay.timeZone] : [])])].map((zone) => (
              <option key={zone} value={zone}>
                {zone.replaceAll('_', ' ')}
              </option>
            ))}
          </select>
          {fieldError('timeZone')}
        </label>
      </div>
      {!stay && (
        <fieldset className={s.roomPicker}>
          <legend>Rooms to include</legend>
          <p className={s.muted}>
            Each room starts with a checklist. You can add another bedroom or change the items
            afterward.
          </p>
          <div className={s.checkGrid}>
            {ROOM_TYPES.map((type) => (
              <label key={type} className={s.checkCard}>
                <input type="checkbox" value={type} {...register('roomTypes')} />
                <span>{ROOM_LABELS[type]}</span>
              </label>
            ))}
          </div>
          {fieldError('roomTypes')}
        </fieldset>
      )}
      {error && (
        <p role="alert" className={s.error}>
          {error}
        </p>
      )}
      {!readOnly && (
        <div className={s.actions}>
          <button className={s.primary} disabled={formState.isSubmitting}>
            {formState.isSubmitting ? 'Saving…' : stay ? 'Save details' : 'Create record'}
          </button>
          {saved && (
            <span role="status" className={s.successText}>
              Saved
            </span>
          )}
        </div>
      )}
      {guard}
    </form>
  );
}
```

react-hook-form은 여러 입력 칸의 값·오류·제출 처리를 한 곳에서 관리하게 해 주는 라이브러리이다. `useForm<CreateStayInput>`은 폼 하나에 이 관리 기능을 만들고, 코드가 꺼내 쓰는 `register`, `handleSubmit`, `setError`, `reset`, `formState`를 돌려준다. 새 기록일 때는 거실·침실·부엌·욕실 네 방 종류와 주 `MA`를 기본값으로 넣고, 시간대는 브라우저 시간대가 `TIME_ZONES`에 있으면 그 값을, 없으면 `America/New_York`을 쓴다. 브라우저 시간대는 `Intl.DateTimeFormat().resolvedOptions().timeZone`으로 읽는다. `TIME_ZONES`는 `as const`로 만든 목록이라 타입상 그 안의 값만 받는다. 그래서 `TIME_ZONES as readonly string[]`으로 읽기 전용 문자열 배열로 바꿔 본 뒤, `.includes(browserZone)`으로 브라우저 시간대가 목록에 있는지 확인한다. 수정일 때는 기존 주소를 기본값으로 넣는다. `{...register('title')}`은 입력 칸의 `name`·`onChange`·`onBlur`·`ref`를 react-hook-form에 연결하는 속성들을 펼쳐 넣는다. `handleSubmit`이 폼 제출 이벤트를 처리하고, 새 기록이면 `createStaySchema.safeParse(values)`, 수정이면 `updateStaySchema.safeParse(fields)`로 값을 확인한다. 수정 요청에는 방 종류를 보내지 않으므로 `const { roomTypes: _rooms, ...fields } = values;`로 `roomTypes`를 쓰지 않는 변수 `_rooms`에 빼고 나머지를 `fields`에 담는다. 01회차 ESLint 설정의 `varsIgnorePattern: '^_'` 덕분에 `_rooms`는 오류가 되지 않는다. 검색 폼에서 쓰는 명시적 `event.preventDefault()`와 달리 이 폼의 제출 방지는 `handleSubmit` 안에서 이뤄진다. 검사에 실패하면 각 문제의 첫 경로 `issue.path[0]`에 `setError`로 메시지를 넣고, `fieldError`가 그 메시지를 입력 옆 `role="alert"` 영역에 표시한다. `onSave`가 성공하면 `reset(values)`로 저장 전 표시를 지우고, 실패하면 입력을 그대로 둔다. 11회차에서 만든 `useUnsavedChanges`가 여기서 처음 쓰인다. 제출하지 않은 수정 내용이 있으면 다른 화면으로 이동할 때 경고한다. `frozen`은 보고서가 생긴 뒤 주소·시간대만 잠그고 제목 변경은 허용한다.

`apps/web/src/features/reports/format.ts`를 다음 **전체 파일**로 작성한다. 폴더 이름은 `reports`이지만, 이 회차에서는 목록·상세에 날짜와 점검 이름을 표시하는 함수로만 쓴다. 보고서 페이지는 14회차에 생긴다.

```ts
import type { Condition, InspectionKind, InspectionSnapshot } from '@rental-record/contracts';
import { CONDITION_LABELS } from '@rental-record/contracts';

export const kindLabel = (kind: InspectionKind) => (kind === 'move_in' ? 'Move-in' : 'Move-out');
export const conditionLabel = (condition: Condition) =>
  condition === null ? 'Not recorded' : CONDITION_LABELS[condition];

export function inspectionDate(value: string | null) {
  if (!value) return 'Date not set';
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${value}T12:00:00Z`));
}

export function dateTime(value: string, timeZone: string, dateOnly = false) {
  return new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    ...(dateOnly ? {} : { hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }),
  }).format(new Date(value));
}

export function summarize(inspection: InspectionSnapshot) {
  const items = inspection.rooms.flatMap((room) => room.items);
  return {
    total: items.length,
    recorded: items.filter((item) => item.condition !== null).length,
    issues: items.filter((item) => item.condition === 'issue').length,
    unavailable: items.filter((item) => item.condition === 'not_checked').length,
    notApplicable: items.filter((item) => item.condition === 'not_applicable').length,
  };
}
```

`apps/web/src/pages/StaysPage.tsx`를 다음 **전체 파일**로 작성한다.

```tsx
import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { InspectionSummary, Stay } from '@rental-record/contracts';
import { api, errorMessage } from '../api/client';
import { EmptyState, ErrorPanel, Loading } from '../components/Feedback';
import { PageHeading } from '../components/PageHeading';
import { StayForm } from '../components/StayForm';
import { dateTime } from '../features/reports/format';
import s from '../styles/App.module.css';

interface StayList {
  stays: Stay[];
  total: number;
  page: number;
  pageSize: number;
}

export function StaysPage() {
  const [params, setParams] = useSearchParams();
  const search = params.get('q') ?? '';
  const archived = params.get('archived') === 'true';
  const page = Math.max(1, Number(params.get('page') || 1));
  const [input, setInput] = useState(search);
  const [actionError, setActionError] = useState('');
  const [retrying, setRetrying] = useState('');
  const query = useQuery({
    queryKey: ['stays', search, archived, page],
    queryFn: () =>
      api<StayList>(
        `/stays?q=${encodeURIComponent(search)}&archived=${archived}&page=${page}&pageSize=20`,
      ),
  });
  const changeFilters = (next: { q?: string; archived?: boolean; page?: number }) =>
    setParams({
      q: next.q ?? search,
      archived: String(next.archived ?? archived),
      page: String(next.page ?? 1),
    });
  return (
    <>
      <PageHeading
        eyebrow="Your rental history"
        title="My records"
        description="Keep the details from each stay together."
      >
        <Link className={s.primary} to="/stays/new">
          + Create a record
        </Link>
      </PageHeading>
      <div className={s.toolbar}>
        <div className={s.tabs} role="group" aria-label="Record status">
          <button
            className={!archived ? s.activeTab : ''}
            aria-pressed={!archived}
            onClick={() => changeFilters({ archived: false })}
          >
            In progress
          </button>
          <button
            className={archived ? s.activeTab : ''}
            aria-pressed={archived}
            onClick={() => changeFilters({ archived: true })}
          >
            Archived
          </button>
        </div>
        <form
          className={s.search}
          onSubmit={(event) => {
            event.preventDefault();
            changeFilters({ q: input });
          }}
        >
          <label className="sr-only" htmlFor="record-search">
            Search records
          </label>
          <input
            id="record-search"
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder="Search by name or city"
            maxLength={80}
          />
          <button className={s.secondary}>Search</button>
        </form>
      </div>
      {actionError && (
        <p role="alert" className={s.error}>
          {actionError}
        </p>
      )}
      {query.isPending ? (
        <Loading />
      ) : query.error ? (
        <ErrorPanel error={query.error} retry={() => void query.refetch()} />
      ) : query.data.stays.length === 0 ? (
        <EmptyState
          title={
            search
              ? 'No matching records'
              : archived
                ? 'No archived records'
                : 'Start with your first place'
          }
        >
          <p>
            {search
              ? 'Try a different name or city.'
              : archived
                ? 'Completed stays can be archived from the record overview.'
                : 'Create a record, choose your rooms, and start the move-in checklist.'}
          </p>
          {search ? (
            <button
              className={s.secondary}
              onClick={() => {
                setInput('');
                changeFilters({ q: '' });
              }}
            >
              Clear search
            </button>
          ) : (
            !archived && (
              <Link className={s.primary} to="/stays/new">
                Create a record
              </Link>
            )
          )}
        </EmptyState>
      ) : (
        <>
          <div className={s.recordGrid}>
            {query.data.stays.map((stay) => (
              <article className={s.recordCard} key={stay.id}>
                <div className={s.sectionHeader}>
                  <span className={s.recordIcon} aria-hidden="true">
                    ⌂
                  </span>
                  <span className={s.badge}>
                    {stay.deletedAt ? 'Deletion pending' : archived ? 'Archived' : 'Active'}
                  </span>
                </div>
                <h2>
                  {stay.deletedAt ? stay.title : <Link to={`/stays/${stay.id}`}>{stay.title}</Link>}
                </h2>
                {stay.deletedAt ? (
                  <>
                    <p className={s.muted}>Access is closed. File cleanup has not finished.</p>
                    <button
                      className={s.secondary}
                      disabled={retrying === stay.id}
                      onClick={async () => {
                        setRetrying(stay.id);
                        setActionError('');
                        try {
                          await api(`/stays/${stay.id}`, {
                            method: 'DELETE',
                            body: { confirmationTitle: stay.title },
                          });
                          await query.refetch();
                        } catch (reason) {
                          setActionError(errorMessage(reason));
                        } finally {
                          setRetrying('');
                        }
                      }}
                    >
                      {retrying === stay.id ? 'Retrying…' : 'Retry deletion'}
                    </button>
                  </>
                ) : (
                  <>
                    <p className={s.muted}>
                      {stay.city}, {stay.state}
                    </p>
                    <div className={s.cardBottom}>
                      <span>Updated {dateTime(stay.updatedAt, stay.timeZone, true)}</span>
                      <Link to={`/stays/${stay.id}`} aria-label={`Open ${stay.title}`}>
                        Open record →
                      </Link>
                    </div>
                  </>
                )}
              </article>
            ))}
          </div>
          <div className={s.pagination}>
            <span>
              {query.data.total} {query.data.total === 1 ? 'record' : 'records'}
            </span>
            <div className={s.actions}>
              <button
                className={s.secondary}
                disabled={page <= 1}
                onClick={() => changeFilters({ page: page - 1 })}
              >
                Previous
              </button>
              <span>Page {page}</span>
              <button
                className={s.secondary}
                disabled={page * query.data.pageSize >= query.data.total}
                onClick={() => changeFilters({ page: page + 1 })}
              >
                Next
              </button>
            </div>
          </div>
        </>
      )}
    </>
  );
}

export function NewStayPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  return (
    <>
      <PageHeading
        title="Create a record"
        description="Start with your home and the rooms you want to record."
        back={{ to: '/stays', label: 'My records' }}
      />
      <section className={`${s.panel} ${s.narrow}`}>
        <StayForm
          onSave={async (values) => {
            const result = await api<{ stay: Stay; inspection: InspectionSummary }>('/stays', {
              method: 'POST',
              body: values,
            });
            await queryClient.invalidateQueries({ queryKey: ['stays'] });
            navigate(`/stays/${result.stay.id}`);
          }}
        />
      </section>
    </>
  );
}
```

`useSearchParams`는 주소의 `?` 뒤에 붙는 검색 조건(쿼리 문자열)을 읽고 바꾸는 React Router 훅이다. 돌려받은 `params`는 브라우저 기본 객체 `URLSearchParams`이며, 주소가 `/stays?q=kit&page=2`이면 `params.get('q')`는 `'kit'`이고 없는 이름은 `null`이다. `Number(params.get('page') || 1)`은 페이지 번호 문자열을 숫자로 바꾸고, `Math.max(1, ...)`는 두 값 중 큰 값을 골라 0이나 음수가 와도 1페이지로 맞춘다. 이 화면은 검색어·보관 상태·페이지 번호를 주소에 남기므로, 새로고침하거나 주소를 공유해도 같은 조건의 목록이 열린다. 검색 폼의 `onSubmit`은 `event.preventDefault()`로 기본 새로고침을 막고 URL 조건을 바꾼다. `useQuery({ queryKey, queryFn })`는 `queryFn`으로 데이터를 읽고, 그 결과를 `queryKey`라는 이름표로 캐시에 보관한다. 돌려받은 `query` 객체에서 `isPending`은 아직 첫 응답을 기다리는 중인지를 나타내고, `error`는 실패 이유, `data`는 받은 값이다. 화면은 이 세 값으로 로딩·오류·목록 중 무엇을 그릴지 고른다. 여기서는 `['stays', search, archived, page]`를 키로 `/stays`를 읽는다. 조건이 바뀌면 키도 바뀌므로 새 조건으로 다시 요청해 목록을 갱신한다. 요청 주소에는 검색어를 `encodeURIComponent`로 감싸 넣고 `pageSize=20`을 붙인다. `encodeURIComponent`는 검색어 속 공백이나 `&`처럼 주소에서 다른 뜻을 갖는 글자를 `%20`, `%26` 같은 형식으로 바꾼다. `changeFilters`는 넘기지 않은 조건을 현재 값으로 유지하되, `page`를 넘기지 않으면 1로 되돌린다. 그래서 검색어나 보관 탭을 바꾸면 첫 페이지부터 다시 본다. **Previous**는 1쪽에서, **Next**는 `page * query.data.pageSize`가 `total` 이상일 때 비활성화된다. 빈 목록, 실패, 로딩, 삭제 정리 대기 상태는 각각 다른 화면으로 보여 준다. 삭제가 끝나지 않은 기록은 **Deletion pending**으로 표시되고 링크 없이 제목만 보인다. **Retry deletion**은 그 제목을 `confirmationTitle`로 넣어 `DELETE` 요청을 다시 보낸다. 이 재시도 요청은 08회차의 `ownedStay(..., true, true)`가 이미 삭제 표시된 기록도 찾아 주기 때문에 처리된다.

`NewStayPage`는 `StayForm`의 `onSave`에서 `POST /stays`를 보낸다. 응답의 `stay.id`로 상세 주소를 만들고, `queryClient.invalidateQueries({ queryKey: ['stays'] })`로 이전 목록 캐시를 다시 읽게 한다. 이 함수는 키가 `['stays']`로 시작하는 캐시를 모두 낡은 것으로 표시하므로, 검색 조건이 다른 `['stays', search, archived, page]` 목록도 다음에 열 때 서버에서 새로 읽는다. 방·점검 ID는 서버가 만들므로 브라우저가 추측하지 않고 응답과 다시 읽은 데이터에서 얻는다. 그래서 저장 후 목록으로 돌아오거나 새로고침해도 화면은 서버의 기록을 다시 읽어 표시한다. 두 데모 계정은 API의 소유권 검사 때문에 각자의 기록만 볼 수 있다.

## 상세와 방 설정을 더한다

`apps/web/src/pages/StayPage.tsx`를 다음 **전체 파일**로 작성한다.

```tsx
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
  if (query.error) return <ErrorPanel error={query.error} retry={() => void query.refetch()} />;
  const { stay, inspections, reports } = query.data;
  const moveIn = inspections.find((inspection) => inspection.kind === 'move_in');
  const moveOut = inspections.find((inspection) => inspection.kind === 'move_out');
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
        <Modal title="Start the move-out record?" onClose={() => setDialog(null)}>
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
              {busy ? 'Starting…' : 'Start move-out'}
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
                  navigate('/stays');
                })
              }
            >
              {busy ? 'Deleting…' : 'Delete record'}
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
```

상세 화면은 주소에서 `stayId`를 꺼내 `GET /stays/:stayId`로 점검 상태와 보고서 요약을 읽는다. `useParams()`는 라우터에 등록한 `/stays/:stayId` 같은 경로에서 `:stayId` 자리에 온 실제 값을 꺼내는 훅이며, 주소가 `/stays/abc`이면 `stayId`는 `'abc'`이다. 화면은 입주 점검을 계속할지, 퇴거 점검을 시작할지, 보관·삭제할지를 현재 상태에 따라 표시한다. 예를 들어 **Start move-out**은 입주 점검이 `completed`이고 기록이 보관되지 않았을 때만 누를 수 있고, **Archive record**는 퇴거 점검이 `completed`일 때만 나타난다. 이 두 조건은 05~06회차 서비스가 검사하는 조건과 같다. 완료된 점검의 **Edit a new version**은 `POST /inspections/:inspectionId/reopen`에 현재 `editVersion`을 보내고 점검 화면으로 이동한다. 입주 점검에서는 퇴거 점검이 아직 없을 때만 이 버튼이 나타나며, 이는 06회차의 `MOVE_IN_LOCKED` 조건에 맞춘 것이다. 보관된 기록에는 **Unarchive record**가 나타난다. `action` 도움 함수는 API 요청 뒤 `['stay', stayId]`와 `['stays']` 캐시를 무효화한다. 퇴거 시작 요청은 입주 점검의 `latestReportId`를 `baselineReportId`로 보낸다. 서버가 가장 최신 입주 보고서만 받기 때문이다. 삭제 대화상자의 삭제 버튼은 입력한 값이 기록 제목과 정확히 같을 때만 활성화되고, 그 값을 `confirmationTitle`로 보낸 뒤 `/stays`로 돌아간다. 이 파일에는 보고서·점검 링크도 있지만 **그 링크의 상세 화면은 다음 회차들에서 추가**되므로, 지금은 그 링크를 눌러 확인하지 않는다.

`apps/web/src/pages/SetupPage.tsx`를 다음 **전체 파일**로 작성한다.

```tsx
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ROOM_LABELS, ROOM_TYPES, type RoomType, type StaySetup } from '@rental-record/contracts';
import { api, errorMessage } from '../api/client';
import { ErrorPanel, Loading } from '../components/Feedback';
import { PageHeading } from '../components/PageHeading';
import { StayForm } from '../components/StayForm';
import { Modal } from '../components/Modal';
import { useUnsavedChanges } from '../hooks/useUnsavedChanges';
import s from '../styles/App.module.css';

export function SetupPage() {
  const { stayId } = useParams();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ['setup', stayId],
    queryFn: () => api<StaySetup>(`/stays/${stayId}/setup`),
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [roomType, setRoomType] = useState<RoomType>('bedroom');
  const [roomName, setRoomName] = useState('');
  const [editing, setEditing] = useState<{
    kind: 'room' | 'item';
    id: string;
    original: string;
    value: string;
  } | null>(null);
  const [addingItem, setAddingItem] = useState<{ roomId: string; value: string } | null>(null);
  const [removing, setRemoving] = useState<{
    kind: 'room' | 'item';
    id: string;
    name: string;
  } | null>(null);
  useUnsavedChanges(
    Boolean(roomName || editing?.value !== editing?.original || addingItem?.value) && !busy,
  );
  if (query.isPending) return <Loading />;
  if (query.error) return <ErrorPanel error={query.error} retry={() => void query.refetch()} />;
  const { stay, rooms, inspection, editable } = query.data;
  async function change(path: string, method: string, body: Record<string, unknown> = {}) {
    setBusy(true);
    setError('');
    try {
      await api(path, { method, body: { ...body, expectedEditVersion: inspection.editVersion } });
      setEditing(null);
      setAddingItem(null);
      setRemoving(null);
      setRoomName('');
      await query.refetch();
      await queryClient.invalidateQueries({ queryKey: ['inspection', inspection.id] });
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <PageHeading
        title="Record details"
        description={stay.title}
        back={{ to: `/stays/${stay.id}`, label: 'Record overview' }}
      >
        <Link className={s.primary} to={`/inspections/${inspection.id}`}>
          Open move-in checklist
        </Link>
      </PageHeading>
      <div className={s.setupGrid}>
        <section className={s.panel}>
          <h2>Home details</h2>
          <StayForm
            stay={stay}
            frozen={inspection.reportCount > 0}
            readOnly={Boolean(stay.archivedAt)}
            onSave={async (values) => {
              const { roomTypes: _rooms, ...fields } = values;
              await api(`/stays/${stay.id}`, {
                method: 'PATCH',
                body: inspection.reportCount > 0 ? { title: fields.title } : fields,
              });
              await queryClient.invalidateQueries({ queryKey: ['stay', stay.id] });
              await query.refetch();
            }}
          />
        </section>
        <section className={s.panel}>
          <div className={s.sectionHeader}>
            <h2>Rooms and items</h2>
            <span className={s.badge}>{rooms.length} rooms</span>
          </div>
          <p className={s.muted}>
            {editable
              ? 'Adjust this checklist before completing the first report.'
              : 'The checklist is fixed after the first report.'}
          </p>
          {error && (
            <p role="alert" className={s.error}>
              {error}
            </p>
          )}
          <div className={s.roomSetupList}>
            {rooms.map((room) => (
              <section key={room.id} className={s.roomSetup}>
                <div className={s.sectionHeader}>
                  <h3>{room.name}</h3>
                  {editable && (
                    <div className={s.actions}>
                      <button
                        className={s.textButton}
                        disabled={busy}
                        onClick={() =>
                          setEditing({
                            kind: 'room',
                            id: room.id,
                            original: room.name,
                            value: room.name,
                          })
                        }
                      >
                        Rename
                      </button>
                      <button
                        className={s.dangerLink}
                        disabled={busy}
                        onClick={() => setRemoving({ kind: 'room', id: room.id, name: room.name })}
                      >
                        Remove
                      </button>
                    </div>
                  )}
                </div>
                <ul className={s.itemSetupList}>
                  {room.items.map((item) => (
                    <li key={item.id}>
                      <span>{item.name}</span>
                      {editable && (
                        <div className={s.actions}>
                          <button
                            className={s.textButton}
                            disabled={busy}
                            aria-label={`Rename ${room.name} ${item.name}`}
                            onClick={() =>
                              setEditing({
                                kind: 'item',
                                id: item.id,
                                original: item.name,
                                value: item.name,
                              })
                            }
                          >
                            Rename
                          </button>
                          <button
                            className={s.dangerLink}
                            disabled={busy}
                            aria-label={`Remove ${room.name} ${item.name}`}
                            onClick={() =>
                              setRemoving({ kind: 'item', id: item.id, name: item.name })
                            }
                          >
                            Remove
                          </button>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
                {editable &&
                  (addingItem?.roomId === room.id ? (
                    <form
                      className={s.inlineForm}
                      onSubmit={(event) => {
                        event.preventDefault();
                        void change(`/rooms/${room.id}/items`, 'POST', { name: addingItem.value });
                      }}
                    >
                      <label className={s.field}>
                        Item name
                        <input
                          value={addingItem.value}
                          onChange={(event) =>
                            setAddingItem({ roomId: room.id, value: event.target.value })
                          }
                          maxLength={80}
                          required
                          autoFocus
                        />
                      </label>
                      <div className={s.actions}>
                        <button className={s.secondary} disabled={busy}>
                          Add item
                        </button>
                        <button
                          type="button"
                          className={s.textButton}
                          onClick={() => setAddingItem(null)}
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  ) : (
                    <button
                      className={s.textButton}
                      disabled={busy}
                      onClick={() => setAddingItem({ roomId: room.id, value: '' })}
                    >
                      + Add item
                    </button>
                  ))}
              </section>
            ))}
          </div>
          {editable && (
            <form
              className={s.addRoom}
              onSubmit={(event) => {
                event.preventDefault();
                void change(`/stays/${stay.id}/rooms`, 'POST', {
                  name: roomName.trim() || ROOM_LABELS[roomType],
                  roomType,
                });
              }}
            >
              <h3>Add a room</h3>
              <div className={s.formGrid}>
                <label className={s.field}>
                  Room type
                  <select
                    value={roomType}
                    onChange={(event) => setRoomType(event.target.value as RoomType)}
                  >
                    {ROOM_TYPES.map((type) => (
                      <option key={type} value={type}>
                        {ROOM_LABELS[type]}
                      </option>
                    ))}
                  </select>
                </label>
                <label className={s.field}>
                  Room name
                  <input
                    value={roomName}
                    onChange={(event) => setRoomName(event.target.value)}
                    placeholder={ROOM_LABELS[roomType]}
                    maxLength={60}
                  />
                </label>
              </div>
              <button className={s.secondary} disabled={busy || rooms.length >= 10}>
                {busy ? 'Saving…' : 'Add room'}
              </button>
            </form>
          )}
        </section>
      </div>
      {editing && (
        <Modal title={`Rename ${editing.kind}`} onClose={() => setEditing(null)}>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void change(
                `/${editing.kind === 'room' ? 'rooms' : 'items'}/${editing.id}`,
                'PATCH',
                { name: editing.value },
              );
            }}
          >
            <label className={s.field}>
              Name
              <input
                value={editing.value}
                onChange={(event) => setEditing({ ...editing, value: event.target.value })}
                maxLength={editing.kind === 'room' ? 60 : 80}
                required
                autoFocus
              />
            </label>
            {error && (
              <p role="alert" className={s.error}>
                {error}
              </p>
            )}
            <div className={s.actions}>
              <button className={s.primary} disabled={busy}>
                Save name
              </button>
              <button className={s.secondary} type="button" onClick={() => setEditing(null)}>
                Cancel
              </button>
            </div>
          </form>
        </Modal>
      )}
      {removing && (
        <Modal title={`Remove ${removing.name}?`} onClose={() => setRemoving(null)}>
          <p>The draft notes and photos belonging to this {removing.kind} will also be removed.</p>
          {error && (
            <p role="alert" className={s.error}>
              {error}
            </p>
          )}
          <div className={s.actions}>
            <button
              className={s.danger}
              disabled={busy}
              onClick={() =>
                void change(
                  `/${removing.kind === 'room' ? 'rooms' : 'items'}/${removing.id}`,
                  'DELETE',
                )
              }
            >
              Remove {removing.kind}
            </button>
            <button className={s.secondary} onClick={() => setRemoving(null)}>
              Cancel
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
```

설정 화면은 `GET /stays/:stayId/setup`으로 방·항목과 입주 점검의 `editVersion`을 읽는다. 기록 정보는 앞의 `StayForm`을 수정 모드로 쓴다. 보고서가 이미 있으면 `PATCH` 본문에 `{ title: fields.title }`만 넣으므로 잠긴 주소 값은 요청에 실리지 않는다. 보관된 기록은 `readOnly`로 폼 전체를 읽기 전용으로 만든다. 서버가 준 `editable`이 거짓이면 이름 변경·제거·추가 버튼을 그리지 않고, 방이 10개이면 **Add room**을 비활성화한다. `change(path, method, body)`는 각 구조 변경 요청에 현재 `editVersion`을 `expectedEditVersion`으로 덧붙인다. 성공하면 편집 상태를 비우고, 설정 데이터를 `query.refetch()`로 다시 읽고, 점검 캐시도 무효화한다. 다시 읽은 데이터에는 서버가 올린 새 `editVersion`이 들어 있으므로 다음 변경 요청은 그 버전을 보낸다. 방·항목 추가·이름 변경·삭제는 05회차의 소유권·초안·보고서 고정 규칙을 통과해야 한다. 요청이 실패하면 `catch`에서 오류 문구만 표시하고, 편집 중이던 입력 칸과 이름은 지우지 않는다.

## 라우트와 스타일의 변경만 적용한다

기존 `apps/web/src/router.tsx`에 다음 **부모 대비 변경**을 적용한다. `/stays` 임시 화면을 목록으로 바꾸고 새 기록·상세·설정 주소를 등록한다.

```diff
diff --git a/apps/web/src/router.tsx b/apps/web/src/router.tsx
index ae39ba1..5ea587a 100644
--- a/apps/web/src/router.tsx
+++ b/apps/web/src/router.tsx
@@ -4,0 +5 @@ import {
+  NavLink,
@@ -16,0 +18,3 @@ import { AuthPage, CallbackPage } from './pages/AuthPage';
+import { StaysPage, NewStayPage } from './pages/StaysPage';
+import { StayPage } from './pages/StayPage';
+import { SetupPage } from './pages/SetupPage';
@@ -41,12 +45,16 @@ function AppLayout() {
-            <button
-              className={s.textButton}
-              onClick={async () => {
-                try {
-                  if (await auth.signOut()) navigate('/login');
-                } catch (reason) {
-                  setError(errorMessage(reason));
-                }
-              }}
-            >
-              Sign out
-            </button>
+            <>
+              <NavLink to="/stays">My records</NavLink>
+              <span className={s.userEmail}>{auth.user.email}</span>
+              <button
+                className={s.textButton}
+                onClick={async () => {
+                  try {
+                    if (await auth.signOut()) navigate('/login');
+                  } catch (reason) {
+                    setError(errorMessage(reason));
+                  }
+                }}
+              >
+                Sign out
+              </button>
+            </>
@@ -87,9 +94,0 @@ function Protected() {
-function RecordsPlaceholder() {
-  return (
-    <section className={s.empty}>
-      <h1>You are signed in</h1>
-      <p>The rental record screens are the next feature.</p>
-    </section>
-  );
-}
-
@@ -102 +101 @@ function RouteError() {
-        <Link to="/">Return home</Link>
+        <Link to="/stays">Return to your records</Link>
@@ -121 +120,6 @@ export const router = createBrowserRouter([
-        children: [{ path: '/stays', element: <RecordsPlaceholder /> }],
+        children: [
+          { path: '/stays', element: <StaysPage /> },
+          { path: '/stays/new', element: <NewStayPage /> },
+          { path: '/stays/:stayId', element: <StayPage /> },
+          { path: '/stays/:stayId/setup', element: <SetupPage /> },
+        ],
@@ -129 +133 @@ export const router = createBrowserRouter([
-            <Link to="/">Go home</Link>
+            <Link to="/stays">Go to your records</Link>
```

주소 `/stays/new`는 `/stays/:stayId` 모양에도 맞지만, React Router는 고정된 글자 `new`가 매개변수보다 구체적이라고 보고 `NewStayPage`를 고른다. 머리글의 `NavLink`는 `Link`와 같지만 현재 주소를 가리키는 링크에 `aria-current="page"`를 붙여 화면 낭독기가 현재 위치를 알 수 있게 한다. `<>...</>`는 감싸는 요소를 더하지 않고 여러 요소를 하나로 묶는 Fragment이다.

기존 `apps/web/src/styles/App.module.css`에는 다음 **부모 대비 변경**을 적용한다. 새 폼과 목록·상세·설정 화면의 클래스가 들어 있다.

```diff
diff --git a/apps/web/src/styles/App.module.css b/apps/web/src/styles/App.module.css
index 36afa16..5a64187 100644
--- a/apps/web/src/styles/App.module.css
+++ b/apps/web/src/styles/App.module.css
@@ -466,0 +467,261 @@
+.toolbar {
+  display: flex;
+  align-items: center;
+  gap: 20px;
+  justify-content: space-between;
+  margin: 0 0 27px;
+}
+.tabs {
+  display: inline-flex;
+  background: transparent;
+  border-bottom: 1px solid #8e887c;
+  border-radius: 0;
+  padding: 0;
+}
+.tabs button {
+  border: 0;
+  color: #5f7370;
+  background: none;
+  padding: 9px 18px 8px;
+  border-bottom: 3px solid transparent;
+  border-radius: 0;
+  font-size: 0.83rem;
+}
+.tabs .activeTab {
+  color: var(--ink);
+  background: transparent;
+  border-bottom-color: var(--accent);
+  box-shadow: none;
+  font-weight: 700;
+}
+.search {
+  display: flex;
+  align-items: center;
+  gap: 8px;
+  width: 370px;
+  max-width: 100%;
+}
+.search input {
+  font-size: 0.83rem;
+}
+.recordGrid {
+  display: grid;
+  grid-template-columns: 1fr;
+  gap: 0;
+  border-top: 2px solid var(--ink);
+}
+.recordCard {
+  background: transparent;
+  border: 0;
+  border-bottom: 1px solid var(--line);
+  border-radius: 0;
+  padding: 22px 0;
+  display: grid;
+  grid-template-columns: 125px minmax(0, 1fr);
+  column-gap: 26px;
+  align-items: start;
+}
+.recordCard > .sectionHeader {
+  grid-column: 1;
+  grid-row: 1 / span 4;
+  align-items: flex-start;
+  justify-content: flex-start;
+}
+.recordCard > h2,
+.recordCard > p,
+.recordCard > .cardBottom,
+.recordCard > button {
+  grid-column: 2;
+}
+.recordCard h2 {
+  font-size: 1.3rem;
+  margin: 0 0 5px;
+}
+.recordCard h2 a {
+  color: var(--ink);
+  text-decoration: none;
+}
+.recordCard > p {
+  font-size: 0.87rem;
+}
+.recordIcon {
+  display: none;
+}
+.cardBottom {
+  padding-top: 12px;
+  border-top: 1px solid #ddd6ca;
+  margin-top: 12px;
+  display: flex;
+  flex-wrap: wrap;
+  gap: 12px;
+  justify-content: space-between;
+  align-items: center;
+  font-size: 0.76rem;
+  color: var(--muted);
+}
+.cardBottom a {
+  font-weight: 650;
+  text-decoration: none;
+}
+.pagination {
+  display: flex;
+  align-items: center;
+  justify-content: space-between;
+  gap: 20px;
+  margin-top: 27px;
+  font-size: 0.83rem;
+  color: var(--muted);
+}
+.inspectionGrid {
+  display: grid;
+  grid-template-columns: 1fr 1fr;
+  gap: 24px;
+}
+.inspectionGrid .panel {
+  margin-bottom: 0;
+  border-top: 3px solid var(--ink);
+}
+.inspectionGrid .panel > p {
+  font-size: 0.87rem;
+}
+.stepNumber {
+  display: inline-block;
+  color: #766b5d;
+  border: 0;
+  border-radius: 0;
+  width: auto;
+  height: auto;
+  text-align: left;
+  line-height: 1;
+  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
+  font-size: 0.68rem;
+}
+.comparisonCallout {
+  padding: 24px 26px;
+  display: flex;
+  align-items: center;
+  justify-content: space-between;
+  gap: 30px;
+  border: 0;
+  border-left: 4px solid var(--accent);
+  background: #e8e2d6;
+  border-radius: 0;
+  margin: 24px 0;
+}
+.comparisonCallout p:last-child {
+  font-size: 0.86rem;
+  color: #557365;
+  max-width: 620px;
+  margin-bottom: 0;
+}
+.comparisonCallout .eyebrow {
+  margin-bottom: 8px;
+}
+.inspectionGrid + .panel {
+  margin-top: 24px;
+}
+.reportList {
+  display: grid;
+}
+.reportRow {
+  display: flex;
+  justify-content: space-between;
+  align-items: center;
+  gap: 20px;
+  text-decoration: none;
+  padding: 18px 0;
+  border-bottom: 1px solid var(--line);
+  font-size: 0.84rem;
+  color: var(--ink);
+}
+.reportRow:last-child {
+  border-bottom: 0;
+  padding-bottom: 0;
+}
+.reportRow:first-child {
+  padding-top: 0;
+}
+.reportRow > span:first-child {
+  display: flex;
+  flex-direction: column;
+  gap: 4px;
+}
+.reportRow > span:last-child {
+  font-size: 0.79rem;
+  color: var(--muted);
+}
+.reportRow > span:last-child span {
+  margin-left: 18px;
+}
+.recordSettings {
+  display: flex;
+  justify-content: space-between;
+  align-items: center;
+  gap: 25px;
+  padding: 20px 0;
+}
+.recordSettings h2 {
+  font-size: 1rem;
+  margin-bottom: 5px;
+}
+.recordSettings p {
+  font-size: 0.8rem;
+  margin-bottom: 0;
+}
+.setupGrid {
+  display: grid;
+  grid-template-columns: 1fr 1fr;
+  gap: 25px;
+  align-items: start;
+}
+.roomSetupList {
+  margin-top: 26px;
+}
+.roomSetup {
+  border-bottom: 1px solid var(--line);
+  padding: 19px 0;
+}
+.roomSetup:first-child {
+  padding-top: 0;
+}
+.roomSetup .sectionHeader {
+  gap: 12px;
+  margin-bottom: 10px;
+}
+.roomSetup .sectionHeader h3 {
+  font-size: 1rem;
+}
+.roomSetup .actions {
+  gap: 11px;
+}
+.roomSetup .textButton,
+.roomSetup .dangerLink {
+  font-size: 0.72rem;
+}
+.itemSetupList {
+  list-style: none;
+  margin: 0 0 7px;
+  padding: 0;
+}
+.itemSetupList li {
+  display: flex;
+  justify-content: space-between;
+  gap: 15px;
+  align-items: center;
+  padding: 8px 0;
+  font-size: 0.84rem;
+}
+.inlineForm {
+  padding: 12px;
+  background: #f6f8f4;
+  border-radius: 6px;
+}
+.inlineForm .field {
+  margin-bottom: 9px;
+}
+.addRoom {
+  padding-top: 24px;
+}
+.addRoom .formGrid {
+  gap: 12px;
+}
```

두 블록은 완성 파일이 아니라 기존 파일에 적용할 변경이다. `@@`는 부모 파일의 위치를, `-`는 제거할 줄을, `+`는 추가할 줄을 나타낸다. 문맥 줄을 생략한 diff이므로 기존 파일에서 해당 위치를 찾아 교체한다. `apps/web/src/api/client.ts`는 이번 커밋에서 수정하지 않는다. 화면이 부르는 경로는 이미 09회차 API에 있기 때문이다.

## 화면을 확인하고 커밋한다

Node.js 24와 로컬 데모 모드를 사용하고 프로젝트 루트에서 실행한다. 11회차에서 화면 확인용으로 만든 빈 `apps/web/src/styles/print.css`는 그대로 두고 이번 커밋에 포함하지 않는다.

```sh
npx tsc --noEmit -p apps/web/tsconfig.json
npm run dev
```

예상 결과는 타입 검사 종료 코드 0이고, `http://127.0.0.1:5173`에서 기록 목록이 열린다. Jordan의 목록에는 09회차의 `seedDemo`가 만든 `Demo Apartment`와 `New place checklist`도 보인다. Jordan으로 새 기록을 만들고 방·항목을 하나 바꾼 뒤, 새로고침해 저장된 값이 다시 보이는지 확인한다. 보관은 퇴거 점검이 완료된 기록에서만 가능하므로, 새로 만든 기록이 아니라 입주·퇴거가 모두 완료된 `Demo Apartment`의 상세 화면에서 **Archive record**가 나타나는지 확인한다. 기록 이름을 비우면 입력 칸의 `required` 속성 때문에 브라우저가 먼저 제출을 막는다. 공백만 넣으면 `This field is required.`가, 잘못된 ZIP을 넣으면 `Use a 5-digit ZIP code or ZIP+4.`가 입력 옆에 표시돼야 한다. 로그아웃 후 Taylor로 들어가 Jordan의 기록이 목록에 없는지도 확인한다. 데스크톱과 폭 390px에서 목록 카드·폼의 가로 넘침을 보고, Tab으로 폼·대화상자의 초점 이동을 확인한다. 이 항목은 학생이 확인할 예상 결과이며, 작성자는 브라우저에서 실행하지 않았다.

| 기준 커밋                               | 추가                                                                                                                                         | 수정                                                            | 삭제 |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- | ---- |
| `feat(stays): add record setup screens` | `PageHeading.tsx`, `StayForm.tsx`, `features/reports/format.ts`, `SetupPage.tsx`, `StayPage.tsx`, `StaysPage.tsx` (모두 `apps/web/src` 아래) | `apps/web/src/router.tsx`, `apps/web/src/styles/App.module.css` | 없음 |

화면을 확인한 뒤 커밋한다. 메시지는 기준 커밋과 같은 `feat(stays): add record setup screens`이다.

```sh
git add apps/web/src/components/PageHeading.tsx apps/web/src/components/StayForm.tsx apps/web/src/features/reports/format.ts apps/web/src/pages/SetupPage.tsx apps/web/src/pages/StayPage.tsx apps/web/src/pages/StaysPage.tsx apps/web/src/router.tsx apps/web/src/styles/App.module.css
git diff --cached --check
git commit -m "feat(stays): add record setup screens"
```

푸시는 14회차에 한다. 다음 회차에서는 방별 관찰·사진 입력 화면을 추가한다.
