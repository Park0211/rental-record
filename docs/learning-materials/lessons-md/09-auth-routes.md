# 09. 인증된 요청을 서비스까지 연결하기

기준 커밋: `feat(auth): add demo and Supabase sessions`, `feat(api): expose the rental record endpoints`

앞 회차의 서비스 함수는 DB·저장소 작업을 하지만 HTTP 주소가 없어서 `curl`이나 브라우저가 부를 수 없다. 이 회차에서는 **로그인이 끝난 요청이 인증·검증을 거쳐 서비스에 닿는 길**을 만든다. 파일은 인증과 데모 데이터 → 공개·인증 라우트 → Express 앱 → 서버 진입점 순서로 작성한다. 뒤 파일이 앞 파일의 함수를 import하기 때문이다. 요청이 실행될 때는 순서가 거꾸로이다. `server.ts`가 DB와 저장소를 준비하고, `app.ts`가 미들웨어를 배치한 뒤, `routes.ts`가 서비스에 요청을 넘긴다.

## 첫 커밋: 인증과 데모 데이터

프로젝트 루트에서 `apps/api/src/auth.ts`를 만들고 다음 **전체 파일**을 작성한다.

```ts
import { createHmac, timingSafeEqual } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import type { RequestHandler } from 'express';
import { z } from 'zod';
import type { User } from '@rental-record/contracts';
import type { AppConfig } from './config.js';
import { HttpError } from './errors.js';

declare module 'express-serve-static-core' {
  interface Request {
    user: User;
  }
}

export const DEMO_USERS: User[] = [
  { id: '11111111-1111-4111-8111-111111111111', email: 'jordan@example.com' },
  { id: '22222222-2222-4222-8222-222222222222', email: 'taylor@example.com' },
];
const loginSchema = z.object({ email: z.string().email(), password: z.string().max(200) }).strict();

function signature(body: string, config: AppConfig): Buffer {
  return createHmac('sha256', config.demoSecret).update(body).digest();
}

export function demoLogin(config: AppConfig): RequestHandler {
  return (req, res) => {
    if (config.mode !== 'demo' || config.isProduction)
      throw new HttpError(404, 'NOT_FOUND', 'This page was not found.');
    const input = loginSchema.parse(req.body);
    const user = DEMO_USERS.find((entry) => entry.email === input.email.toLowerCase());
    if (!user || input.password !== 'demo-pass-123')
      throw new HttpError(401, 'LOGIN_FAILED', 'The email or password is incorrect.');
    const body = Buffer.from(
      JSON.stringify({ sub: user.id, exp: Math.floor(Date.now() / 1000) + 4 * 60 * 60 }),
    ).toString('base64url');
    res.json({ accessToken: `${body}.${signature(body, config).toString('base64url')}`, user });
  };
}

export function authenticate(config: AppConfig): RequestHandler {
  const supabase =
    config.mode === 'supabase'
      ? createClient(config.supabaseUrl!, config.supabaseAnonKey!, {
          auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
        })
      : null;
  return async (req, _res, next) => {
    const authorization = req.get('Authorization');
    if (!authorization?.startsWith('Bearer '))
      throw new HttpError(401, 'AUTH_REQUIRED', 'Sign in to continue.');
    const token = authorization.slice(7);
    if (token.length > 8192)
      throw new HttpError(401, 'AUTH_REQUIRED', 'Sign in again to continue.');
    if (config.mode === 'demo' && !config.isProduction) {
      try {
        const parts = token.split('.');
        if (parts.length !== 2) throw new Error('Invalid token');
        const expected = signature(parts[0], config);
        const supplied = Buffer.from(parts[1], 'base64url');
        if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied))
          throw new Error('Invalid signature');
        const payload: { sub: string; exp: number } = JSON.parse(
          Buffer.from(parts[0], 'base64url').toString('utf8'),
        );
        if (!Number.isFinite(payload.exp) || payload.exp <= Math.floor(Date.now() / 1000))
          throw new Error('Expired');
        const user = DEMO_USERS.find((entry) => entry.id === payload.sub);
        if (!user) throw new Error('Unknown account');
        req.user = user;
      } catch {
        throw new HttpError(401, 'AUTH_REQUIRED', 'Sign in again to continue.');
      }
    } else {
      const { data, error } = await supabase!.auth.getUser(token);
      if (error || !data.user)
        throw new HttpError(401, 'AUTH_REQUIRED', 'Sign in again to continue.');
      req.user = { id: data.user.id, email: data.user.email || '' };
    }
    next();
  };
}
```

`demoLogin`은 로컬 데모 모드에서만 `DEMO_USERS`의 두 예제 계정 중 하나를 찾는다. 이메일은 소문자로 바꿔 비교하고, 비밀번호는 `demo-pass-123`이어야 한다. 계정이 없거나 비밀번호가 다르면 401 `LOGIN_FAILED`이다. 로그인 결과의 `accessToken`은 `{ sub, exp }`(사용자 ID와 4시간 뒤 만료 시각)를 base64url로 바꾼 본문 뒤에 `.`과 HMAC 서명을 붙인 값이다. HMAC 서명은 서버만 아는 키와 본문으로 계산한 값이다. 본문을 한 글자라도 바꾸면 같은 서명이 나오지 않으므로, 브라우저가 토큰을 들고 와도 서버는 내용이 조작되지 않았는지 확인할 수 있다. 서명 키 `config.demoSecret`은 03회차의 `readConfig`가 실행될 때마다 `randomBytes(48)`로 새로 만든다. 그래서 API 서버가 다시 시작되면 이전 데모 토큰은 서명 검사를 통과하지 못한다. 브라우저는 로그인 뒤의 요청마다 `Authorization: Bearer <토큰>` 형식의 HTTP 헤더로 이 토큰을 보낸다. `authenticate`는 이 헤더를 읽고, 데모 모드에서는 서명·만료·사용자 ID를 검사한다. 헤더가 없거나 어느 검사에서든 실패하면 401 `AUTH_REQUIRED`이다. 서명 비교에 쓰는 `timingSafeEqual`은 비교 시간으로 값을 추측하지 못하게 하는 함수이다. 길이가 다른 버퍼를 받으면 오류를 던지므로, 코드는 호출하기 전에 두 버퍼의 길이부터 비교한다. Supabase 모드에서는 받은 토큰을 `supabase.auth.getUser(token)`으로 확인한다. 두 모드의 토큰은 서로 다른 방법으로 검사하며, 데모 토큰을 Supabase 토큰처럼 다루지 않는다. `declare module 'express-serve-static-core'` 안의 `interface Request`는 Express가 쓰는 요청 타입에 `user` 속성을 덧붙여 `req.user`를 쓸 수 있게 하는 타입 선언일 뿐이고, 값은 `authenticate`가 채운다.

