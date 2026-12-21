# 06. 수정 중인 점검과 완료 보고서를 분리하기

기준 커밋: `feat(inspections): add report versioning and move-out`

앞 회차에서 기록을 만들면 입주 점검과 방·항목별 관찰 행이 생긴다. 관찰을 고칠 때마다 완료 보고서까지 바뀐다면 이전에 확인한 상태를 다시 볼 수 없다. 그래서 **수정 가능한 점검 초안과 이전 완료본을 따로 저장**한다. 함수의 결과를 초안 수정 → 완료 조건 확인 → 스냅샷 저장 → 재개 → 퇴거 기준선 선택 순서로 따라간다. 다음 회차의 사진 서비스는 이 점검의 관찰 행과 보고서 사진 연결을 사용한다.

이 커밋은 `apps/api/src/services/inspections.ts` 한 파일을 추가한다. 아래 다섯 TypeScript 블록을 **같은 파일에 순서대로** 이어 쓰면 기준 커밋의 전체 파일이 된다. 파일 앞쪽에는 여러 함수가 함께 쓰는 도움 함수를 둔다. 설명은 사용자가 초안을 수정하고 완료하는 흐름을 따라간다. 이 작성·읽기 순서는 학습용이며, Git은 실제 입력 순서를 알려 주지 않는다.

## 수정에 필요한 점검 상태를 읽는다

프로젝트 루트에서 `apps/api/src/services/inspections.ts`를 만든다. 먼저 import, 고정된 입주 기준선을 읽는 `baselineFor`, 완료할 수 없는 이유를 모으는 `completionIssues`를 **첫 번째 블록**으로 작성한다.

```ts
import { randomUUID } from 'node:crypto';
import {
  observationSchema,
  observationProblem,
  todayInZone,
  type InspectionView,
  type InspectionSnapshot,
  type CompletionIssue,
  type ReportSnapshot,
  type Baseline,
} from '@rental-record/contracts';
import type { Database, SqlClient } from '../db.js';
import { HttpError } from '../errors.js';
import { parse, completeBody, inspectionBody, moveOutBody } from './validation.js';
import { roomsForStay, inspectionsForStay } from './stays.js';
import {
  bumpVersion,
  editable,
  inspectionView,
  lockInspection,
  ownedStay,
  photoView,
  stayView,
  type StayRow,
  type InspectionRow,
  type ObservationRow,
  type PhotoRow,
  type ReportRow,
} from './rows.js';

async function baselineFor(
  tx: SqlClient,
  inspection: InspectionRow,
): Promise<Baseline | undefined> {
  if (inspection.kind === 'move_in') return undefined;
  const result = await tx.query<ReportRow>(
    "SELECT * FROM app.reports WHERE id=$1 AND stay_id=$2 AND kind='move_in'",
    [inspection.baseline_report_id, inspection.stay_id],
  );
  const report = result.rows[0];
  if (!report)
    throw new HttpError(409, 'BASELINE_UNAVAILABLE', 'The move-in report is not available.');
  return {
    reportId: report.id,
    reportVersion: report.report_version,
    inspection: report.snapshot.current,
  };
}

export function completionIssues(
  view: Pick<InspectionView, 'stay' | 'inspection' | 'rooms'>,
  baselineDate?: string | null,
): CompletionIssue[] {
  const issues: CompletionIssue[] = [];
  const day = view.inspection.inspectionDate;
  if (!day) issues.push({ code: 'DATE_REQUIRED', message: 'Choose the inspection date.' });
  else if (day > todayInZone(view.stay.timeZone))
    issues.push({ code: 'FUTURE_DATE', message: 'The inspection date cannot be in the future.' });
  if (day && baselineDate && day < baselineDate)
    issues.push({
      code: 'DATE_ORDER',
      message: 'Move-out cannot be dated before the baseline move-in inspection.',
    });
  if (view.rooms.length === 0)
    issues.push({ code: 'ROOM_REQUIRED', message: 'Add at least one room.' });
  for (const room of view.rooms) {
    if (room.items.length === 0)
      issues.push({
        code: 'ITEM_REQUIRED',
        roomId: room.id,
        message: `Add an item to ${room.name}.`,
      });
    for (const item of room.items) {
      const problem = observationProblem(item.observation.condition, item.observation.notes);
      if (problem)
        issues.push({
          code: 'OBSERVATION_INCOMPLETE',
          roomId: room.id,
          itemId: item.id,
          observationId: item.observation.id,
          message: `${item.name}: ${problem}`,
        });
      if (item.observation.photos.some((photo) => photo.status !== 'ready')) {
        issues.push({
          code: 'PHOTO_INCOMPLETE',
          roomId: room.id,
          itemId: item.id,
          observationId: item.observation.id,
          message: `${item.name}: finish or remove the unsuccessful photo uploads.`,
        });
      }
    }
  }
  return issues;
}
```

