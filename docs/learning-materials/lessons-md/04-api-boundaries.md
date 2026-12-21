# 04. 요청을 저장 함수에 넘기기 전에 정리하기

기준 커밋: `feat(api): add validation errors and row mapping`

앞 회차에서 SQL과 `SqlClient`를 만들었다. 그런데 저장 함수마다 요청 본문을 그대로 받거나 DB의 `owner_id`, `edit_version`, `created_at`을 그대로 응답에 내보내면 입력 규칙과 권한 규칙이 서비스마다 달라진다. 그래서 **잘못된 입력과 DB 행을 모든 서비스가 같은 형태로 다루도록** 준비 함수를 먼저 만든다. 오류를 표현할 형식을 정하고, 입력을 검증하고, DB 행을 읽고 잠그며 응답 값으로 바꾸는 함수를 차례로 작성한다. 다음 회차의 기록 서비스가 이 함수들을 사용한다.

파일은 `errors.ts` → `validation.ts` → `rows.ts` 순서로 작성한다. 뒤의 두 파일이 `errors.ts`의 `HttpError`를 import하기 때문이다. 이것은 의존 관계에 맞춘 실습 순서이며, 커밋에는 파일별 입력 순서가 기록되지 않는다. 실행할 때의 순서는 다르다. 요청이 오면 입력 검증과 소유권 확인이 먼저 일어나고, 오류가 나면 오류 처리 함수가 마지막에 응답을 만든다. 이 커밋에는 API 라우트가 없으므로 이 HTTP 흐름은 09회차에서 완성된다.

## 오류에 이름과 상태를 붙인다

프로젝트 루트에서 `mkdir -p apps/api/src/services`를 실행한다. `apps/api/src/errors.ts`를 새로 만들고 다음 **전체 파일**을 작성한다.

```ts
import { randomUUID } from 'node:crypto';
import type { ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';

export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

export function assert(
  condition: unknown,
  status: number,
  code: string,
  message: string,
  details?: unknown,
): asserts condition {
  if (!condition) throw new HttpError(status, code, message, details);
}

export const errorHandler: ErrorRequestHandler = (error: unknown, _req, res, _next) => {
  const requestId = randomUUID();
  if (error instanceof HttpError) {
    res.status(error.status).json({
      error: { code: error.code, message: error.message, details: error.details, requestId },
    });
    return;
  }
  if (error instanceof ZodError) {
    res.status(422).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Check the highlighted fields.',
        details: error.issues,
        requestId,
      },
    });
    return;
  }
  const known = error as { code?: string; status?: number; type?: string };
  if (known.code === 'LIMIT_FILE_SIZE' || known.type === 'entity.too.large') {
    res.status(413).json({
      error: {
        code: 'FILE_TOO_LARGE',
        message: 'Choose a photo no larger than 10 MiB.',
        requestId,
      },
    });
    return;
  }
  if (known.code?.startsWith('LIMIT_')) {
    res.status(400).json({
      error: { code: 'INVALID_UPLOAD', message: 'Upload one photo at a time.', requestId },
    });
    return;
  }
  if (known.type === 'entity.parse.failed') {
    res.status(400).json({
      error: { code: 'INVALID_JSON', message: 'The request body is not valid JSON.', requestId },
    });
    return;
  }
  // Do not log request URLs: shared-report tokens are carried in the path.
  console.error('Request failed', {
    requestId,
    name: error instanceof Error ? error.name : 'UnknownError',
    code: known.code,
  });
  res.status(500).json({
    error: {
      code: 'INTERNAL_ERROR',
      message: 'The request could not be completed. Please try again.',
      requestId,
    },
  });
};
```

`class`는 같은 모양의 객체를 만드는 틀이고, `new HttpError(...)`처럼 `new`를 붙여 객체를 만든다. `extends Error`는 JavaScript 기본 오류 객체 `Error`의 동작을 물려받는다는 뜻이며, `constructor` 안의 `super(message)`가 그 `Error`에 메시지를 넘긴다. `HttpError`는 `Error`를 상속하면서 HTTP 상태, 코드, 메시지, 선택적인 상세 정보를 담는다. 생성자 매개변수 앞의 `public`은 같은 이름의 필드를 선언하고 값을 넣는 일을 한 번에 한다. 그래서 `error.status`, `error.code`, `error.details`를 바로 읽을 수 있다. 예를 들어 `new HttpError(404, 'NOT_FOUND', 'This record is not available.')`는 서비스가 기록을 찾지 못했다는 판단을 값 하나로 전달한다. `assert`의 `condition: unknown`은 어떤 값이든 받되 타입을 미리 가정하지 않는다는 뜻이고, 함수는 이 값을 참·거짓으로만 평가한다. 반환 타입 `asserts condition`은 함수가 오류 없이 끝났다면 그 조건이 참이라고 TypeScript에 알린다. 조건이 거짓이면 `HttpError`를 던지므로 호출자의 뒤 코드는 실행되지 않는다.