토큰 본문은 `JSON.stringify`로 만든 문자열을 `Buffer.from(...)`으로 바이트로 바꾼 뒤 base64url 글자로 적은 것이다. `exp`의 `Math.floor(Date.now() / 1000) + 4 * 60 * 60`은 밀리초 단위 현재 시각을 초 단위로 바꾸고 4시간인 14400초를 더한 값이다. `Math.floor`는 소수점 아래를 버리는 함수이다. 검사할 때는 `authorization.slice(7)`로 `'Bearer '` 일곱 글자 뒤의 토큰만 꺼내고, `token.split('.')`으로 점 앞의 본문과 뒤의 서명을 나눈다. 본문은 `Buffer.from(parts[0], 'base64url')`로 바이트로 되돌린 뒤 `JSON.parse`로 다시 객체로 읽는다.

`apps/api/src/seed.ts`를 만들고 다음 **전체 파일**을 작성한다.

```ts
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { todayInZone, type Condition, type InspectionView } from '@rental-record/contracts';
import { DEMO_USERS } from './auth.js';
import type { Database } from './db.js';
import type { PhotoStorage } from './storage.js';
import { createStay } from './services/stays.js';
import {
  completeInspection,
  getInspection,
  startMoveOut,
  updateInspection,
  updateObservation,
} from './services/inspections.js';
import { uploadPhoto } from './services/photos.js';

const ownerId = DEMO_USERS[0].id;
const zone = 'America/New_York';

function daysAgo(days: number): string {
  return todayInZone(zone, new Date(Date.now() - days * 86400000));
}

async function samplePhoto(scratch: boolean): Promise<Buffer> {
  const drawing = `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="700" viewBox="0 0 1000 700">
    <rect width="1000" height="700" fill="#e8e1d4"/>
    <rect y="550" width="1000" height="150" fill="#bf9f7a"/>
    <path d="M0 550H1000" stroke="#f8f5ed" stroke-width="20"/>
    <rect x="100" y="100" width="270" height="320" fill="#fdfbf5"/>
    <rect x="115" y="115" width="240" height="290" fill="#c7dbdd"/>
    <path d="M235 115V405M115 260H355" stroke="#fdfbf5" stroke-width="12"/>
    <path d="M445 325l48 14m-31-3l35 15" fill="none" stroke="#8e8578" stroke-width="4" stroke-linecap="round"/>
    ${scratch ? '<path d="M555 597l77 18m-68-8l73 19" stroke="#765640" stroke-width="5" stroke-linecap="round"/>' : ''}
    <rect x="640" y="35" width="325" height="44" rx="4" fill="#ffffff"/>
    <text x="802" y="64" text-anchor="middle" font-family="sans-serif" font-size="20" fill="#374151">Sample illustration</text>
  </svg>`;
  return sharp(Buffer.from(drawing)).jpeg({ quality: 88 }).toBuffer();
}

async function fill(db: Database, inspectionId: string, date: string, moveOut: boolean) {
  let view = await getInspection(db, ownerId, inspectionId);
  let { editVersion } = await updateInspection(db, ownerId, inspectionId, {
    inspectionDate: date,
    expectedEditVersion: view.inspection.editVersion,
  });
  for (const room of view.rooms) {
    for (const item of room.items) {
      let condition: Condition = 'no_issue';
      let notes = '';
      if (room.roomType === 'living_room' && item.name === 'Walls') {
        condition = 'issue';
        notes = moveOut
          ? 'A small scuff is visible to the right of the window. See the attached sample illustration.'
          : 'Small scuff to the right of the window, about 2 inches long. Sample record.';
      } else if (room.roomType === 'bedroom' && item.name === 'Floor' && moveOut) {
        condition = 'issue';
        notes = 'A scratch is visible near the doorway. Sample record.';
      } else if (room.roomType === 'bedroom' && item.name === 'Closet' && !moveOut) {
        condition = 'not_checked';
        notes = 'The closet was locked at the time of this inspection.';
      } else if (room.roomType === 'kitchen' && item.name === 'Refrigerator') {
        condition = 'not_applicable';
        notes = 'No refrigerator was installed during this stay.';
      }
      ({ editVersion } = await updateObservation(db, ownerId, item.observation.id, {
        condition,
        notes,
        expectedEditVersion: editVersion,
      }));
    }
  }
  view = await getInspection(db, ownerId, inspectionId);
  return view;
}

async function attachSample(
  db: Database,
  storage: PhotoStorage,
  view: InspectionView,
  moveOut: boolean,
) {
  const room = view.rooms.find((entry) => entry.roomType === 'living_room')!;
  const item = room.items.find((entry) => entry.name === 'Walls')!;
  const buffer = await samplePhoto(moveOut);
  return uploadPhoto(
    { db, storage },
    ownerId,
    item.observation.id,
    {
      clientUploadId: randomUUID(),
      expectedEditVersion: view.inspection.editVersion,
    },
    { buffer, size: buffer.length, originalname: 'sample-room.jpg', mimetype: 'image/jpeg' },
  );
}

export async function seedDemo(db: Database, storage: PhotoStorage): Promise<boolean> {
  const count = await db.query<{ count: string }>('SELECT count(*) AS count FROM app.stays');
  if (Number(count.rows[0].count) > 0) return false;
  const { stay, inspection } = await createStay(db, ownerId, {
    title: 'Demo Apartment',
    city: 'Boston',
    state: 'MA',
    timeZone: zone,
    roomTypes: ['living_room', 'bedroom', 'kitchen', 'bathroom'],
  });
  const moveIn = await fill(db, inspection.id, daysAgo(90), false);
  const photo = await attachSample(db, storage, moveIn, false);
  const baseline = await completeInspection(db, ownerId, inspection.id, {
    requestId: randomUUID(),
    expectedEditVersion: photo.editVersion,
  });
  const moveOut = await startMoveOut(db, ownerId, stay.id, {
    baselineReportId: baseline.reportId,
    inspectionDate: daysAgo(1),
  });
  const outView = await fill(db, moveOut.inspection.id, daysAgo(1), true);
  const outPhoto = await attachSample(db, storage, outView, true);
  await completeInspection(db, ownerId, moveOut.inspection.id, {
    requestId: randomUUID(),
    expectedEditVersion: outPhoto.editVersion,
  });

  const draft = await createStay(db, ownerId, {
    title: 'New place checklist',
    city: 'Chicago',
    state: 'IL',
    timeZone: 'America/Chicago',
    roomTypes: ['living_room', 'bedroom'],
  });
  const draftView = await getInspection(db, ownerId, draft.inspection.id);
  await updateObservation(db, ownerId, draftView.rooms[0].items[0].observation.id, {
    condition: 'issue',
    notes: 'Small mark beside the light switch. Add a photo before completing the record.',
    expectedEditVersion: draftView.inspection.editVersion,
  });
  return true;
}
```

