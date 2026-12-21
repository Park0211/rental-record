# 02. 서버와 화면이 같은 기록 규칙을 읽게 하기

기준 커밋: `feat(contracts): define rental record rules`

앞 회차에서 `apps/api`, `apps/web`, `packages/contracts`를 설치 가능한 workspace로 만들었다. 이제 두 앱이 기록의 상태를 같은 뜻으로 읽어야 한다. 예를 들어 `issue`를 고른 항목에 메모가 필요한지, 아직 고르지 않은 상태를 무엇으로 표현하는지가 서버와 화면에서 다르면 저장과 보고서 완료 판단이 어긋난다. 그래서 공유 패키지에 이름·타입·입력 검사·도움 함수를 모은다. **DB와 API 라우트, 브라우저 화면은 아직 없다.** API 라우트는 `GET /api/stays`처럼 HTTP 요청의 메서드·주소와 그 요청을 처리할 함수를 짝지은 것이며, 09회차에서 만든다.

`packages/contracts/src/index.ts`를 위에서 아래로 작성한 뒤 `tests/contracts.test.ts`를 추가한다. 아래의 네 TypeScript 블록은 **같은 `index.ts` 파일의 연속된 부분**이고, 순서대로 이어 붙이면 커밋의 전체 파일이 된다. 타입은 앞의 상수를 참조하고 스키마는 앞의 타입·상수를 사용하므로 이 순서로 작성한다. 이것은 학습용 순서이다. Git은 한 커밋 안에서 실제로 입력한 순서를 알려 주지 않는다.

## 먼저 선택지와 한도를 이름 붙인다

`packages/contracts/src` 폴더를 만들고, 다음 코드를 `index.ts`의 첫 부분에 작성한다.

```ts
import { z } from 'zod';

export const ROOM_TYPES = [
  'living_room',
  'bedroom',
  'kitchen',
  'bathroom',
  'hallway',
  'laundry',
  'other',
] as const;
export type RoomType = (typeof ROOM_TYPES)[number];
export const ROOM_LABELS: Record<RoomType, string> = {
  living_room: 'Living room',
  bedroom: 'Bedroom',
  kitchen: 'Kitchen',
  bathroom: 'Bathroom',
  hallway: 'Hallway',
  laundry: 'Laundry area',
  other: 'Other',
};
export const DEFAULT_ITEMS: Record<RoomType, string[]> = {
  living_room: ['Walls', 'Ceiling', 'Floor', 'Windows', 'Door', 'Lights'],
  bedroom: ['Walls', 'Ceiling', 'Floor', 'Windows', 'Door', 'Closet'],
  kitchen: ['Walls', 'Floor', 'Sink', 'Faucet', 'Cabinets', 'Countertop', 'Refrigerator', 'Stove'],
  bathroom: ['Walls', 'Floor', 'Sink', 'Faucet', 'Toilet', 'Shower or tub', 'Ventilation'],
  hallway: ['Walls', 'Floor', 'Doors', 'Lights'],
  laundry: ['Floor', 'Washer', 'Dryer', 'Visible connections'],
  other: ['General condition'],
};
export const CONDITIONS = ['no_issue', 'issue', 'not_applicable', 'not_checked'] as const;
export type Condition = (typeof CONDITIONS)[number] | null;
export const CONDITION_LABELS: Record<NonNullable<Condition>, string> = {
  no_issue: 'No issue observed',
  issue: 'Issue noted',
  not_applicable: 'Not applicable',
  not_checked: 'Unable to inspect',
};
export const STATE_CODES = [
  'AL',
  'AK',
  'AZ',
  'AR',
  'CA',
  'CO',
  'CT',
  'DE',
  'DC',
  'FL',
  'GA',
  'HI',
  'ID',
  'IL',
  'IN',
  'IA',
  'KS',
  'KY',
  'LA',
  'ME',
  'MD',
  'MA',
  'MI',
  'MN',
  'MS',
  'MO',
  'MT',
  'NE',
  'NV',
  'NH',
  'NJ',
  'NM',
  'NY',
  'NC',
  'ND',
  'OH',
  'OK',
  'OR',
  'PA',
  'RI',
  'SC',
  'SD',
  'TN',
  'TX',
  'UT',
  'VT',
  'VA',
  'WA',
  'WV',
  'WI',
  'WY',
] as const;
export const TIME_ZONES = [
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Phoenix',
  'America/Los_Angeles',
  'America/Anchorage',
  'America/Adak',
  'Pacific/Honolulu',
  'America/Indiana/Indianapolis',
  'America/Detroit',
  'America/Boise',
] as const;
export const LIMITS = {
  rooms: 10,
  items: 60,
  photosPerItem: 5,
  photosPerInspection: 40,
  photoBytes: 10 * 1024 * 1024,
  imagePixels: 50_000_000,
  notes: 2000,
} as const;

```