Express는 Node.js에서 HTTP 요청을 받아 처리 함수에 넘기는 서버 라이브러리이다. 09회차에서 API 앱을 만들 때 이 `errorHandler`를 마지막에 등록한다. 타입 `ErrorRequestHandler`는 매개변수가 `(error, req, res, next)` 네 개인 오류 처리 함수라는 뜻이다. Express는 앞의 처리 함수에서 오류가 나면 이 함수를 부른다. `req`는 들어온 요청, `res`는 보낼 응답이며, `res.status(404).json({...})`은 HTTP 상태 404와 JSON 본문으로 응답한다. 이 파일은 `req`와 `next`를 쓰지 않으므로 이름 앞에 `_`를 붙였다.

`errorHandler`도 오류를 `error: unknown`으로 받는다. JavaScript의 `throw`는 어떤 값이든 던질 수 있기 때문이다. 그래서 값이 그 클래스로 만든 객체인지 확인하는 `instanceof`로 `HttpError`와 `ZodError`를 구분한 뒤에야 해당 속성을 읽는다. `HttpError`의 `details?: unknown`은 상세 값이 없을 수도 있고, 있어도 형식을 미리 단정하지 않는다는 뜻이다. 응답 본문은 `{ error: { code, message, requestId } }` 모양이고, `HttpError`와 Zod 오류에는 `details`가 더해진다. `requestId`는 오류마다 Node.js `crypto`의 `randomUUID()`로 새로 만드는, 겹치지 않는 무작위 ID 문자열이다. 500 오류일 때는 서버 로그에도 같은 `requestId`가 남으므로 사용자가 본 오류와 로그를 맞춰 볼 수 있다. 예상하지 못한 오류에는 내부 메시지를 응답에 내보내지 않고 `INTERNAL_ERROR`를 사용한다. 코드의 주석대로, 공유 보고서 토큰이 URL 경로에 들어갈 수 있으므로 로그에는 요청 URL을 쓰지 않는다.

이 파일은 오류 처리 **함수를 정의**할 뿐이다. 아직 Express 앱에 등록되지 않았으므로 HTTP 요청을 보내 결과를 확인할 수 없다. 함수 끝부분의 `error as { code?: string; status?: number; type?: string }`는 런타임 검사가 아니라 타입 단언이다. `unknown` 값의 속성에 접근할 수 있게 해 주지만, 값이 실제로 그 모양인지는 보증하지 않는다. 그 뒤의 분기는 Zod 오류를 422 `VALIDATION_ERROR`로, multer의 `LIMIT_FILE_SIZE`와 본문 크기 초과 `entity.too.large`를 413 `FILE_TOO_LARGE`로, 그 밖의 `LIMIT_`로 시작하는 업로드 오류를 400 `INVALID_UPLOAD`로, 깨진 JSON `entity.parse.failed`를 400 `INVALID_JSON`으로 바꾼다. 어느 분기에도 맞지 않으면 500 `INTERNAL_ERROR`가 된다. 이 프로젝트에서 쓰는 상태 번호의 뜻은 다음과 같다. 400은 요청 형식이 잘못됐다는 뜻이고, 401은 로그인이 필요하다는 뜻이다. 403은 요청이 허용되지 않음(이 프로젝트에서는 허용하지 않은 호스트나 다른 사이트에서 온 요청), 404는 대상을 찾을 수 없음, 409는 현재 저장 상태와 충돌함을 뜻한다. 413은 보낸 본문이 너무 큼, 415는 지원하지 않는 파일 형식, 422는 형식은 맞지만 내용이 규칙에 맞지 않음, 429는 짧은 시간에 요청이 너무 많음을 뜻한다. 500은 서버 내부 오류, 503은 사진 저장소 같은 외부 서비스를 잠시 쓸 수 없음을 뜻한다. 이 가운데 403, 415, 429, 503은 뒤 회차의 요청 출처 검사, 사진 처리, 속도 제한에서 쓰인다.