`baselineFor`는 입주 점검이면 `undefined`를 돌려준다. 퇴거 점검이면 `baseline_report_id`가 가리키는 **저장된 입주 보고서**를 조회하고, 그 보고서의 ID·번호와 `snapshot.current`를 `Baseline` 객체로 묶어 돌려준다. `Promise<Baseline | undefined>`에서 `| undefined`는 입주 점검에 기준선이 없을 수 있음을 나타낸다. 퇴거 점검인데 해당 보고서가 없으면 `BASELINE_UNAVAILABLE` 오류가 난다. 퇴거를 시작할 때 고른 완료본을 그대로 기준선으로 유지하려고, 입주 점검의 현재 행은 다시 읽지 않는다.

다음 **두 번째 블록**을 같은 파일 아래에 붙인다. DB 행을 점검 화면용 값으로 모으는 함수와 날짜·관찰을 수정하는 함수가 들어 있다.

```ts
async function readInspection(
  tx: SqlClient,
  stay: StayRow,
  inspection: InspectionRow,
): Promise<InspectionView> {
  const rooms = await roomsForStay(tx, stay.id);
  const observations = await tx.query<ObservationRow>(
    'SELECT * FROM app.observations WHERE inspection_id=$1',
    [inspection.id],
  );
  const photos = await tx.query<PhotoRow>(
    `SELECT p.* FROM app.photos p JOIN app.observations o ON o.id=p.observation_id
    WHERE o.inspection_id=$1 AND p.removed_at IS NULL ORDER BY p.uploaded_at,p.id`,
    [inspection.id],
  );
  const summaries = await inspectionsForStay(tx, stay.id);
  const summary = summaries.find((value) => value.id === inspection.id)!;
  const result: InspectionView = {
    stay: stayView(stay),
    inspection: inspectionView(summary),
    editable: !stay.archived_at && inspection.status === 'draft',
    rooms: rooms.map((room) => ({
      ...room,
      items: room.items.map((item) => {
        const row = observations.rows.find((observation) => observation.item_id === item.id);
        if (!row)
          throw new HttpError(
            500,
            'INCOMPLETE_STRUCTURE',
            'The inspection structure could not be loaded.',
          );
        return {
          ...item,
          observation: {
            id: row.id,
            itemId: row.item_id,
            condition: row.condition,
            notes: row.notes,
            photos: photos.rows.filter((photo) => photo.observation_id === row.id).map(photoView),
          },
        };
      }),
    })),
    completionIssues: [],
  };
  const baseline = await baselineFor(tx, inspection);
  result.completionIssues = completionIssues(result, baseline?.inspection.inspectionDate);
  return result;
}

export function snapshotInspection(view: InspectionView): InspectionSnapshot {
  return {
    inspectionId: view.inspection.id,
    kind: view.inspection.kind,
    inspectionDate: view.inspection.inspectionDate,
    rooms: view.rooms.map((room) => ({
      id: room.id,
      name: room.name,
      roomType: room.roomType,
      items: room.items.map((item) => ({
        id: item.id,
        name: item.name,
        condition: item.observation.condition,
        notes: item.observation.notes,
        photos: item.observation.photos.map((photo) => ({ ...photo })),
      })),
    })),
  };
}

export async function getInspection(db: Database, userId: string, inspectionId: string) {
  const result = await db.query<InspectionRow>('SELECT * FROM app.inspections WHERE id=$1', [
    inspectionId,
  ]);
  if (!result.rows[0]) throw new HttpError(404, 'NOT_FOUND', 'This inspection is not available.');
  const stay = await ownedStay(db, userId, result.rows[0].stay_id);
  return readInspection(db, stay, result.rows[0]);
}

export async function updateInspection(
  db: Database,
  userId: string,
  inspectionId: string,
  input: unknown,
) {
  const data = parse(inspectionBody, input, 422);
  return db.transaction(async (tx) => {
    const { stay, inspection } = await lockInspection(tx, userId, inspectionId);
    editable(stay, inspection, data.expectedEditVersion);
    await tx.query('UPDATE app.inspections SET inspection_date=$2 WHERE id=$1', [
      inspectionId,
      data.inspectionDate,
    ]);
    return { editVersion: await bumpVersion(tx, inspectionId) };
  });
}

export async function updateObservation(
  db: Database,
  userId: string,
  observationId: string,
  input: unknown,
) {
  const data = parse(observationSchema, input, 422);
  return db.transaction(async (tx) => {
    const found = await tx.query<ObservationRow>('SELECT * FROM app.observations WHERE id=$1', [
      observationId,
    ]);
    if (!found.rows[0]) throw new HttpError(404, 'NOT_FOUND', 'This item is not available.');
    const { stay, inspection } = await lockInspection(tx, userId, found.rows[0].inspection_id);
    editable(stay, inspection, data.expectedEditVersion);
    const result = await tx.query(
      'UPDATE app.observations SET condition=$2,notes=$3,updated_at=now() WHERE id=$1',
      [observationId, data.condition, data.notes],
    );
    if (!result.rowCount) throw new HttpError(404, 'NOT_FOUND', 'This item is not available.');
    return { editVersion: await bumpVersion(tx, inspection.id) };
  });
}
```

