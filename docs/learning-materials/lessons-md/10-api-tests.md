# 10. API 규칙을 실제 요청으로 검증하기

기준 커밋: `test(api): cover records ownership and inspections`, `test(api): cover photos sharing and cleanup`

서비스 함수가 타입 검사를 통과해도 HTTP 요청, DB 제약, 사진 저장소가 함께 동작한다는 증거는 되지 않는다. 그래서 **소유권·버전·사진·공유 규칙이 실제 HTTP 요청에서도 지켜지는지** 테스트로 확인한다. 02회차의 계약 테스트처럼 함수 하나를 직접 부르는 테스트를 단위 테스트라고 한다. 이 회차처럼 HTTP 요청에서 시작해 라우트·서비스·DB·저장소를 함께 실행하는 테스트는 통합 테스트라고 한다. 첫 커밋에서 독립된 테스트 환경과 기록·점검 사례를 만들고, 두 번째 커밋에서 사진·공유·정리 사례를 더한다. 각 테스트 파일은 해당 커밋에서 처음 생긴다.

## 첫 커밋: 임시 DB와 두 사용자

프로젝트 루트에 `tests/api` 폴더를 만든다. `tests/api/helpers.ts`를 새로 만들고 다음 **전체 파일**을 작성한다.

```ts
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import request, { type Response } from 'supertest';
import { expect } from 'vitest';
import sharp from 'sharp';
import type { Condition, InspectionView, Report, Stay } from '@rental-record/contracts';
import { createApp } from '../../apps/api/src/app.js';
import { readConfig } from '../../apps/api/src/config.js';
import { createDatabase, migrate } from '../../apps/api/src/db.js';
import { createStorage, type PhotoStorage } from '../../apps/api/src/storage.js';

export const jordanId = '11111111-1111-4111-8111-111111111111';
export const taylorId = '22222222-2222-4222-8222-222222222222';

export interface TestRecord {
  stay: Stay;
  inspectionId: string;
}

export async function createHarness() {
  const dataDir = await mkdtemp(join(tmpdir(), 'rental-record-api-'));
  const config = readConfig({
    mode: 'demo',
    host: '127.0.0.1',
    port: 4173,
    appUrl: 'http://127.0.0.1:4173',
    dataDir,
    databaseUrl: process.env.TEST_DATABASE_URL || undefined,
    databaseSsl: false,
    isProduction: false,
    isTest: true,
  });
  const db = await createDatabase(config);
  await migrate(db);
  const localStorage = createStorage(config);
  const faults = { put: false, remove: false };
  const storage: PhotoStorage = {
    put: async (key, bytes) => {
      if (faults.put) throw new Error('Storage unavailable during test');
      await localStorage.put(key, bytes);
    },
    get: (key) => localStorage.get(key),
    remove: async (keys) => {
      if (faults.remove) throw new Error('Storage unavailable during test');
      await localStorage.remove(keys);
    },
    list: () => localStorage.list(),
  };
  const app = createApp({ db, storage, config });

  async function login(email = 'jordan@example.com') {
    const result = await request(app)
      .post('/api/demo/login')
      .send({ email, password: 'demo-pass-123' });
    expect(result.status, JSON.stringify(result.body)).toBe(200);
    return result.body.accessToken as string;
  }

  const token = await login();
  const otherToken = await login('taylor@example.com');

  function api(method: 'get' | 'post' | 'patch' | 'delete', path: string, accessToken = token) {
    return request(app)[method](path).set('Authorization', `Bearer ${accessToken}`);
  }

  async function makeRecord(
    title = `Test apartment ${randomUUID()}`,
    accessToken = token,
  ): Promise<TestRecord> {
    const result = await api('post', '/api/stays', accessToken).send({
      title,
      city: 'Boston',
      state: 'MA',
      timeZone: 'America/New_York',
      roomTypes: ['other'],
    });
    expect(result.status, JSON.stringify(result.body)).toBe(201);
    return { stay: result.body.stay, inspectionId: result.body.inspection.id };
  }

  async function getInspection(inspectionId: string, accessToken = token): Promise<InspectionView> {
    const result = await api('get', `/api/inspections/${inspectionId}`, accessToken);
    expect(result.status, JSON.stringify(result.body)).toBe(200);
    return result.body as InspectionView;
  }

  async function fillInspection(
    record: TestRecord,
    options: { condition?: Condition; notes?: string; date?: string } = {},
  ) {
    let current = await getInspection(record.inspectionId);
    const date = await api('patch', `/api/inspections/${record.inspectionId}`).send({
      inspectionDate: options.date ?? '2025-01-15',
      expectedEditVersion: current.inspection.editVersion,
    });
    expect(date.status, JSON.stringify(date.body)).toBe(200);
    let version = date.body.editVersion as number;
    for (const room of current.rooms) {
      for (const item of room.items) {
        const saved = await api('patch', `/api/observations/${item.observation.id}`).send({
          condition: options.condition ?? 'no_issue',
          notes: options.notes ?? '',
          expectedEditVersion: version,
        });
        expect(saved.status, JSON.stringify(saved.body)).toBe(200);
        version = saved.body.editVersion as number;
      }
    }
    current = await getInspection(record.inspectionId);
    return current;
  }

  async function complete(inspectionId: string, requestId = randomUUID()) {
    const current = await getInspection(inspectionId);
    const result = await api('post', `/api/inspections/${inspectionId}/complete`).send({
      requestId,
      expectedEditVersion: current.inspection.editVersion,
    });
    expect([200, 201], JSON.stringify(result.body)).toContain(result.status);
    return result.body as { reportId: string; editVersion: number };
  }

  async function getReport(reportId: string): Promise<Report> {
    const result = await api('get', `/api/reports/${reportId}`);
    expect(result.status, JSON.stringify(result.body)).toBe(200);
    return result.body as Report;
  }

  async function addPhoto(
    inspectionId: string,
    file: Buffer,
    clientUploadId = randomUUID(),
    mime = 'image/jpeg',
    filename = 'wall.jpg',
  ) {
    const current = await getInspection(inspectionId);
    const item = current.rooms[0]!.items[0]!;
    return api('post', `/api/observations/${item.observation.id}/photos`)
      .field('clientUploadId', clientUploadId)
      .field('expectedEditVersion', String(current.inspection.editVersion))
      .attach('file', file, { filename, contentType: mime });
  }

  async function close() {
    await db.close();
    await rm(dataDir, { recursive: true, force: true });
  }

  return {
    app,
    db,
    config,
    storage,
    localStorage,
    faults,
    token,
    otherToken,
    api,
    login,
    makeRecord,
    getInspection,
    fillInspection,
    complete,
    getReport,
    addPhoto,
    close,
  };
}

export type Harness = Awaited<ReturnType<typeof createHarness>>;

export function imageBuffer(width = 80, height = 60, color = '#c8d7c6') {
  return sharp({ create: { width, height, channels: 3, background: color } })
    .jpeg()
    .toBuffer();
}

export function binaryParser(
  response: Response,
  callback: (error: Error | null, body: Buffer) => void,
) {
  const chunks: Buffer[] = [];
  response.on('data', (chunk: Buffer) => chunks.push(chunk));
  response.on('end', () => callback(null, Buffer.concat(chunks)));
  response.on('error', (error: Error) => callback(error, Buffer.alloc(0)));
}

export function expectUploadSuccess(result: Response) {
  expect([200, 201], JSON.stringify(result.body)).toContain(result.status);
  expect(result.body.photo.status).toBe('ready');
  return result.body as { photo: import('@rental-record/contracts').Photo; editVersion: number };
}
```

