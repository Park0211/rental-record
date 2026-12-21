# 08. 완료 보고서를 공유하고 삭제를 마무리하기

기준 커밋: `feat(reports): add sharing and record cleanup`

보고서 링크를 받은 사람은 해당 완료본만 읽어야 하고, 원본 기록이 삭제되거나 링크가 취소되면 그 접근도 멈춰야 한다. 그래서 **완료본을 공유하거나 원본 기록을 삭제할 때 접근 범위를 어디서 제한하는지** 코드로 정한다. 소유자 보고서 조회 → 링크 발급·검사 → 보고서 사진 조회 → 삭제 표시·정리 순서로 두 서비스 파일을 작성한다.

`apps/api/src/services/reports.ts`와 `apps/api/src/services/cleanup.ts`를 새로 만든다. 첫 파일은 아래 두 블록, 둘째 파일은 뒤의 두 블록을 **각 파일 안에서 순서대로** 이어 붙인다. 이 순서는 학습용 작성 순서이다.

## 소유자의 완료본에서 링크를 만든다

`apps/api/src/services/reports.ts`에 import, 소유자 조회, 링크 생성·목록·취소를 **첫 번째 블록**으로 쓴다.

```ts
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { Database } from '../db.js';
import type { PhotoStorage } from '../storage.js';
import { HttpError } from '../errors.js';
import {
  ownedStay,
  reportSummary,
  reportView,
  shareView,
  type PhotoRow,
  type ReportRow,
  type ShareRow,
} from './rows.js';

export async function getReport(db: Database, userId: string, reportId: string) {
  const result = await db.query<ReportRow>('SELECT * FROM app.reports WHERE id=$1', [reportId]);
  const report = result.rows[0];
  if (!report) throw new HttpError(404, 'NOT_FOUND', 'This report is not available.');
  await ownedStay(db, userId, report.stay_id);
  return reportView(report);
}

export async function listReports(db: Database, userId: string, stayId: string) {
  await ownedStay(db, userId, stayId);
  const result = await db.query<ReportRow>(
    'SELECT * FROM app.reports WHERE stay_id=$1 ORDER BY created_at DESC,report_version DESC',
    [stayId],
  );
  return { reports: result.rows.map(reportSummary) };
}

export async function createShare(
  db: Database,
  userId: string,
  reportId: string,
  expiresInDays: 1 | 7 | 30,
  appUrl: string,
) {
  return db.transaction(async (tx) => {
    const reports = await tx.query<ReportRow>('SELECT * FROM app.reports WHERE id=$1', [reportId]);
    const report = reports.rows[0];
    if (!report) throw new HttpError(404, 'NOT_FOUND', 'This report is not available.');
    await ownedStay(tx, userId, report.stay_id, true);
    await tx.query(
      'UPDATE app.share_links SET revoked_at=now() WHERE report_id=$1 AND revoked_at IS NULL',
      [reportId],
    );
    const token = randomBytes(32).toString('base64url');
    const tokenHash = createHash('sha256').update(token).digest('hex');
    const expiresAt = new Date(Date.now() + expiresInDays * 86400000).toISOString();
    const result = await tx.query<ShareRow>(
      `INSERT INTO app.share_links (id,stay_id,report_id,token_hash,expires_at)
      VALUES ($1,$2,$3,$4,$5) RETURNING *`,
      [randomUUID(), report.stay_id, reportId, tokenHash, expiresAt],
    );
    return { shareLink: shareView(result.rows[0]!), token, url: `${appUrl}/shared/${token}` };
  });
}

export async function listShares(db: Database, userId: string, reportId: string) {
  await getReport(db, userId, reportId);
  const result = await db.query<ShareRow>(
    'SELECT * FROM app.share_links WHERE report_id=$1 ORDER BY created_at DESC',
    [reportId],
  );
  return { shareLinks: result.rows.map(shareView) };
}

export async function revokeShare(db: Database, userId: string, shareId: string) {
  await db.transaction(async (tx) => {
    const result = await tx.query<ShareRow>('SELECT * FROM app.share_links WHERE id=$1', [shareId]);
    if (!result.rows[0]) throw new HttpError(404, 'NOT_FOUND', 'This share link is not available.');
    await ownedStay(tx, userId, result.rows[0].stay_id, true);
    await tx.query('UPDATE app.share_links SET revoked_at=coalesce(revoked_at,now()) WHERE id=$1', [
      shareId,
    ]);
  });
}
```