사용자가 관찰 하나를 저장하면 `updateObservation`이 다음 순서로 처리한다. 먼저 `parse(observationSchema, input, 422)`로 입력을 검사한다. 세 번째 인자 `422`는 이 검사가 실패했을 때 기본값 400 대신 422 상태로 응답하게 한다. 이어서 트랜잭션 안에서 관찰 행을 찾아 소속 점검을 잠근다. `editable`은 기록이 보관되지 않았는지, 점검이 `draft`인지, 전달받은 `expectedEditVersion`이 현재 버전과 같은지 확인한다. 통과하면 조건·메모를 `UPDATE`하고 `bumpVersion`으로 올린 버전을 `{ editVersion }`으로 돌려준다. `updateInspection`도 `inspectionBody`를 422 상태로 검사하고, 같은 잠금·버전 검사를 거쳐 점검 날짜를 바꾼다. **`await`로 검사와 갱신을 같은 트랜잭션 안에서 순서대로 실행**하므로 오래된 버전의 수정이 새 값을 덮어쓰지 못한다. TypeScript의 `input: unknown`은 요청 값의 형태를 아직 믿지 않는다는 뜻이며, `parse`가 성공한 뒤에야 검사된 값을 쓴다.

수정할 수 있는 초안과 완료할 수 있는 초안은 다르다. 앞 블록에 정의한 `completionIssues`의 `Pick<InspectionView, 'stay' | 'inspection' | 'rooms'>`는 날짜·시간대와 방 목록을 검사하는 데 필요한 부분만 받겠다는 타입이다. 날짜가 없으면 `DATE_REQUIRED`, 기록의 시간대에서 오늘보다 미래면 `FUTURE_DATE`를 추가한다. `day > todayInZone(view.stay.timeZone)`처럼 날짜를 문자열로 비교해도 되는 것은 `YYYY-MM-DD`가 연·월·일 순서라 글자 순서와 날짜 순서가 같기 때문이다. 예를 들어 `'2025-01-02' > '2024-12-31'`은 참이다. 두 번째 매개변수 `baselineDate`가 있으면 퇴거 날짜가 기준 입주 날짜보다 빠른지(`DATE_ORDER`)도 확인한다. 이어서 방이 없는지(`ROOM_REQUIRED`), 방에 항목이 없는지(`ITEM_REQUIRED`), `observationProblem`이 조건·메모의 부족함을 알려 주는지(`OBSERVATION_INCOMPLETE`), 사진 중 `ready`가 아닌 것이 있는지(`PHOTO_INCOMPLETE`)를 차례대로 검사한다. `issues.push(...)`는 첫 문제에서 멈추지 않고 문제를 모두 모으며, 반환 타입은 `CompletionIssue[]`이다. 관찰의 `condition`이 `null`인 초안은 저장할 수 있지만 완료할 때는 `OBSERVATION_INCOMPLETE`로 이 목록에 걸린다. 사진 업로드 함수는 다음 회차에 추가되지만 사진에 관한 완료 규칙은 지금 정해 둔다.