`createHarness`는 `mkdtemp(join(tmpdir(), 'rental-record-api-'))`로 운영 데이터와 섞이지 않는 임시 폴더를 만들고 `readConfig({ mode: 'demo', isTest: true, ... })`로 설정을 준비한다. `tmpdir()`은 운영체제의 임시 폴더 경로를 돌려주고, `mkdtemp`는 그 아래에 `rental-record-api-PmE00X`처럼 이름 뒤에 무작위 여섯 글자를 붙인 새 폴더를 만든다. `isTest: true`이므로 09회차의 속도 제한은 건너뛴다. 덮어쓰는 값에는 `isProduction: false`와 `databaseSsl: false`도 있어, 셸의 `NODE_ENV`와 관계없이 데모 설정 검사를 통과하고 테스트용 PostgreSQL에는 SSL(DB 연결을 암호화하는 방식) 없이 접속한다. `TEST_DATABASE_URL`이 없으면 이 임시 폴더에 PGlite를 연다. Supertest는 Express 앱에 HTTP 요청을 보내고 응답을 검사하게 해 주는 테스트 라이브러리이다. `migrate` 뒤 `createApp`으로 만든 앱을 `request(app)`처럼 Supertest에 직접 넘긴다. 서버를 따로 실행하거나 포트 번호를 정하지 않아도, Supertest가 요청마다 빈 포트에서 앱을 잠깐 열어 실제 Express 경로를 호출한다. `login`은 Jordan·Taylor 두 계정의 데모 토큰을 만들고, `api(method, path, accessToken)`은 기본적으로 Jordan 토큰을 붙인다. `makeRecord`, `fillInspection`, `complete`, `addPhoto`는 각 테스트가 같은 준비 과정을 반복하지 않도록 한다. `close`는 DB를 닫고 임시 폴더를 제거한다. 파일 아래의 `imageBuffer`는 Sharp로 단색 JPEG 바이트를 만들어 업로드 테스트에 쓰고, `binaryParser`는 Supertest가 사진 응답 본문을 문자열이 아닌 `Buffer`로 모으게 한다. `expectUploadSuccess`는 업로드 응답이 200 또는 201이고 사진 상태가 `ready`인지 확인한다.

테스트용 `storage`는 실제 로컬 저장소를 감싼 객체이다. `faults.put`이나 `faults.remove`를 `true`로 바꾸면 그 작업에서 일부러 오류를 던진다. 이 장치로 실제 저장소 장애 없이도 파일 저장 실패와 삭제 재시도를 재현한다. `Awaited<ReturnType<typeof createHarness>>`는 비동기 함수가 최종적으로 돌려주는 값의 타입을 꺼낸다. 덕분에 TypeScript는 `await createHarness()`로 받은 객체에 `api`, `db`, `faults`가 있다는 것을 안다.

`tests/api/records.test.ts`를 만들고 다음 **전체 파일**을 작성한다.

