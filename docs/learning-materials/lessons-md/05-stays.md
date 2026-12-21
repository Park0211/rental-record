# 05. 기록을 만들고 체크리스트 구조를 바꾸기

기준 커밋: `feat(stays): manage records rooms and checklist items`

사용자가 새 기록의 제목과 방 종류를 제출했을 때 `stays` 행 하나만 저장하면 점검을 시작할 수 없다. 입주 점검, 방, 기본 항목, 항목별 관찰 행까지 함께 만들어져야 한다. 방·항목을 고칠 때도 소유자인지, 아직 고칠 수 있는 초안인지를 먼저 확인해야 한다. 그래서 이 회차의 함수는 **어떤 조건을 먼저 확인하고 무엇을 한 트랜잭션에 묶는지**를 기준으로 작성한다. 앞 회차의 입력 스키마와 DB 행 도움 함수를 가져와 한 서비스 파일에 생성·조회·변경 함수를 모은다. 다음 회차의 점검 서비스는 여기서 만든 입주 점검과 관찰 행을 사용한다.

이 커밋에서 추가하는 파일은 `apps/api/src/services/stays.ts` 하나이다. 아래 네 TypeScript 블록을 **같은 파일에 순서대로** 작성하면 기준 커밋의 전체 파일이 된다. 작성 순서는 기본 구조 생성 → 조회·기록 수정 → 방·항목 변경 → 삭제·보관이다. 블록 분할은 작성과 읽기를 돕기 위한 것이며, Git은 커밋 안에서 함수를 입력한 실제 순서를 알려 주지 않는다.

## 기록과 첫 입주 점검을 함께 만든다

프로젝트 루트에서 `apps/api/src/services/stays.ts`를 새로 만든다. 먼저 import와 조회용 도움 함수, `insertRoom`, `createStay`를 아래 **첫 번째 블록**으로 작성한다.