`readInspection`은 지난 회차의 `roomsForStay`로 방·항목을 읽고, 현재 점검의 관찰·삭제되지 않은 사진을 합쳐 `InspectionView`를 만든다. 항목에 대응하는 관찰 행이 없으면 500 `INCOMPLETE_STRUCTURE` 오류를 낸다. 화면용 `editable`은 기록이 보관되지 않았고 점검이 `draft`일 때 참이다. 마지막에 `baselineFor`로 기준선을 읽고, 그 점검 날짜를 `completionIssues`의 `baselineDate`로 넘긴다. 그래서 조회 결과에는 지금 완료를 막는 이유도 포함된다. `snapshotInspection`은 이 화면 값에서 점검 ID·종류·날짜와 방·항목·조건·메모·사진만 뽑아 `InspectionSnapshot`을 만든다. `getInspection`은 점검 행을 찾은 뒤 `ownedStay`로 소유권을 확인하고 이 읽기 함수를 호출한다.

## 완료 조건을 통과한 현재 상태를 저장한다

같은 파일에 **세 번째 블록**인 `completeInspection`을 이어 쓴다.

```ts
export async function completeInspection(
  db: Database,
  userId: string,
  inspectionId: string,
  input: unknown,
) {
  const data = parse(completeBody, input);
  return db.transaction(async (tx) => {
    const { stay, inspection } = await lockInspection(tx, userId, inspectionId);
    // Look up the request under the same lock used to create a report.
    const previous = await tx.query<ReportRow>(
      'SELECT * FROM app.reports WHERE inspection_id=$1 AND request_id=$2',
      [inspectionId, data.requestId],
    );
    if (previous.rows[0]) {
      if (previous.rows[0].source_edit_version !== data.expectedEditVersion)
        throw new HttpError(
          409,
          'REQUEST_ID_REUSED',
          'Use a new request ID for a different completion request.',
        );
      return { reportId: previous.rows[0].id, editVersion: inspection.edit_version };
    }
    editable(stay, inspection, data.expectedEditVersion);
    const view = await readInspection(tx, stay, inspection);
    if (view.completionIssues.length)
      throw new HttpError(
        422,
        'INSPECTION_INCOMPLETE',
        'Review the items below before completing this record.',
        { issues: view.completionIssues },
      );
    const next = await tx.query<{ version: number }>(
      'SELECT coalesce(max(report_version),0)+1 AS version FROM app.reports WHERE inspection_id=$1',
      [inspectionId],
    );
    const snapshot: ReportSnapshot = {
      schemaVersion: 1,
      stay: stayView(stay),
      capturedAt: new Date().toISOString(),
      current: snapshotInspection(view),
    };
    const baseline = await baselineFor(tx, inspection);
    if (baseline) snapshot.baseline = baseline;
    const reportId = randomUUID();
    await tx.query(
      `INSERT INTO app.reports (id,stay_id,inspection_id,kind,report_version,source_edit_version,request_id,snapshot,created_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9)`,
      [
        reportId,
        stay.id,
        inspectionId,
        inspection.kind,
        next.rows[0]!.version,
        inspection.edit_version,
        data.requestId,
        JSON.stringify(snapshot),
        snapshot.capturedAt,
      ],
    );
    const snapshots = [
      snapshot.current,
      ...(snapshot.baseline ? [snapshot.baseline.inspection] : []),
    ];
    const photoIds = new Set(
      snapshots.flatMap((entry) =>
        entry.rooms.flatMap((room) =>
          room.items.flatMap((item) => item.photos.map((photo) => photo.id)),
        ),
      ),
    );
    for (const photoId of photoIds)
      await tx.query(
        'INSERT INTO app.report_photos (stay_id,report_id,photo_id) VALUES ($1,$2,$3)',
        [stay.id, reportId, photoId],
      );
    await tx.query("UPDATE app.inspections SET status='completed' WHERE id=$1", [inspectionId]);
    return { reportId, editVersion: await bumpVersion(tx, inspectionId) };
  });
}
```