```ts
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { InspectionSummary, StaySetup } from '@rental-record/contracts';
import { createHarness, type Harness } from './helpers.js';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(async () => {
  await h?.close();
});

describe('authentication and ownership', () => {
  it('requires a token and keeps unknown API paths out of the SPA fallback', async () => {
    await request(h.app).get('/api/stays').expect(401);
    await request(h.app).get('/api/stays').set('Authorization', 'Bearer forged-token').expect(401);
    const missing = await h.api('get', '/api/this-route-does-not-exist');
    expect(missing.status).toBe(404);
    expect(missing.type).toBe('application/json');
  });

  it('returns public configuration without server secrets', async () => {
    const result = await request(h.app).get('/api/config').expect(200);
    expect(result.body.authMode).toBe('demo');
    expect(JSON.stringify(result.body)).not.toMatch(
      /demoSecret|databaseUrl|serviceKey|DATABASE_URL/,
    );
    await request(h.app)
      .post('/api/demo/login')
      .send({ email: 'jordan@example.com', password: 'incorrect' })
      .expect(401);
  });

  it('isolates lists, details, edits, setup and inspections between two owners', async () => {
    const record = await h.makeRecord();
    const list = await h
      .api('get', `/api/stays?q=${encodeURIComponent(record.stay.title)}`, h.otherToken)
      .expect(200);
    expect(list.body.stays).toHaveLength(0);
    const paths = [
      `/api/stays/${record.stay.id}`,
      `/api/stays/${record.stay.id}/setup`,
      `/api/stays/${record.stay.id}/reports`,
      `/api/inspections/${record.inspectionId}`,
    ];
    for (const path of paths) await h.api('get', path, h.otherToken).expect(404);
    await h
      .api('patch', `/api/stays/${record.stay.id}`, h.otherToken)
      .send({ title: 'Taken over' })
      .expect(404);
    await h
      .api('delete', `/api/stays/${record.stay.id}`, h.otherToken)
      .send({ confirmationTitle: record.stay.title })
      .expect(404);
    expect((await h.api('get', `/api/stays/${record.stay.id}`)).body.stay.title).toBe(
      record.stay.title,
    );
  });

  it('does not accept a client-selected owner', async () => {
    const result = await h.api('post', '/api/stays').send({
      title: 'Owner field',
      city: 'Boston',
      state: 'MA',
      timeZone: 'America/New_York',
      roomTypes: ['other'],
      ownerId: randomUUID(),
    });
    expect(result.status).toBe(400);
  });
});

describe('record setup', () => {
  it.each([
    { state: 'ZZ' },
    { zipCode: '0213' },
    { timeZone: 'Not/A_Zone' },
    { title: '   ' },
    { roomTypes: [] },
  ])('rejects invalid record fields: %j', async (invalid) => {
    await h
      .api('post', '/api/stays')
      .send({
        title: 'Input check',
        city: 'Boston',
        state: 'MA',
        timeZone: 'America/New_York',
        roomTypes: ['other'],
        ...invalid,
      })
      .expect(400);
  });

  it('searches title/city and validates pagination without interpreting SQL fragments', async () => {
    const record = await h.makeRecord();
    const result = await h
      .api('get', `/api/stays?q=${encodeURIComponent(record.stay.title)}&page=1&pageSize=10`)
      .expect(200);
    expect(result.body.stays.map((stay: { id: string }) => stay.id)).toContain(record.stay.id);
    const malicious = await h.api('get', '/api/stays').query({ q: "' OR 1=1 --" }).expect(200);
    expect(malicious.body.stays).toHaveLength(0);
    await h.api('get', '/api/stays?page=0').expect(400);
    await h.api('get', '/api/stays?pageSize=51').expect(400);
  });

  it('adds, renames and removes rooms and items before the first report', async () => {
    const record = await h.makeRecord();
    const current = await h.getInspection(record.inspectionId);
    const room = await h
      .api('post', `/api/stays/${record.stay.id}/rooms`)
      .send({
        name: 'Storage',
        roomType: 'other',
        expectedEditVersion: current.inspection.editVersion,
      })
      .expect(201);
    const renamed = await h
      .api('patch', `/api/rooms/${room.body.id}`)
      .send({ name: 'Entry storage', expectedEditVersion: room.body.editVersion })
      .expect(200);
    const item = await h
      .api('post', `/api/rooms/${room.body.id}/items`)
      .send({ name: 'Shelf', expectedEditVersion: renamed.body.editVersion })
      .expect(201);
    const changed = await h
      .api('patch', `/api/items/${item.body.id}`)
      .send({ name: 'Top shelf', expectedEditVersion: item.body.editVersion })
      .expect(200);
    const setup = (await h.api('get', `/api/stays/${record.stay.id}/setup`).expect(200))
      .body as StaySetup;
    expect(
      setup.rooms
        .find((value) => value.id === room.body.id)
        ?.items.some((value) => value.name === 'Top shelf'),
    ).toBe(true);
    const removed = await h
      .api('delete', `/api/items/${item.body.id}`)
      .send({ expectedEditVersion: changed.body.editVersion })
      .expect(200);
    await h
      .api('delete', `/api/rooms/${room.body.id}`)
      .send({ expectedEditVersion: removed.body.editVersion })
      .expect(200);
    expect((await h.getInspection(record.inspectionId)).rooms).toHaveLength(1);
  });

  it('enforces same-stay relationships in the database', async () => {
    const first = await h.makeRecord();
    const second = await h.makeRecord();
    const secondView = await h.getInspection(second.inspectionId);
    await expect(
      h.db.query(
        "INSERT INTO app.observations (id, stay_id, inspection_id, item_id, condition, notes) VALUES ($1,$2,$3,$4,NULL,'')",
        [randomUUID(), first.stay.id, first.inspectionId, secondView.rooms[0]!.items[0]!.id],
      ),
    ).rejects.toThrow();
    expect((await h.getInspection(first.inspectionId)).rooms[0]!.items).toHaveLength(1);
  });
});

describe('inspection rules', () => {
  it('keeps an unrecorded note as a draft and blocks completion with an item reference', async () => {
    const record = await h.makeRecord();
    const view = await h.getInspection(record.inspectionId);
    const item = view.rooms[0]!.items[0]!;
    await h
      .api('patch', `/api/observations/${item.observation.id}`)
      .send({
        condition: null,
        notes: 'Check after the keys arrive.',
        expectedEditVersion: view.inspection.editVersion,
      })
      .expect(200);
    const saved = await h.getInspection(record.inspectionId);
    expect(saved.rooms[0]!.items[0]!.observation.notes).toBe('Check after the keys arrive.');
    const result = await h
      .api('post', `/api/inspections/${record.inspectionId}/complete`)
      .send({
        requestId: randomUUID(),
        expectedEditVersion: saved.inspection.editVersion,
      })
      .expect(422);
    expect(JSON.stringify(result.body.error.details)).toContain(item.id);
  });

  it.each(['issue', 'not_applicable', 'not_checked'])(
    'requires a description for %s',
    async (condition) => {
      const record = await h.makeRecord();
      const view = await h.getInspection(record.inspectionId);
      const result = await h
        .api('patch', `/api/observations/${view.rooms[0]!.items[0]!.observation.id}`)
        .send({
          condition,
          notes: '   ',
          expectedEditVersion: view.inspection.editVersion,
        });
      expect(result.status).toBe(422);
      expect(
        (await h.getInspection(record.inspectionId)).rooms[0]!.items[0]!.observation.condition,
      ).toBeNull();
    },
  );

  it('preserves the saved value when an older edit version arrives', async () => {
    const record = await h.makeRecord();
    const view = await h.getInspection(record.inspectionId);
    const path = `/api/observations/${view.rooms[0]!.items[0]!.observation.id}`;
    await h
      .api('patch', path)
      .send({
        condition: 'issue',
        notes: 'Small mark near the window.',
        expectedEditVersion: view.inspection.editVersion,
      })
      .expect(200);
    const stale = await h
      .api('patch', path)
      .send({ condition: 'no_issue', notes: '', expectedEditVersion: view.inspection.editVersion })
      .expect(409);
    expect(stale.body.error.code).toBe('VERSION_CONFLICT');
    expect((await h.getInspection(record.inspectionId)).rooms[0]!.items[0]!.observation.notes).toBe(
      'Small mark near the window.',
    );
  });

  it('allows a completed report to state that an item could not be inspected', async () => {
    const record = await h.makeRecord();
    await h.fillInspection(record, { condition: 'not_checked', notes: 'The room was locked.' });
    const report = await h.getReport((await h.complete(record.inspectionId)).reportId);
    expect(report.snapshot.current.rooms[0]!.items[0]!.condition).toBe('not_checked');
    expect(report.snapshot.current.rooms[0]!.items[0]!.notes).toBe('The room was locked.');
  });

  it('rejects impossible dates and does not complete a future inspection', async () => {
    const record = await h.makeRecord();
    const view = await h.getInspection(record.inspectionId);
    const invalid = await h.api('patch', `/api/inspections/${record.inspectionId}`).send({
      inspectionDate: '2025-02-30',
      expectedEditVersion: view.inspection.editVersion,
    });
    expect([400, 422]).toContain(invalid.status);
    const future = await h.fillInspection(record, { date: '2099-01-01' });
    await h
      .api('post', `/api/inspections/${record.inspectionId}/complete`)
      .send({
        requestId: randomUUID(),
        expectedEditVersion: future.inspection.editVersion,
      })
      .expect(422);
  });

  it('keeps a date-only value unchanged in a report', async () => {
    const record = await h.makeRecord();
    await h
      .api('patch', `/api/stays/${record.stay.id}`)
      .send({ timeZone: 'Pacific/Honolulu' })
      .expect(200);
    await h.fillInspection(record, { date: '2025-03-09' });
    const report = await h.getReport((await h.complete(record.inspectionId)).reportId);
    expect(report.snapshot.current.inspectionDate).toBe('2025-03-09');
    expect(report.snapshot.stay.timeZone).toBe('Pacific/Honolulu');
  });
});

describe('report versions and move-out', () => {
  it('returns one report for simultaneous identical completion requests', async () => {
    const record = await h.makeRecord();
    const view = await h.fillInspection(record);
    const body = { requestId: randomUUID(), expectedEditVersion: view.inspection.editVersion };
    const [first, second] = await Promise.all([
      h.api('post', `/api/inspections/${record.inspectionId}/complete`).send(body),
      h.api('post', `/api/inspections/${record.inspectionId}/complete`).send(body),
    ]);
    for (const response of [first, second])
      expect([200, 201], JSON.stringify(response.body)).toContain(response.status);
    expect(first.body.reportId).toBe(second.body.reportId);
    const reports = await h.api('get', `/api/stays/${record.stay.id}/reports`).expect(200);
    expect(reports.body.reports).toHaveLength(1);
    await h
      .api('post', `/api/inspections/${record.inspectionId}/complete`)
      .send({ ...body, expectedEditVersion: body.expectedEditVersion + 1 })
      .expect(409);
  });

  it('preserves old text and freezes setup after a new version is opened', async () => {
    const record = await h.makeRecord();
    await h.fillInspection(record, { condition: 'issue', notes: 'Original note.' });
    const first = await h.complete(record.inspectionId);
    const oldReport = await h.getReport(first.reportId);
    const reopened = await h
      .api('post', `/api/inspections/${record.inspectionId}/reopen`)
      .send({ expectedEditVersion: first.editVersion })
      .expect(200);
    const view = await h.getInspection(record.inspectionId);
    await h
      .api('patch', `/api/observations/${view.rooms[0]!.items[0]!.observation.id}`)
      .send({
        condition: 'issue',
        notes: 'More precise note.',
        expectedEditVersion: reopened.body.editVersion,
      })
      .expect(200);
    await h.api('patch', `/api/stays/${record.stay.id}`).send({ city: 'Cambridge' }).expect(409);
    const current = await h.getInspection(record.inspectionId);
    await h
      .api('post', `/api/rooms/${current.rooms[0]!.id}/items`)
      .send({ name: 'New item', expectedEditVersion: current.inspection.editVersion })
      .expect(409);
    await h
      .api('patch', `/api/stays/${record.stay.id}`)
      .send({ title: 'A clearer record title' })
      .expect(200);
    const second = await h.complete(record.inspectionId);
    expect((await h.getReport(first.reportId)).snapshot).toEqual(oldReport.snapshot);
    const newReport = await h.getReport(second.reportId);
    expect(newReport.reportVersion).toBe(2);
    expect(newReport.snapshot.current.rooms[0]!.items[0]!.notes).toBe('More precise note.');
    await expect(
      h.db.query('UPDATE app.reports SET snapshot = $1 WHERE id = $2', [
        JSON.stringify({ changed: true }),
        first.reportId,
      ]),
    ).rejects.toThrow();
  });

  it('requires the current completed move-in version and creates blank observations with stable item IDs', async () => {
    const record = await h.makeRecord();
    await h.fillInspection(record, { condition: 'issue', notes: 'Existing scuff.' });
    const first = await h.complete(record.inspectionId);
    await h
      .api('post', `/api/inspections/${record.inspectionId}/reopen`)
      .send({ expectedEditVersion: first.editVersion })
      .expect(200);
    await h
      .api('post', `/api/stays/${record.stay.id}/move-out`)
      .send({ baselineReportId: first.reportId })
      .expect(409);
    const second = await h.complete(record.inspectionId);
    await h
      .api('post', `/api/stays/${record.stay.id}/move-out`)
      .send({ baselineReportId: first.reportId })
      .expect(409);
    const result = await h
      .api('post', `/api/stays/${record.stay.id}/move-out`)
      .send({ baselineReportId: second.reportId })
      .expect(201);
    const moveOut = result.body.inspection as InspectionSummary;
    const inView = await h.getInspection(record.inspectionId);
    const outView = await h.getInspection(moveOut.id);
    expect(outView.rooms[0]!.items[0]!.id).toBe(inView.rooms[0]!.items[0]!.id);
    expect(outView.rooms[0]!.items[0]!.observation).toMatchObject({
      condition: null,
      notes: '',
      photos: [],
    });
    expect(moveOut.baselineReportId).toBe(second.reportId);
    const retry = await h
      .api('post', `/api/stays/${record.stay.id}/move-out`)
      .send({ baselineReportId: second.reportId });
    expect([200, 201]).toContain(retry.status);
    expect(retry.body.inspection.id).toBe(moveOut.id);
    await h
      .api('post', `/api/inspections/${record.inspectionId}/reopen`)
      .send({ expectedEditVersion: inView.inspection.editVersion })
      .expect(409);
  });

  it('does not permit a move-out date before the baseline inspection', async () => {
    const record = await h.makeRecord();
    await h.fillInspection(record, { date: '2025-05-02' });
    const baseline = await h.complete(record.inspectionId);
    const created = await h
      .api('post', `/api/stays/${record.stay.id}/move-out`)
      .send({ baselineReportId: baseline.reportId })
      .expect(201);
    const moveOut = { stay: record.stay, inspectionId: created.body.inspection.id as string };
    const view = await h.fillInspection(moveOut, { date: '2025-05-01' });
    await h
      .api('post', `/api/inspections/${moveOut.inspectionId}/complete`)
      .send({ requestId: randomUUID(), expectedEditVersion: view.inspection.editVersion })
      .expect(422);
  });

  it('serializes move-out creation and move-in reopening', async () => {
    const record = await h.makeRecord();
    await h.fillInspection(record);
    const report = await h.complete(record.inspectionId);
    const [moveOut, reopen] = await Promise.all([
      h
        .api('post', `/api/stays/${record.stay.id}/move-out`)
        .send({ baselineReportId: report.reportId }),
      h
        .api('post', `/api/inspections/${record.inspectionId}/reopen`)
        .send({ expectedEditVersion: report.editVersion }),
    ]);
    expect(
      [moveOut.status, reopen.status].filter((value) => value >= 200 && value < 300),
    ).toHaveLength(1);
    expect([moveOut.status, reopen.status]).toContain(409);
  });

  it('archives only a completed stay and keeps the move-in lock after unarchiving', async () => {
    const record = await h.makeRecord();
    await h.api('post', `/api/stays/${record.stay.id}/archive`).expect(409);
    await h.fillInspection(record);
    const baseline = await h.complete(record.inspectionId);
    const out = await h
      .api('post', `/api/stays/${record.stay.id}/move-out`)
      .send({ baselineReportId: baseline.reportId })
      .expect(201);
    await h.fillInspection({ stay: record.stay, inspectionId: out.body.inspection.id });
    const report = await h.complete(out.body.inspection.id);
    await h.api('post', `/api/stays/${record.stay.id}/archive`).expect(200);
    await h
      .api('post', `/api/inspections/${out.body.inspection.id}/reopen`)
      .send({ expectedEditVersion: report.editVersion })
      .expect(409);
    const list = await h
      .api('get', '/api/stays')
      .query({ archived: 'true', q: record.stay.title })
      .expect(200);
    expect(list.body.stays.map((stay: { id: string }) => stay.id)).toContain(record.stay.id);
    await h.api('post', `/api/stays/${record.stay.id}/unarchive`).expect(200);
    await h
      .api('post', `/api/inspections/${out.body.inspection.id}/reopen`)
      .send({ expectedEditVersion: report.editVersion })
      .expect(200);
    await h
      .api('post', `/api/inspections/${record.inspectionId}/reopen`)
      .send({ expectedEditVersion: baseline.editVersion })
      .expect(409);
  });
});
```