## 외부 입력을 서비스 타입으로 바꾼다

`apps/api/src/services/validation.ts`를 새로 만들고 다음 **전체 파일**을 작성한다. 앞에서 만든 `HttpError`를 import한다.

```ts
import { z } from 'zod';
import { isValidDate, ROOM_TYPES } from '@rental-record/contracts';
import { HttpError } from '../errors.js';

export function parse<T>(schema: z.ZodType<T>, value: unknown, status = 400): T {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw new HttpError(
      status,
      'VALIDATION_ERROR',
      result.error.issues[0]?.message ?? 'Check the submitted values.',
      {
        fields: result.error.issues.map((issue) => ({
          field: issue.path.join('.'),
          message: issue.message,
        })),
      },
    );
  }
  return result.data;
}

export const uuid = z.string().uuid('Use a valid record ID.');
export const editVersion = z.number().int().positive();
export const versionBody = z.object({ expectedEditVersion: editVersion }).strict();
export const dateField = z
  .string()
  .refine(isValidDate, 'Use a valid date in YYYY-MM-DD format.')
  .nullable();
export const inspectionBody = z
  .object({ inspectionDate: dateField, expectedEditVersion: editVersion })
  .strict();
export const completeBody = z
  .object({ requestId: uuid, expectedEditVersion: editVersion })
  .strict();
export const moveOutBody = z
  .object({ baselineReportId: uuid, inspectionDate: dateField.optional() })
  .strict();
export const roomBody = z
  .object({
    name: z.string().trim().min(1).max(60),
    roomType: z.enum(ROOM_TYPES),
    expectedEditVersion: editVersion,
  })
  .strict();
export const roomNameBody = z
  .object({ name: z.string().trim().min(1).max(60), expectedEditVersion: editVersion })
  .strict();
export const itemBody = z
  .object({ name: z.string().trim().min(1).max(80), expectedEditVersion: editVersion })
  .strict();
export const shareBody = z
  .object({ expiresInDays: z.union([z.literal(1), z.literal(7), z.literal(30)]).default(7) })
  .strict();
export const deleteStayBody = z.object({ confirmationTitle: z.string() }).strict();
export const photoBody = z
  .object({
    clientUploadId: uuid,
    expectedEditVersion: z
      .string()
      .regex(/^[1-9]\d*$/)
      .transform(Number)
      .pipe(editVersion),
  })
  .strict();

export function listQuery(query: Record<string, unknown>) {
  const positive = z
    .string()
    .regex(/^[1-9]\d*$/, 'Use a positive page number.')
    .transform(Number);
  return parse(
    z
      .object({
        q: z.string().max(160).default(''),
        archived: z.enum(['true', 'false', 'all']).default('false'),
        page: positive.pipe(z.number().max(100000)).default(1),
        pageSize: positive.pipe(z.number().max(50)).default(20),
      })
      .strict(),
    query,
  );
}
```

`parse<T>(schema: z.ZodType<T>, value: unknown, status = 400): T`는 외부 값이 서비스 타입으로 바뀌는 지점이다. `unknown`은 요청에서 들어온 값에 아직 믿을 만한 타입이 없다는 뜻이다. `safeParse`가 성공하면 `result.data`를 `T`로 돌려주고, 실패하면 첫 문제의 메시지와 모든 문제의 `field`·`message`를 담은 `HttpError`를 던진다. `result.error.issues[0]?.message ?? 'Check the submitted values.'`는 첫 문제가 있으면 그 메시지를, 없으면 기본 문구를 쓴다. `issues.map((issue) => ({ ... }))`은 배열의 원소마다 함수를 실행해 그 결과로 새 배열을 만들며, 여기서는 문제 하나하나를 `{ field, message }` 객체로 바꾼다. `issue.path.join('.')`은 `['rooms', 0, 'name']` 같은 경로 배열을 점으로 이어 `'rooms.0.name'`으로 만든다. 예를 들어 `{ expectedEditVersion: 0 }`을 `versionBody`로 검사하면 `editVersion`의 양수 조건을 통과하지 못한다. 이때 던지는 오류는 상태 400, 코드 `VALIDATION_ERROR`이고, `details.fields`에는 `issue.path.join('.')`으로 만든 필드 이름 `expectedEditVersion`과 메시지가 들어간다. `T` 타입 값은 검사에 성공한 뒤에만 나온다. 기본 상태 코드는 400이고, 호출자가 세 번째 인자를 주면 바꿀 수 있다. 06회차의 점검 날짜·관찰 저장은 `422`를 넘긴다. `errorHandler`의 `ZodError` 분기는 이와 별개로, `parse`를 거치지 않고 스키마의 `.parse()`가 직접 던진 오류를 받는다. 09회차 데모 로그인의 `loginSchema.parse(req.body)`가 그런 경우이다.