```ts
import { randomUUID } from 'node:crypto';
import {
  DEFAULT_ITEMS,
  ROOM_LABELS,
  LIMITS,
  createStaySchema,
  updateStaySchema,
  type CreateStayInput,
} from '@rental-record/contracts';
import type { Database, SqlClient } from '../db.js';
import type { PhotoStorage } from '../storage.js';
import { HttpError } from '../errors.js';
import { parse } from './validation.js';
import {
  bumpVersion,
  inspectionView,
  itemView,
  ownedStay,
  reportSummary,
  stayView,
  structureEditable,
  type StayRow,
  type RoomRow,
  type ItemRow,
  type InspectionRow,
  type RoomType,
  type ReportRow,
  type PhotoRow,
} from './rows.js';

export async function roomsForStay(tx: SqlClient, stayId: string) {
  const rooms = await tx.query<RoomRow>(
    'SELECT * FROM app.rooms WHERE stay_id = $1 ORDER BY sort_order, id',
    [stayId],
  );
  const items = await tx.query<ItemRow>(
    'SELECT * FROM app.check_items WHERE stay_id = $1 ORDER BY sort_order, id',
    [stayId],
  );
  return rooms.rows.map((room) => ({
    id: room.id,
    stayId: room.stay_id,
    name: room.name,
    roomType: room.room_type,
    sortOrder: room.sort_order,
    items: items.rows.filter((item) => item.room_id === room.id).map(itemView),
  }));
}

export async function inspectionsForStay(tx: SqlClient, stayId: string) {
  const result = await tx.query<InspectionRow>(
    `SELECT i.*,
    (SELECT count(*) FROM app.reports r WHERE r.inspection_id = i.id) AS report_count,
    (SELECT id FROM app.reports r WHERE r.inspection_id = i.id ORDER BY report_version DESC LIMIT 1) AS latest_report_id
    FROM app.inspections i WHERE i.stay_id = $1 ORDER BY kind`,
    [stayId],
  );
  return result.rows;
}

async function insertRoom(
  tx: SqlClient,
  stayId: string,
  inspectionId: string,
  name: string,
  roomType: RoomType,
  sortOrder: number,
) {
  const roomId = randomUUID();
  await tx.query(
    'INSERT INTO app.rooms (id,stay_id,name,room_type,sort_order) VALUES ($1,$2,$3,$4,$5)',
    [roomId, stayId, name, roomType, sortOrder],
  );
  for (const [index, itemName] of DEFAULT_ITEMS[roomType].entries()) {
    const itemId = randomUUID();
    await tx.query(
      'INSERT INTO app.check_items (id,stay_id,room_id,name,sort_order) VALUES ($1,$2,$3,$4,$5)',
      [itemId, stayId, roomId, itemName, index],
    );
    await tx.query(
      'INSERT INTO app.observations (id,stay_id,inspection_id,item_id) VALUES ($1,$2,$3,$4)',
      [randomUUID(), stayId, inspectionId, itemId],
    );
  }
  return roomId;
}

export async function createStay(db: Database, userId: string, input: CreateStayInput) {
  const data = parse(createStaySchema, input);
  if (
    data.roomTypes.reduce((count, type) => count + DEFAULT_ITEMS[type].length, 0) > LIMITS.items
  ) {
    throw new HttpError(422, 'ITEM_LIMIT', `A record can have up to ${LIMITS.items} items.`);
  }
  return db.transaction(async (tx) => {
    const stayId = randomUUID();
    const inspectionId = randomUUID();
    const result = await tx.query<StayRow>(
      `INSERT INTO app.stays
      (id,owner_id,title,city,state,street,unit,zip_code,time_zone) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [
        stayId,
        userId,
        data.title,
        data.city,
        data.state,
        data.street,
        data.unit,
        data.zipCode,
        data.timeZone,
      ],
    );
    const inspection = await tx.query<InspectionRow>(
      "INSERT INTO app.inspections (id,stay_id,kind) VALUES ($1,$2,'move_in') RETURNING *",
      [inspectionId, stayId],
    );
    const counts: Partial<Record<RoomType, number>> = {};
    for (const [index, type] of data.roomTypes.entries()) {
      counts[type] = (counts[type] ?? 0) + 1;
      const suffix =
        data.roomTypes.filter((value) => value === type).length > 1 ? ` ${counts[type]}` : '';
      await insertRoom(tx, stayId, inspectionId, ROOM_LABELS[type] + suffix, type, index);
    }
    return { stay: stayView(result.rows[0]!), inspection: inspectionView(inspection.rows[0]!) };
  });
}
```

`CreateStayInput`은 02회차의 `createStaySchema`에서 파생된 입력 타입이다. 함수의 매개변수 타입을 붙였어도 런타임 요청 값이 안전하다는 뜻은 아니므로 `parse(createStaySchema, input)`으로 다시 확인한다. `roomTypes`는 1개 이상, 방은 최대 `LIMITS.rooms`인 10개여야 한다. 이어서 `reduce`로 선택한 각 방의 `DEFAULT_ITEMS[type].length`를 더해 항목 총수가 `LIMITS.items`인 60개를 넘는지 확인한다. 방 수 제한만 지키고 항목이 많은 방을 여러 개 고르면 전체 항목 제한을 넘을 수 있기 때문이다. 예를 들어 기본 항목이 8개인 `kitchen`을 8개 고르면 64개가 되어 422 `ITEM_LIMIT`로 거부된다. `reduce((count, type) => count + ..., 0)`은 0에서 시작해 배열 원소마다 함수를 불러 값을 누적하고, 마지막 누적값을 돌려준다. 이 검사는 트랜잭션을 열기 전에 끝난다.

`createStay`는 `db.transaction(async (tx) => { ... })` 안에서 기록 → `move_in` 점검 → 방 → 항목 → 관찰 순서로 저장한다. 중간의 `INSERT`가 하나라도 실패하면 트랜잭션 전체가 되돌아가므로, 입주 점검 없이 방만 남는 상태가 생기지 않는다. `INSERT INTO app.stays (id, owner_id, ...) VALUES ($1, $2, ...)`는 괄호 안의 열 순서대로 값을 넣어 새 행을 만드는 SQL이다. 끝의 `RETURNING *`는 방금 만든 행을 돌려주며, `stayView`와 `inspectionView`가 DB 열 이름을 응답용 이름으로 바꾼다. `owner_id`에는 전달받은 `userId`가 들어간다. 입주 점검은 `kind`만 넣어 만들므로 03회차 SQL의 기본값에 따라 `status`는 `draft`, `edit_version`은 1에서 시작한다. 관찰 행도 `condition` 없이 만들어지므로 처음에는 `NULL`이고 메모는 `''`이다.

SQL의 `$1`, `$2`는 값이 들어갈 자리이고, 바로 뒤 배열의 첫째·둘째 값이 각각 대응한다. 예를 들어 기록 `INSERT`의 `$1`은 새 `stayId`, `$2`는 `userId`이다. 값은 SQL 문자열에 직접 이어 붙이지 않고 `tx.query`의 두 번째 인자로 전달한다. `async` 함수는 `Promise`를 반환하고, `await`는 각 쿼리가 끝나기를 기다린 뒤 다음 줄로 넘어가게 한다. 그래서 방 행이 저장된 뒤에야 그 방의 항목을 저장한다. `for (const [index, type] of data.roomTypes.entries())`는 선택한 방 종류와 순서를 함께 받는다. 배열의 `.entries()`는 `[번호, 값]` 쌍을 차례로 내준다. `counts`는 종류별로 지금까지 만든 방 수를 세고, `suffix`는 같은 종류가 둘 이상 선택됐을 때만 번호를 붙인다. `roomTypes`가 `['bedroom', 'bedroom']`이면 방 이름은 `Bedroom 1`, `Bedroom 2`가 되고, 침실이 하나뿐이면 `Bedroom`이 된다. 침실의 기본 항목은 6개이므로 이 경우 항목 12개와 관찰 행 12개를 만든다. `insertRoom` 안의 `for...of`는 각 기본 항목을 순서 번호와 함께 저장하고, 항목마다 입주 점검의 관찰 행을 하나씩 만든다.

첫 블록의 `roomsForStay`는 해당 기록의 방과 항목을 각각 조회한 뒤 `room_id`로 묶는다. `inspectionsForStay`는 점검 행을 읽으며 보고서 수와 마지막 보고서 ID를 함께 조회한다. `SELECT` 목록 안의 괄호 속 조회는 하위 쿼리이다. 점검 행 `i`마다 그 점검의 보고서 수와 `report_version`이 가장 큰 보고서의 ID를 따로 조회해, `AS` 뒤의 이름 `report_count`, `latest_report_id`로 결과 열에 붙인다. `i`, `r`은 테이블에 붙인 짧은 별명이다. 두 함수는 아래 조회·설정 응답에서 쓰지만, 뒤 함수에서 이 이름을 만나기 전에 역할을 먼저 읽도록 파일 앞쪽에 두었다. `function`으로 선언한 함수는 파일 안의 위치와 관계없이 호출할 수 있으므로, 문법상으로는 앞에 둘 필요가 없다.

## 내 기록을 조회하고 주소 변경을 제한한다

같은 파일 아래에 **두 번째 블록**을 이어 쓴다. 목록·상세·설정 조회 함수 뒤에 기록 정보 수정 함수가 온다.

```ts
export async function listStays(
  db: Database,
  userId: string,
  query: { q: string; archived: string; page: number; pageSize: number },
) {
  const values = [userId, `%${query.q.replace(/[\\%_]/g, '\\$&')}%`, query.archived];
  const where = `owner_id = $1 AND (title ILIKE $2 ESCAPE '\\' OR (deleted_at IS NULL AND city ILIKE $2 ESCAPE '\\'))
    AND (deleted_at IS NOT NULL OR $3 = 'all' OR (archived_at IS NOT NULL) = ($3 = 'true'))`;
  const count = await db.query<{ count: string }>(
    `SELECT count(*) AS count FROM app.stays WHERE ${where}`,
    values,
  );
  const result = await db.query<StayRow>(
    `SELECT * FROM app.stays WHERE ${where} ORDER BY updated_at DESC, id LIMIT $4 OFFSET $5`,
    [...values, query.pageSize, (query.page - 1) * query.pageSize],
  );
  return {
    stays: result.rows.map((row) =>
      row.deleted_at
        ? {
            ...stayView(row),
            city: '',
            state: '',
            street: '',
            unit: '',
            zipCode: '',
            timeZone: 'UTC',
          }
        : stayView(row),
    ),
    total: Number(count.rows[0]!.count),
    page: query.page,
    pageSize: query.pageSize,
  };
}