`seedDemo`는 DB에 기록이 하나도 없을 때만 샘플을 만든다. 모든 샘플의 소유자는 Jordan(`DEMO_USERS[0]`)이다. `createStay`로 기본 방·항목을 만들고 `updateInspection`·`updateObservation`으로 값을 채운 다음, Sharp로 만든 샘플 JPEG 이미지를 `uploadPhoto`에 넘긴다. 각 수정이 돌려주는 `editVersion`을 다음 요청의 기대 버전으로 사용한다. 완료된 입주 보고서를 퇴거의 `baselineReportId`로 선택하고 퇴거까지 완료한다. 결과적으로 입주·퇴거를 모두 완료한 `Demo Apartment`와 관찰 하나만 적은 초안 `New place checklist`가 생기고, Taylor 계정에는 샘플 기록이 없다. 두 번째 호출은 기존 기록이 있으면 `false`를 반환한다. 이 함수는 예제 데이터를 만드는 별도 경로이며 로그인 요청 자체가 호출하지 않는다.

`scripts/seed.ts`는 `npm run db:seed`로 명시적으로 실행하는 **별도 명령의 진입점**이다. 데모 모드가 아니면 오류를 내고, 마이그레이션을 먼저 실행한 뒤 `seedDemo`의 결과에 따라 `Sample records created.` 또는 `Existing records found. Nothing was changed.`를 출력한다. 다음 **전체 파일**을 작성한다.

```ts
import { readConfig } from '../apps/api/src/config.js';
import { createDatabase, migrate } from '../apps/api/src/db.js';
import { createStorage } from '../apps/api/src/storage.js';
import { seedDemo } from '../apps/api/src/seed.js';

const config = readConfig();
if (config.mode !== 'demo' || config.isProduction)
  throw new Error('Seed data is only available in local demo mode.');
const db = await createDatabase(config);
try {
  await migrate(db);
  const created = await seedDemo(db, createStorage(config));
  console.log(created ? 'Sample records created.' : 'Existing records found. Nothing was changed.');
} finally {
  await db.close();
}
```

첫 커밋에서는 이 세 파일만 추가한다. `npm run db:seed`는 로컬 데모 모드에서만 사용할 수 있고, 호스팅 DB나 운영 환경을 대상으로 실행하지 않는다. 이 시점에는 `server.ts`가 없으므로 HTTP 호출로 확인할 수 없다. Node.js 24·프로젝트 루트에서 `npx tsc --noEmit -p apps/api/tsconfig.json`이 종료 코드 0인지 확인한 뒤 첫 커밋을 만든다.

| 기준 커밋                                    | 추가                                                              | 수정 | 삭제 |
| -------------------------------------------- | ----------------------------------------------------------------- | ---- | ---- |
| `feat(auth): add demo and Supabase sessions` | `apps/api/src/auth.ts`, `apps/api/src/seed.ts`, `scripts/seed.ts` | 없음 | 없음 |

```sh
git add apps/api/src/auth.ts apps/api/src/seed.ts scripts/seed.ts
git diff --cached --check
git commit -m "feat(auth): add demo and Supabase sessions"
```

메시지는 기준 커밋의 메시지와 같다. 푸시하지 않고 두 번째 커밋으로 넘어간다.

## 두 번째 커밋: 요청의 공개·인증 경로

`app.ts`가 이 파일의 `createBusinessRouter`를 가져다 쓰므로 `apps/api/src/routes.ts`를 먼저 만든다. 아래 두 블록을 **순서대로 한 파일에 붙인다**. 첫 블록에는 import, 매개변수 도움 함수, 공개 공유 경로가 있다.