`versionBody`는 객체 안에 양의 정수 버전이 있어야 한다. `.strict()`는 스키마에 없는 키를 거부한다. 따라서 버전 하나만 받기로 한 요청에 다른 필드가 섞이면 저장 함수까지 전달되지 않는다. `dateField`의 `.nullable()`은 `null`을 허용하지만 `.optional()`과 달리 필드 자체를 생략해도 된다는 뜻은 아니다. `inspectionBody`는 날짜 값을 필수 필드로 받고 그 값이 `null`일 수 있다. `moveOutBody`의 `inspectionDate: dateField.optional()`은 그 필드의 생략도 허용한다. 날짜 문자열 자체는 02회차의 `isValidDate`가 검사한다. `completeBody`의 `requestId`는 같은 완료 시도를 알아보기 위한 UUID이며, 06회차에서 같은 요청이 다시 왔을 때 보고서를 하나만 만드는 데 쓰인다. 방·항목 이름은 앞뒤 공백을 지운 뒤 방은 60자, 항목은 80자까지 받는다. `shareBody`의 `z.union([...])`은 나열한 스키마 중 하나에 맞으면 통과시키고, `z.literal(7)`은 정확히 숫자 7만 받는다. 그래서 `expiresInDays`는 숫자 1·7·30 중 하나만 받고, 생략하면 `.default(7)`로 7일이 된다. 문자열 `'7'`은 `z.literal(7)`과 맞지 않으므로 거부된다. `deleteStayBody`는 삭제를 확인하는 제목 문자열 `confirmationTitle`을 받는다.

`photoBody`는 사진 업로드 요청의 폼 필드를 검사한다. 파일과 함께 보내는 폼의 필드 값은 모두 문자열이므로 버전도 `'3'` 같은 문자열로 들어온다. 정규식 `/^[1-9]\d*$/`로 양의 정수 모양을 확인하고 `.transform(Number)`로 숫자로 바꾼 뒤 `.pipe(editVersion)`으로 한 번 더 검증한다. `listQuery`도 쿼리 문자열(주소의 `?` 뒤에 붙는 `page=2&pageSize=20` 같은 조건)의 `page`, `pageSize`를 같은 방식으로 숫자로 바꾸며 기본값을 준다. 기본 `page`는 1, `pageSize`는 20이고 `pageSize`는 50을 넘을 수 없다. `archived`의 기본값은 `'false'`이다. 쿼리 값을 바로 `Number`로 바꾸면 `Number('')`가 `0`이 되는 것처럼 빈 입력이 숫자로 둔갑하므로, 문자열 형식을 먼저 제한한다.

## DB 행과 응답 값을 구분한다

`apps/api/src/services/rows.ts`를 새로 만든다. 아래 세 TypeScript 블록을 **하나의 파일에 위에서부터 순서대로** 붙이면 이 커밋의 전체 파일이 된다. 먼저 DB가 반환할 행의 타입을 적는다.

