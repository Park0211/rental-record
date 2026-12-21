# 07. 사진 업로드가 완료되는 시점 정하기

기준 커밋: `feat(photos): add private image uploads`

점검 메모에 사진을 붙이려면 파일을 받았다는 사실과 실제로 읽을 수 있는 사진이 저장됐다는 사실을 구분해야 한다. 그래서 **선택한 사진이 언제 저장 완료가 되고 누가 다시 볼 수 있는지**를 코드로 정한다. 앞에서 만든 `observations` 행과 편집 버전으로 업로드를 예약하고, 이미지 변환과 비공개 저장이 끝나면 `ready`로 확정한다. 읽기와 삭제에서는 소유권과 보고서 참조를 확인한다.

`apps/api/src/services/photos.ts` 한 파일을 추가한다. 아래 세 TypeScript 블록을 **하나의 파일에 순서대로** 붙인다. 첫째·둘째 블록은 `uploadPhoto` 한 함수의 앞·뒤 부분이므로 첫째 블록 끝에서 파일이 잠시 미완성 상태가 된다. 셋째 블록은 삭제와 소유자 조회이다.

## 소유권과 업로드 ID를 확인하고 예약한다

프로젝트 루트에서 `apps/api/src/services/photos.ts`를 만든다. import, 입력 타입, `uploadPhoto`의 예약 단계까지 **첫 번째 블록**을 작성한다.

```ts
import { createHash, randomUUID } from 'node:crypto';
import sharp, { type OutputInfo } from 'sharp';
import { LIMITS } from '@rental-record/contracts';
import type { Database } from '../db.js';
import type { PhotoStorage } from '../storage.js';
import { HttpError } from '../errors.js';
import {
  bumpVersion,
  editable,
  lockInspection,
  ownedStay,
  photoView,
  type ObservationRow,
  type PhotoRow,
  type StayRow,
  type InspectionRow,
} from './rows.js';

interface UploadInput {
  clientUploadId: string;
  expectedEditVersion: number;
}
interface UploadFile {
  buffer: Buffer;
  size: number;
  mimetype: string;
  originalname: string;
}
interface Dependencies {
  db: Database;
  storage: PhotoStorage;
}

export async function uploadPhoto(
  { db, storage }: Dependencies,
  userId: string,
  observationId: string,
  data: UploadInput,
  file: UploadFile,
) {
  if (file.size > LIMITS.photoBytes)
    throw new HttpError(413, 'FILE_TOO_LARGE', 'Photos must be 10 MiB or smaller.');
  const hash = createHash('sha256').update(file.buffer).digest('hex');
  const reservation = await db.transaction(async (tx) => {
    const observed = await tx.query<ObservationRow>('SELECT * FROM app.observations WHERE id=$1', [
      observationId,
    ]);
    if (!observed.rows[0]) throw new HttpError(404, 'NOT_FOUND', 'This item is not available.');
    const { stay, inspection } = await lockInspection(tx, userId, observed.rows[0].inspection_id);
    const prior = await tx.query<PhotoRow>(
      'SELECT * FROM app.photos WHERE stay_id=$1 AND client_upload_id=$2',
      [stay.id, data.clientUploadId],
    );
    if (prior.rows[0]) {
      const photo = prior.rows[0];
      if (
        photo.observation_id !== observationId ||
        photo.source_sha256 !== hash ||
        photo.removed_at
      ) {
        throw new HttpError(
          409,
          'UPLOAD_ID_REUSED',
          'This upload ID belongs to another or removed upload.',
        );
      }
      return {
        photo,
        inspectionId: inspection.id,
        editVersion: inspection.edit_version,
        existing: true,
      };
    }
    editable(stay, inspection, data.expectedEditVersion);
    const stillExists = await tx.query('SELECT id FROM app.observations WHERE id=$1', [
      observationId,
    ]);
    if (!stillExists.rowCount) throw new HttpError(404, 'NOT_FOUND', 'This item is not available.');
    const counts = await tx.query<{ item_count: string; inspection_count: string }>(
      `SELECT
      count(*) FILTER (WHERE p.observation_id=$1) AS item_count, count(*) AS inspection_count
      FROM app.photos p JOIN app.observations o ON o.id=p.observation_id WHERE o.inspection_id=$2 AND p.removed_at IS NULL`,
      [observationId, inspection.id],
    );
    if (
      Number(counts.rows[0]!.item_count) >= LIMITS.photosPerItem ||
      Number(counts.rows[0]!.inspection_count) >= LIMITS.photosPerInspection
    ) {
      throw new HttpError(
        422,
        'PHOTO_LIMIT',
        'Use up to 5 photos per item and 40 photos per inspection. Remove a failed upload before trying again.',
      );
    }
    const id = randomUUID();
    const result = await tx.query<PhotoRow>(
      `INSERT INTO app.photos
      (id,stay_id,observation_id,client_upload_id,source_sha256,storage_key,preview_key)
      VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [
        id,
        stay.id,
        observationId,
        data.clientUploadId,
        hash,
        `${stay.id}/${id}/full.webp`,
        `${stay.id}/${id}/preview.webp`,
      ],
    );
    return {
      photo: result.rows[0]!,
      inspectionId: inspection.id,
      editVersion: await bumpVersion(tx, inspection.id),
      existing: false,
    };
  });
  if (reservation.existing)
    return {
      photo: photoView(reservation.photo),
      editVersion: reservation.editVersion,
      existing: true,
    };