```ts
import { Router, type Request, type Response } from 'express';
import multer from 'multer';
import { rateLimit } from 'express-rate-limit';
import { LIMITS } from '@rental-record/contracts';
import type { Database } from './db.js';
import type { AppConfig } from './config.js';
import type { PhotoStorage } from './storage.js';
import { authenticate } from './auth.js';
import { HttpError } from './errors.js';
import {
  parse,
  uuid,
  listQuery,
  versionBody,
  roomBody,
  roomNameBody,
  itemBody,
  shareBody,
  deleteStayBody,
  photoBody,
} from './services/validation.js';
import {
  createStay,
  listStays,
  getStay,
  getSetup,
  updateStay,
  addRoom,
  renameRoom,
  addItem,
  renameItem,
  removeStructure,
  setArchived,
} from './services/stays.js';
import {
  getInspection,
  updateInspection,
  updateObservation,
  completeInspection,
  reopenInspection,
  startMoveOut,
  getComparison,
} from './services/inspections.js';
import { uploadPhoto, removePhoto, ownerPhoto } from './services/photos.js';
import {
  getReport,
  listReports,
  createShare,
  listShares,
  revokeShare,
  getSharedReport,
  getSharedPhoto,
} from './services/reports.js';
import { deleteStay } from './services/cleanup.js';

export interface Dependencies {
  db: Database;
  storage: PhotoStorage;
  config: AppConfig;
}

function parameter(req: Request, name: string) {
  return parse(uuid, req.params[name]);
}
function tokenParameter(req: Request) {
  const token = req.params.token;
  if (typeof token !== 'string')
    throw new HttpError(404, 'LINK_UNAVAILABLE', 'This link is no longer available.');
  return token;
}
function variant(req: Request): 'preview' | 'full' {
  if (req.query.variant === undefined || req.query.variant === 'preview') return 'preview';
  if (req.query.variant === 'full') return 'full';
  throw new HttpError(400, 'INVALID_VARIANT', 'Choose the preview or full photo.');
}
function sendPhoto(res: Response, bytes: Buffer) {
  res
    .set({
      'Cache-Control': 'private, no-store',
      'Content-Type': 'image/webp',
      'X-Content-Type-Options': 'nosniff',
      'Content-Disposition': 'inline',
    })
    .send(bytes);
}

export function createBusinessRouter({ db, storage, config }: Dependencies) {
  const router = Router();
  const deps = { db, storage };
  router.use(
    '/shared',
    rateLimit({
      windowMs: 60_000,
      limit: 300,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      skip: () => config.isTest,
      message: {
        error: { code: 'RATE_LIMITED', message: 'Too many requests. Try again shortly.' },
      },
    }),
  );
  router.get('/shared/:token', async (req, res) => {
    res.set({ 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' });
    res.json(await getSharedReport(db, tokenParameter(req)));
  });
  router.get('/shared/:token/photos/:photoId', async (req, res) => {
    res.set('Referrer-Policy', 'no-referrer');
    sendPhoto(
      res,
      await getSharedPhoto(
        db,
        storage,
        tokenParameter(req),
        parameter(req, 'photoId'),
        variant(req),
      ),
    );
  });
```

`Router()`는 여러 경로를 한 묶음으로 등록하는 Express 객체이다. `router.get(경로, 핸들러)`는 그 경로로 온 GET 요청을 처리할 함수, 즉 핸들러를 등록하고, `router.post`·`router.patch`·`router.delete`도 같은 방식이다. GET은 읽기, POST는 새로 만들거나 동작을 실행하기, PATCH는 일부 수정, DELETE는 삭제에 쓰는 HTTP 메서드이다. `parameter(req, 'stayId')`처럼 경로에서 꺼낸 문자열은 `uuid`로 검사한다. `variant`는 사진의 `preview`·`full`만 받고, 값이 없으면 `preview`로 본다. `router.get('/shared/:token', ...)`의 `:token`은 URL 경로 매개변수이다. `/api/shared/abc`로 요청하면 핸들러 안에서 `req.params.token`이 `'abc'`가 된다. 미들웨어는 요청이 최종 핸들러에 닿기 전에 차례로 지나가는 함수이다. 요청을 검사해 막거나 `req`에 값을 더한 뒤 다음 함수로 넘긴다. `router.use(authenticate(config))`는 그 뒤에 등록한 경로로 가는 요청이 먼저 `authenticate` 미들웨어를 지나게 한다. 공유 보고서와 그 사진 경로는 이 `router.use(authenticate(config))`보다 **앞**에 등록되므로, 로그인하지 않은 방문자도 링크 토큰만으로 읽을 수 있다. 토큰 자체의 검사는 08회차의 `sharedReportRow`가 맡고, 이 두 경로는 편집 함수를 호출하지 않는다. 공유 보고서 응답은 `Cache-Control: private, no-store`와 `Referrer-Policy: no-referrer`를, 공유 사진 응답도 `Referrer-Policy: no-referrer`를 설정한다. 이 가운데 `Referrer-Policy: no-referrer`는 주소에 든 토큰이 다른 사이트로 가는 `Referer` 헤더에 실리지 않게 한다. 사진 응답은 `image/webp`와 `nosniff`, `private, no-store` 헤더를 설정한다.

이어서 인증 뒤의 경로를 붙인다.