```ts
import type { SqlClient } from '../db.js';
import { HttpError } from '../errors.js';

export type DbTime = Date | string;
export type Condition = 'no_issue' | 'issue' | 'not_applicable' | 'not_checked' | null;
export type RoomType =
  'living_room' | 'bedroom' | 'kitchen' | 'bathroom' | 'hallway' | 'laundry' | 'other';
export type InspectionKind = 'move_in' | 'move_out';

export interface StayRow {
  id: string;
  owner_id: string;
  title: string;
  city: string;
  state: string;
  street: string;
  unit: string;
  zip_code: string;
  time_zone: string;
  archived_at: DbTime | null;
  deleted_at: DbTime | null;
  created_at: DbTime;
  updated_at: DbTime;
}
export interface RoomRow {
  id: string;
  stay_id: string;
  name: string;
  room_type: RoomType;
  sort_order: number;
}
export interface ItemRow {
  id: string;
  stay_id: string;
  room_id: string;
  name: string;
  sort_order: number;
}
export interface InspectionRow {
  id: string;
  stay_id: string;
  kind: InspectionKind;
  status: 'draft' | 'completed';
  inspection_date: DbTime | null;
  edit_version: number;
  baseline_report_id: string | null;
  created_at: DbTime;
  updated_at: DbTime;
  report_count?: number | string;
  latest_report_id?: string | null;
}
export interface ObservationRow {
  id: string;
  stay_id: string;
  inspection_id: string;
  item_id: string;
  condition: Condition;
  notes: string;
  updated_at: DbTime;
}
export interface PhotoRow {
  id: string;
  stay_id: string;
  observation_id: string;
  client_upload_id: string;
  source_sha256: string;
  storage_key: string;
  preview_key: string;
  status: 'pending' | 'ready' | 'failed';
  stored_mime: string;
  byte_size: number | null;
  width: number | null;
  height: number | null;
  uploaded_at: DbTime;
  removed_at: DbTime | null;
  last_error: string | null;
}
export interface ReportRow {
  id: string;
  stay_id: string;
  inspection_id: string;
  kind: InspectionKind;
  report_version: number;
  source_edit_version: number;
  request_id: string;
  snapshot: import('@rental-record/contracts').ReportSnapshot;
  created_at: DbTime;
}
export interface ShareRow {
  id: string;
  stay_id: string;
  report_id: string;
  token_hash: string;
  created_at: DbTime;
  expires_at: DbTime;
  revoked_at: DbTime | null;
}
```

`StayRow`의 `owner_id`, `zip_code`처럼 밑줄이 있는 이름은 SQL 열 이름을 그대로 반영한다. 이 인터페이스는 DB에서 받는 값의 모양을 TypeScript에 설명하며 DB 값을 런타임에 검증하지는 않는다. `DbTime = Date | string`은 DB 드라이버(DB에 접속해 SQL을 보내는 라이브러리, 여기서는 `pg`와 PGlite)에 따라 시간 값이 `Date` 객체나 문자열로 올 수 있다는 뜻이다. `archived_at: DbTime | null`은 값이 없는 상태를 열 타입에 포함한다. `InspectionRow`의 `report_count?`는 보고서 수를 함께 조회한 경우에만 붙는 선택적 열이며, `number | string`을 모두 받는다. 반면 `edit_version: number`는 점검 행에 항상 필요한 열이다. `ReportRow`의 `snapshot` 타입 `import('@rental-record/contracts').ReportSnapshot`은 파일 위에 import 문을 따로 두지 않고 타입 자리에서 바로 계약의 타입을 가져오는 문법이다.

다음 블록을 같은 파일 아래에 붙인다. DB 행을 API에서 쓰는 응답 객체로 바꾸는 부분이다.

```ts
export const iso = (value: DbTime) =>
  value instanceof Date ? value.toISOString() : new Date(value).toISOString();
export const nullableIso = (value: DbTime | null) => (value === null ? null : iso(value));
export const dateOnly = (value: DbTime | null) =>
  value === null ? null : (value instanceof Date ? value.toISOString() : value).slice(0, 10);

export function stayView(row: StayRow) {
  return {
    id: row.id,
    title: row.title,
    city: row.city,
    state: row.state,
    street: row.street,
    unit: row.unit,
    zipCode: row.zip_code,
    timeZone: row.time_zone,
    archivedAt: nullableIso(row.archived_at),
    deletedAt: nullableIso(row.deleted_at),
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  };
}
export function inspectionView(row: InspectionRow) {
  return {
    id: row.id,
    stayId: row.stay_id,
    kind: row.kind,
    status: row.status,
    inspectionDate: dateOnly(row.inspection_date),
    editVersion: row.edit_version,
    baselineReportId: row.baseline_report_id,
    reportCount: Number(row.report_count ?? 0),
    latestReportId: row.latest_report_id ?? null,
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  };
}
export function itemView(row: ItemRow) {
  return {
    id: row.id,
    stayId: row.stay_id,
    roomId: row.room_id,
    name: row.name,
    sortOrder: row.sort_order,
  };
}
export function photoView(row: PhotoRow) {
  return {
    id: row.id,
    clientUploadId: row.client_upload_id,
    status: row.status,
    storedMime: row.stored_mime,
    width: row.width,
    height: row.height,
    byteSize: row.byte_size,
    uploadedAt: iso(row.uploaded_at),
    lastError: row.last_error,
  };
}
export function reportView(row: ReportRow) {
  return { ...reportSummary(row), snapshot: row.snapshot };
}
export function reportSummary(row: ReportRow) {
  return {
    id: row.id,
    stayId: row.stay_id,
    inspectionId: row.inspection_id,
    kind: row.kind,
    reportVersion: row.report_version,
    createdAt: iso(row.created_at),
  };
}
export function shareView(row: ShareRow) {
  return {
    id: row.id,
    reportId: row.report_id,
    createdAt: iso(row.created_at),
    expiresAt: iso(row.expires_at),
    revokedAt: nullableIso(row.revoked_at),
  };
}
```