`export type RoomType = ...`처럼 `type 이름 = ...`은 타입에 이름을 붙이는 문법이고, `export`를 붙인 이름만 다른 파일에서 `import`할 수 있다. `ROOM_TYPES`에 붙은 `as const`는 배열의 각 값을 넓은 `string`이 아니라 `'living_room'` 같은 구체적인 값으로 유지한다. 타입 자리의 `typeof ROOM_TYPES`는 값 `ROOM_TYPES`의 타입을 꺼내고, 뒤의 `[number]`는 그 배열에서 아무 번호의 원소를 꺼냈을 때의 타입을 뜻한다. 따라서 `(typeof ROOM_TYPES)[number]`는 배열의 원소 타입을 꺼내며 `RoomType`은 일곱 값의 합집합이 된다. 예를 들어 `'kitchen'`은 `RoomType`이지만 `'garage'`는 이 버전의 선택지에 없다. `ROOM_LABELS: Record<RoomType, string>`은 각 종류에 화면용 이름을 대응시킨다. 방 종류를 추가할 때 대응하는 라벨을 빠뜨리면 TypeScript 검사가 알려 준다.

`Condition`에는 `null`이 포함되며, 이 값은 `not_checked`와 다르다. `null`은 아직 상태를 기록하지 않았다는 뜻이고, `not_checked`는 점검할 수 없었다는 **명시적인 선택**이다. `CONDITION_LABELS`의 키 타입 `NonNullable<Condition>`은 `Condition`에서 `null`만 뺀 네 값이다. `DEFAULT_ITEMS`는 방을 처음 만들 때 채울 항목의 시작값이고, `LIMITS`는 뒤의 입력 검사와 사진 처리에서 함께 쓸 최대값(방·항목·사진 수, 사진 바이트·픽셀 수, 메모 길이)을 모은다. 한도를 한곳에 두면 브라우저는 방을 10개까지 허용한다고 안내하는데 서버는 다른 수로 검사하는 어긋남을 막을 수 있다.

## 응답의 모양과 완료본의 모양을 구분한다

다음 블록을 **같은 `index.ts` 아래에 이어서** 작성한다.