`beforeAll`은 파일마다 테스트용 앱을 한 번 만들고 `afterAll`은 정리한다. 그래서 한 파일 안의 사례는 같은 임시 DB를 함께 쓰며, 대부분의 사례는 `makeRecord` 같은 도움 함수로 자기 기록을 새로 만들어 다른 사례의 데이터에 기대지 않는다. `it('...', async () => { ... })` 안에서 Supertest 요청을 `await`한 뒤 `expect(result.status).toBe(...)`로 실제 응답을 검사한다. `h.api(...).expect(404)`처럼 Supertest 요청 뒤에 바로 상태 코드를 확인하는 사례도 있다. 예를 들어 두 번째 사용자의 토큰으로 첫 사용자의 기록을 조회하면 404가 나는 사례는, **다른 사용자의 토큰을 붙인 실제 HTTP 요청**이 라우트를 지나 소유권 검사까지 도달한다는 것을 보여 준다. `it.each`는 여러 입력을 같은 조건으로 검사한다. 각 사례가 무엇을 확인하는지는 테스트 이름과 `expect`의 기대값으로 읽는다.

파일은 네 `describe` 묶음으로 나뉜다. `authentication and ownership`은 토큰 요구와 없는 API 경로가 웹 화면용 대체 응답으로 넘어가지 않는지, 서버 비밀값이 빠진 공개 설정, 두 사용자 사이의 목록·상세·설정·점검 분리, 클라이언트가 정한 소유자 거부를 확인한다. `record setup`은 입력 검사, 검색·페이지 검사, 첫 보고서 전 방·항목 변경, DB의 같은 기록 관계를 다룬다. `inspection rules`는 미기록 항목과 메모 요구, 오래된 `editVersion`, 확인할 수 없었던 항목이 든 보고서, 날짜 검사와 날짜 값 보존을 검사한다. `report versions and move-out`은 같은 완료 요청을 동시에 보냈을 때 보고서가 하나만 남는지, 새 버전을 열어도 이전 보고서가 보존되고 설정이 고정되는지 확인한다. 퇴거 기준선과 항목 ID, 날짜 순서, 보관 조건도 검사하고, 퇴거 시작과 입주 재개를 동시에 보내도 하나씩 차례로 처리되는지 확인한다. 동시 요청 사례의 `const [first, second] = await Promise.all([...])`에서 `Promise.all`은 두 요청을 함께 시작하고, 둘 다 끝나면 결과를 넣은 순서대로 배열로 돌려준다. 앞의 `[first, second]`는 그 배열의 첫째·둘째 값을 변수로 꺼내는 배열 구조 분해이다. 이 테스트는 앱·서비스·PGlite를 함께 지나므로 순수 함수 테스트보다 범위가 넓지만, 기본 실행은 호스팅 PostgreSQL을 검증하지 않는다.