```ts
  router.use(authenticate(config));
  router.get('/me', (req, res) => {
    res.json(req.user);
  });
  router.get('/stays', async (req, res) => {
    res.json(await listStays(db, req.user!.id, listQuery(req.query)));
  });
  router.post('/stays', async (req, res) => {
    res.status(201).json(await createStay(db, req.user!.id, req.body));
  });
  router.get('/stays/:stayId', async (req, res) => {
    res.json(await getStay(db, req.user!.id, parameter(req, 'stayId')));
  });
  router.patch('/stays/:stayId', async (req, res) => {
    res.json(await updateStay(db, req.user!.id, parameter(req, 'stayId'), req.body));
  });
  router.delete('/stays/:stayId', async (req, res) => {
    const data = parse(deleteStayBody, req.body);
    res
      .status(202)
      .json(await deleteStay(deps, req.user!.id, parameter(req, 'stayId'), data.confirmationTitle));
  });
  router.get('/stays/:stayId/setup', async (req, res) => {
    res.json(await getSetup(db, req.user!.id, parameter(req, 'stayId')));
  });
  router.post('/stays/:stayId/rooms', async (req, res) => {
    res
      .status(201)
      .json(await addRoom(db, req.user!.id, parameter(req, 'stayId'), parse(roomBody, req.body)));
  });
  router.patch('/rooms/:roomId', async (req, res) => {
    res.json(
      await renameRoom(db, req.user!.id, parameter(req, 'roomId'), parse(roomNameBody, req.body)),
    );
  });
  router.delete('/rooms/:roomId', async (req, res) => {
    res.json(
      await removeStructure(
        db,
        storage,
        req.user!.id,
        parameter(req, 'roomId'),
        'room',
        parse(versionBody, req.body).expectedEditVersion,
      ),
    );
  });
  router.post('/rooms/:roomId/items', async (req, res) => {
    res
      .status(201)
      .json(await addItem(db, req.user!.id, parameter(req, 'roomId'), parse(itemBody, req.body)));
  });
  router.patch('/items/:itemId', async (req, res) => {
    res.json(
      await renameItem(db, req.user!.id, parameter(req, 'itemId'), parse(itemBody, req.body)),
    );
  });
  router.delete('/items/:itemId', async (req, res) => {
    res.json(
      await removeStructure(
        db,
        storage,
        req.user!.id,
        parameter(req, 'itemId'),
        'item',
        parse(versionBody, req.body).expectedEditVersion,
      ),
    );
  });
  router.get('/inspections/:inspectionId', async (req, res) => {
    res.json(await getInspection(db, req.user!.id, parameter(req, 'inspectionId')));
  });
  router.patch('/inspections/:inspectionId', async (req, res) => {
    res.json(await updateInspection(db, req.user!.id, parameter(req, 'inspectionId'), req.body));
  });
  router.patch('/observations/:observationId', async (req, res) => {
    res.json(await updateObservation(db, req.user!.id, parameter(req, 'observationId'), req.body));
  });

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: LIMITS.photoBytes, files: 1, fields: 2, parts: 3, fieldSize: 1024 },
  });
  const uploadLimiter = rateLimit({
    windowMs: 60_000,
    limit: 30,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator: (req) => req.user!.id,
    skip: () => config.isTest,
    message: {
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many uploads. Wait a minute before trying again.',
      },
    },
  });
  router.post(
    '/observations/:observationId/photos',
    uploadLimiter,
    upload.single('file'),
    async (req, res) => {
      if (!req.file) throw new HttpError(400, 'PHOTO_REQUIRED', 'Choose a photo to upload.');
      const result = await uploadPhoto(
        deps,
        req.user!.id,
        parameter(req, 'observationId'),
        parse(photoBody, req.body),
        req.file,
      );
      res
        .status(result.photo.status === 'pending' ? 202 : result.existing ? 200 : 201)
        .json({ photo: result.photo, editVersion: result.editVersion });
    },
  );
  router.delete('/photos/:photoId', async (req, res) => {
    res.json(
      await removePhoto(
        deps,
        req.user!.id,
        parameter(req, 'photoId'),
        parse(versionBody, req.body).expectedEditVersion,
      ),
    );
  });
  router.get('/photos/:photoId/content', async (req, res) => {
    sendPhoto(
      res,
      await ownerPhoto(db, storage, req.user!.id, parameter(req, 'photoId'), variant(req)),
    );
  });
  router.post('/inspections/:inspectionId/complete', async (req, res) => {
    res
      .status(201)
      .json(await completeInspection(db, req.user!.id, parameter(req, 'inspectionId'), req.body));
  });
  router.post('/inspections/:inspectionId/reopen', async (req, res) => {
    res.json(
      await reopenInspection(
        db,
        req.user!.id,
        parameter(req, 'inspectionId'),
        parse(versionBody, req.body).expectedEditVersion,
      ),
    );
  });
  router.post('/stays/:stayId/move-out', async (req, res) => {
    res.status(201).json(await startMoveOut(db, req.user!.id, parameter(req, 'stayId'), req.body));
  });
  router.get('/stays/:stayId/comparison', async (req, res) => {
    res.json(await getComparison(db, req.user!.id, parameter(req, 'stayId')));
  });
  router.get('/stays/:stayId/reports', async (req, res) => {
    res.json(await listReports(db, req.user!.id, parameter(req, 'stayId')));
  });
  router.get('/reports/:reportId', async (req, res) => {
    res.json(await getReport(db, req.user!.id, parameter(req, 'reportId')));
  });
  router.post(['/reports/:reportId/share-links', '/reports/:reportId/shares'], async (req, res) => {
    const data = parse(shareBody, req.body);
    res
      .status(201)
      .json(
        await createShare(
          db,
          req.user!.id,
          parameter(req, 'reportId'),
          data.expiresInDays,
          config.appUrl,
        ),
      );
  });
  router.get(['/reports/:reportId/share-links', '/reports/:reportId/shares'], async (req, res) => {
    res.json(await listShares(db, req.user!.id, parameter(req, 'reportId')));
  });
  router.delete(['/share-links/:shareId', '/shares/:shareId'], async (req, res) => {
    await revokeShare(db, req.user!.id, parameter(req, 'shareId'));
    res.sendStatus(204);
  });
  router.post('/stays/:stayId/archive', async (req, res) => {
    res.json(await setArchived(db, req.user!.id, parameter(req, 'stayId'), true));
  });
  router.post('/stays/:stayId/unarchive', async (req, res) => {
    res.json(await setArchived(db, req.user!.id, parameter(req, 'stayId'), false));
  });
  return router;
}
```