```ts
export type InspectionKind = 'move_in' | 'move_out';
export type InspectionStatus = 'draft' | 'completed';
export interface User {
  id: string;
  email: string;
}
export interface PublicConfig {
  authMode: 'demo' | 'supabase';
  supabaseUrl?: string;
  supabaseAnonKey?: string;
}
export interface Stay {
  id: string;
  title: string;
  city: string;
  state: string;
  street: string;
  unit: string;
  zipCode: string;
  timeZone: string;
  archivedAt: string | null;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}
export interface CheckItem {
  id: string;
  stayId: string;
  roomId: string;
  name: string;
  sortOrder: number;
}
export interface Room {
  id: string;
  stayId: string;
  name: string;
  roomType: RoomType;
  sortOrder: number;
  items: CheckItem[];
}
export interface InspectionSummary {
  id: string;
  stayId: string;
  kind: InspectionKind;
  status: InspectionStatus;
  inspectionDate: string | null;
  editVersion: number;
  baselineReportId: string | null;
  reportCount: number;
  latestReportId: string | null;
  createdAt: string;
  updatedAt: string;
}
export interface Photo {
  id: string;
  clientUploadId: string;
  status: 'pending' | 'ready' | 'failed';
  storedMime: string | null;
  byteSize: number | null;
  width: number | null;
  height: number | null;
  uploadedAt: string;
  lastError: string | null;
}
export interface Observation {
  id: string;
  itemId: string;
  condition: Condition;
  notes: string;
  photos: Photo[];
}
export interface InspectionItem extends CheckItem {
  observation: Observation;
}
export interface InspectionRoom extends Omit<Room, 'items'> {
  items: InspectionItem[];
}
export interface CompletionIssue {
  code: string;
  message: string;
  observationId?: string;
  itemId?: string;
  roomId?: string;
}
export interface InspectionView {
  stay: Stay;
  inspection: InspectionSummary;
  rooms: InspectionRoom[];
  editable: boolean;
  completionIssues: CompletionIssue[];
}
export interface SnapshotItem {
  id: string;
  name: string;
  condition: Condition;
  notes: string;
  photos: Photo[];
}
export interface SnapshotRoom {
  id: string;
  name: string;
  roomType: RoomType;
  items: SnapshotItem[];
}
export interface InspectionSnapshot {
  inspectionId: string;
  kind: InspectionKind;
  inspectionDate: string | null;
  rooms: SnapshotRoom[];
}
export interface Baseline {
  reportId: string;
  reportVersion: number;
  inspection: InspectionSnapshot;
}
export interface ReportSnapshot {
  schemaVersion: 1;
  stay: Stay;
  capturedAt: string;
  current: InspectionSnapshot;
  baseline?: Baseline;
}
export interface ReportSummary {
  id: string;
  stayId: string;
  inspectionId: string;
  kind: InspectionKind;
  reportVersion: number;
  createdAt: string;
}
export interface Report extends ReportSummary {
  snapshot: ReportSnapshot;
}
export interface ShareLink {
  id: string;
  reportId: string;
  createdAt: string;
  expiresAt: string;
  revokedAt: string | null;
}
export interface StayDetail {
  stay: Stay;
  inspections: InspectionSummary[];
  reports: ReportSummary[];
}
export interface StaySetup {
  stay: Stay;
  rooms: Room[];
  inspection: InspectionSummary;
  editable: boolean;
}
export interface Comparison {
  stay: Stay;
  baseline: Baseline;
  current: InspectionSnapshot;
}
export interface ApiErrorBody {
  error: { code: string; message: string; details?: unknown; requestId?: string };
}

```

`interface`는 서버와 화면이 주고받을 객체의 형태를 정한다. `InspectionView`는 수정 가능한 점검 화면에 필요한 `stay`, `inspection`, `rooms`, `editable`, `completionIssues`를 묶는다. `ReportSnapshot`은 완료 시점의 `stay`와 `current` 점검 내용, 형식 번호 `schemaVersion`, 저장 시각 `capturedAt`, 퇴거 보고서일 때의 `baseline`을 담는다. 스냅샷은 어느 순간의 데이터를 통째로 복사해 둔 값이다. 아직 보고서를 저장하는 코드는 없다. 그래도 두 모양을 지금 구분해 두어야 뒤에서 초안을 고쳐도 과거 보고서가 바뀌지 않게 저장할 수 있다.

`InspectionItem extends CheckItem`은 기존 항목 필드에 `observation`을 더한다. `InspectionRoom extends Omit<Room, 'items'>`는 `Room`에서 `items`만 빼고, `items`를 `InspectionItem[]` 타입으로 다시 선언한다. `details?: unknown`의 `unknown`은 어떤 값이든 올 수 있어 쓰기 전에 종류를 확인해야 하는 타입이다. `InspectionKind = 'move_in' | 'move_out'`처럼 `|`로 이은 타입은 나열한 것 중 하나만 허용한다. `ReportSnapshot`의 `baseline?: Baseline`에서 `?`는 필드 자체가 없어도 된다는 뜻이며, 기준 보고서가 없는 입주 보고서를 이렇게 표현한다. 반면 `inspectionDate: string | null`은 필드는 늘 있지만 날짜가 아직 정해지지 않은 초안을 표현한다. 두 표기를 같은 뜻으로 쓰지 않는다.

TypeScript 타입은 컴파일할 때만 검사하고 실행 중에는 남지 않는다. 네트워크로 들어온 값은 실행 중에 따로 검사해야 하며, 다음 블록의 Zod 스키마가 그 검사를 맡는다.