Node.js 24와 설치된 의존성으로 프로젝트 루트에서 실행한다. 기본 PGlite 경로에는 별도 DB 서버가 필요 없다.

```sh
npx vitest run tests/api/records.test.ts
```

예상 결과는 `records.test.ts` **26개 사례 통과**와 종료 코드 0이다. 환경 문제로 실행하지 못했다면 통과로 기록하지 않는다. 테스트를 확인한 뒤 첫 커밋을 만든다. 변경 파일은 다음과 같다.

| 기준 커밋                                            | 추가                                                | 수정 | 삭제 |
| ---------------------------------------------------- | --------------------------------------------------- | ---- | ---- |
| `test(api): cover records ownership and inspections` | `tests/api/helpers.ts`, `tests/api/records.test.ts` | 없음 | 없음 |

```sh
git add tests/api/helpers.ts tests/api/records.test.ts
git diff --cached --check
git commit -m "test(api): cover records ownership and inspections"
```

## 두 번째 커밋: 사진·공유·정리의 실패 경로

첫 커밋의 `helpers.ts`를 그대로 사용한다. `tests/api/photos-sharing.test.ts`를 만들고 다음 **전체 파일**을 작성한다.

```ts
import { createHash, randomUUID } from 'node:crypto';
import request from 'supertest';
import sharp from 'sharp';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../apps/api/src/app.js';
import { cleanupResources } from '../../apps/api/src/services/cleanup.js';
import {
  binaryParser,
  createHarness,
  expectUploadSuccess,
  imageBuffer,
  type Harness,
} from './helpers.js';

let h: Harness;
let jpeg: Buffer;
beforeAll(async () => {
  h = await createHarness();
  jpeg = await imageBuffer();
});
afterEach(() => {
  if (h) {
    h.faults.put = false;
    h.faults.remove = false;
  }
});
afterAll(async () => {
  await h?.close();
});

async function readyReport() {
  const record = await h.makeRecord();
  await h.fillInspection(record, { condition: 'issue', notes: 'A mark beside the door.' });
  const upload = expectUploadSuccess(await h.addPhoto(record.inspectionId, jpeg));
  const report = await h.complete(record.inspectionId);
  return { ...record, ...report, photo: upload.photo };
}

async function share(reportId: string) {
  const response = await h
    .api('post', `/api/reports/${reportId}/share-links`)
    .send({ expiresInDays: 7 })
    .expect(201);
  return response.body as { shareLink: { id: string }; token: string; url: string };
}

describe('photo uploads', () => {
  it('stores private WebP copies, removes metadata and respects the two size limits', async () => {
    const record = await h.makeRecord();
    const source = await sharp({
      create: { width: 3000, height: 1600, channels: 3, background: '#c3c6c8' },
    })
      .withMetadata({ orientation: 6 })
      .jpeg()
      .toBuffer();
    const uploaded = expectUploadSuccess(await h.addPhoto(record.inspectionId, source));
    expect(uploaded.photo.storedMime).toBe('image/webp');
    expect(JSON.stringify(uploaded.photo)).not.toMatch(
      /storage_key|storageKey|preview_key|source_sha256/,
    );
    const full = await h
      .api('get', `/api/photos/${uploaded.photo.id}/content?variant=full`)
      .buffer(true)
      .parse(binaryParser)
      .expect(200);
    const preview = await h
      .api('get', `/api/photos/${uploaded.photo.id}/content?variant=preview`)
      .buffer(true)
      .parse(binaryParser)
      .expect(200);
    const fullMetadata = await sharp(full.body as Buffer).metadata();
    const previewMetadata = await sharp(preview.body as Buffer).metadata();
    expect(fullMetadata.format).toBe('webp');
    expect(Math.max(fullMetadata.width!, fullMetadata.height!)).toBeLessThanOrEqual(2400);
    expect(Math.max(previewMetadata.width!, previewMetadata.height!)).toBeLessThanOrEqual(1200);
    expect(fullMetadata.height!).toBeGreaterThan(fullMetadata.width!);
    expect(fullMetadata.exif).toBeUndefined();
    expect(fullMetadata.orientation).toBeUndefined();
    expect(full.headers['cache-control']).toContain('no-store');
    await request(h.app).get(`/api/photos/${uploaded.photo.id}/content`).expect(401);
    await h.api('get', `/api/photos/${uploaded.photo.id}/content`, h.otherToken).expect(404);
  });

  it('rejects an oversized file before treating it as a saved image', async () => {
    const record = await h.makeRecord();
    const result = await h.addPhoto(record.inspectionId, Buffer.alloc(10 * 1024 * 1024 + 1));
    expect(result.status).toBe(413);
    expect(
      (await h.getInspection(record.inspectionId)).rooms[0]!.items[0]!.observation.photos,
    ).toHaveLength(0);
  });

  it('rejects disguised files and leaves a removable failed upload', async () => {
    const record = await h.makeRecord();
    await h.fillInspection(record);
    const result = await h.addPhoto(
      record.inspectionId,
      Buffer.from('not an image'),
      randomUUID(),
      'image/jpeg',
      'photo.jpg',
    );
    expect(result.status).toBe(415);
    const current = await h.getInspection(record.inspectionId);
    expect(current.rooms[0]!.items[0]!.observation.photos[0]!.status).toBe('failed');
    await h
      .api('post', `/api/inspections/${record.inspectionId}/complete`)
      .send({ requestId: randomUUID(), expectedEditVersion: current.inspection.editVersion })
      .expect(422);
  });

  it('rejects SVG even when it is a well-formed image', async () => {
    const record = await h.makeRecord();
    const result = await h.addPhoto(
      record.inspectionId,
      Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><rect width="20" height="20" /></svg>',
      ),
      randomUUID(),
      'image/svg+xml',
      'photo.svg',
    );
    expect(result.status).toBe(415);
  });

  it('returns the existing upload when a response is lost, even with the old edit version', async () => {
    const record = await h.makeRecord();
    const view = await h.getInspection(record.inspectionId);
    const clientUploadId = randomUUID();
    const observationId = view.rooms[0]!.items[0]!.observation.id;
    const send = (file = jpeg) =>
      h
        .api('post', `/api/observations/${observationId}/photos`)
        .field('clientUploadId', clientUploadId)
        .field('expectedEditVersion', String(view.inspection.editVersion))
        .attach('file', file, { filename: 'wall.jpg', contentType: 'image/jpeg' });
    const first = expectUploadSuccess(await send());
    const retry = expectUploadSuccess(await send());
    expect(retry.photo.id).toBe(first.photo.id);
    expect(
      (await h.getInspection(record.inspectionId)).rooms[0]!.items[0]!.observation.photos,
    ).toHaveLength(1);
    await send(await imageBuffer(80, 60, '#ffd3a1')).expect(409);
  });

  it('reserves only one photo for concurrent requests with the same upload ID', async () => {
    const record = await h.makeRecord();
    const view = await h.getInspection(record.inspectionId);
    const clientUploadId = randomUUID();
    const send = () =>
      h
        .api('post', `/api/observations/${view.rooms[0]!.items[0]!.observation.id}/photos`)
        .field('clientUploadId', clientUploadId)
        .field('expectedEditVersion', String(view.inspection.editVersion))
        .attach('file', jpeg, { filename: 'wall.jpg', contentType: 'image/jpeg' });
    const responses = await Promise.all([send(), send()]);
    for (const response of responses)
      expect([200, 201, 202], JSON.stringify(response.body)).toContain(response.status);
    expect(responses[0]!.body.photo.id).toBe(responses[1]!.body.photo.id);
    const photos = (await h.getInspection(record.inspectionId)).rooms[0]!.items[0]!.observation
      .photos;
    expect(photos).toHaveLength(1);
    expect(photos[0]!.status).toBe('ready');
  });

  it('counts failures toward the per-item limit and frees a slot before retrying', async () => {
    const record = await h.makeRecord();
    await h.fillInspection(record);
    for (let index = 0; index < 4; index++)
      expectUploadSuccess(await h.addPhoto(record.inspectionId, jpeg));
    h.faults.put = true;
    const failed = await h.addPhoto(record.inspectionId, jpeg);
    expect(failed.status).toBe(503);
    h.faults.put = false;
    const blocked = await h.addPhoto(record.inspectionId, jpeg);
    expect([409, 422]).toContain(blocked.status);
    let view = await h.getInspection(record.inspectionId);
    const failedPhoto = view.rooms[0]!.items[0]!.observation.photos.find(
      (photo) => photo.status === 'failed',
    )!;
    expect(failedPhoto).toBeDefined();
    await h
      .api('delete', `/api/photos/${failedPhoto.id}`)
      .send({ expectedEditVersion: view.inspection.editVersion })
      .expect(200);
    expectUploadSuccess(await h.addPhoto(record.inspectionId, jpeg));
    view = await h.getInspection(record.inspectionId);
    expect(view.rooms[0]!.items[0]!.observation.photos).toHaveLength(5);
    expect(
      view.rooms[0]!.items[0]!.observation.photos.every((photo) => photo.status === 'ready'),
    ).toBe(true);
    expect((await h.complete(record.inspectionId)).reportId).toBeTruthy();
  });

  it('enforces the inspection-wide limit across different items', async () => {
    const record = await h.makeRecord();
    let view = await h.getInspection(record.inspectionId);
    for (let index = 1; index < 9; index++) {
      await h
        .api('post', `/api/rooms/${view.rooms[0]!.id}/items`)
        .send({ name: `Item ${index}`, expectedEditVersion: view.inspection.editVersion })
        .expect(201);
      view = await h.getInspection(record.inspectionId);
    }
    let version = view.inspection.editVersion;
    for (const item of view.rooms[0]!.items.slice(0, 8)) {
      for (let photo = 0; photo < 5; photo++) {
        const result = expectUploadSuccess(
          await h
            .api('post', `/api/observations/${item.observation.id}/photos`)
            .field('clientUploadId', randomUUID())
            .field('expectedEditVersion', String(version))
            .attach('file', jpeg, { filename: 'wall.jpg', contentType: 'image/jpeg' }),
        );
        version = result.editVersion;
      }
    }
    const rejected = await h
      .api('post', `/api/observations/${view.rooms[0]!.items[8]!.observation.id}/photos`)
      .field('clientUploadId', randomUUID())
      .field('expectedEditVersion', String(version))
      .attach('file', jpeg, { filename: 'wall.jpg', contentType: 'image/jpeg' });
    expect([409, 422]).toContain(rejected.status);
    expect(
      (await h.getInspection(record.inspectionId)).rooms[0]!.items.flatMap(
        (item) => item.observation.photos,
      ),
    ).toHaveLength(40);
  }, 60_000);
});

describe('report photos and read-only sharing', () => {
  it('keeps an old photo available after it is removed from a new draft', async () => {
    const record = await readyReport();
    const before = await h.getReport(record.reportId);
    const reopened = await h
      .api('post', `/api/inspections/${record.inspectionId}/reopen`)
      .send({ expectedEditVersion: record.editVersion })
      .expect(200);
    await h
      .api('delete', `/api/photos/${record.photo.id}`)
      .send({ expectedEditVersion: reopened.body.editVersion })
      .expect(200);
    expect(
      (await h.getInspection(record.inspectionId)).rooms[0]!.items[0]!.observation.photos,
    ).toHaveLength(0);
    await cleanupResources({ db: h.db, storage: h.storage });
    await h.api('get', `/api/photos/${record.photo.id}/content`).expect(200);
    expect((await h.getReport(record.reportId)).snapshot).toEqual(before.snapshot);
    const second = await h.complete(record.inspectionId);
    expect(
      (await h.getReport(second.reportId)).snapshot.current.rooms[0]!.items[0]!.photos,
    ).toHaveLength(0);
  });

  it('shares one fixed version, stores only the token hash, and checks photo membership', async () => {
    const record = await readyReport();
    const link = await share(record.reportId);
    const published = await request(h.app).get(`/api/shared/${link.token}`).expect(200);
    expect(published.body.id).toBe(record.reportId);
    expect(published.headers['cache-control']).toContain('no-store');
    expect(published.headers['referrer-policy']).toBe('no-referrer');
    const row = await h.db.query<{ token_hash: string }>(
      'SELECT token_hash FROM app.share_links WHERE id = $1',
      [link.shareLink.id],
    );
    expect(row.rows[0]!.token_hash).toBe(createHash('sha256').update(link.token).digest('hex'));
    const listed = await h.api('get', `/api/reports/${record.reportId}/share-links`).expect(200);
    expect(JSON.stringify(listed.body)).not.toContain(link.token);
    expect(JSON.stringify(listed.body)).not.toContain(row.rows[0]!.token_hash);
    await request(h.app).get(`/api/shared/${link.token}/photos/${record.photo.id}`).expect(200);

    await h
      .api('post', `/api/inspections/${record.inspectionId}/reopen`)
      .send({ expectedEditVersion: record.editVersion })
      .expect(200);
    const secondPhoto = expectUploadSuccess(await h.addPhoto(record.inspectionId, jpeg)).photo;
    const secondReport = await h.complete(record.inspectionId);
    expect(secondReport.reportId).not.toBe(record.reportId);
    expect((await request(h.app).get(`/api/shared/${link.token}`).expect(200)).body.id).toBe(
      record.reportId,
    );
    await request(h.app).get(`/api/shared/${link.token}/photos/${secondPhoto.id}`).expect(404);
    await h.api('get', `/api/reports/${record.reportId}`, h.otherToken).expect(404);
    await h
      .api('post', `/api/reports/${record.reportId}/share-links`, h.otherToken)
      .send({ expiresInDays: 7 })
      .expect(404);
  });

  it('revokes an older link when a new one is created and blocks new image requests on revocation', async () => {
    const record = await readyReport();
    const first = await share(record.reportId);
    const second = await share(record.reportId);
    await request(h.app).get(`/api/shared/${first.token}`).expect(404);
    await request(h.app).get(`/api/shared/${first.token}/photos/${record.photo.id}`).expect(404);
    await request(h.app).get(`/api/shared/${second.token}`).expect(200);
    await h.api('delete', `/api/share-links/${second.shareLink.id}`).expect(204);
    await request(h.app).get(`/api/shared/${second.token}`).expect(404);
    await request(h.app).get(`/api/shared/${second.token}/photos/${record.photo.id}`).expect(404);
  });

  it('applies expiry to both the report and photos', async () => {
    const record = await readyReport();
    const link = await share(record.reportId);
    await h.db.query(
      "UPDATE app.share_links SET created_at = now() - interval '8 days', expires_at = now() - interval '1 minute' WHERE id = $1",
      [link.shareLink.id],
    );
    await request(h.app).get(`/api/shared/${link.token}`).expect(404);
    await request(h.app).get(`/api/shared/${link.token}/photos/${record.photo.id}`).expect(404);
  });

  it('allows sharing to stop while the stay is archived', async () => {
    const record = await readyReport();
    const out = await h
      .api('post', `/api/stays/${record.stay.id}/move-out`)
      .send({ baselineReportId: record.reportId })
      .expect(201);
    await h.fillInspection({ stay: record.stay, inspectionId: out.body.inspection.id });
    const completed = await h.complete(out.body.inspection.id);
    const link = await share(completed.reportId);
    await h.api('post', `/api/stays/${record.stay.id}/archive`).expect(200);
    await h.api('delete', `/api/share-links/${link.shareLink.id}`).expect(204);
    await request(h.app).get(`/api/shared/${link.token}`).expect(404);
  });
});

describe('deletion and cleanup', () => {
  it.each(['photo', 'stay'] as const)(
    'does not restore a %s removed during an in-flight upload',
    async (removeTarget) => {
      const record = await h.makeRecord();
      const view = await h.getInspection(record.inspectionId);
      let unblock: () => void = () => {};
      let announce: () => void = () => {};
      const release = new Promise<void>((resolve) => {
        unblock = resolve;
      });
      const entered = new Promise<void>((resolve) => {
        announce = resolve;
      });
      let paused = false;
      const delayedApp = createApp({
        db: h.db,
        config: h.config,
        storage: {
          ...h.storage,
          put: async (key, bytes) => {
            if (!paused) {
              paused = true;
              announce();
              await release;
            }
            await h.storage.put(key, bytes);
          },
        },
      });
      const uploading = request(delayedApp)
        .post(`/api/observations/${view.rooms[0]!.items[0]!.observation.id}/photos`)
        .set('Authorization', `Bearer ${h.token}`)
        .field('clientUploadId', randomUUID())
        .field('expectedEditVersion', String(view.inspection.editVersion))
        .attach('file', jpeg, { filename: 'wall.jpg', contentType: 'image/jpeg' })
        .then((response) => response);
      await Promise.race([
        entered,
        uploading.then((response) => {
          throw new Error(
            `Upload ended before storage was reached: ${response.status} ${JSON.stringify(response.body)}`,
          );
        }),
      ]);
      let photoId = '';
      try {
        const pending = await h.getInspection(record.inspectionId);
        const photo = pending.rooms[0]!.items[0]!.observation.photos[0]!;
        photoId = photo.id;
        expect(photo.status).toBe('pending');
        if (removeTarget === 'photo') {
          await h
            .api('delete', `/api/photos/${photoId}`)
            .send({ expectedEditVersion: pending.inspection.editVersion })
            .expect(200);
        } else {
          await h
            .api('delete', `/api/stays/${record.stay.id}`)
            .send({ confirmationTitle: record.stay.title })
            .expect(202);
        }
      } finally {
        unblock();
      }
      expect((await uploading).status).toBe(409);
      expect((await h.storage.list()).some((file) => file.key.includes(photoId))).toBe(false);
      if (removeTarget === 'photo') {
        expect(
          (await h.getInspection(record.inspectionId)).rooms[0]!.items[0]!.observation.photos,
        ).toHaveLength(0);
      } else {
        await h.api('get', `/api/stays/${record.stay.id}`).expect(404);
      }
    },
  );

  it('requires the record title before deleting content', async () => {
    const record = await h.makeRecord();
    const response = await h
      .api('delete', `/api/stays/${record.stay.id}`)
      .send({ confirmationTitle: 'wrong title' });
    expect([400, 422]).toContain(response.status);
    await h.api('get', `/api/stays/${record.stay.id}`).expect(200);
  });

  it('denies reads immediately, preserves a retry entry after storage failure, then finishes deletion', async () => {
    const record = await readyReport();
    const link = await share(record.reportId);
    h.faults.remove = true;
    await h
      .api('delete', `/api/stays/${record.stay.id}`)
      .send({ confirmationTitle: record.stay.title })
      .expect(202);
    await h.api('get', `/api/stays/${record.stay.id}`).expect(404);
    await h.api('get', `/api/reports/${record.reportId}`).expect(404);
    await h.api('get', `/api/photos/${record.photo.id}/content`).expect(404);
    await request(h.app).get(`/api/shared/${link.token}`).expect(404);
    const list = await h.api('get', '/api/stays').query({ q: record.stay.title }).expect(200);
    const pending = list.body.stays.find((stay: { id: string }) => stay.id === record.stay.id);
    expect(pending.deletedAt).toBeTruthy();
    expect(pending.city ?? '').toBe('');
    h.faults.remove = false;
    await h
      .api('delete', `/api/stays/${record.stay.id}`)
      .send({ confirmationTitle: record.stay.title })
      .expect(202);
    await cleanupResources({ db: h.db, storage: h.storage });
    const remaining = await h.db.query('SELECT id FROM app.stays WHERE id = $1', [record.stay.id]);
    expect(remaining.rows).toHaveLength(0);
    const photos = await h.storage.list();
    expect(photos.some((photo) => photo.key.includes(record.photo.id))).toBe(false);
  });

  it('deletes a stay with both inspection reports without violating baseline references', async () => {
    const record = await readyReport();
    const out = await h
      .api('post', `/api/stays/${record.stay.id}/move-out`)
      .send({ baselineReportId: record.reportId })
      .expect(201);
    await h.fillInspection({ stay: record.stay, inspectionId: out.body.inspection.id });
    await h.complete(out.body.inspection.id);
    await h
      .api('delete', `/api/stays/${record.stay.id}`)
      .send({ confirmationTitle: record.stay.title })
      .expect(202);
    await cleanupResources({ db: h.db, storage: h.storage });
    for (const table of [
      'stays',
      'inspections',
      'reports',
      'observations',
      'photos',
      'report_photos',
      'share_links',
      'rooms',
      'check_items',
    ]) {
      const column = table === 'stays' ? 'id' : 'stay_id';
      const result = await h.db.query(
        `SELECT count(*)::int AS count FROM app.${table} WHERE ${column} = $1`,
        [record.stay.id],
      );
      expect(result.rows[0]!.count).toBe(0);
    }
  });
});
```