export async function getStay(db: Database, userId: string, stayId: string) {
  const stay = await ownedStay(db, userId, stayId);
  const inspections = await inspectionsForStay(db, stayId);
  const reports = await db.query<ReportRow>(
    'SELECT * FROM app.reports WHERE stay_id = $1 ORDER BY created_at DESC, report_version DESC',
    [stayId],
  );
  return {
    stay: stayView(stay),
    inspections: inspections.map(inspectionView),
    reports: reports.rows.map(reportSummary),
  };
}

export async function getSetup(db: Database, userId: string, stayId: string) {
  const stay = await ownedStay(db, userId, stayId);
  const inspections = await inspectionsForStay(db, stayId);
  const inspection = inspections.find((value) => value.kind === 'move_in')!;
  return {
    stay: stayView(stay),
    inspection: inspectionView(inspection),
    rooms: await roomsForStay(db, stayId),
    editable:
      !stay.archived_at &&
      inspection.status === 'draft' &&
      Number(inspection.report_count ?? 0) === 0,
  };
}

export async function updateStay(db: Database, userId: string, stayId: string, input: unknown) {
  const data = parse(updateStaySchema, input);
  return db.transaction(async (tx) => {
    const stay = await ownedStay(tx, userId, stayId, true);
    if (stay.archived_at)
      throw new HttpError(409, 'RECORD_ARCHIVED', 'Unarchive this record before making changes.');
    const count = await tx.query<{ count: string }>(
      'SELECT count(*) AS count FROM app.reports WHERE stay_id = $1',
      [stayId],
    );
    const before = stayView(stay);
    if (
      Number(count.rows[0]!.count) &&
      Object.entries(data).some(
        ([key, value]) => key !== 'title' && value !== before[key as keyof typeof before],
      )
    ) {
      throw new HttpError(
        409,
        'ADDRESS_FROZEN',
        'The address and time zone are fixed after the first report.',
      );
    }
    const next = { ...before, ...data };
    const result = await tx.query<StayRow>(
      `UPDATE app.stays SET title=$2,city=$3,state=$4,street=$5,unit=$6,zip_code=$7,time_zone=$8,updated_at=now()
      WHERE id=$1 RETURNING *`,
      [
        stayId,
        next.title,
        next.city,
        next.state,
        next.street,
        next.unit,
        next.zipCode,
        next.timeZone,
      ],
    );
    return { stay: stayView(result.rows[0]!) };
  });
}
```

`listStays`는 `userId`를 조회 조건에 넣어 그 사용자의 기록만 찾는다. 매개변수 `query`는 이미 `q`, `archived`, `page`, `pageSize` 모양으로 정리된 값이다. 이 함수 안에서는 `listQuery`를 호출하지 않고, 09회차의 라우트가 호출한다. `ILIKE`는 대소문자를 구분하지 않는 패턴 비교이다. 검색어 `kit`은 `%kit%`로 감싸 넘기므로 제목이나 도시 어디에든 `kit`이 들어 있으면 맞고, `Kitchen`처럼 대문자로 시작해도 맞는다. `ILIKE`에서 `%`는 길이와 관계없는 아무 문자열, `_`는 아무 한 글자를 뜻하는 와일드카드이므로, 사용자가 입력한 글자 그대로 찾도록 검색어의 `\`, `%`, `_` 앞에 `\`를 붙인다. 같은 `where`를 전체 개수와 목록에 사용하고, 목록은 `LIMIT`와 `OFFSET`으로 한 페이지만 조회한다. `OFFSET`에는 `(page - 1) * pageSize`를 넘기므로 `page`가 2, `pageSize`가 20이면 앞의 20개를 건너뛰고 다음 20개를 읽는다. `ORDER BY updated_at DESC, id`는 최근에 바뀐 기록부터 보여 주고, 시각이 같으면 `id`로 순서를 고정한다. 삭제 표시된 기록은 제목으로만 검색되며, 보관 상태 필터와 관계없이 목록에 포함된다. 이때 반환 값의 주소는 빈 값으로, 시간대는 `UTC`로 바꾼다. **이 커밋에는 기록 삭제 함수가 아직 없다.** 이 분기는 뒤 회차의 삭제 흐름에 대비한 응답 처리이다.

`getStay`와 `getSetup`은 먼저 `ownedStay(db, userId, stayId)`로 소유권과 삭제 여부를 확인한다. 상세 조회는 점검과 보고서 요약을 돌려주고, 설정 조회는 입주 점검과 방·항목을 돌려준다. `getSetup`의 `editable` 값은 기록이 보관되지 않았고, 입주 점검이 `draft`이며, 보고서가 없을 때 참이다. 이 값은 화면에 보여 줄 상태일 뿐이고, 실제 변경 함수는 아래에서 잠금과 `structureEditable`로 다시 검사한다. `inspections.find(... )!`의 `!`는 기록 생성 시 입주 점검을 함께 만든다는 전제를 TypeScript에 알릴 뿐, 런타임에서 누락된 행을 만들어 주지 않는다.

`updateStay`는 부분 수정용 `updateStaySchema`로 입력을 검사한다. `.partial()`로 만든 스키마이므로 제출한 필드만 `data`에 들어올 수 있다. 트랜잭션 안에서 자신의 기록 행을 잠그고, 보관된 기록이면 409 `RECORD_ARCHIVED`로 거부한다. 보고서가 이미 있으면 `Object.entries(data).some(...)`으로 실제 변경되는 필드를 비교한다. `Object.entries`는 `{ title: 'A', city: 'B' }`를 `[['title', 'A'], ['city', 'B']]` 같은 `[키, 값]` 쌍의 배열로 바꾸고, 콜백의 `([key, value])`는 각 쌍을 두 변수로 나눠 받는다. `.some(조건)`은 조건이 하나라도 참이면 `true`이다. `Object.entries`가 돌려주는 `key`는 그냥 `string`이므로 `before[key as keyof typeof before]`로 `before`의 키라고 단언한 뒤 값을 꺼낸다. `title` 변경은 허용하지만, 값이 실제로 달라지는 주소·시간대 필드가 하나라도 있으면 409 `ADDRESS_FROZEN`으로 막는다. 기존 주소와 같은 값을 다시 보내는 것은 변경으로 보지 않는다. `{ ...before, ...data }`는 기존 값 위에 제출한 필드를 덮어쓴 새 객체이다. 마지막의 `UPDATE app.stays SET title=$2, ... WHERE id=$1`은 `id`가 맞는 행의 열 값을 바꾸는 SQL이며, 이 객체의 값으로 제목·주소·시간대 열을 모두 다시 쓴다. 그래서 제출하지 않은 필드에는 기존 값이 그대로 들어간다. 이 함수는 점검 `edit_version`을 검사하지 않고, 기록 행 잠금과 보고서 존재 검사로 변경을 제한한다.

## 구조 변경 전에 소유권과 버전을 잠근다

같은 파일 아래에 **세 번째 블록**을 이어 쓴다. 방·항목의 추가와 이름 변경은 모두 `lockStructure`를 거친다.

```ts
async function lockStructure(
  tx: SqlClient,
  userId: string,
  stayId: string,
  expectedEditVersion: number,
) {
  const stay = await ownedStay(tx, userId, stayId, true);
  const result = await tx.query<InspectionRow>(
    "SELECT * FROM app.inspections WHERE stay_id = $1 AND kind = 'move_in' FOR UPDATE",
    [stayId],
  );
  const inspection = result.rows[0]!;
  await structureEditable(tx, stay, inspection, expectedEditVersion);
  return inspection;
}