`getReport`와 `listReports`는 `ownedStay`로 기록 소유권을 확인한다. `getReport`는 저장된 스냅샷을 담은 `reportView`를, 목록은 요약인 `reportSummary`를 사용한다. 목록은 `ORDER BY created_at DESC,report_version DESC`로 최근 보고서부터 돌려준다. 두 함수는 완료본을 읽기만 하고 점검 초안을 수정하지 않는다.

`createShare`는 보고서의 기록을 소유자로 잠그고, 같은 보고서에서 아직 취소되지 않은 링크의 `revoked_at`을 채운 뒤 새 토큰을 만든다. 그래서 보고서마다 쓸 수 있는 링크는 늘 하나이며, 03회차의 부분 고유 인덱스와도 맞는다. `randomBytes(32).toString('base64url')`은 32바이트 난수를 URL에 넣을 수 있는 43글자 문자열로 만든다. 03회차에서 본 base64url은 영문자·숫자 말고는 `-`, `_`만 쓰므로 주소에 그대로 넣어도 깨지지 않는다. 32바이트 난수는 경우의 수가 너무 많아 다른 사람이 추측해 맞힐 수 없다. DB에는 토큰 원문 대신 `sha256` 해시를 `token_hash`로 저장한다. 해시에서 원래 토큰을 되돌려 만들 수는 없으므로, DB 내용이 새어 나가도 저장된 값만으로는 공유 링크 주소를 만들 수 없다. 링크로 요청이 오면 받은 토큰을 다시 해시해 저장된 값과 비교한다. 반환값 `{ shareLink, token, url }`에는 원문 `token`과 `${appUrl}/shared/${token}` 형태의 URL이 이 응답에서 한 번만 들어 있다. `listShares`가 돌려주는 `shareView` 행에는 원문 토큰이 없다.

만료 시각은 현재 시각에 `expiresInDays * 86400000`밀리초를 더해 정한다. `Date.now()`는 1970년 1월 1일 0시(UTC)부터 지금까지 흐른 밀리초 수이고, `86400000`은 하루(24×60×60×1000)의 밀리초이다. 그 합을 `new Date(...)`로 시각 객체로 만든 뒤 `toISOString()`으로 문자열로 바꾼다. 이 함수의 `1 | 7 | 30`은 TypeScript 타입이며, 실제 요청 값 검사는 09회차 라우트가 04회차의 `shareBody`로 한다.

`revokeShare`도 소유권을 확인하고 `revoked_at`을 채운다. 이미 취소된 링크를 다시 취소해도 `coalesce(revoked_at,now())`가 기존 시간을 유지한다. 05회차에서 본 대로 `coalesce`는 첫 값이 `NULL`이 아니면 그 값을 그대로 돌려준다. 링크가 없으면 404 `NOT_FOUND`이지만, 이미 취소된 링크에 다시 요청해도 오류 없이 끝난다. 링크는 보고서 읽기 권한을 부여할 뿐 수정 함수를 호출할 권한을 주지 않는다.

## 토큰으로 특정 보고서와 사진만 읽는다

같은 파일 아래에 **두 번째 블록**을 붙인다.

```ts
async function sharedReportRow(db: Database, token: string) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token))
    throw new HttpError(404, 'LINK_UNAVAILABLE', 'This link is no longer available.');
  const hash = createHash('sha256').update(token).digest('hex');
  const result = await db.query<ReportRow>(
    `SELECT r.* FROM app.share_links l JOIN app.reports r ON r.id=l.report_id
    JOIN app.stays s ON s.id=l.stay_id WHERE l.token_hash=$1 AND l.revoked_at IS NULL
    AND l.expires_at>now() AND s.deleted_at IS NULL`,
    [hash],
  );
  if (!result.rows[0])
    throw new HttpError(404, 'LINK_UNAVAILABLE', 'This link is no longer available.');
  return result.rows[0];
}

export async function getSharedReport(db: Database, token: string) {
  return reportView(await sharedReportRow(db, token));
}

export async function getSharedPhoto(
  db: Database,
  storage: PhotoStorage,
  token: string,
  photoId: string,
  variant: 'preview' | 'full',
) {
  const report = await sharedReportRow(db, token);
  const result = await db.query<PhotoRow>(
    `SELECT p.* FROM app.report_photos rp JOIN app.photos p ON p.id=rp.photo_id
    WHERE rp.report_id=$1 AND rp.photo_id=$2 AND p.status='ready'`,
    [report.id, photoId],
  );
  if (!result.rows[0]) throw new HttpError(404, 'NOT_FOUND', 'This photo is not available.');
  const photo = result.rows[0];
  let bytes: Buffer;
  try {
    bytes = await storage.get(variant === 'full' ? photo.storage_key : photo.preview_key);
  } catch {
    throw new HttpError(503, 'PHOTO_UNAVAILABLE', 'The photo could not be loaded. Try again.');
  }
  // A slow storage request should not outlive a revocation unnoticed.
  await sharedReportRow(db, token);
  return bytes;
}
```