완료 요청에는 `requestId`와 `expectedEditVersion`이 들어온다. 함수는 점검을 잠근 뒤 같은 `requestId`로 만든 보고서가 있는지 **먼저** 찾는다. 이미 있고 `source_edit_version`도 같으면 기존 `reportId`를 돌려준다. 이 분기는 완료 응답을 받지 못한 브라우저가 같은 요청을 다시 보내도 새 보고서를 만들지 않게 하는 재시도 처리이다. 같은 `requestId`를 다른 버전에 재사용하면 409 `REQUEST_ID_REUSED`가 난다. 이 조회는 `editable`보다 앞에 있어야 한다. 순서가 반대이면 이미 `completed`가 된 점검에 같은 요청이 다시 왔을 때 `editable`이 먼저 거부한다.

처음 들어온 완료 요청은 `editable`을 통과하고, `readInspection`에서 모은 `completionIssues`가 비어 있어야 한다. 문제가 있으면 `details.issues`에 문제 목록을 담은 422 `INSPECTION_INCOMPLETE` 오류를 던진다. 다음 `report_version`은 **해당 점검의** 기존 최대값에 1을 더해 구하며, 보고서가 없으면 `coalesce(max(report_version),0)+1`이 1이 된다. 02회차에서 본 것처럼 스냅샷은 어느 순간의 데이터를 통째로 복사해 둔 값이다. 보고서는 관찰 행을 가리키지 않고 완료 순간의 내용을 JSON으로 복사해 저장하므로, 뒤에서 초안을 고쳐도 이미 저장한 보고서는 그때 모습 그대로 남는다. `ReportSnapshot`에는 `schemaVersion`, 기록의 응답 값, `capturedAt`, `snapshotInspection(view)`로 만든 현재 상태를 넣는다. 퇴거 점검이면 `baselineFor`가 가져온 고정 기준선도 넣는다. `JSON.stringify`는 객체를 `'{"stay":{...}}'` 같은 JSON 문자열로 바꾸는 함수이다. `JSON.stringify(snapshot)`을 `$8::jsonb` 자리에 전달해 `app.reports.snapshot`에 저장하고, 보고서의 `created_at`에는 `capturedAt`과 같은 시각을 넣는다. 함수는 `{ reportId, editVersion }`을 돌려준다.

`editVersion`은 수정 충돌을 확인하는 현재 점검 버전이고, `reportVersion`은 한 점검을 완료할 때마다 늘어나는 보고서 번호이다. `source_edit_version`에는 완료 **직전**의 점검 버전을 기록한다. 예를 들어 완료 전 `editVersion`이 4이고 첫 보고서라면 `source_edit_version`은 4, `reportVersion`은 1이다. 완료 뒤 `bumpVersion`이 돌려주는 `editVersion`은 5가 된다. 같은 `requestId`와 기대 버전 4로 재시도하면 보고서 1을 돌려주되 현재 버전 5를 응답한다. 이 숫자는 코드를 따라간 예시이며, 실제 DB 실행 결과가 아니다.