`iso`는 `Date`면 `toISOString()`을 부르고, 문자열이면 `new Date(value)`를 거쳐 `'2026-09-15T12:00:00.000Z'` 같은 ISO 형식 시각으로 바꾼다. `nullableIso`는 `null`을 그대로 두고 값이 있을 때만 `iso`를 호출한다. `dateOnly`는 `null`이면 그대로 두고, `Date`면 `toISOString()`으로 바꾼 뒤 앞 10글자만 남겨 `YYYY-MM-DD`를 만든다. 03회차에서 `pg`와 PGlite가 `date` 열(형식 번호 1082)을 문자열 그대로 돌려주게 했으므로, 보통은 `'2026-09-15'` 같은 문자열이 그대로 들어온다. `inspection_date`는 SQL의 `date`, `created_at`은 `timestamptz`였으므로 하나는 달력 날짜, 다른 하나는 시각으로 응답한다. 이 함수들은 DB에서 **유효한** 날짜 값이 온다고 전제한다. 잘못된 문자열이면 `toISOString()`에서 `RangeError`가 날 수 있으므로 날짜 유효성 검사로 취급하지 않는다.

`stayView`는 `zip_code`를 `zipCode`로, `inspectionView`는 `edit_version`을 `editVersion`으로 바꾼다. 응답 객체에는 `owner_id`가 포함되지 않는다. `report_count ?? 0`은 03회차의 `rowCount ?? 0`처럼 값이 없을 때만 0을 사용하고, 그 결과를 `Number(...)`로 바꿔 응답의 `reportCount`를 숫자로 만든다. 예를 들어 DB가 `'2'`라는 문자열을 주면 `2`가, 열이 없으면 `0`이 된다. `reportView`의 `{ ...reportSummary(row), snapshot: row.snapshot }`는 요약 객체의 속성을 펼친 뒤 스냅샷을 덧붙인다. 행 타입과 응답 변환을 나누면 SQL 열 이름이나 `owner_id` 같은 내부 값이 응답에 섞이지 않는다.

## 소유권을 확인하고 수정 가능한 초안을 찾는다

같은 `rows.ts`의 맨 아래에 마지막 블록을 붙인다.