`sharedReportRow`는 먼저 정규식 `/^[A-Za-z0-9_-]{43}$/`로 토큰이 43글자 base64url 모양인지 확인하고 해시를 계산한다. SQL `JOIN`은 `share_links` 행에 그 링크의 `reports` 행과 `stays` 행을 붙인다. 해시가 맞아도 링크가 취소됐거나(`revoked_at`), 만료됐거나(`expires_at>now()`가 거짓), 기록이 삭제 표시됐다면 행을 돌려주지 않는다. 모양이 틀린 토큰과 이런 경우는 모두 같은 404 `LINK_UNAVAILABLE`이 된다. `getSharedReport`는 이 한 보고서의 스냅샷만 반환한다. 토큰으로 하는 조회는 소유자의 일반 기록 목록이나 편집 서비스로 이어지지 않는다.

`getSharedPhoto`는 토큰으로 보고서를 찾은 뒤 `report_photos`에서 **그 보고서에 연결된 `ready` 사진 ID**인지 다시 확인한다. 같은 기록의 다른 사진 ID를 추측해도 이 조회를 통과하지 못한다. 사진 파일은 비공개 저장소에서 읽으며, 저장소 읽기가 실패하면 503 `PHOTO_UNAVAILABLE`이다. 느린 저장소 호출 뒤에는 링크를 한 번 더 검사한다. 이 재확인은 그사이 링크가 취소됐을 때 바이트를 내보내지 않게 한다. 다만 마지막 검사 이후에 일어나는 변경까지 막지는 못한다. 이 커밋에는 이 함수를 붙일 공개 HTTP 라우트가 아직 없다.

## 삭제 표시와 파일 정리를 나눈다

`apps/api/src/services/cleanup.ts`를 만든다. 먼저 import, `purgeDeletedStay`, `deleteStay`를 **첫 번째 블록**으로 작성한다.

```ts
import type { Database } from '../db.js';
import type { PhotoStorage } from '../storage.js';
import { HttpError } from '../errors.js';
import { bumpVersion, ownedStay, type PhotoRow, type StayRow, type InspectionRow } from './rows.js';

interface Dependencies {
  db: Database;
  storage: PhotoStorage;
}

export async function purgeDeletedStay({ db, storage }: Dependencies, stayId: string) {
  const pending = await db.query<StayRow>(
    'SELECT * FROM app.stays WHERE id=$1 AND deleted_at IS NOT NULL',
    [stayId],
  );
  if (!pending.rows[0]) return;
  const photos = await db.query<PhotoRow>('SELECT * FROM app.photos WHERE stay_id=$1', [stayId]);
  const keys = photos.rows.flatMap((photo) => [photo.storage_key, photo.preview_key]);
  if (keys.length) await storage.remove(keys);
  await db.transaction(async (tx) => {
    const found = await tx.query<StayRow>('SELECT * FROM app.stays WHERE id=$1 FOR UPDATE', [
      stayId,
    ]);
    if (!found.rows[0]?.deleted_at) return;
    await tx.query('DELETE FROM app.share_links WHERE stay_id=$1', [stayId]);
    await tx.query('DELETE FROM app.report_photos WHERE stay_id=$1', [stayId]);
    // Move-out holds a foreign key to its move-in baseline, so it is removed first.
    for (const kind of ['move_out', 'move_in']) {
      await tx.query('DELETE FROM app.reports WHERE stay_id=$1 AND kind=$2', [stayId, kind]);
      await tx.query(
        `DELETE FROM app.photos WHERE observation_id IN
        (SELECT o.id FROM app.observations o JOIN app.inspections i ON i.id=o.inspection_id WHERE i.stay_id=$1 AND i.kind=$2)`,
        [stayId, kind],
      );
      await tx.query(
        'DELETE FROM app.observations WHERE inspection_id IN (SELECT id FROM app.inspections WHERE stay_id=$1 AND kind=$2)',
        [stayId, kind],
      );
      await tx.query('DELETE FROM app.inspections WHERE stay_id=$1 AND kind=$2', [stayId, kind]);
    }
    await tx.query('DELETE FROM app.check_items WHERE stay_id=$1', [stayId]);
    await tx.query('DELETE FROM app.rooms WHERE stay_id=$1', [stayId]);
    await tx.query('DELETE FROM app.stays WHERE id=$1', [stayId]);
  });
}

export async function deleteStay(
  deps: Dependencies,
  userId: string,
  stayId: string,
  confirmationTitle: string,
) {
  await deps.db.transaction(async (tx) => {
    const stay = await ownedStay(tx, userId, stayId, true, true);
    if (stay.title !== confirmationTitle)
      throw new HttpError(
        422,
        'CONFIRMATION_MISMATCH',
        'Enter the record name exactly to delete it.',
      );
    await tx.query(
      'UPDATE app.stays SET deleted_at=coalesce(deleted_at,now()),updated_at=now() WHERE id=$1',
      [stayId],
    );
    await tx.query(
      'UPDATE app.share_links SET revoked_at=coalesce(revoked_at,now()) WHERE stay_id=$1',
      [stayId],
    );
  });
  try {
    await purgeDeletedStay(deps, stayId);
    return { deletionPending: false };
  } catch {
    return { deletionPending: true };
  }
}
```