현재·기준선 스냅샷에 들어간 사진 ID는 `Set`으로 중복을 제거하고 `app.report_photos`에도 연결한다. `...(snapshot.baseline ? [snapshot.baseline.inspection] : [])`는 기준선이 있을 때만 그 점검을 배열에 펼쳐 넣는 문법이고, 세 겹의 `flatMap`은 방 → 항목 → 사진 배열을 사진 ID 한 줄로 펼친다. `Set`은 같은 값을 한 번만 담는 모음이다. 예를 들어 `new Set(['a', 'a', 'b'])`에는 `'a'`와 `'b'` 두 값만 남는다. 그래서 같은 사진이 두 스냅샷에 있어도 보고서와 사진의 짝을 한 번만 저장하며, `for (const photoId of photoIds)`로 남은 값을 하나씩 꺼낸다. 기준선 사진도 이 보고서에 연결되므로, 08회차의 공유 링크로 퇴거 보고서를 열면 입주 쪽 사진도 읽을 수 있다. 마지막에 점검을 `completed`로 바꾸고 버전을 올린다. 이 일련의 조회·삽입·상태 변경은 **하나의 DB 트랜잭션** 안에 있다. `snapshot`은 완료 순간의 값을 담은 별도 JSON 행이고, 03회차의 `report_immutable` 트리거는 보고서 행의 `UPDATE`를 막는다. 따라서 다음에 초안을 다시 열어 관찰을 바꾸더라도 이 완료본의 내용이 같이 수정되지는 않는다.

## 완료본을 남긴 채 다시 편집한다

같은 파일에 **네 번째 블록**인 `reopenInspection`을 붙인다.

```ts
export async function reopenInspection(
  db: Database,
  userId: string,
  inspectionId: string,
  expectedEditVersion: number,
) {
  return db.transaction(async (tx) => {
    const { stay, inspection } = await lockInspection(tx, userId, inspectionId);
    if (stay.archived_at)
      throw new HttpError(409, 'RECORD_ARCHIVED', 'Unarchive this record before making changes.');
    if (inspection.edit_version !== expectedEditVersion)
      throw new HttpError(
        409,
        'VERSION_CONFLICT',
        'This record was updated elsewhere. Reload it before making changes.',
        { currentEditVersion: inspection.edit_version },
      );
    if (inspection.status !== 'completed')
      throw new HttpError(409, 'ALREADY_DRAFT', 'This inspection is already open for editing.');
    if (inspection.kind === 'move_in') {
      const result = await tx.query(
        "SELECT id FROM app.inspections WHERE stay_id=$1 AND kind='move_out'",
        [stay.id],
      );
      if (result.rowCount)
        throw new HttpError(
          409,
          'MOVE_IN_LOCKED',
          'Move-in cannot be edited after move-out has started.',
        );
    }
    await tx.query("UPDATE app.inspections SET status='draft' WHERE id=$1", [inspectionId]);
    return { editVersion: await bumpVersion(tx, inspectionId) };
  });
}
```

`editable`은 `draft` 점검만 통과시키므로 재개에는 쓸 수 없다. 그래서 `reopenInspection`은 같은 검사를 직접 적되 상태 조건만 반대로 둔다. 기록이 보관됐으면 `RECORD_ARCHIVED`, 요청 버전이 현재 버전과 다르면 `VERSION_CONFLICT`, 점검이 이미 `draft`이면 `ALREADY_DRAFT`를 던진다. 입주 점검은 퇴거 점검이 이미 시작됐다면 `MOVE_IN_LOCKED`로 재개를 막는다. 이 조건은 퇴거가 특정 입주 보고서를 기준선으로 고정한 뒤에 입주 내용이 새 버전으로 바뀌지 않게 한다. 조건을 통과하면 점검 행의 상태만 `draft`로 바꾸고 `bumpVersion`을 호출하며, 저장된 보고서 행은 `UPDATE`하지 않는다. 다시 수정하고 완료하면 다음 `reportVersion`의 새 행이 만들어진다. 앞 예시에서 완료 후 버전 5를 갖고 재개하면 버전 6이 되지만, 보고서 1은 그대로 남는다.

## 퇴거의 기준 보고서를 고정하고 비교한다

마지막 **다섯 번째 블록**을 같은 파일 맨 아래에 붙인다.