```ts
export async function ownedStay(
  tx: SqlClient,
  userId: string,
  stayId: string,
  lock = false,
  allowDeleted = false,
) {
  const { rows } = await tx.query<StayRow>(
    `SELECT * FROM app.stays WHERE id = $1 AND owner_id = $2 ${lock ? 'FOR UPDATE' : ''}`,
    [stayId, userId],
  );
  const stay = rows[0];
  if (!stay || (stay.deleted_at && !allowDeleted))
    throw new HttpError(404, 'NOT_FOUND', 'This record is not available.');
  return stay;
}

export async function lockInspection(tx: SqlClient, userId: string, inspectionId: string) {
  const found = await tx.query<{ stay_id: string }>(
    'SELECT stay_id FROM app.inspections WHERE id = $1',
    [inspectionId],
  );
  if (!found.rows[0]) throw new HttpError(404, 'NOT_FOUND', 'This inspection is not available.');
  const stay = await ownedStay(tx, userId, found.rows[0].stay_id, true);
  const result = await tx.query<InspectionRow>(
    'SELECT * FROM app.inspections WHERE id = $1 AND stay_id = $2 FOR UPDATE',
    [inspectionId, stay.id],
  );
  if (!result.rows[0]) throw new HttpError(404, 'NOT_FOUND', 'This inspection is not available.');
  return { stay, inspection: result.rows[0] };
}

export function editable(stay: StayRow, inspection: InspectionRow, expectedEditVersion: number) {
  if (stay.archived_at)
    throw new HttpError(409, 'RECORD_ARCHIVED', 'Unarchive this record before making changes.');
  if (inspection.status !== 'draft')
    throw new HttpError(409, 'RECORD_COMPLETED', 'Open a new version before making changes.');
  if (inspection.edit_version !== expectedEditVersion) {
    throw new HttpError(
      409,
      'VERSION_CONFLICT',
      'This record was updated elsewhere. Your changes have not been saved.',
      { currentEditVersion: inspection.edit_version },
    );
  }
}

export async function bumpVersion(tx: SqlClient, inspectionId: string) {
  const result = await tx.query<{ edit_version: number }>(
    'UPDATE app.inspections SET edit_version = edit_version + 1, updated_at = now() WHERE id = $1 RETURNING edit_version',
    [inspectionId],
  );
  await tx.query(
    'UPDATE app.stays SET updated_at = now() WHERE id = (SELECT stay_id FROM app.inspections WHERE id = $1)',
    [inspectionId],
  );
  return result.rows[0]!.edit_version;
}

export async function structureEditable(
  tx: SqlClient,
  stay: StayRow,
  inspection: InspectionRow,
  expectedEditVersion: number,
) {
  editable(stay, inspection, expectedEditVersion);
  const result = await tx.query<{ count: string }>(
    'SELECT count(*) AS count FROM app.reports WHERE stay_id = $1',
    [stay.id],
  );
  if (Number(result.rows[0]!.count))
    throw new HttpError(
      409,
      'STRUCTURE_FROZEN',
      'Rooms and items are fixed after the first report.',
    );
}
```

`SELECT * FROM app.stays WHERE ...`는 `app.stays` 테이블에서 `WHERE` 조건에 맞는 행을 모든 열(`*`)과 함께 읽는 SQL이다. `ownedStay`의 SQL은 `id = $1 AND owner_id = $2`를 함께 검사한다. `tx.query<StayRow>(..., [stayId, userId])`의 `<StayRow>`는 조회 결과의 행 타입이고, `$1`, `$2`는 전달한 값이 들어갈 자리이다. 값을 SQL 문자열에 직접 이어 붙이지 않고 배열로 따로 넘기므로, 사용자가 보낸 문자열이 SQL 명령으로 해석되지 않는다. 소유자가 아니거나 기록이 없으면 같은 404 `NOT_FOUND`를 던지므로, 응답만으로는 다른 사용자의 기록이 있는지 알 수 없다. `deleted_at`이 있는 행도 기본적으로 거부하며, `allowDeleted`가 참일 때만 예외로 둔다. SQL 문자열의 `FOR UPDATE`는 `lock`이 참일 때 추가된다. `FOR UPDATE`로 읽은 행은 지금 트랜잭션이 끝날 때까지 잠긴다. 다른 트랜잭션이 같은 행을 고치거나 `FOR UPDATE`로 읽으려 하면 앞의 트랜잭션이 끝날 때까지 기다린다. 그래서 같은 기록을 두 요청이 동시에 고쳐도 한 요청씩 차례로 처리된다.

`lockInspection`은 점검에서 `stay_id`를 찾고, 해당 기록의 소유권을 **잠금과 함께** 확인한 뒤 점검 행도 잠근다. `tx`는 03회차의 `transaction` 콜백이 받는 `SqlClient`이다. 잠금은 트랜잭션이 끝날 때까지 유지되므로, 뒤의 서비스가 같은 트랜잭션 안에서 이 함수를 부르고 이어서 수정해야 의미가 있다. 이 함수는 잠그고 확인할 뿐 수정하지 않는다.