async function findRoom(tx: SqlClient, roomId: string) {
  const result = await tx.query<RoomRow>('SELECT * FROM app.rooms WHERE id = $1', [roomId]);
  if (!result.rows[0]) throw new HttpError(404, 'NOT_FOUND', 'This room is not available.');
  return result.rows[0];
}
async function findItem(tx: SqlClient, itemId: string) {
  const result = await tx.query<ItemRow>('SELECT * FROM app.check_items WHERE id = $1', [itemId]);
  if (!result.rows[0]) throw new HttpError(404, 'NOT_FOUND', 'This item is not available.');
  return result.rows[0];
}
async function checkItemLimit(tx: SqlClient, stayId: string, adding: number) {
  const result = await tx.query<{ count: string }>(
    'SELECT count(*) AS count FROM app.check_items WHERE stay_id = $1',
    [stayId],
  );
  if (Number(result.rows[0]!.count) + adding > LIMITS.items)
    throw new HttpError(422, 'ITEM_LIMIT', `A record can have up to ${LIMITS.items} items.`);
}

export async function addRoom(
  db: Database,
  userId: string,
  stayId: string,
  data: { name: string; roomType: RoomType; expectedEditVersion: number },
) {
  return db.transaction(async (tx) => {
    const inspection = await lockStructure(tx, userId, stayId, data.expectedEditVersion);
    const result = await tx.query<{ count: string; next_order: number }>(
      'SELECT count(*) AS count, coalesce(max(sort_order)+1,0) AS next_order FROM app.rooms WHERE stay_id=$1',
      [stayId],
    );
    if (Number(result.rows[0]!.count) >= LIMITS.rooms)
      throw new HttpError(422, 'ROOM_LIMIT', `A record can have up to ${LIMITS.rooms} rooms.`);
    await checkItemLimit(tx, stayId, DEFAULT_ITEMS[data.roomType].length);
    const id = await insertRoom(
      tx,
      stayId,
      inspection.id,
      data.name,
      data.roomType,
      result.rows[0]!.next_order,
    );
    return { id, editVersion: await bumpVersion(tx, inspection.id) };
  });
}