`router.use(authenticate(config))` 뒤의 `/me`, `/stays`, 점검, 사진 업로드, 완료, 보고서·공유 관리 경로는 인증을 요구한다. 예를 들어 `router.post('/stays', async (req, res) => { ... })`는 Express 요청 핸들러이고, `req.body`를 `createStay`에 전달해 성공 시 201을 보낸다. 방 추가는 `parse(roomBody, req.body)`를 거친 뒤 `addRoom`을 부른다. 사진 업로드 경로는 사용자별로 1분에 30번까지 받는 `uploadLimiter` → 파일 하나를 `multer.memoryStorage()`로 메모리에 받는 `upload.single('file')`(10 MiB 제한) → `parse(photoBody, req.body)` → `uploadPhoto` 순서로 이어진다. 성공 응답에서 200은 성공, 201은 새로 만들어짐, 202는 요청을 받았지만 처리가 끝나지 않았을 수 있음, 204는 성공했지만 돌려줄 본문이 없음을 뜻한다. 사진 업로드의 응답 상태는 새 업로드면 201, 같은 업로드의 재시도면 200, 아직 `pending`인 예약이면 202이다. 기록 삭제는 `deletionPending` 값과 함께 항상 202를 돌려준다. 공유 링크 관리 경로처럼 경로 자리에 배열을 넘기면, Express는 `/reports/:reportId/share-links`와 `/reports/:reportId/shares` 중 어느 주소로 요청이 와도 같은 핸들러를 실행한다. 14회차 화면은 `share-links` 쪽을 쓴다. 링크 생성은 `parse(shareBody, req.body)` 뒤에 `config.appUrl`을 `createShare`에 넘겨 응답의 공유 URL을 만들고 201을 보낸다. 링크 취소는 본문 없이 204를 보낸다.

핸들러가 `async` 함수여서 안에서 `HttpError`를 던지면 그 함수가 돌려준 `Promise`가 실패로 끝나는데, Express 5는 이 실패도 `errorHandler`로 넘긴다. 그래서 핸들러마다 `try/catch`를 쓰지 않는다. `router.use(authenticate(config))`가 등록된 위치를 경계로 공개 링크 경로와 소유자 편집 경로가 나뉜다. `req.user!.id`의 `!`는 인증 미들웨어가 앞에서 사용자 값을 채웠다는 TypeScript 단언이며 런타임 인증을 대신하지 않는다.

`apps/api/src/app.ts`를 만들고 다음 **전체 파일**을 작성한다.

```ts
import path from 'node:path';
import express from 'express';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import type { PublicConfig } from '@rental-record/contracts';
import type { AppConfig } from './config.js';
import type { Database } from './db.js';
import type { PhotoStorage } from './storage.js';
import { demoLogin } from './auth.js';
import { errorHandler, HttpError } from './errors.js';
import { createBusinessRouter } from './routes.js';

export interface Dependencies {
  db: Database;
  storage: PhotoStorage;
  config: AppConfig;
}

export function createApp({ db, storage, config }: Dependencies) {
  const app = express();
  app.disable('x-powered-by');
  if (config.isProduction) app.set('trust proxy', 1);
  app.use(
    helmet({
      referrerPolicy: { policy: 'no-referrer' },
      contentSecurityPolicy: config.isProduction
        ? {
            directives: {
              defaultSrc: ["'self'"],
              scriptSrc: ["'self'"],
              styleSrc: ["'self'", "'unsafe-inline'"],
              imgSrc: ["'self'", 'blob:', 'data:'],
              connectSrc: ["'self'", new URL(config.supabaseUrl!).origin],
              objectSrc: ["'none'"],
              frameAncestors: ["'none'"],
              baseUri: ["'self'"],
            },
          }
        : false,
      strictTransportSecurity: config.isProduction,
    }),
  );
  app.use((req, _res, next) => {
    if (
      config.mode === 'demo' &&
      !['127.0.0.1', 'localhost', '[::1]', '::1'].includes(req.hostname)
    ) {
      throw new HttpError(
        403,
        'HOST_NOT_ALLOWED',
        'The local demo is only available on this computer.',
      );
    }
    const origin = req.get('Origin');
    if (origin && origin !== config.appUrl)
      throw new HttpError(403, 'ORIGIN_NOT_ALLOWED', 'This request came from a different site.');
    next();
  });
  app.use('/api', (_req, res, next) => {
    res.set({ 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow' });
    next();
  });
  if (!config.isTest)
    app.use(
      '/api',
      rateLimit({
        windowMs: 60_000,
        limit: 600,
        standardHeaders: 'draft-8',
        legacyHeaders: false,
        message: {
          error: { code: 'RATE_LIMITED', message: 'Please wait a moment before trying again.' },
        },
      }),
    );
  app.use(express.json({ limit: '64kb' }));
  app.get('/api/health', async (_req, res) => {
    await db.query('SELECT 1');
    res.json({ status: 'ok' });
  });
  app.get('/api/config', (_req, res) => {
    const value: PublicConfig = { authMode: config.mode };
    if (config.mode === 'supabase') {
      value.supabaseUrl = config.supabaseUrl;
      value.supabaseAnonKey = config.supabaseAnonKey;
    }
    res.json(value);
  });
  if (config.mode === 'demo') {
    const limit = rateLimit({
      windowMs: 60_000,
      limit: 30,
      skip: () => config.isTest,
      legacyHeaders: false,
      standardHeaders: 'draft-8',
    });
    app.post('/api/demo/login', limit, demoLogin(config));
  }
  app.use('/api', createBusinessRouter({ db, storage, config }));
  app.use('/api', () => {
    throw new HttpError(404, 'NOT_FOUND', 'This API endpoint was not found.');
  });
  const webDirectory = path.resolve('dist/web');
  app.use(express.static(webDirectory, { index: false, maxAge: config.isProduction ? '1h' : 0 }));
  app.get('/{*path}', (req, res, next) => {
    if (!req.accepts('html') || path.extname(req.path))
      return next(new HttpError(404, 'NOT_FOUND', 'This page was not found.'));
    res.set('Cache-Control', 'no-store');
    res.sendFile(path.join(webDirectory, 'index.html'), (error) => {
      if (error) next(error);
    });
  });
  app.use(errorHandler);
  return app;
}
```