```ts
export async function startMoveOut(db: Database, userId: string, stayId: string, input: unknown) {
  const data = parse(moveOutBody, input);
  return db.transaction(async (tx) => {
    const stay = await ownedStay(tx, userId, stayId, true);
    const existing = await tx.query<InspectionRow>(
      "SELECT * FROM app.inspections WHERE stay_id=$1 AND kind='move_out' FOR UPDATE",
      [stayId],
    );
    if (existing.rows[0]) {
      if (existing.rows[0].baseline_report_id !== data.baselineReportId)
        throw new HttpError(
          409,
          'BASELINE_FIXED',
          'This move-out inspection already has a baseline report.',
        );
      const summaries = await inspectionsForStay(tx, stayId);
      return {
        inspection: inspectionView(
          summaries.find((inspection) => inspection.id === existing.rows[0]!.id)!,
        ),
      };
    }
    if (stay.archived_at)
      throw new HttpError(409, 'RECORD_ARCHIVED', 'Unarchive this record before making changes.');
    const moveIn = await tx.query<InspectionRow>(
      "SELECT * FROM app.inspections WHERE stay_id=$1 AND kind='move_in' FOR UPDATE",
      [stayId],
    );
    if (moveIn.rows[0]?.status !== 'completed')
      throw new HttpError(
        409,
        'MOVE_IN_INCOMPLETE',
        'Complete the current move-in record before starting move-out.',
      );
    const reports = await tx.query<ReportRow>(
      "SELECT * FROM app.reports WHERE stay_id=$1 AND kind='move_in' ORDER BY report_version DESC LIMIT 1",
      [stayId],
    );
    if (reports.rows[0]?.id !== data.baselineReportId)
      throw new HttpError(409, 'BASELINE_OUTDATED', 'Choose the latest completed move-in report.');
    const id = randomUUID();
    const result = await tx.query<InspectionRow>(
      `INSERT INTO app.inspections (id,stay_id,kind,baseline_report_id,inspection_date)
      VALUES ($1,$2,'move_out',$3,$4) RETURNING *`,
      [id, stayId, data.baselineReportId, data.inspectionDate ?? null],
    );
    const items = await tx.query<{ id: string }>(
      'SELECT id FROM app.check_items WHERE stay_id=$1',
      [stayId],
    );
    for (const item of items.rows)
      await tx.query(
        'INSERT INTO app.observations (id,stay_id,inspection_id,item_id) VALUES ($1,$2,$3,$4)',
        [randomUUID(), stayId, id, item.id],
      );
    await tx.query('UPDATE app.stays SET updated_at=now() WHERE id=$1', [stayId]);
    return { inspection: inspectionView(result.rows[0]!) };
  });
}

export async function getComparison(db: Database, userId: string, stayId: string) {
  const stay = await ownedStay(db, userId, stayId);
  const result = await db.query<InspectionRow>(
    "SELECT * FROM app.inspections WHERE stay_id=$1 AND kind='move_out'",
    [stayId],
  );
  if (!result.rows[0])
    throw new HttpError(
      409,
      'MOVE_OUT_NOT_STARTED',
      'Start a move-out inspection to compare records.',
    );
  const view = await readInspection(db, stay, result.rows[0]);
  return {
    stay: stayView(stay),
    baseline: (await baselineFor(db, result.rows[0]))!,
    current: snapshotInspection(view),
  };
}
```