export async function renameRoom(
  db: Database,
  userId: string,
  roomId: string,
  data: { name: string; expectedEditVersion: number },
) {
  return db.transaction(async (tx) => {
    const room = await findRoom(tx, roomId);
    const inspection = await lockStructure(tx, userId, room.stay_id, data.expectedEditVersion);
    const result = await tx.query('UPDATE app.rooms SET name=$2 WHERE id=$1', [roomId, data.name]);
    if (!result.rowCount) throw new HttpError(404, 'NOT_FOUND', 'This room is not available.');
    return { editVersion: await bumpVersion(tx, inspection.id) };
  });
}

export async function addItem(
  db: Database,
  userId: string,
  roomId: string,
  data: { name: string; expectedEditVersion: number },
) {
  return db.transaction(async (tx) => {
    const room = await findRoom(tx, roomId);
    const inspection = await lockStructure(tx, userId, room.stay_id, data.expectedEditVersion);
    await findRoom(tx, roomId);
    await checkItemLimit(tx, room.stay_id, 1);
    const order = await tx.query<{ next_order: number }>(
      'SELECT coalesce(max(sort_order)+1,0) AS next_order FROM app.check_items WHERE room_id=$1',
      [roomId],
    );
    const id = randomUUID();
    await tx.query(
      'INSERT INTO app.check_items (id,stay_id,room_id,name,sort_order) VALUES ($1,$2,$3,$4,$5)',
      [id, room.stay_id, roomId, data.name, order.rows[0]!.next_order],
    );
    await tx.query(
      'INSERT INTO app.observations (id,stay_id,inspection_id,item_id) VALUES ($1,$2,$3,$4)',
      [randomUUID(), room.stay_id, inspection.id, id],
    );
    return { id, editVersion: await bumpVersion(tx, inspection.id) };
  });
}