```

`file.size`가 `LIMITS.photoBytes`(10 MiB, 즉 10×1024×1024바이트)를 넘으면 DB를 건드리기 전에 413 `FILE_TOO_LARGE`가 난다. `file`은 09회차 라우트에서 업로드 처리 라이브러리 multer가 넘겨줄 파일 객체이다. 위의 `UploadFile` 타입대로 `buffer`에 파일 바이트 전체, `size`에 바이트 수, `mimetype`에 브라우저가 붙인 형식 이름(예: `image/jpeg`), `originalname`에 원래 파일 이름이 들어 있다. `createHash('sha256').update(file.buffer).digest('hex')`는 받은 바이트의 해시를 만든다. 03회차에서 본 해시는 같은 바이트에서 항상 같은 값이 나오고, 바이트가 조금만 달라도 전혀 다른 값이 나온다. 여기서 쓰는 SHA-256 해시는 64글자 16진수 문자열이다. 해시를 쓰면 바이트 전체를 보관하지 않고도 같은 업로드 ID로 다시 온 파일이 처음 파일과 같은지 비교할 수 있다. 트랜잭션에서 관찰 행을 찾고 `lockInspection`으로 소유자와 점검을 확인한다. 같은 기록에서 `clientUploadId`가 이미 있으면 관찰 ID·바이트 해시·삭제 여부를 대조한다. 같은 ID에 다른 파일이나 항목을 붙였거나 이미 제거한 업로드이면 409 `UPLOAD_ID_REUSED`이다. 동일한 예약이면 기존 사진 행과 현재 버전을 `existing: true`와 함께 돌려준다. 이 분기는 `editable`보다 앞에 있으므로, 응답을 받지 못한 브라우저가 같은 요청을 다시 보내면 그사이 버전이 올라갔어도 충돌 없이 같은 결과를 받는다. **이 분기는 실패한 행을 다시 변환하지 않는다.** 실패한 행은 제거되기 전까지 사진 수 제한에 포함되고 06회차의 `PHOTO_INCOMPLETE`로 완료도 막는다. 그래서 실패한 업로드는 제거한 뒤 새 업로드 ID로 다시 보내야 한다.

새 예약에는 `editable`로 초안과 `expectedEditVersion`을 확인한다. 이어서 이 점검에서 제거되지 않은 사진(`removed_at IS NULL`)을 센다. `count(*) FILTER (WHERE p.observation_id=$1)`는 그중 이 관찰에 붙은 수(`item_count`)를, `count(*)`는 점검 전체 수(`inspection_count`)를 한 번의 조회로 함께 센다. 이미 항목에 5개 또는 점검에 40개가 있으면 새 업로드를 422 `PHOTO_LIMIT`로 거부하며, 오류 문구도 실패한 업로드를 먼저 제거하라고 안내한다. `pending`·`failed` 행도 이 수에 들어간다. 통과하면 `app.photos`에 `pending` 행을 만든다. `storage_key`와 `preview_key`는 `${stay.id}/${id}/full.webp`, `${stay.id}/${id}/preview.webp`처럼 기록·사진 UUID로 만들며, `bumpVersion`으로 점검의 편집 버전을 올린다. 이 시점에는 아직 저장소에 WebP 파일이 없다. `UploadInput`은 TypeScript 타입일 뿐이고, 업로드 ID의 UUID 형식 같은 요청 검증은 09회차의 라우트가 맡는다. `file.mimetype`과 `originalname`은 이 함수의 파일 판정에 쓰이지 않는다.

## 파일을 변환한 뒤 상태를 확정한다

같은 함수의 나머지인 **두 번째 블록**을 바로 이어 쓴다.

```ts
  const { photo, inspectionId } = reservation;
  try {
    let full: { data: Buffer; info: OutputInfo };
    let preview: Buffer;
    try {
      const input = sharp(file.buffer, { limitInputPixels: LIMITS.imagePixels, failOn: 'warning' });
      const meta = await input.metadata();
      if (!['jpeg', 'png', 'webp'].includes(meta.format ?? '') || (meta.pages ?? 1) > 1) {
        throw new HttpError(415, 'UNSUPPORTED_IMAGE', 'Choose a still JPEG, PNG, or WebP image.');
      }
      if (!meta.width || !meta.height || meta.width * meta.height > LIMITS.imagePixels) {
        throw new HttpError(
          413,
          'IMAGE_TOO_LARGE',
          'Photos must contain no more than 50 megapixels.',
        );
      }
      full = await input
        .clone()
        .rotate()
        .resize({ width: 2400, height: 2400, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 85 })
        .toBuffer({ resolveWithObject: true });
      preview = await input
        .clone()
        .rotate()
        .resize({ width: 1200, height: 1200, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 80 })
        .toBuffer();
    } catch (error) {
      if (error instanceof HttpError) throw error;
      if (error instanceof Error && /pixel limit/i.test(error.message)) {
        throw new HttpError(
          413,
          'IMAGE_TOO_LARGE',
          'Photos must contain no more than 50 megapixels.',
        );
      }
      throw new HttpError(
        415,
        'INVALID_IMAGE',
        'The file could not be read as a JPEG, PNG, or WebP image.',
      );
    }
    await storage.put(photo.storage_key, full.data);
    await storage.put(photo.preview_key, preview);
    const result = await db.transaction(async (tx) => {
      const stays = await tx.query<StayRow>('SELECT * FROM app.stays WHERE id=$1 FOR UPDATE', [
        photo.stay_id,
      ]);
      if (!stays.rows[0] || stays.rows[0].deleted_at) return null;
      const inspections = await tx.query<InspectionRow>(
        'SELECT * FROM app.inspections WHERE id=$1 FOR UPDATE',
        [inspectionId],
      );
      const found = await tx.query<PhotoRow>('SELECT * FROM app.photos WHERE id=$1 FOR UPDATE', [
        photo.id,
      ]);
      if (
        !inspections.rows[0] ||
        !found.rows[0] ||
        found.rows[0].removed_at ||
        found.rows[0].status !== 'pending'
      )
        return null;
      const updated = await tx.query<PhotoRow>(
        `UPDATE app.photos SET status='ready',byte_size=$2,width=$3,height=$4,uploaded_at=now(),last_error=NULL WHERE id=$1 RETURNING *`,
        [photo.id, full.data.length, full.info.width, full.info.height],
      );
      return {
        photo: photoView(updated.rows[0]!),
        editVersion: await bumpVersion(tx, inspectionId),
        existing: false,
      };
    });
    if (!result) {
      await storage.remove([photo.storage_key, photo.preview_key]).catch(() => undefined);
      throw new HttpError(
        409,
        'UPLOAD_CANCELLED',
        'This upload was removed or the record was deleted.',
      );
    }
    return result;
  } catch (error) {
    await storage.remove([photo.storage_key, photo.preview_key]).catch(() => undefined);
    const problem =
      error instanceof HttpError
        ? error
        : new HttpError(
            503,
            'PHOTO_STORAGE_FAILED',
            'The photo could not be stored. Retry or remove this upload.',
          );
    const version = await db.transaction(async (tx) => {
      const stays = await tx.query<StayRow>('SELECT * FROM app.stays WHERE id=$1 FOR UPDATE', [
        photo.stay_id,
      ]);
      if (!stays.rows[0] || stays.rows[0].deleted_at) return null;
      const inspection = await tx.query<InspectionRow>(
        'SELECT * FROM app.inspections WHERE id=$1 FOR UPDATE',
        [inspectionId],
      );
      if (!inspection.rows[0]) return null;
      const updated = await tx.query(
        "UPDATE app.photos SET status='failed',last_error=$2 WHERE id=$1 AND removed_at IS NULL AND status='pending'",
        [photo.id, problem.message],
      );
      return updated.rowCount ? bumpVersion(tx, inspectionId) : inspection.rows[0].edit_version;
    });
    throw new HttpError(problem.status, problem.code, problem.message, {
      photoId: photo.id,
      editVersion: version,
    });
  }
}
```

예약 트랜잭션이 끝난 뒤 `sharp(file.buffer, ...)`로 실제 이미지를 해석한다. 옵션의 `limitInputPixels`는 sharp가 읽을 픽셀 수를 `LIMITS.imagePixels`로 제한하고, `failOn: 'warning'`은 경고가 나는 손상된 파일도 오류로 처리한다. 파일 이름이나 브라우저가 보낸 MIME 형식 이름(`mimetype`)을 믿지 않고, 파일 바이트를 실제 픽셀로 해석하는 디코딩의 결과인 `meta.format`, `meta.pages`, `width`, `height`를 확인한다. 형식이 JPEG·PNG·WebP가 아니거나 여러 페이지(움직이는 이미지)이면 415 `UNSUPPORTED_IMAGE`, 5천만 픽셀을 넘으면 413 `IMAGE_TOO_LARGE`, 아예 읽을 수 없으면 415 `INVALID_IMAGE`이다. sharp가 픽셀 한도 때문에 던진 오류도 메시지에 `pixel limit`이 들어 있으면 같은 413으로 바꾼다. 휴대폰 사진은 세로로 찍어도 픽셀은 가로로 저장하고 EXIF라는 메타데이터(사진 자체가 아니라 사진에 대한 정보)에 “90도 돌려 보여 줄 것” 같은 방향 정보를 남기는 경우가 있다. 인자 없는 `.rotate()`는 이 정보대로 픽셀을 실제로 돌린다. WebP는 같은 화질이면 대개 JPEG·PNG보다 작은 용량으로 저장되는 이미지 형식이다. sharp는 `withMetadata()`를 따로 호출하지 않으면 출력 파일에 EXIF 같은 메타데이터를 남기지 않으므로, 촬영 위치 같은 정보도 저장되는 WebP에서 빠진다. 10회차의 사진 테스트는 저장된 원본의 `exif`와 `orientation`이 비어 있는지 확인한다. 이어서 `input.clone()`으로 같은 입력에서 처리 과정을 두 갈래로 나눠 원본용과 미리보기용 WebP를 하나씩 만든다. `fit: 'inside'`는 비율을 유지하며 가로·세로를 각각 2400픽셀(미리보기는 1200픽셀) 안으로 줄이고, `withoutEnlargement: true`는 그보다 작은 사진을 키우지 않는다. 원본은 `quality: 85`, 미리보기는 `quality: 80`으로 압축한다. 원본 쪽의 `toBuffer({ resolveWithObject: true })`는 바이트와 함께 `info`의 가로·세로를 돌려주며, 뒤에서 이 값을 사진 행에 저장한다. 이미지 디코딩과 두 파일의 `storage.put`은 오래 걸릴 수 있어 DB 트랜잭션 **밖**에서 수행한다.

두 파일 저장 뒤 새 트랜잭션에서 기록·점검·사진 행을 다시 잠근다. 삭제된 기록이거나 사진이 제거됐거나 더 이상 `pending`이 아니면 트랜잭션이 `null`을 돌려주고, 코드는 파일을 지운 뒤 409 `UPLOAD_CANCELLED`를 낸다. 그대로라면 변환된 원본의 바이트 수·가로·세로를 저장하고 상태를 `ready`로 바꾼 뒤 버전을 다시 올린다. 이 재확인 덕분에 예약만 된 사진이나 저장 도중 제거된 사진은 `ready`가 되지 않는다.

변환이나 저장에 실패하면 바깥 `try/catch`의 `catch`가 두 파일 삭제를 시도한 뒤, 행이 아직 `pending`이고 제거되지 않았을 때만 `failed`와 오류 메시지 `last_error`로 바꾸고 버전을 올린다. 반환 오류의 `details`에는 `photoId`와 현재 `editVersion`이 들어가므로, 화면은 이 값으로 실패한 사진을 표시하고 제거할 수 있다. `error instanceof HttpError`는 이미 분류된 오류의 상태와 코드를 유지하고, 나머지 저장 오류는 503 `PHOTO_STORAGE_FAILED`로 정리한다. 각 `await`가 파일 처리와 상태 갱신의 순서를 보장하지만, 파일 저장소 작업 자체가 DB 트랜잭션에 포함되지는 않는다.

## 삭제와 다시 읽기의 권한을 확인한다

같은 파일 아래에 **세 번째 블록**을 붙인다.

```ts
export async function removePhoto(
  { db, storage }: Dependencies,
  userId: string,
  photoId: string,
  expectedEditVersion: number,
) {
  const result = await db.transaction(async (tx) => {
    const found = await tx.query<PhotoRow & { inspection_id: string }>(
      `SELECT p.*,o.inspection_id FROM app.photos p JOIN app.observations o ON o.id=p.observation_id WHERE p.id=$1`,
      [photoId],
    );
    const photo = found.rows[0];
    if (!photo) throw new HttpError(404, 'NOT_FOUND', 'This photo is not available.');
    const { stay, inspection } = await lockInspection(tx, userId, photo.inspection_id);
    editable(stay, inspection, expectedEditVersion);
    const updated = await tx.query(
      'UPDATE app.photos SET removed_at=now() WHERE id=$1 AND removed_at IS NULL',
      [photoId],
    );
    const references = await tx.query('SELECT photo_id FROM app.report_photos WHERE photo_id=$1', [
      photoId,
    ]);
    return {
      editVersion: updated.rowCount
        ? await bumpVersion(tx, inspection.id)
        : inspection.edit_version,
      keys: references.rowCount ? [] : [photo.storage_key, photo.preview_key],
    };
  });
  if (result.keys.length) await storage.remove(result.keys).catch(() => undefined);
  return { editVersion: result.editVersion };
}