## 입력을 검사하고 타입을 파생한다

다음 블록을 **같은 `index.ts` 아래에 이어서** 작성한다.

```ts
const shortText = (max: number) => z.string().trim().min(1, 'This field is required.').max(max);
export const stayFields = {
  title: shortText(80),
  city: shortText(80),
  state: z.enum(STATE_CODES),
  street: z.string().trim().max(160).default(''),
  unit: z.string().trim().max(30).default(''),
  zipCode: z
    .string()
    .trim()
    .regex(/^$|^\d{5}(-\d{4})?$/, 'Use a 5-digit ZIP code or ZIP+4.')
    .default(''),
  timeZone: z.string().refine((value) => {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: value }).format();
      return true;
    } catch {
      return false;
    }
  }, 'Choose a valid time zone.'),
};
export const createStaySchema = z
  .object({ ...stayFields, roomTypes: z.array(z.enum(ROOM_TYPES)).min(1).max(LIMITS.rooms) })
  .strict();
export const updateStaySchema = z
  .object({
    ...stayFields,
    street: z.string().trim().max(160),
    unit: z.string().trim().max(30),
    zipCode: z
      .string()
      .trim()
      .regex(/^$|^\d{5}(-\d{4})?$/, 'Use a 5-digit ZIP code or ZIP+4.'),
  })
  .partial()
  .strict();
export type CreateStayInput = z.input<typeof createStaySchema>;
export const observationSchema = z
  .object({
    condition: z.enum(CONDITIONS).nullable(),
    notes: z.string().trim().max(LIMITS.notes),
    expectedEditVersion: z.number().int().positive(),
  })
  .strict()
  .superRefine(({ condition, notes }, ctx) => {
    if (condition !== null && condition !== 'no_issue' && !notes.trim()) {
      ctx.addIssue({
        code: 'custom',
        path: ['notes'],
        message:
          condition === 'issue'
            ? 'Describe what you observed.'
            : 'Add a reason for this selection.',
      });
    }
  });
```

Zod는 실행 중에 값을 검사하는 라이브러리이다. `z.string()`, `z.object({...})`처럼 규칙을 만들고 `.trim()`, `.min(...)` 같은 메서드(객체에 딸린 함수)를 이어 붙이면, 그 규칙을 모두 적용하는 스키마가 된다. 스키마의 `parse(값)`은 규칙을 통과한 값을 돌려주고, 어긋나면 `ZodError`를 던진다. `safeParse(값)`은 오류를 던지는 대신 `success`가 참인지 거짓인지 담은 결과 객체를 돌려준다.

`const shortText = (max: number) => ...`는 화살표 함수로, `function` 키워드 없이 매개변수와 돌려줄 식을 적는 짧은 함수 표기이다. `shortText(80)`은 앞뒤 공백을 자른 문자열이 비어 있지 않고 80자를 넘지 않게 한다. 예를 들어 `shortText(80).parse('  Main apartment  ')`의 결과는 공백이 잘린 `'Main apartment'`이고, `'   '`은 공백을 자르면 빈 문자열이므로 `'This field is required.'` 오류가 된다. `z.enum(STATE_CODES)`는 미리 정한 주 코드 목록 중 하나만 받는다. 정규식은 문자열의 모양을 기호로 적은 패턴이다. ZIP 코드의 정규식 `/^$|^\d{5}(-\d{4})?$/`에서 `|` 왼쪽의 `^$`는 빈 문자열, 오른쪽은 숫자 다섯 개 뒤에 `-`와 숫자 네 개가 올 수도 있는 형식이다. 따라서 `''`, `'02110'`, `'02110-1234'`는 통과하고 `'2110'`은 `'Use a 5-digit ZIP code or ZIP+4.'`로 거부된다. `timeZone`은 `TIME_ZONES` 목록과 비교하지 않고, `Intl.DateTimeFormat`이 그 이름을 시간대로 받아들이는지로 검사한다. `Intl.DateTimeFormat`은 날짜를 지역·시간대에 맞춰 표시하는 JavaScript 기본 객체이며, 모르는 시간대 이름을 받으면 `RangeError`를 던진다. `try { ... } catch { ... }`는 `try` 안에서 오류가 던져져도 프로그램을 멈추지 않고 `catch` 블록을 실행하므로, 이 검사는 오류가 나면 `false`를 돌려준다. `TIME_ZONES`는 12회차의 입력 폼이 보여 줄 선택지로 쓰인다. `createStaySchema`는 `stayFields`와 방 종류 배열을 합쳐 새 기록 입력을 검사한다. `z.array(...).min(1).max(LIMITS.rooms)`이므로 방 종류를 하나도 고르지 않거나 11개 고른 입력은 허용되지 않는다. `.strict()`는 스키마에 없는 필드가 들어 있는 입력을 거부한다.