export async function renameItem(
  db: Database,
  userId: string,
  itemId: string,
  data: { name: string; expectedEditVersion: number },
) {
  return db.transaction(async (tx) => {
    const item = await findItem(tx, itemId);
    const inspection = await lockStructure(tx, userId, item.stay_id, data.expectedEditVersion);
    const result = await tx.query('UPDATE app.check_items SET name=$2 WHERE id=$1', [
      itemId,
      data.name,
    ]);
    if (!result.rowCount) throw new HttpError(404, 'NOT_FOUND', 'This item is not available.');
    return { editVersion: await bumpVersion(tx, inspection.id) };
  });
}
```

`lockStructure`는 기록을 소유자로 조회하면서 잠그고, 그 기록의 `move_in` 점검도 `FOR UPDATE`로 잠근다. 이어서 지난 회차의 `structureEditable`이 보관 여부, 초안 상태, `expectedEditVersion`, 보고서 존재 여부를 검사한다. 잠금과 검사가 같은 트랜잭션 안에 있으므로, 뒤의 방·항목 쿼리가 실행될 때까지 다른 요청이 그 상태를 바꿀 수 없다. `findRoom`과 `findItem`은 ID로 행을 찾고, 뒤의 `lockStructure`가 그 행의 `stay_id`로 기록의 소유권을 검사한다. `checkItemLimit`은 현재 항목 수와 새로 넣을 수를 더해 전체 제한을 지킨다.

`addRoom`은 먼저 `lockStructure`로 잠그고 검사한 뒤, 방이 이미 10개면 422 `ROOM_LIMIT`, 기본 항목을 더해 60개를 넘으면 `ITEM_LIMIT`를 던진다. 통과하면 `insertRoom`으로 방·기본 항목·관찰을 만든다. 새 방의 순서는 `coalesce(max(sort_order)+1,0)`으로 정한다. SQL 함수 `coalesce`는 첫 값이 `NULL`이 아니면 그 값을, `NULL`이면 다음 값을 돌려준다. 방이 하나도 없으면 `max`가 `NULL`이므로 `coalesce`가 0을 대신 돌려준다. `addItem`은 방을 찾고, 입주 점검을 잠근 다음 `checkItemLimit(tx, room.stay_id, 1)`로 기록 전체 항목이 이미 60개인지 확인한다. 통과하면 그 방의 다음 순서 번호로 새 항목과 관찰 행을 만든다. 두 함수 모두 끝에서 `bumpVersion`을 호출해 `{ id, editVersion }`을 돌려주므로, 이전 버전을 들고 온 다음 수정 요청은 `VERSION_CONFLICT`로 거부된다. 이름을 바꾸는 `renameRoom`, `renameItem`도 같은 구조 잠금과 버전 증가를 사용하되, 새 행이 없으므로 `{ editVersion }`만 돌려준다. `findRoom`·`findItem`이나 `UPDATE`가 행을 찾지 못하면 404 `NOT_FOUND`이다. 함수의 `data` 매개변수에는 TypeScript 타입만 붙어 있고, 이 파일 안에서는 `parse`를 호출하지 않는다. 요청 본문 검증은 공개 라우트가 들어오는 09회차에서 서비스 호출과 연결한다.

기준 코드의 `addItem`에는 `findRoom(tx, roomId)`가 잠금 전후로 두 번 나온다. 두 번째 호출의 반환값은 쓰이지 않으며, 구조 변경 허용 여부는 `lockStructure`가 검사한다. 기준 커밋을 재현하는 실습이므로 이 중복 호출도 원문대로 둔다.

## DB 삭제와 사진 파일 삭제의 경계를 나눈다

같은 파일 맨 아래에 **네 번째 블록**을 붙인다.

```ts
export async function removeStructure(
  db: Database,
  storage: PhotoStorage,
  userId: string,
  id: string,
  kind: 'room' | 'item',
  expectedEditVersion: number,
) {
  const result = await db.transaction(async (tx) => {
    const source = kind === 'room' ? await findRoom(tx, id) : await findItem(tx, id);
    const inspection = await lockStructure(tx, userId, source.stay_id, expectedEditVersion);
    const itemIds =
      kind === 'item'
        ? [id]
        : (
            await tx.query<{ id: string }>('SELECT id FROM app.check_items WHERE room_id=$1', [id])
          ).rows.map((row) => row.id);
    const photos = await tx.query<PhotoRow>(
      `SELECT p.* FROM app.photos p JOIN app.observations o ON o.id=p.observation_id WHERE o.item_id = ANY($1::uuid[])`,
      [itemIds],
    );
    await tx.query(
      'DELETE FROM app.photos WHERE observation_id IN (SELECT id FROM app.observations WHERE item_id = ANY($1::uuid[]))',
      [itemIds],
    );
    await tx.query('DELETE FROM app.observations WHERE item_id = ANY($1::uuid[])', [itemIds]);
    await tx.query('DELETE FROM app.check_items WHERE id = ANY($1::uuid[])', [itemIds]);
    if (kind === 'room') await tx.query('DELETE FROM app.rooms WHERE id=$1', [id]);
    return {
      editVersion: await bumpVersion(tx, inspection.id),
      keys: photos.rows.flatMap((photo) => [photo.storage_key, photo.preview_key]),
    };
  });
  // Orphan cleanup can finish this if the storage service is temporarily unavailable.
  if (result.keys.length) await storage.remove(result.keys).catch(() => undefined);
  return { editVersion: result.editVersion };
}