`deleteStay`는 `confirmationTitle`이 실제 기록 제목과 정확히 같은지 확인하고, 다르면 422 `CONFIRMATION_MISMATCH`를 던진다. 트랜잭션에서 `deleted_at`을 채우고 해당 기록의 공유 링크를 모두 취소한다. 이 시점부터 일반 소유자 조회는 `ownedStay`에서 거부되고, 공유 조회도 `s.deleted_at IS NULL` 조건에 걸린다. 이어서 `purgeDeletedStay`를 시도한다. 파일 또는 DB 삭제가 실패하면 `{ deletionPending: true }`를 반환하고, 정리는 나중에 다시 시도한다. `ownedStay(..., true, true)`의 마지막 `true`는 `allowDeleted`이며, 삭제 요청을 다시 보냈을 때 이미 삭제 표시된 기록도 찾을 수 있게 한다.

`purgeDeletedStay`는 삭제 표시된 기록일 때만 동작한다. 사진 저장 키를 읽어 저장소 파일을 지운 뒤, 트랜잭션에서 링크 → 보고서 사진 참조를 지운다. 이어서 `for (const kind of ['move_out', 'move_in'])`으로 퇴거·입주 점검을 차례로 돌며 종류마다 보고서 → 사진 → 관찰 → 점검을 지우고, 마지막에 항목 → 방 → 기록을 지운다. 코드 주석대로 퇴거 점검이 입주 보고서를 기준선으로 참조하므로 퇴거 쪽을 먼저 지운다. 파일 저장소는 DB 트랜잭션 밖에 있어서, 파일 삭제가 성공한 뒤 DB 삭제가 실패할 수 있다. 두 작업은 모두 성공하거나 모두 취소되는 원자적 삭제가 아니다. 그래서 먼저 삭제 표시를 남기고, 정리는 재시도할 수 있게 나눈다.

## 중단된 작업을 다시 정리한다

같은 `cleanup.ts` 아래에 **두 번째 블록**을 붙인다.

```ts
export async function cleanupResources(deps: Dependencies) {
  const { db, storage } = deps;
  const summary = {
    interruptedUploads: 0,
    removedPhotoFiles: 0,
    deletedStays: 0,
    orphanFiles: 0,
    failures: 0,
  };
  const pending = await db.query<{
    id: string;
    stay_id: string;
  }>(`SELECT DISTINCT i.id,i.stay_id FROM app.photos p
    JOIN app.observations o ON o.id=p.observation_id JOIN app.inspections i ON i.id=o.inspection_id
    WHERE p.status='pending' AND p.removed_at IS NULL AND p.uploaded_at < now()-interval '10 minutes'`);
  for (const candidate of pending.rows) {
    const changed = await db.transaction(async (tx) => {
      const stays = await tx.query<StayRow>('SELECT * FROM app.stays WHERE id=$1 FOR UPDATE', [
        candidate.stay_id,
      ]);
      if (!stays.rows[0] || stays.rows[0].deleted_at) return 0;
      const inspections = await tx.query<InspectionRow>(
        'SELECT * FROM app.inspections WHERE id=$1 FOR UPDATE',
        [candidate.id],
      );
      if (!inspections.rows[0]) return 0;
      const result = await tx.query(
        `UPDATE app.photos SET status='failed',last_error='The upload was interrupted. Retry or remove it.'
        WHERE observation_id IN (SELECT id FROM app.observations WHERE inspection_id=$1)
        AND status='pending' AND removed_at IS NULL AND uploaded_at < now()-interval '10 minutes'`,
        [candidate.id],
      );
      if (result.rowCount) await bumpVersion(tx, candidate.id);
      return result.rowCount;
    });
    summary.interruptedUploads += changed;
  }
  const photos =
    await db.query<PhotoRow>(`SELECT p.* FROM app.photos p WHERE (p.removed_at IS NOT NULL OR p.status='failed')
    AND NOT EXISTS (SELECT FROM app.report_photos rp WHERE rp.photo_id=p.id)`);
  for (const photo of photos.rows) {
    try {
      await storage.remove([photo.storage_key, photo.preview_key]);
      summary.removedPhotoFiles += 2;
    } catch {
      summary.failures += 1;
    }
  }
  const stays = await db.query<{ id: string }>(
    'SELECT id FROM app.stays WHERE deleted_at IS NOT NULL',
  );
  for (const stay of stays.rows) {
    try {
      await purgeDeletedStay(deps, stay.id);
      summary.deletedStays += 1;
    } catch {
      summary.failures += 1;
    }
  }
  try {
    const files = await storage.list();
    const current = await db.query<{ storage_key: string; preview_key: string }>(
      'SELECT storage_key,preview_key FROM app.photos',
    );
    const known = new Set(current.rows.flatMap((row) => [row.storage_key, row.preview_key]));
    const cutoff = Date.now() - 86400000;
    const orphaned = files.filter(
      (file) => !known.has(file.key) && new Date(file.createdAt).getTime() < cutoff,
    );
    if (orphaned.length) await storage.remove(orphaned.map((file) => file.key));
    summary.orphanFiles = orphaned.length;
  } catch {
    summary.failures += 1;
  }
  return summary;
}
```