사진 사례는 실제 JPEG 바이트를 업로드한 뒤 WebP 응답과 제한을 검사한다. 확장자나 MIME을 속인 파일·SVG·크기 초과 입력이 각각 거부되는지 확인하고, 같은 `clientUploadId`의 동시 요청과 응답을 잃은 뒤의 재시도도 확인한다. `faults.put`으로 저장 실패를 만든 뒤 실패한 업로드가 항목당 사진 수에 포함되고 제거하면 자리가 생기는지, 점검 전체 사진 수 제한이 여러 항목에 걸쳐 적용되는지, 업로드 도중 사진이나 기록이 제거되면 되살아나지 않는지도 확인한다. 항목당 사진 수 사례는 마지막에 `.every(조건)`으로 사진이 모두 `ready`인지 본다. `.every`는 05회차의 `.some`과 반대로, 모든 원소가 조건을 만족할 때만 `true`이다. 보고서 사진과 공유 사례는 새 초안에서 제거한 사진이 이전 보고서에는 남는지 확인한다. 그 밖에 고정된 버전의 스냅샷, 원문 토큰 대신 해시 저장, 다른 보고서 사진 접근 거부, 새 링크 발급·취소·만료, 보관된 기록의 공유 중지도 다룬다. 삭제 사례는 기록 제목 확인을 요구하는지, `faults.remove`로 저장소 실패를 만든 뒤 `deletionPending`과 재시도 정리가 동작하는지, 입주·퇴거 보고서가 모두 있는 기록도 기준선 참조 때문에 막히지 않고 지워지는지 확인한다. `afterEach`가 사례마다 두 `faults` 값을 `false`로 되돌린다.