export async function setArchived(db: Database, userId: string, stayId: string, archived: boolean) {
  return db.transaction(async (tx) => {
    await ownedStay(tx, userId, stayId, true);
    if (archived) {
      const result = await tx.query<InspectionRow>(
        "SELECT * FROM app.inspections WHERE stay_id=$1 AND kind='move_out'",
        [stayId],
      );
      if (result.rows[0]?.status !== 'completed')
        throw new HttpError(
          409,
          'MOVE_OUT_INCOMPLETE',
          'Complete the move-out record before archiving.',
        );
    }
    const result = await tx.query<StayRow>(
      `UPDATE app.stays SET archived_at=${archived ? 'now()' : 'NULL'},updated_at=now() WHERE id=$1 RETURNING *`,
      [stayId],
    );
    return { stay: stayView(result.rows[0]!) };
  });
}
```

`removeStructure`는 방 또는 항목을 찾고 구조 수정 조건을 검사한 뒤 연결된 사진 행, 관찰 행, 항목 행, 필요하면 방 행을 순서대로 지운다. 03회차의 외래 키 때문에 다른 행이 가리키고 있는 행은 먼저 지울 수 없으므로, 가리키는 쪽인 사진부터 지운다. 사진 행에는 항목 ID 없이 관찰 ID만 있으므로, 지울 사진을 찾는 `SELECT`는 `JOIN app.observations o ON o.id=p.observation_id`로 두 테이블을 잇는다. `JOIN ... ON`은 조건이 맞는 행끼리 옆으로 이어 붙여 한 행처럼 읽게 하고, `p`·`o`는 앞에서 본 `i`·`r`처럼 테이블에 붙인 별명이다. `DELETE FROM app.check_items WHERE id = ANY($1::uuid[])`는 조건에 맞는 행을 지우는 SQL이다. `$1::uuid[]`는 넘긴 JavaScript 배열을 UUID 배열로 해석하라는 형 변환이고, `id = ANY(...)`는 `id`가 그 배열의 값 중 하나이면 참이 된다. 사진의 원본·미리보기 저장 키는 삭제 전에 모아 두고, DB 트랜잭션이 끝난 **뒤** `storage.remove`에 넘긴다. `photos.rows.flatMap((photo) => [photo.storage_key, photo.preview_key])`는 사진마다 두 키를 담은 배열을 만든 뒤 한 배열로 펼치므로, 사진이 두 장이면 키 네 개짜리 배열이 된다. 파일 저장소는 DB 트랜잭션에 참여하지 않으므로, 파일 삭제가 실패했다고 이미 커밋된 DB 변경을 되돌릴 수는 없다. 그래서 코드는 `storage.remove(...).catch(() => undefined)`로 그 실패를 받아 넘기고 버전 결과를 그대로 반환한다. `.catch(() => undefined)`는 `Promise`의 오류를 아무 값도 돌려주지 않는 함수로 처리하므로 파일 삭제 실패가 요청 실패로 번지지 않는다. 이때 남은 파일은 주석이 말하는 orphan cleanup이 나중에 지운다. orphan cleanup은 어디에도 연결되지 않은 파일을 찾아 지우는 정리 작업으로, 08회차의 `cleanup.ts`에서 작성한다.

`setArchived`도 먼저 `ownedStay`로 소유권을 확인하고 기록 행을 잠근다. `archived`가 참일 때는 `move_out` 점검이 `completed`여야 하며, 아니면 409 `MOVE_OUT_INCOMPLETE`를 던진다. 거짓으로 바꿀 때는 이 완료 조건을 검사하지 않고 `archived_at`을 `NULL`로 되돌린다. 퇴거 점검을 만드는 서비스는 다음 회차에 추가되고 보관 화면도 아직 없으므로, 이 시점에는 보관 동작을 확인할 수 없다.

## 이 시점에 확인할 수 있는 것

Node.js 24와 설치된 의존성을 사용한다. 프로젝트 루트에서 다음 두 검사를 실행한다. 환경 변수, DB 서버, 브라우저를 준비할 필요는 없다.

```sh
node --version
npx tsc --noEmit -p apps/api/tsconfig.json
npx eslint apps/api/src/services/stays.ts
```

예상 결과는 Node.js `v24` 표시와 두 검사 명령의 종료 코드 0이다. 타입 검사는 서비스 함수의 타입 관계를, ESLint는 이 파일의 정적 규칙(실행하지 않고 코드만 읽어 확인하는 규칙)을 확인한다. 이 커밋에는 `stays.ts` 전용 테스트 파일도 공개 HTTP 라우트도 없다. 따라서 두 명령이 통과해도 기록 생성·삭제가 실제 DB나 HTTP에서 동작한다는 뜻은 아니다. DB를 직접 준비해 서비스를 호출하는 실습은 이 회차에서 하지 않는다.

대신 입력 하나씩을 놓고 코드를 따라가 확인한다. `roomTypes`가 `['bedroom', 'bedroom']`이면 기본 항목과 관찰 행이 각각 12개 만들어져야 한다. 보관되지 않은 초안이라도 `expectedEditVersion`이 현재 버전과 다르면 `lockStructure`에서 `VERSION_CONFLICT`가 나와 `addRoom`의 `INSERT`까지 가지 않는다. 보고서가 있는 기록에서는 제목만 바꾸는 `updateStay`는 허용되지만 실제 주소 변경은 `ADDRESS_FROZEN`에 걸린다. 이 세 가지는 코드에서 따라 읽는 **예상 경로**이며, 이 회차에서 DB 실행으로 확인한 결과는 아니다.

| 기준 커밋                                               | 추가                             | 수정 | 삭제 |
| ------------------------------------------------------- | -------------------------------- | ---- | ---- |
| `feat(stays): manage records rooms and checklist items` | `apps/api/src/services/stays.ts` | 없음 | 없음 |

정적 검사를 마친 뒤 프로젝트 루트에서 커밋한다. 메시지는 기준 커밋과 같은 `feat(stays): manage records rooms and checklist items`를 쓴다.

```sh
git add apps/api/src/services/stays.ts
git diff --cached --check
git commit -m "feat(stays): manage records rooms and checklist items"
```

푸시는 아직 하지 않는다. 다음 회차에서는 이 파일이 만든 입주 점검과 관찰 행을 수정하고, 그 결과를 버전이 있는 보고서로 완료한다.