`createApp`은 Helmet, 데모 호스트·Origin 제한, API 캐시 금지, 요청 크기·속도 제한을 먼저 둔다. Helmet은 브라우저가 지킬 보안 관련 응답 헤더를 한 번에 설정하는 미들웨어이다. 데모 모드에서는 요청의 호스트가 루프백 주소(`127.0.0.1`, `localhost`처럼 자기 컴퓨터를 가리키는 주소)가 아니면 403 `HOST_NOT_ALLOWED`로 거부한다. 브라우저는 페이지가 다른 주소로 요청을 보낼 때 그 페이지의 출처를 `Origin` 헤더에 담는다. 이 헤더를 `APP_URL`과 비교하면 다른 사이트의 페이지가 이 API를 몰래 부르는 요청을 막을 수 있다. `Origin` 검사는 모드와 관계없이 적용되어, 헤더가 있는데 `APP_URL`과 다르면 403 `ORIGIN_NOT_ALLOWED`로 거부한다. `curl`은 `Origin` 헤더를 보내지 않으므로 아래 확인 명령은 이 검사에 걸리지 않는다. `/api` 응답에는 `Cache-Control: private, no-store`와 검색 엔진 색인을 막는 `X-Robots-Tag`를 붙인다. `no-store`는 브라우저나 중간 서버가 응답을 저장해 두었다가 다시 쓰지 못하게 하는 지시이다. `express.json({ limit: '64kb' })`는 JSON 본문을 64 KB까지 읽는다. `/api/health`는 DB에 `SELECT 1`을 보내고, `/api/config`는 데모 모드에서 `{ authMode: 'demo' }`만, Supabase 모드에서는 브라우저용 Supabase URL과 공개 키도 돌려준다. 데모 로그인 경로는 데모 모드에서만 등록한다. 그다음 `createBusinessRouter`를 `/api` 아래에 붙이고, 없는 API 경로와 웹 파일 경로를 처리한 뒤 마지막에 `errorHandler`를 등록한다. `express.static`은 `dist/web` 폴더의 파일을 요청 경로 그대로 내보내는 미들웨어이다. 예를 들어 빌드된 JavaScript·CSS 파일은 `/assets/...` 주소로 받는다. `app.get('/{*path}', ...)`은 `/`를 포함한 그 밖의 모든 주소를 받는다. 확장자가 없고 HTML을 받겠다는 요청이면 `res.sendFile`로 `index.html`을 보내고, 어느 화면을 그릴지는 11회차에서 쓸 화면 쪽 라우터(React Router)가 브라우저에서 주소를 읽어 정한다. 그래서 `/stays/abc` 같은 화면 주소에서 새로고침해도 404가 되지 않는다. Express는 등록한 순서대로 미들웨어와 경로를 확인하므로, `app.use`·`router.use`로 먼저 등록한 검사는 그 뒤에 등록된 경로에 모두 적용된다. `errorHandler`가 맨 끝에 있어야 앞의 어느 경로에서 던진 오류든 받을 수 있다.

코드의 `rateLimit`은 1분 기준으로 일반 API 600번, 데모 로그인 30번, 공유 경로 300번, 사용자별 업로드 30번의 한도를 둔다. 일반 API 한도는 `if (!config.isTest)`로 등록 자체를 건너뛰고, 나머지 셋은 `skip: () => config.isTest`로 건너뛰므로 테스트 환경에서는 네 한도가 모두 적용되지 않는다. 일반 API와 공유 경로의 한도를 넘으면 `RATE_LIMITED` 오류 본문이 온다.

`apps/api/src/server.ts`는 **실행 진입점**이다. 다음 **전체 파일**을 작성한다.

```ts
import { createApp } from './app.js';
import { readConfig } from './config.js';
import { createDatabase, migrate } from './db.js';
import { createStorage } from './storage.js';
import { seedDemo } from './seed.js';
import { cleanupResources } from './services/cleanup.js';

const config = readConfig();
const db = await createDatabase(config);
const storage = createStorage(config);
await storage.validate?.();
await migrate(db);
if (config.mode === 'demo') await seedDemo(db, storage);
const app = createApp({ db, storage, config });
const server = app.listen(config.port, config.host, () => {
  console.log(`Rental Record API: http://${config.host}:${config.port}`);
  if (config.mode === 'demo') console.log('Local demo: jordan@example.com / demo-pass-123');
});
let cleaning = false;
async function cleanup() {
  if (cleaning) return;
  cleaning = true;
  try {
    const result = await cleanupResources({ db, storage });
    if (result.failures) console.warn('Some photo cleanup operations will be retried.');
  } catch {
    console.warn('Photo cleanup could not run. It will be retried.');
  } finally {
    cleaning = false;
  }
}
const cleanupTimer = setInterval(
  () => {
    void cleanup();
  },
  24 * 60 * 60 * 1000,
);
cleanupTimer.unref();
void cleanup();