업로드 도중 제거 사례는 저장소의 `put`을 감싸 업로드를 저장 직전에 멈춘다. `release`에 담은 `new Promise<void>((resolve) => { unblock = resolve; })`는 나중에 `unblock()`을 부를 때 끝나는 Promise이고, `put`은 `await release`에서 그때까지 기다린다. `Promise.race([...])`는 넘긴 Promise 가운데 가장 먼저 끝난 것의 결과로 끝난다. 여기서는 업로드가 저장 단계에 들어갔다는 신호 `entered`와, 업로드가 그보다 먼저 끝나 버린 경우 가운데 먼저 온 쪽을 받는다. 그사이 사진이나 기록을 지운 뒤 `finally`에서 `unblock()`으로 업로드를 이어 가게 한다.

`tests/storage-config.test.ts`를 만들고 다음 **전체 파일**을 작성한다.

```ts
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readConfig } from '../apps/api/src/config.js';
import { createStorage } from '../apps/api/src/storage.js';

const config = readConfig({
  mode: 'supabase',
  isProduction: false,
  isTest: true,
  databaseUrl: 'postgresql://unused:unused@127.0.0.1/unused',
  supabaseUrl: 'https://storage-test.example.invalid',
  supabaseAnonKey: 'public-test-key',
  supabaseServiceKey: 'server-test-key',
});

afterEach(() => vi.unstubAllGlobals());

describe('photo bucket startup check', () => {
  it('accepts the configured private bucket', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          new Response(
            JSON.stringify({ id: config.storageBucket, name: config.storageBucket, public: false }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          ),
        ),
    );
    await expect(createStorage(config).validate!()).resolves.toBeUndefined();
  });

  it('rejects a public bucket that would bypass report access rules', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          new Response(
            JSON.stringify({ id: config.storageBucket, name: config.storageBucket, public: true }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          ),
        ),
    );
    await expect(createStorage(config).validate!()).rejects.toThrow('must be private');
  });

  it('stops startup when the configured bucket cannot be read', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ message: 'Bucket not found' }), {
          status: 404,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    );
    await expect(createStorage(config).validate!()).rejects.toThrow('not available');
  });
});
```