export async function ownerPhoto(
  db: Database,
  storage: PhotoStorage,
  userId: string,
  photoId: string,
  variant: 'preview' | 'full',
) {
  const result = await db.query<PhotoRow>('SELECT * FROM app.photos WHERE id=$1', [photoId]);
  const photo = result.rows[0];
  if (!photo) throw new HttpError(404, 'NOT_FOUND', 'This photo is not available.');
  await ownedStay(db, userId, photo.stay_id);
  if (photo.status !== 'ready')
    throw new HttpError(404, 'NOT_FOUND', 'This photo is not available.');
  if (photo.removed_at) {
    const references = await db.query('SELECT photo_id FROM app.report_photos WHERE photo_id=$1', [
      photoId,
    ]);
    if (!references.rowCount) throw new HttpError(404, 'NOT_FOUND', 'This photo is not available.');
  }
  try {
    return await storage.get(variant === 'full' ? photo.storage_key : photo.preview_key);
  } catch {
    throw new HttpError(503, 'PHOTO_UNAVAILABLE', 'The photo could not be loaded. Try again.');
  }
}
```

`removePhoto`는 소유권·초안·버전을 검사하고, 행을 지우지 않고 `removed_at`만 채운다. 이미 제거된 사진이면 버전을 올리지 않는다. `report_photos`가 이 사진을 참조하지 않으면 트랜잭션 뒤 원본·미리보기 파일을 제거한다. 완료 보고서가 참조하는 사진이면 저장 키를 삭제 대상으로 내보내지 않는다. 이렇게 하면 초안에서 사진을 지워도 과거 완료본의 사진은 남는다.

`ownerPhoto`는 사진 행을 찾은 뒤 `ownedStay`로 소유자를 확인한다. 상태가 `ready`가 아니면 404 `NOT_FOUND`이고, 제거된 사진은 보고서가 참조할 때만 읽을 수 있다. `variant`가 `'full'`인지 `'preview'`인지에 따라 비공개 저장소의 해당 키를 읽는다. 저장소 실패는 503 `PHOTO_UNAVAILABLE`로 바꾼다. 이 함수는 바이트를 돌려줄 뿐 공개 URL을 만들지 않는다. HTTP 라우트는 09회차에, 브라우저 업로드는 13회차에 추가된다.

## 확인과 Git 작업

Node.js 24와 설치된 의존성으로 프로젝트 루트에서 실행한다. 정적 검사에는 DB 서버나 브라우저가 필요하지 않다.

```sh
node --version
npx tsc --noEmit -p apps/api/tsconfig.json
npx eslint apps/api/src/services/photos.ts
```

예상 결과는 Node.js `v24` 표시와 두 검사 명령의 종료 코드 0이다. 이어서 코드를 따라가며 확인한다. 같은 업로드 ID로 같은 파일을 보내면 기존 행을 돌려주고, 다른 파일을 보내면 `UPLOAD_ID_REUSED`가 난다. 파일 저장 뒤 사진 행이 제거됐다면 `ready`로 확정하지 않고 파일을 정리한다. 이 경로는 **코드를 따라 읽은 예상 결과**이며 서비스 테스트로 확인한 결과가 아니다. 업로드 화면과 API 통합 테스트는 아직 없다.

| 기준 커밋                                 | 추가                              | 수정 | 삭제 |
| ----------------------------------------- | --------------------------------- | ---- | ---- |
| `feat(photos): add private image uploads` | `apps/api/src/services/photos.ts` | 없음 | 없음 |

검사를 마친 뒤 프로젝트 루트에서 기준 커밋과 같은 메시지 `feat(photos): add private image uploads`로 커밋한다.

```sh
git add apps/api/src/services/photos.ts
git diff --cached --check
git commit -m "feat(photos): add private image uploads"
```

푸시는 아직 하지 않는다. 다음 회차에서는 공유 링크로 완료 보고서의 사진을 읽을 수 있는 범위를 정한다.