let closing = false;
async function shutdown() {
  if (closing) return;
  closing = true;
  clearInterval(cleanupTimer);
  server.close(async () => {
    await db.close();
    process.exit(0);
  });
  setTimeout(() => {
    process.exit(1);
  }, 10_000).unref();
}
process.once('SIGINT', () => {
  void shutdown();
});
process.once('SIGTERM', () => {
  void shutdown();
});
```

시작 순서는 `readConfig` → DB·사진 저장소 생성 → 저장소 확인 → 마이그레이션 → 데모 데이터 생성 → `createApp` → `listen`이다. `app.listen(config.port, config.host, ...)`은 그 호스트·포트에서 HTTP 요청을 받기 시작한다. `server.ts`가 `seedDemo`를 부르는 것은 데모 모드뿐이다. 저장소 확인은 `storage.validate?.()`로, Supabase 저장소에만 있는 `validate`를 있을 때만 호출한다. `listen`이 끝나면 서버 주소를 출력하고, 데모 모드에서는 예제 계정 `jordan@example.com / demo-pass-123`도 함께 출력한다. 정리 작업은 시작 시 한 번과 이후 하루 간격으로 시도하며, `cleanupResources`가 오류를 던지거나 `failures`가 있으면 경고만 출력하고 서버는 계속 동작한다. `cleaning` 변수는 앞의 정리가 끝나기 전에 다음 정리가 겹쳐 시작되지 않게 하고, `cleanupTimer.unref()`는 이 타이머만 남았을 때 Node.js 프로세스가 끝날 수 있게 한다. `SIGINT`는 터미널에서 Ctrl+C를 누를 때, `SIGTERM`은 Docker 같은 실행 환경이 종료를 요청할 때 프로세스가 받는 신호이다. 이 신호를 받으면 타이머를 멈추고 `server.close`로 새 연결을 받지 않는다. 처리 중인 요청이 끝나면 DB를 닫고 종료 코드 0으로 끝내며, 10초 안에 닫히지 않으면 종료 코드 1로 끝낸다.

`server.ts`는 03회차에서 본 최상위 `await`로 함수 밖에서 바로 `await createDatabase(config)`를 실행한다. `setInterval(함수, 24 * 60 * 60 * 1000)`은 하루(밀리초 단위)마다 함수를 반복해서 부르고, `clearInterval`은 그 반복을 멈춘다. `setTimeout(함수, 10_000)`은 10초 뒤에 함수를 한 번 부른다. `void cleanup()`의 `void`는 돌려받은 Promise를 기다리지 않겠다는 표시이다. `process.once('SIGINT', ...)`는 그 신호를 처음 받을 때 한 번만 함수를 부르고, `process.exit(0)`은 종료 코드 0으로 프로세스를 끝낸다.

`scripts/cleanup.ts`는 서버의 타이머와 별개로 `npm run cleanup`으로 정리를 직접 실행할 때 쓰는 명령이다. 결과 `summary`를 출력하고, `failures`가 있으면 종료 코드를 1로 둔다. 다음 **전체 파일**을 작성한다.

```ts
import { readConfig } from '../apps/api/src/config.js';
import { createDatabase, migrate } from '../apps/api/src/db.js';
import { createStorage } from '../apps/api/src/storage.js';
import { cleanupResources } from '../apps/api/src/services/cleanup.js';

const config = readConfig();
const db = await createDatabase(config);
try {
  const storage = createStorage(config);
  await storage.validate?.();
  await migrate(db);
  const result = await cleanupResources({ db, storage });
  console.log(result);
  if (result.failures) process.exitCode = 1;
} finally {
  await db.close();
}
```

두 번째 커밋의 변경 파일은 다음과 같다.

| 기준 커밋                                       | 추가                                                                                            | 수정 | 삭제 |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------- | ---- | ---- |
| `feat(api): expose the rental record endpoints` | `apps/api/src/routes.ts`, `apps/api/src/app.ts`, `apps/api/src/server.ts`, `scripts/cleanup.ts` | 없음 | 없음 |

## API를 직접 확인한다

Node.js 24와 앞 회차의 의존성 설치를 전제로 한다. 프로젝트 루트의 한 터미널에서 `npm run dev:api`를 실행한다. 새 연습 폴더의 로컬 데모 설정을 그대로 쓰고 운영용 환경 변수는 설정하지 않는다. 기본 호스트·포트는 `127.0.0.1:3001`이다. 서버가 DB 준비와 데모 데이터 생성을 끝내고 `Rental Record API: http://127.0.0.1:3001`을 출력하면 다른 터미널에서 확인한다. 브라우저 UI는 아직 필요하지 않다.

```sh
npm run dev:api
```

```sh
npx tsc --noEmit -p apps/api/tsconfig.json
curl -i http://127.0.0.1:3001/api/health
curl -i http://127.0.0.1:3001/api/config
curl -i http://127.0.0.1:3001/api/stays
curl -i -X POST http://127.0.0.1:3001/api/demo/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"jordan@example.com","password":"demo-pass-123"}'
```

`curl`은 터미널에서 HTTP 요청을 보내는 명령이다. `-i`는 응답 본문과 함께 상태 줄·헤더를 보여 주고, `-X POST`는 메서드를, `-H`는 요청 헤더를, `-d`는 보낼 본문을 정한다. 예상 결과는 타입 검사 종료 코드 0, `/api/health`의 200과 `{"status":"ok"}`, `/api/config`의 `authMode: "demo"`, 인증 없는 `/api/stays`의 401이다. 데모 로그인은 `accessToken`과 사용자 정보를 돌려준다. 반환된 값을 복사해 셸에서 `TOKEN='복사한 토큰'`으로 설정한 뒤 다음 명령을 실행한다.

```sh
curl -i -H "Authorization: Bearer $TOKEN" http://127.0.0.1:3001/api/me
curl -i -H "Authorization: Bearer $TOKEN" http://127.0.0.1:3001/api/stays
```

두 요청의 예상 결과는 200이다. `/api/me`는 `authenticate`가 채운 Jordan의 `id`와 `email`을 그대로 돌려준다. `/api/stays`는 서버가 시작할 때 `seedDemo`로 만든 `Demo Apartment`와 `New place checklist`를 `stays` 배열에 담고, `total`·`page`·`pageSize`를 함께 돌려준다. 틀린 비밀번호로 로그인하면 401 `LOGIN_FAILED`, 없는 API 경로는 404 `NOT_FOUND`가 04회차의 공통 JSON 오류 형태로 온다. 이 결과는 학생이 실행해 확인할 **예상 결과**이며, 작성자 환경에서는 이 HTTP 요청을 실행하지 않았다. `.data`는 로컬 데모 DB·사진이 들어가는 Git 제외 경로이다. 사용한 토큰이나 운영 키는 화면 캡처나 기록에 남기지 않는다.

확인을 마친 뒤 두 번째 커밋을 만든다.

```sh
git add apps/api/src/routes.ts apps/api/src/app.ts apps/api/src/server.ts scripts/cleanup.ts
git diff --cached --check
git commit -m "feat(api): expose the rental record endpoints"
```

이 메시지도 기준 커밋의 메시지와 같다. 푸시는 다음 회차의 API 통합 테스트를 마친 뒤에 한다. 다음 회차에서는 Supertest와 임시 DB로 인증·소유권·버전 규칙을 자동 검사한다.