`startMoveOut`은 `moveOutBody`로 입력을 검사하고 `ownedStay(tx, userId, stayId, true)`로 소유권을 확인하면서 기록 행을 잠근다. 같은 기록에 퇴거 시작 요청이 동시에 와도 이 잠금 때문에 하나씩 처리된다. 퇴거 점검이 이미 있으면 그 행의 `baseline_report_id`와 새 요청의 `baselineReportId`를 비교한다. 같은 값이면 기존 점검을 돌려주고, 다른 값이면 `BASELINE_FIXED`로 거부한다. 덕분에 같은 퇴거 시작 요청을 다시 보내도 점검이 두 개 생기지 않는다. 새로 시작할 때는 기록이 보관되지 않아야 하고(`RECORD_ARCHIVED`), 입주 점검이 `completed`여야 한다(`MOVE_IN_INCOMPLETE`). 요청한 기준 보고서가 **가장 최신 입주 보고서**가 아니면 `BASELINE_OUTDATED`로 거부한다. 이 검사를 통과해야 `move_out` 점검을 만들고 기존 체크리스트 항목마다 새로운 관찰 행을 만든다. 입주 관찰의 조건·메모를 퇴거 관찰에 복사하지 않으므로 퇴거 상태는 새 초안으로 시작한다. `baseline_report_id`는 선택한 보고서 ID로 저장된다. 요청에 `inspectionDate`가 있으면 퇴거 점검 날짜로 함께 저장하고, 없으면 `null`로 두어 초안에서 나중에 정하게 한다.

`getComparison`은 소유권을 확인하고, 퇴거 점검이 없으면 409 `MOVE_OUT_NOT_STARTED`를 던진다. 반환하는 `baseline`은 `baselineFor`가 만든 값으로, 저장된 입주 보고서의 ID·번호와 그 스냅샷의 `current`를 담는다. `current`는 지금의 퇴거 점검을 `snapshotInspection`으로 읽은 값이다. 퇴거 점검이 아직 초안이면 `current`도 수정 중인 상태이다. 이 함수는 비교 보고서를 새로 저장하거나 화면을 그리지 않는다. `baseline_report_id`와 보고서 JSON이 있으므로 입주 점검의 현재 행을 다시 읽지 않고도 두 시점을 비교할 수 있다.

## 이 커밋에서 확인할 수 있는 범위

Node.js 24와 설치된 의존성을 사용한다. 프로젝트 루트에서 다음 명령을 실행한다. 이 명령들에는 환경 변수, DB 서버, 브라우저가 필요하지 않다.

```sh
node --version
npx tsc --noEmit -p apps/api/tsconfig.json
npx eslint apps/api/src/services/inspections.ts
npx vitest run tests/contracts.test.ts
```

예상 결과는 Node.js `v24` 표시, 타입 검사·ESLint의 종료 코드 0, 계약 테스트 **1개 파일·12개 사례 통과**이다. 계약 테스트는 `completionIssues`가 사용하는 `observationProblem`과 `todayInZone` 등 앞 회차의 공유 함수를 확인한다. 이 커밋에는 점검 서비스 전용 테스트 파일, 공개 HTTP 라우트, 화면이 아직 없다. 위 검사가 통과해도 완료 요청의 재시도와 DB 트랜잭션이 실제 DB에서 동작한다는 뜻은 아니다.

다음 세 경로는 코드를 읽으며 확인한다. 관찰의 조건이 `null`이면 초안 저장은 가능하지만 완료 검사에서 `OBSERVATION_INCOMPLETE`가 생긴다. 같은 `requestId`·`expectedEditVersion`으로 완료를 다시 요청하면 두 번째 보고서 대신 기존 `reportId`를 돌려준다. 퇴거를 시작한 뒤 다른 `baselineReportId`를 제출하면 `BASELINE_FIXED`가 난다. 이 세 경로는 학생이 함수 조건을 읽으며 판단할 **예상 경로**이고, 이 회차에서 실행한 API 테스트 결과는 아니다.

| 기준 커밋                                               | 추가                                   | 수정 | 삭제 |
| ------------------------------------------------------- | -------------------------------------- | ---- | ---- |
| `feat(inspections): add report versioning and move-out` | `apps/api/src/services/inspections.ts` | 없음 | 없음 |

정적 검사를 마친 뒤 프로젝트 루트에서 커밋한다. 메시지는 기준 커밋과 같은 `feat(inspections): add report versioning and move-out`을 쓴다.

```sh
git add apps/api/src/services/inspections.ts
git diff --cached --check
git commit -m "feat(inspections): add report versioning and move-out"
```

푸시는 아직 하지 않는다. 다음 회차에서는 관찰에 사진을 올리고 비공개 파일 저장소에서 사진 상태를 관리한다.