`cleanupResources`는 네 부류를 순서대로 처리하고 처리 수를 `summary`의 `interruptedUploads`, `removedPhotoFiles`, `deletedStays`, `orphanFiles`, `failures`에 담아 돌려준다. 첫째, 10분 넘게 `pending`인 업로드를 `failed`로 바꾸고 점검 버전을 올린다. SQL의 `now()-interval '10 minutes'`는 지금보다 10분 이른 시각이고, `SELECT DISTINCT`는 한 점검에 그런 사진이 여러 장 있어도 그 점검을 한 번만 돌려준다. 둘째, 제거됐거나 실패한 사진 중 **`report_photos` 참조가 없는** 사진의 저장소 파일을 지운다. DB 행은 남긴다. 셋째, 삭제 표시된 기록은 `purgeDeletedStay`로 다시 시도한다. 넷째, DB가 모르는 파일 중 하루 넘은 파일을 지운다. 이때 `Set`에 현재 DB의 저장 키를 모아 저장소 목록과 비교한다. 둘째~넷째 단계는 실패를 `try/catch`로 받아 `failures`에 더하고 다음 대상을 계속 처리한다. 첫째 단계에는 `try/catch`가 없으므로, 여기서 난 오류는 함수 밖으로 나간다.

이 함수는 정리 작업의 본문이다. 이를 실행하는 명령 `scripts/cleanup.ts`는 09회차에 추가되며, 이 시점에는 정리를 실행할 명령도 예약된 작업도 없다.

## 확인과 Git 작업

Node.js 24와 설치된 의존성으로 프로젝트 루트에서 실행한다. 정적 검사에는 서버·브라우저가 필요하지 않다.

```sh
node --version
npx tsc --noEmit -p apps/api/tsconfig.json
npx eslint apps/api/src/services/reports.ts apps/api/src/services/cleanup.ts
```

예상 결과는 Node.js `v24` 표시와 타입 검사·ESLint 종료 코드 0이다. 이어서 코드를 따라가며, 취소된 토큰은 `sharedReportRow`의 `revoked_at IS NULL`을, 다른 보고서의 사진은 `rp.report_id=$1`을 통과하지 못하는지 확인한다. 이는 코드 독해로 얻은 예상 경로이다. HTTP 공유 링크와 삭제·정리 통합 테스트가 아직 없으므로 브라우저 접근 결과는 확인하지 않는다.

| 기준 커밋                                       | 추가                                                                   | 수정 | 삭제 |
| ----------------------------------------------- | ---------------------------------------------------------------------- | ---- | ---- |
| `feat(reports): add sharing and record cleanup` | `apps/api/src/services/reports.ts`, `apps/api/src/services/cleanup.ts` | 없음 | 없음 |

검사를 마친 뒤 프로젝트 루트에서 기준 커밋과 같은 메시지 `feat(reports): add sharing and record cleanup`으로 커밋한다.

```sh
git add apps/api/src/services/reports.ts apps/api/src/services/cleanup.ts
git diff --cached --check
git commit -m "feat(reports): add sharing and record cleanup"
```

푸시는 아직 하지 않는다. 다음 회차에서 인증과 HTTP 라우트를 연결하면 이 서비스들을 HTTP로 호출할 수 있게 된다.