이 파일은 Supabase 모드의 사진 버킷 시작 검사를 확인한다. 비공개 버킷은 통과하고, 공개 버킷과 읽을 수 없는 버킷은 거부되어야 한다. HTTP 요청을 보내는 사진 공유 사례와 역할이 다르므로 별도 파일로 둔다. Supabase 클라이언트는 내부에서 전역 `fetch`로 요청을 보낸다. `vi.stubGlobal('fetch', ...)`은 이 전역 `fetch`를 미리 준비한 `Response`를 돌려주는 가짜 함수로 바꾸므로, 실제 Supabase에 연결하지 않고 응답에 따른 분기만 검사한다. 가짜 함수는 `vi.fn().mockResolvedValue(...)`로 만들며, 부를 때마다 준비한 값으로 끝나는 Promise를 돌려준다. `await expect(...).rejects.toThrow('must be private')`는 `Promise`가 그 문구를 포함한 오류로 실패하는지 확인한다. `afterEach`의 `vi.unstubAllGlobals()`가 사례마다 원래 `fetch`를 되돌린다.

두 번째 커밋 뒤 프로젝트 루트에서 다음 순서로 실행한다.

```sh
npx vitest run tests/api/photos-sharing.test.ts tests/storage-config.test.ts
npm test
```

예상 결과는 두 파일의 **21개 사례 통과**, 이어서 전체 Vitest의 **4개 파일·59개 사례 통과**와 종료 코드 0이다. `npm test`는 이 시점에 존재하는 계약·API·저장소 테스트를 포함한다. `TEST_DATABASE_URL`을 설정하지 않았다면 API 테스트는 임시 PGlite를 사용한다. PostgreSQL을 별도로 확인하려면 **테스트 전용 DB**의 `TEST_DATABASE_URL`이 필요하다. 일반 개발 DB나 실제 서비스 DB 주소를 넣지 않는다.

| 기준 커밋                                     | 추가                                                               | 수정 | 삭제 |
| --------------------------------------------- | ------------------------------------------------------------------ | ---- | ---- |
| `test(api): cover photos sharing and cleanup` | `tests/api/photos-sharing.test.ts`, `tests/storage-config.test.ts` | 없음 | 없음 |

검사를 마친 뒤 두 번째 커밋을 만든다.

```sh
git add tests/api/photos-sharing.test.ts tests/storage-config.test.ts
git diff --cached --check
git commit -m "test(api): cover photos sharing and cleanup"
```

두 메시지는 기준 커밋의 메시지와 같다. **이 학습 경로의 첫 푸시는 두 번째 커밋과 API 통합 검사를 마친 지금 한다.** 원격 저장소가 연결된 프로젝트에서만 다음 명령을 실행한다. `git push origin main`은 지금까지 만든 로컬 커밋을 `origin`이라는 이름으로 연결한 원격 저장소의 `main` 브랜치로 올린다.

```sh
git push origin main
```

다음 회차에서는 이 API를 호출하는 공개 화면과 로그인 상태를 만든다.