`updateStaySchema`는 `street`, `unit`, `zipCode`를 기본값 없이 다시 선언한 뒤 `.partial()`로 모든 필드를 선택 사항으로 만든다. 그래서 기존 기록의 일부 필드만 보낼 수 있다. 기본값을 남겨 두면 `{ title: 'x' }`만 보낸 수정 요청도 검사 결과가 `{ street: '', title: 'x' }`가 되어, 05회차의 `updateStay`가 기존 주소를 빈 값으로 덮어쓴다.

`street`, `unit`, `zipCode`에는 생성 시 기본값 `''`가 있다. 따라서 `CreateStayInput = z.input<typeof createStaySchema>`는 **검사 전 입력**의 타입을 스키마에서 꺼낸다. 예를 들어 새 기록 입력에서 `street`을 생략할 수 있고, 검사를 통과한 결과에는 기본값이 채워진다. 입력과 결과의 형태가 다를 수 있으므로 타입을 손으로 다시 적지 않고 스키마에서 파생한다. 스키마의 입력·출력 타입과 기본값의 관계는 [Zod 문서](https://zod.dev/api)에 나온다.

`observationSchema`의 `.nullable()`은 조건 값으로 `null`도 허용한다. 초안은 아직 선택하지 않은 항목을 저장할 수 있기 때문이다. `.superRefine()`은 조건과 메모를 **함께** 본다. `issue`면 관찰한 내용을, `not_applicable` 또는 `not_checked`면 그 이유를 요구하고 오류의 `path`를 `notes`로 지정한다. `null` 자체는 이 입력 검사에서 거부하지 않는다. 완료할 수 있는지는 아래 `observationProblem`과 뒤의 점검 서비스가 다시 확인한다. 여러 필드를 함께 검사하고 오류 위치를 지정하는 방식은 [Zod의 refinement 설명](https://zod.dev/api?id=superrefine)에 나온다.

## 날짜와 비교 결과를 함수로 고정한다

마지막 블록을 **같은 `index.ts` 아래에 이어서** 작성하면 `index.ts` 전체가 완성된다.

```ts
export function isValidDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T12:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}
export function todayInZone(timeZone: string, now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const value = (type: string) => parts.find((part) => part.type === type)?.value;
  return `${value('year')}-${value('month')}-${value('day')}`;
}
export function observationProblem(condition: Condition, notes: string): string | null {
  if (condition === null) return 'Choose a condition.';
  if (condition !== 'no_issue' && !notes.trim())
    return condition === 'issue'
      ? 'Describe what you observed.'
      : 'Add a reason for this selection.';
  return null;
}
export function conditionComparison(
  before: Condition,
  after: Condition,
): 'unrecorded' | 'unavailable' | 'changed' | 'review_notes' | 'same_selection' {
  if (before === null || after === null) return 'unrecorded';
  if (before === 'not_checked' || after === 'not_checked') return 'unavailable';
  if (before !== after) return 'changed';
  if (before === 'issue') return 'review_notes';
  return 'same_selection';
}
```

`isValidDate`는 먼저 정규식으로 `YYYY-MM-DD` 모양을 검사하고, `new Date(...)`로 만든 날짜를 다시 `YYYY-MM-DD`로 꺼내 입력과 비교한다. 정규식 `/^\d{4}-\d{2}-\d{2}$/`의 `.test(value)`는 문자열이 패턴에 맞으면 `true`를 돌려준다. `^`와 `$`는 문자열의 처음과 끝, `\d{4}`는 숫자 네 개를 뜻한다. `new Date(...)`에 넘긴 값처럼 백틱으로 감싼 템플릿 문자열은 `${...}` 자리에 값을 넣으므로, `value`가 `'2025-03-02'`이면 `'2025-03-02T12:00:00Z'`가 된다. `new Date(...)`가 날짜로 읽지 못하면 `getTime()`이 숫자가 아님을 뜻하는 `NaN`을 돌려주고, `Number.isFinite`가 이를 거짓으로 걸러 낸다. 예를 들어 13월은 `NaN`이 된다. `toISOString()`은 시각을 `'2025-03-02T12:00:00.000Z'` 같은 문자열로 바꾸고, `.slice(0, 10)`은 그 앞 10글자 `'2025-03-02'`만 남긴다. 형식만 맞는 `2025-02-30`은 Node.js의 `Date`가 3월 2일로 넘겨 해석하므로, 다시 꺼낸 값 `2025-03-02`가 입력과 달라 `false`가 된다.

`todayInZone`은 같은 시각이라도 시간대에 따라 날짜가 다르다는 점을 반영한다. `Intl.DateTimeFormat(...).formatToParts(now)`는 날짜를 연·월·일 조각으로 나눠 주고, `month: '2-digit'`은 1월을 `01`처럼 두 자리로 맞춘다. `parts.find((part) => part.type === type)`은 배열에서 조건 함수가 참을 돌려주는 첫 조각을 찾고, 없으면 `undefined`를 돌려준다. 뒤의 `?.value`는 찾은 조각이 있을 때만 `value`를 읽고, `undefined`이면 오류 없이 `undefined`가 된다. `now = new Date()`는 인자를 생략하면 현재 시각을 쓰는 기본 매개변수이며, 테스트는 고정된 시각을 넘겨 결과가 실행 시점에 따라 바뀌지 않게 한다. `2025-01-01T03:00:00Z`는 뉴욕에서 `2024-12-31`, 서울에서 `2025-01-01`이다. 서울은 `TIME_ZONES`의 선택지에 없지만, 테스트는 이 값으로 날짜 계산 함수의 시간대 경계를 확인한다. 뒤의 점검 서비스와 화면은 이 함수에 기록의 시간대를 넘겨 오늘 날짜를 계산한다. 그래서 점검 날짜의 기준이 사용자 컴퓨터의 시간대에 따라 바뀌지 않는다.

`observationProblem(null, ...)`은 `'Choose a condition.'`을 돌려준다. 메모가 필요한 조건에 빈 메모가 들어오면 `issue`일 때 `'Describe what you observed.'`, `not_applicable`·`not_checked`일 때 `'Add a reason for this selection.'`을 돌려준다. 이 선택에는 `조건 ? A : B` 형식의 삼항 연산자를 쓰며, 조건이 참이면 A, 거짓이면 B가 결과이다. 함수의 반환형 `string | null`에서 `null`은 문제가 없다는 뜻이다. 앞의 입력 스키마가 초안의 `null`을 허용하는 것과, 완료할 수 있는지 확인하는 이 함수가 `null`을 문제로 보는 것은 서로 다른 단계의 규칙이다.

`conditionComparison`은 조건 코드 두 개만으로 “수리됐다”거나 “같은 손상이다”라고 판정하지 않는다. 분기 순서도 결과를 정한다. 둘 중 하나가 `null`이면 `unrecorded`, 하나라도 `not_checked`이면 `unavailable`이다. 두 값이 다르면 `changed`이고, 둘 다 `issue`이면 메모를 직접 비교하도록 `review_notes`이다. 나머지 같은 선택은 `same_selection`이다. 따라서 `conditionComparison('issue', 'issue')`의 결과는 `same_selection`이 아니다.

## 값의 뜻을 테스트한다

프로젝트 루트에 `tests` 폴더를 만들고 다음 **전체 파일**을 `tests/contracts.test.ts`에 작성한다. 앞 회차의 workspace 설치가 끝나 있어야 `@rental-record/contracts` import가 연결된다.

```ts
import { describe, expect, it } from 'vitest';
import {
  conditionComparison,
  isValidDate,
  observationProblem,
  todayInZone,
} from '@rental-record/contracts';

describe('record meaning', () => {
  it('distinguishes an unrecorded item from an item that could not be inspected', () => {
    expect(observationProblem(null, 'Waiting for keys')).not.toBeNull();
    expect(observationProblem('not_checked', 'The door was locked.')).toBeNull();
    expect(observationProblem('no_issue', '')).toBeNull();
  });

  it('does not infer unchanged damage or a repair from two condition selections', () => {
    expect(conditionComparison('issue', 'issue')).toBe('review_notes');
    expect(conditionComparison('issue', 'no_issue')).toBe('changed');
    expect(conditionComparison('not_checked', 'no_issue')).toBe('unavailable');
    expect(conditionComparison(null, 'no_issue')).toBe('unrecorded');
  });
});

describe('dates', () => {
  it.each(['2025-02-29', '2025-02-30', '2025-13-01', '2025-2-01', 'invalid'])(
    'rejects the invalid calendar date %s',
    (date) => {
      expect(isValidDate(date)).toBe(false);
    },
  );

  it('accepts a leap day only in a leap year', () => {
    expect(isValidDate('2024-02-29')).toBe(true);
    expect(isValidDate('2025-02-28')).toBe(true);
  });

  it('calculates today in the property time zone at a UTC date boundary', () => {
    const instant = new Date('2025-01-01T03:00:00.000Z');
    expect(todayInZone('America/New_York', instant)).toBe('2024-12-31');
    expect(todayInZone('Asia/Seoul', instant)).toBe('2025-01-01');
  });
});
```

`describe`는 관련 사례를 묶고 `it`은 하나의 기대 동작을 적는다. `expect(...).toBe(...)`는 실제 결과와 예상 결과를 비교한다. `it.each([...])`는 다섯 개의 잘못된 날짜를 각각 시험하고, 테스트 이름의 `%s` 자리에 그 값을 넣는다. 이 파일은 선택하지 않은 상태와 점검 불가 상태, 같은 `issue`의 비교 결과, 윤일, 시간대 경계를 확인한다. 두 번째 사례의 이름은 계약 함수가 추론하지 않아야 할 뜻까지 적는다. 조건 코드만으로 손상·수리를 판정하지 않는다는 규칙을 테스트로 고정하면, 뒤의 API와 화면도 그 결과를 그대로 받아 쓴다.

Node.js 24와 앞 회차의 `npm ci`가 준비된 **프로젝트 루트**에서 다음을 실행한다. 환경 변수, DB, API 서버는 필요 없다.

```sh
npx vitest run tests/contracts.test.ts
npx tsc --noEmit -p tsconfig.tests.json
```

`npx`는 프로젝트의 `node_modules`에 설치된 도구 명령을 찾아 실행한다. `vitest run`은 파일 변경을 감시하지 않고 테스트를 한 번만 실행한 뒤 끝나며, `tsc --noEmit -p tsconfig.tests.json`은 테스트용 설정으로 타입만 검사한다. 예상 결과는 Vitest의 **1개 파일·9개 사례 통과**와 두 명령의 종료 코드 0이다. TypeScript 검사는 성공하면 보통 아무것도 출력하지 않는다. 첫 명령은 이 회차에 생긴 계약 테스트만 실행하므로, API 통합 테스트나 화면 테스트는 아직 확인 대상이 아니다.

이번 커밋의 변경 파일은 다음과 같다.

| 기준 커밋                                     | 추가                                                         | 수정 | 삭제 |
| --------------------------------------------- | ------------------------------------------------------------ | ---- | ---- |
| `feat(contracts): define rental record rules` | `packages/contracts/src/index.ts`, `tests/contracts.test.ts` | 없음 | 없음 |

코드와 검증을 마친 뒤 프로젝트 루트에서 이번 커밋을 만든다. 메시지는 기준 커밋과 같다.

```sh
git add packages/contracts/src/index.ts tests/contracts.test.ts
git diff --cached --check
git commit -m "feat(contracts): define rental record rules"
```

푸시는 10회차까지 하지 않는다. 다음 회차에서는 여기서 정한 기록·방·점검·보고서의 관계를 SQL 테이블과 제약으로 옮긴다.