`editable`은 수정 전에 세 조건을 차례로 확인한다. 보관된 기록이면 `RECORD_ARCHIVED`, 점검이 `draft`가 아니면 `RECORD_COMPLETED`, 클라이언트(요청을 보낸 브라우저 화면)가 본 `expectedEditVersion`이 현재 `edit_version`과 다르면 `VERSION_CONFLICT`를 모두 409 상태로 던진다. 다른 탭에서 먼저 저장해 버전이 바뀐 경우 `VERSION_CONFLICT`의 `details.currentEditVersion`에 현재 버전이 담긴다. 예를 들어 두 탭이 모두 버전 3을 보고 있다가 한 탭이 먼저 저장해 버전이 4가 되면, 다른 탭은 여전히 `expectedEditVersion: 3`을 보내므로 저장이 거부된다. 편집하는 동안 행을 잠가 두지 않고 저장할 때만 버전을 비교하므로 낙관적 버전 검사라고 부른다. 이 검사는 오래된 화면의 값이 새 작업을 덮어쓰지 못하게 하며, 01회차 명세의 완료 조건 “A stale edit cannot overwrite newer work from another tab.”에 대응한다. `bumpVersion`은 데이터를 바꾼 뒤에 호출해 점검의 `edit_version`을 1 올리고 기록의 `updated_at`도 갱신한 다음, 새 버전 번호를 돌려준다. **검사와 갱신은 뒤의 서비스에서 같은 트랜잭션으로 묶어야 한다.**

`structureEditable`은 `editable`을 통과한 뒤 그 기록의 보고서 수를 조회하고, 보고서가 한 개라도 있으면 `STRUCTURE_FROZEN`을 던진다. 완료된 보고서가 참조하는 방·항목 구조가 나중에 바뀌지 않게 하는 조건이다. `SELECT count(*) AS count`는 조건에 맞는 행의 수를 세어 `count`라는 열 하나로 돌려준다. PostgreSQL 연결(`pg`)은 이 수를 문자열로, PGlite는 숫자로 돌려주므로 `Number(...)`로 숫자로 맞춘 뒤 0인지 확인한다. `Number(result.rows[0]!.count)`의 `!`는 결과 행이 있다고 TypeScript에 알리는 단언이며, 없을 때의 런타임 처리를 추가하지는 않는다.

다음 회차의 서비스는 작업에 맞는 함수를 골라 쓴다. 기록 생성은 `parse`로 입력을 검사한 뒤 새 행을 저장한다. 방 구조 수정은 소유권과 버전, 보고서 생성 여부를 확인한 뒤 변경한다. 조회 결과는 해당 `*View` 함수로 응답 값을 만든다. 도중에 던진 `HttpError`는 나중에 등록할 `errorHandler`가 응답으로 바꾼다. 이 커밋만으로는 이 요청 흐름을 실제로 실행할 수 없다.

## API 타입을 확인한다

Node.js 24와 앞 회차에서 설치한 의존성을 사용한다. 프로젝트 루트에서 다음 명령을 실행한다. DB 서버, 환경 변수, 브라우저는 필요하지 않다.

```sh
node --version
npx tsc --noEmit -p apps/api/tsconfig.json
```

예상 결과는 Node.js `v24` 표시와 타입 검사 종료 코드 0이다. `--noEmit`은 JavaScript 파일을 생성하지 않는다. `apps/api/tsconfig.json`은 API 소스뿐 아니라 공유 계약과 `scripts/*.ts`도 포함한다. 이 검사는 함수 사이의 타입 관계만 확인하고, 실제 DB 행 값이나 HTTP 응답은 실행하지 않는다. 이 커밋에는 새 테스트 파일도 라우트도 없으므로 API 호출 테스트와 화면 검사는 이 단계의 통과 조건이 아니다.

| 기준 커밋                                          | 추가                                                                                             | 수정 | 삭제 |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------ | ---- | ---- |
| `feat(api): add validation errors and row mapping` | `apps/api/src/errors.ts`, `apps/api/src/services/validation.ts`, `apps/api/src/services/rows.ts` | 없음 | 없음 |

타입 검사를 마친 뒤 프로젝트 루트에서 커밋한다. 메시지는 기준 커밋과 같은 `feat(api): add validation errors and row mapping`을 쓴다.

```sh
git add apps/api/src/errors.ts apps/api/src/services/validation.ts apps/api/src/services/rows.ts
git diff --cached --check
git commit -m "feat(api): add validation errors and row mapping"
```

푸시는 아직 하지 않는다. 다음 회차에서는 이 함수들을 이용해 기록·방·항목을 만들고 수정하는 서비스를 작성한다.
