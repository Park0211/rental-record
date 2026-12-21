# 15. 사용자 여정을 반복해서 확인하기

기준 상태: 14회차 커밋(`feat(reports): add printable reports and sharing`) 뒤의 미커밋 작업 트리. 이 회차의 두 작업은 아직 실제 커밋이 아니다.

앞 회차까지는 화면과 API를 각각 확인했다. 이 회차에서는 **로그인부터 보고서 공유 취소까지의 흐름을 브라우저 테스트로 남기고, 언제든 다시 실행할 수 있게** 만든다. 실제 브라우저로 화면을 열고 클릭·입력해 사용자의 동작을 처음부터 끝까지 확인하는 이런 테스트를 E2E(end-to-end) 테스트라고 한다. Playwright는 Chromium 같은 브라우저를 자동으로 띄워 이 조작을 실행하는 도구이다. 작업은 둘로 나뉜다. 첫 작업에서는 테스트를 작성하고 목록 수집까지만 확인한다. 두 번째 작업에서는 빌드·실행 경로를 완성한 뒤 전체 검사를 한다. 테스트 설정이 부르는 빌드 스크립트가 두 번째 작업에서 생기므로, 브라우저 실행은 그 뒤에만 할 수 있다.

## 첫 작업: 브라우저 테스트를 수집한다

프로젝트 루트에 `playwright.config.ts`를 **전체 파일**로 작성한다.

```ts
import { defineConfig, devices } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const baseURL = 'http://127.0.0.1:4173';

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL,
    actionTimeout: 15_000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'npm run build && npm run start',
    url: `${baseURL}/api/config`,
    timeout: 180_000,
    reuseExistingServer: false,
    env: {
      APP_MODE: 'demo',
      NODE_ENV: 'test',
      PORT: '4173',
      APP_URL: baseURL,
      DATA_DIR: mkdtempSync(join(tmpdir(), 'rental-record-browser-')),
      DATABASE_URL: '',
    },
  },
});
```

`testDir`은 사례를 찾는 위치이고, `projects`의 `chromium`은 실행할 브라우저를 정한다. 모든 사례가 하나의 데모 DB를 함께 쓰므로, `workers: 1`과 `fullyParallel: false`로 사례를 동시에 돌리지 않고 하나씩 실행한다. `webServer`는 테스트 전에 빌드한 앱을 포트 4173에서 시작한다. `reuseExistingServer: false`이므로 이미 떠 있는 서버를 쓰지 않고 매번 새로 시작한다. `env`의 `NODE_ENV: 'test'`는 09회차의 속도 제한을 끄고, 빈 `DATABASE_URL`은 03회차의 `readConfig`에서 `undefined`가 되어 PGlite를 쓰게 한다. `mkdtempSync`로 만든 `DATA_DIR` 덕분에 실행할 때마다 새 데모 데이터로 시작한다. `Sync`로 끝나는 Node.js 함수는 Promise 대신 결과를 바로 돌려주므로 `await` 없이 쓴다. 설정의 `url`은 앱이 준비됐는지 확인할 주소인 `/api/config`이다. 빌드와 시작을 기다리는 `webServer.timeout`은 180초이다. 사례 하나의 제한 시간 `timeout`은 60초, 클릭·입력 같은 동작의 `actionTimeout`은 15초이다. `trace: 'retain-on-failure'`와 `screenshot: 'only-on-failure'`는 실패한 사례에서만 추적 기록과 자동 스크린숏을 Playwright의 기본 출력 폴더 `test-results/`에 남긴다. `reporter`는 `CI` 환경 변수가 있으면 `github`, 없으면 `list` 형식으로 결과를 출력한다.

이 설정의 `webServer`는 `npm run build && npm run start`를 호출한다. 현재 `package.json`에는 `build` 명령이 선언돼 있지만 그 대상인 `scripts/build.mjs`는 **두 번째 작업**에서 추가한다. 따라서 이 단계에서는 실제 브라우저 테스트를 시작하지 않는다.

`tests/e2e` 폴더를 만들고 `tests/e2e/records.spec.ts`를 **전체 파일**로 작성한다.

```ts
import { randomUUID } from 'node:crypto';
import { test, expect, type Page, type APIRequestContext } from '@playwright/test';
import sharp from 'sharp';
import type { InspectionView } from '@rental-record/contracts';

async function signIn(page: Page) {
  await page.goto('/login');
  await page.getByRole('button', { name: 'Use Jordan' }).click();
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'My records', exact: true })).toBeVisible();
}

async function jpeg() {
  return sharp({ create: { width: 120, height: 80, channels: 3, background: '#c4d4c8' } })
    .jpeg()
    .toBuffer();
}

async function makeFixture(request: APIRequestContext) {
  const login = await request.post('/api/demo/login', {
    data: { email: 'jordan@example.com', password: 'demo-pass-123' },
  });
  expect(login.ok()).toBe(true);
  const { accessToken } = (await login.json()) as { accessToken: string };
  const headers = { Authorization: `Bearer ${accessToken}` };
  const created = await request.post('/api/stays', {
    headers,
    data: {
      title: `Browser record ${randomUUID()}`,
      city: 'Boston',
      state: 'MA',
      timeZone: 'America/New_York',
      roomTypes: ['other'],
    },
  });
  expect(created.status()).toBe(201);
  const result = (await created.json()) as {
    stay: { id: string; title: string };
    inspection: { id: string };
  };
  const response = await request.get(`/api/inspections/${result.inspection.id}`, { headers });
  return { ...result, headers, view: (await response.json()) as InspectionView };
}

async function saveObservation(page: Page, notes: string) {
  await page.getByRole('radio', { name: 'Issue noted', exact: true }).check();
  await page.getByLabel(/^Notes/).fill(notes);
  await page.getByRole('button', { name: 'Save entry', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Save entry', exact: true })).toBeDisabled();
}

async function saveDate(page: Page, date: string) {
  await page.getByLabel('Inspection date', { exact: true }).fill(date);
  await page.getByRole('button', { name: 'Save date', exact: true }).click();
  await expect(page.getByText('Date saved', { exact: true })).toBeVisible();
}

test('creates a record, keeps report versions, compares visits, and revokes a shared report', async ({
  page,
  browser,
}, testInfo) => {
  test.setTimeout(120_000);
  await signIn(page);
  await page
    .getByRole('link', { name: /Create a record/ })
    .first()
    .click();
  const title = `Apartment walkthrough ${randomUUID().slice(0, 8)}`;
  await page.getByLabel('Record name', { exact: true }).fill(title);
  await page.getByLabel('City', { exact: true }).fill('Boston');
  for (const name of ['Living room', 'Bedroom', 'Kitchen', 'Bathroom'])
    await page.getByRole('checkbox', { name, exact: true }).uncheck();
  await page.getByRole('checkbox', { name: 'Other', exact: true }).check();
  await page.getByRole('button', { name: 'Create record', exact: true }).click();
  await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
  const stayURL = page.url();
  await page.getByRole('link', { name: 'Continue move-in', exact: true }).click();
  await saveDate(page, '2025-01-15');
  await saveObservation(page, 'Small scuff beside the entry door.');
  await page
    .getByLabel('Choose photos for General condition', { exact: true })
    .setInputFiles({ name: 'entry.jpg', mimeType: 'image/jpeg', buffer: await jpeg() });
  await expect(page.getByText('Selected, not uploaded', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Upload', exact: true }).click();
  await expect(
    page.getByAltText('General condition condition photo', { exact: true }),
  ).toBeVisible();
  await page.getByRole('link', { name: /Review and complete/ }).click();
  await expect(
    page.getByRole('heading', { name: 'Ready for a report', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Complete record', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Move-in report', exact: true })).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Print / Save as PDF', exact: true }),
  ).toBeEnabled();
  const firstReportURL = page.url();

  await page.getByRole('combobox', { name: 'Show', exact: true }).selectOption('unavailable');
  await expect(page.locator('[data-print-item]')).toBeHidden();
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('[data-print-item]')).toBeVisible();
  await expect(
    page.getByAltText('Other, General condition, move-in', { exact: true }),
  ).toBeVisible();
  const pdf = await page.pdf({ format: 'Letter' });
  expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
  expect(pdf.byteLength).toBeGreaterThan(1000);
  await page.emulateMedia({ media: 'screen' });
  await page.getByRole('combobox', { name: 'Show', exact: true }).selectOption('all');
  await page.screenshot({ path: testInfo.outputPath('report-desktop.png'), fullPage: true });

  await page.getByRole('button', { name: 'Create share link', exact: true }).click();
  const shareDialog = page.getByRole('dialog', { name: 'Create a share link', exact: true });
  await shareDialog.getByRole('checkbox').check();
  await shareDialog.getByRole('button', { name: 'Create link', exact: true }).click();
  const shareInput = page.getByLabel('New share link', { exact: true });
  await expect(shareInput).toBeVisible();
  const shareURL = await shareInput.inputValue();
  const visitor = await browser.newContext();
  const shared = await visitor.newPage();
  await shared.goto(shareURL);
  await expect(
    shared.getByText('Small scuff beside the entry door.', { exact: true }),
  ).toBeVisible();
  await expect(shared.getByRole('button', { name: 'Create share link', exact: true })).toHaveCount(
    0,
  );

  await page.goto(stayURL);
  await page.getByRole('button', { name: 'Edit a new version', exact: true }).click();
  await saveObservation(page, 'Small scuff on the lower left of the entry door.');
  await page.getByRole('link', { name: /Review and complete/ }).click();
  await page.getByRole('button', { name: 'Complete record', exact: true }).click();
  await expect(
    page.getByText('Small scuff on the lower left of the entry door.', { exact: true }),
  ).toBeVisible();
  await shared.reload();
  await expect(
    shared.getByText('Small scuff beside the entry door.', { exact: true }),
  ).toBeVisible();

  await page.goto(stayURL);
  await page.getByRole('button', { name: 'Start move-out', exact: true }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Start move-out', exact: true })
    .click();
  await expect(page.getByRole('radio', { name: 'Issue noted', exact: true })).not.toBeChecked();
  await saveDate(page, '2025-02-15');
  await saveObservation(page, 'The same area was photographed during the final visit.');
  await page.getByRole('link', { name: /Review and complete/ }).click();
  await page.getByRole('button', { name: 'Complete record', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Move-out report', exact: true })).toBeVisible();
  await expect(
    page.getByText('Issues noted at both visits; review notes and photos', { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText('Small scuff on the lower left of the entry door.', { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText('The same area was photographed during the final visit.', { exact: true }),
  ).toBeVisible();

  await page.goto(firstReportURL);
  await page.getByRole('button', { name: 'Stop sharing', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Stop sharing', exact: true })).toHaveCount(0);
  await shared.reload();
  await expect(
    shared.getByRole('heading', { name: 'This link is no longer available', exact: true }),
  ).toBeVisible();
  await visitor.close();
});

test('keeps unsaved notes and a selected photo through a failed save and reauthentication', async ({
  page,
  request,
}) => {
  const fixture = await makeFixture(request);
  await signIn(page);
  await page.goto(`/inspections/${fixture.inspection.id}`);
  await page.getByRole('radio', { name: 'Issue noted', exact: true }).check();
  const note = 'Paint is chipped below the handle.';
  await page.getByLabel(/^Notes/).fill(note);
  await page
    .getByLabel('Choose photos for General condition', { exact: true })
    .setInputFiles({ name: 'handle.jpg', mimeType: 'image/jpeg', buffer: await jpeg() });
  await page.getByRole('link', { name: /Record overview/ }).click();
  const leave = page.getByRole('dialog', { name: 'Leave without saving?', exact: true });
  await expect(leave).toBeVisible();
  await leave.getByRole('button', { name: 'Stay and save', exact: true }).click();
  await expect(page.getByLabel(/^Notes/)).toHaveValue(note);

  await page.route(
    '**/api/observations/*',
    (route) =>
      route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({
          error: { code: 'TEST_FAILURE', message: 'Save is temporarily unavailable.' },
        }),
      }),
    { times: 1 },
  );
  await page.getByRole('button', { name: 'Save entry', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Save is temporarily unavailable.');
  await expect(page.getByLabel(/^Notes/)).toHaveValue(note);

  await page.route(
    '**/api/observations/*',
    (route) =>
      route.fulfill({
        status: 401,
        contentType: 'application/json',
        body: JSON.stringify({ error: { code: 'AUTH_REQUIRED', message: 'Sign in to continue.' } }),
      }),
    { times: 1 },
  );
  await page.getByRole('button', { name: 'Save entry', exact: true }).click();
  const session = page.getByRole('dialog', { name: 'Sign in to continue', exact: true });
  await expect(session).toBeVisible();
  await session.getByLabel('Password', { exact: true }).fill('demo-pass-123');
  await session.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(session).toHaveCount(0);
  await expect(page.getByLabel(/^Notes/)).toHaveValue(note);
  await expect(
    page.getByAltText('Selected General condition photo, not saved', { exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Save entry', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Save entry', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Upload', exact: true }).click();
  await expect(
    page.getByAltText('General condition condition photo', { exact: true }),
  ).toBeVisible();
});

test('preserves newer typing while an earlier save is still in flight', async ({
  page,
  request,
}) => {
  const fixture = await makeFixture(request);
  await signIn(page);
  await page.goto(`/inspections/${fixture.inspection.id}`);
  await page.getByRole('radio', { name: 'Issue noted', exact: true }).check();
  await page.getByLabel(/^Notes/).fill('First description.');
  let release: () => void = () => {};
  let reached: () => void = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const waiting = new Promise<void>((resolve) => {
    reached = resolve;
  });
  await page.route(
    '**/api/observations/*',
    async (route) => {
      reached();
      await gate;
      await route.continue();
    },
    { times: 1 },
  );
  await page.getByRole('button', { name: 'Save entry', exact: true }).click();
  await waiting;
  await page.getByLabel(/^Notes/).fill('Second description typed while saving.');
  release();
  await expect(page.getByRole('button', { name: 'Save entry', exact: true })).toBeEnabled();
  await expect(page.getByLabel(/^Notes/)).toHaveValue('Second description typed while saving.');
  await page.getByRole('button', { name: 'Save entry', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Save entry', exact: true })).toBeDisabled();
  await page.reload();
  await expect(page.getByLabel(/^Notes/)).toHaveValue('Second description typed while saving.');
});

test('supports the checklist at a narrow mobile width', async ({ page, request }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const fixture = await makeFixture(request);
  await signIn(page);
  await page.goto(`/inspections/${fixture.inspection.id}`);
  await page.getByRole('radio', { name: 'Unable to inspect', exact: true }).check();
  await page.getByLabel(/^Notes/).fill('The storage door was locked.');
  await page.getByRole('button', { name: 'Save entry', exact: true }).click();
  await expect(page.getByText('1 marked unable to inspect', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  await page.screenshot({ path: testInfo.outputPath('checklist-mobile.png'), fullPage: true });
});
```

파일 앞부분의 `signIn`·`jpeg`·`makeFixture`·`saveObservation`·`saveDate`는 여러 사례가 공유하는 준비 함수이다. `signIn`의 `page.goto('/login')`은 설정의 `baseURL`인 `http://127.0.0.1:4173` 뒤에 경로를 붙여 로그인 화면을 연다. `page.getByRole('button', { name: 'Use Jordan' })`은 버튼·제목·라디오 같은 역할과 화면 낭독기가 읽는 이름으로 요소를 찾는다. `getByLabel`은 입력 칸을 연결된 라벨 글자로, `getByText`는 화면에 보이는 글자로 찾는다. 이름은 기본적으로 대소문자를 가리지 않고 일부만 같아도 맞으므로, `exact: true`를 주어 정확히 같은 이름만 고른다. 찾은 요소에 `.click()`, `.fill(...)`, `.check()`를 부르면 사용자가 누르고, 입력하고, 선택하는 동작을 실행한다.

`jpeg` 함수는 Sharp로 120×80 크기의 단색 JPEG 이미지를 만들고, 이 이미지는 업로드할 파일로 쓰인다. `makeFixture`는 Playwright가 사례에 넘겨주는 API 요청 객체 `request`로 `/api/demo/login`과 `POST /api/stays`를 직접 호출해 기록을 먼저 만들므로, 메모 보존과 동시 저장 사례가 같은 상태에서 출발한다. 제목에 `randomUUID()`를 붙이므로 같은 DB를 쓰는 다른 사례의 기록과 섞이지 않는다. 첫 사례는 화면에서 기록을 만들고 사진을 업로드한 다음 보고서 버전·인쇄 PDF·공유 취소·퇴거 비교를 확인한다. 인쇄는 `page.pdf({ format: 'Letter' })`로 만든 파일이 `%PDF-`로 시작하고 1000바이트보다 큰지까지만 확인하며, 인쇄 결과의 모양은 사람이 미리보기로 본다. 화면에서 만든 기록은 사용자 여정 전체를 확인하는 데, API로 준비한 기록은 특정 실패 상황만 빠르게 재현하는 데 쓴다.

`test('...', async ({ page, browser }, testInfo) => { ... })`는 이름 붙은 사례 하나를 등록한다. 콜백의 첫 인자에서 꺼내는 `page`, `browser`, `request`는 Playwright가 사례마다 준비해 넘겨주는 객체이고, `testInfo`는 현재 사례의 정보를 담는다. `page`는 사례마다 새로 열리는 브라우저 탭이며, `signIn(page)`가 이 탭으로 로그인한다. `testInfo.outputPath('report-desktop.png')`는 `test-results/` 아래 그 사례 전용 폴더의 경로를 만들며, `page.screenshot`으로 직접 찍은 화면은 사례가 성공해도 그 자리에 저장된다. 첫 사례는 단계가 많으므로 `test.setTimeout(120_000)`으로 이 사례의 제한 시간만 120초로 늘린다. `browser.newContext()`는 쿠키와 저장소를 공유하지 않는 별도 브라우저 환경이라 로그인하지 않은 방문자 역할을 한다. 그래서 공유 링크를 **로그인 없이** 열 수 있는지 검사할 수 있다. `await expect(...).toBeVisible()`은 즉시 참이어야 하는 일반 비교가 아니라, 제한 시간(설정의 `expect: { timeout: 10_000 }`, 즉 10초) 안에 화면이 그 상태가 될 때까지 재시도하는 단언이다. 방문자 화면에서 `Create share link` 버튼 수가 0인지 확인하는 부분은 링크가 읽기 권한만 준다는 것을 검사한다.

뒤의 세 사례는 저장 실패·재인증 뒤 로컬 메모와 선택한 사진이 남는지, 먼저 시작한 저장 요청 중 새로 입력한 문장이 지워지지 않는지, 폭 390px의 점검표가 화면보다 넓어지지 않는지를 확인한다. 저장 중 입력 사례는 `page.route(...)`로 첫 저장 요청을 가로채 `gate` Promise가 끝날 때까지 붙잡아 두고, 그동안 새 입력을 만든다. `gate`는 10회차의 `new Promise`처럼 `release()`를 부를 때 끝난다. `release()`로 첫 저장을 끝낸 뒤에도 새 입력이 남아 있어 다시 저장할 수 있어야 한다. 모바일 사례는 `page.setViewportSize({ width: 390, height: 844 })`로 창을 줄이고 `document.documentElement.scrollWidth <= window.innerWidth`가 참인지로 가로 넘침을 검사한다. 이런 실패·경합 경로는 화면을 손으로 눌러서는 재현하기 어렵다.

의존성이 설치된 프로젝트 루트에서 아래 명령으로 테스트 **목록만** 확인한다.

```sh
npx playwright test --list
```

예상 결과는 `records.spec.ts`의 Chromium **4개 사례**가 목록에 나오는 것이다. 목록 수집은 브라우저를 열거나 `webServer`를 시작하지 않으므로 Chromium 설치와 빌드가 아직 필요 없다. 작성자 환경에서는 두 작업의 파일 9개가 모두 있는 작업 트리에서 이 명령으로 4개 사례가 수집되는 것까지 확인했다. 첫 작업의 두 파일만 더하고 `scripts/build.mjs`는 없는 상태에서도, Node.js 24와 Playwright 1.56.1로 같은 4개 사례가 수집되는 것을 따로 확인했다. 첫 작업의 변경 파일은 다음과 같다.

| 첫 작업  | 추가                                                | 수정 | 삭제 |
| -------- | --------------------------------------------------- | ---- | ---- |
| E2E 수집 | `playwright.config.ts`, `tests/e2e/records.spec.ts` | 없음 | 없음 |

목록을 확인한 뒤 첫 커밋을 만든다. `test(e2e): cover the main rental record journey`는 **학생에게 제안하는 메시지**이며, 현재 저장소에 이 메시지의 커밋은 없다.

```sh
git add playwright.config.ts tests/e2e/records.spec.ts
git diff --cached --check
git commit -m "test(e2e): cover the main rental record journey"
```

여기에서는 아직 푸시하지 않는다. 다음 작업의 빌드 스크립트가 있어야 `webServer`를 실제로 시작할 수 있다.

## 두 번째 작업: 빌드에서 CI까지 같은 경로를 잇는다

프로젝트 루트에 `scripts/build.mjs`를 **전체 파일**로 작성한다.

```js
import { build as buildWeb } from 'vite';
import { build as buildServer } from 'esbuild';
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

await fs.rm('dist', { recursive: true, force: true });
await buildWeb({ configFile: 'apps/web/vite.config.ts' });
await buildServer({
  entryPoints: ['apps/api/src/server.ts'],
  outfile: 'dist/server.js',
  bundle: true,
  platform: 'node',
  target: 'node24',
  format: 'esm',
  sourcemap: true,
  packages: 'external',
  plugins: [
    {
      name: 'bundle-contracts',
      setup(build) {
        build.onResolve({ filter: /^@rental-record\/contracts$/ }, () => ({
          path: fileURLToPath(new URL('../packages/contracts/src/index.ts', import.meta.url)),
        }));
      },
    },
  ],
});
```

`await`가 있으므로 앞의 비동기 빌드가 끝나야 다음 빌드가 시작된다. 스크립트는 `dist`를 비우고, Vite로 웹을 빌드한 다음, esbuild로 API 서버를 `dist/server.js`로 묶는다. 번들러는 진입 파일에서 시작해 import로 연결된 파일을 따라가며 하나로 합치는 도구이고, esbuild는 이때 TypeScript를 JavaScript로 바꾸는 일도 한다. 웹 결과는 01회차 `vite.config.ts`의 `build.outDir`에 따라 `dist/web`에 생기며, 09회차 `app.ts`가 이 폴더의 파일과 `index.html`을 내보낸다. 서버 파일은 `target: 'node24'`, `format: 'esm'`의 ES 모듈이고, `sourcemap: true`가 오류 위치를 원본 TypeScript와 맞출 소스 맵을 함께 만든다. `packages: 'external'`이므로 npm 패키지는 묶지 않고 실행할 때 `node_modules`에서 불러온다. 반면 `@rental-record/contracts`는 workspace 패키지이므로, 플러그인이 이 import를 소스 파일 경로로 바꿔 서버 파일 안에 함께 묶는다. `npm run start`는 이렇게 만든 `dist/server.js`를 01회차의 `--import tsx` 없이 `node`로 바로 실행한다. 이 파일이 생겨야 앞 작업의 `webServer`가 부르는 `npm run build`가 실제로 동작한다. `npm run build`는 이 스크립트보다 타입 검사를 먼저 실행한다.

앱 실행 환경의 예시는 `.env.example`에 **전체 파일**로 둔다.

```text
APP_MODE=demo
PORT=3001
APP_URL=http://127.0.0.1:5173
DATA_DIR=.data

# Set APP_MODE=supabase to use these settings.
DATABASE_URL=
DATABASE_SSL=true
SUPABASE_URL=
SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
SUPABASE_STORAGE_BUCKET=condition-photos
```

로컬 데모 모드에는 외부 DB·Supabase 값이 필요하지 않다. 호스팅용 항목은 값을 비워 두어 실제 비밀이 저장소에 들어가지 않게 하고, `SUPABASE_STORAGE_BUCKET`만 03회차 `readConfig`의 기본값과 같은 `condition-photos`를 적는다. 실제 값을 넣는 `.env`는 03회차 `config.ts`의 `dotenv.config({ quiet: true })`가 읽으며, 01회차 `.gitignore`에 따라 Git에 넣지 않는다.

Docker는 앱과 실행 환경(운영체제 일부, Node.js, 설치한 의존성)을 이미지 하나로 묶는 도구이다. 그 이미지를 실행한 것을 컨테이너라고 하며, Docker가 설치된 컴퓨터라면 어디서든 같은 환경으로 앱을 띄울 수 있다. `Dockerfile`은 이미지를 만드는 순서를 적은 파일이다. Docker 빌드에 보내지 않을 경로는 `.dockerignore`에 **전체 파일**로 작성한다.

```text
node_modules
.data
.env
.env.local
dist
test-results
playwright-report
.git
```

`Dockerfile`을 **전체 파일**로 작성한다.

```text
FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/contracts/package.json packages/contracts/package.json
RUN npm ci
COPY . .
RUN npm run build

FROM node:24-bookworm-slim
ENV NODE_ENV=production APP_MODE=supabase PORT=3001
WORKDIR /app
COPY --from=build /app/package*.json ./
COPY --from=build /app/apps/api/package.json apps/api/package.json
COPY --from=build /app/apps/web/package.json apps/web/package.json
COPY --from=build /app/packages/contracts/package.json packages/contracts/package.json
RUN npm ci --omit=dev
COPY --from=build /app/dist dist
COPY --from=build /app/db db
USER node
EXPOSE 3001
CMD ["node", "dist/server.js"]
```

`FROM`이 두 번 나오는 이 `Dockerfile`은 이미지를 두 단계로 만든다. `FROM node:24-bookworm-slim AS build`로 시작하는 첫 단계가 빌드를 맡고, 두 번째 `FROM`부터가 최종 이미지가 될 실행 단계이다. 첫 단계는 Node.js 24에서 의존성을 설치하고 빌드한다. 루트와 세 workspace의 `package.json`만 먼저 복사해 `npm ci`를 실행하므로, 소스만 바뀐 경우 Docker는 설치 단계의 캐시를 다시 쓴다. 실행 단계는 `npm ci --omit=dev`로 프로덕션 의존성만 설치하고, `dist`·`db`만 가져와 `node` 사용자로 `dist/server.js`를 실행한다. 이렇게 첫 단계에서 필요한 파일만 `COPY --from=build`로 가져오므로, 빌드에 쓴 개발 도구는 최종 이미지에 남지 않는다. 실행 단계는 `NODE_ENV=production`, `APP_MODE=supabase`로 고정되어 있다. 03회차 `readConfig`는 프로덕션 데모 모드를 거부하므로, 이 이미지는 Supabase 설정이 있어야 시작된다. 이 파일은 앱 이미지를 만드는 방법을 정의할 뿐이며, 파일이 있다고 해서 이미지를 빌드하거나 배포했다는 뜻은 아니다.

`docker-compose.yml`을 **전체 파일**로 작성한다.

```yaml
services:
  postgres:
    image: postgres:17-alpine
    environment:
      POSTGRES_DB: rental_record
      POSTGRES_USER: rental_record
      POSTGRES_PASSWORD: local-development-only
    ports:
      - '127.0.0.1:5432:5432'
    volumes:
      - rental_record_pg:/var/lib/postgresql/data
    healthcheck:
      test: ['CMD-SHELL', 'pg_isready -U rental_record -d rental_record']
      interval: 5s
      timeout: 5s
      retries: 10
volumes:
  rental_record_pg:
```

Docker Compose는 여러 컨테이너의 설정을 YAML 파일 하나에 적어 함께 실행하는 도구이다. 이 Compose 파일이 정의하는 서비스는 `postgres` 하나뿐이므로, Compose로 앱 서버를 컨테이너에서 실행할 수는 없다. `postgres:17-alpine` 이미지를 쓰며, 포트는 `127.0.0.1:5432`로 로컬 루프백 주소에만 열리고, DB 데이터는 이름 붙은 볼륨 `rental_record_pg`에 저장된다. 볼륨은 컨테이너를 지우고 다시 만들어도 남는 Docker의 데이터 저장 공간이다. 비밀번호 `local-development-only`는 이름 그대로 로컬 개발용이다.

`.github/workflows/check.yml`을 **전체 파일**로 작성한다.

```yaml
name: Checks

on:
  push:
  pull_request:

permissions:
  contents: read

jobs:
  app:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 24
          cache: npm
      - run: npm ci
      - run: npm run typecheck
      - run: npm run lint
      - run: npm test
      - run: npx playwright install --with-deps chromium
      - run: npm run test:e2e
      - uses: actions/upload-artifact@v4
        if: failure()
        with:
          name: browser-test-results
          path: test-results/
          if-no-files-found: ignore

  postgres:
    runs-on: ubuntu-latest
    services:
      postgres:
        image: postgres:17
        env:
          POSTGRES_USER: postgres
          POSTGRES_PASSWORD: postgres
          POSTGRES_DB: rental_record_test
        ports:
          - 5432:5432
        options: >-
          --health-cmd "pg_isready -U postgres -d rental_record_test"
          --health-interval 5s
          --health-timeout 5s
          --health-retries 10
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 24
          cache: npm
      - run: npm ci
      - run: npm run test:api
        env:
          TEST_DATABASE_URL: postgresql://postgres:postgres@127.0.0.1:5432/rental_record_test
```

CI(지속적 통합)는 코드를 올릴 때마다 정해진 검사를 서버에서 자동으로 실행하는 방식이다. GitHub Actions는 저장소의 `.github/workflows` 폴더에 있는 YAML 파일을 읽어 이 검사를 실행하는 GitHub 기능이다. 이 워크플로는 `push`와 `pull_request`마다 실행된다. `app` 작업은 Node.js 24에서 `npm ci` 뒤 타입 검사·린트(ESLint 검사)·Vitest를 실행하고, `npx playwright install --with-deps chromium`으로 브라우저를 설치해 E2E를 돌린다. E2E 설정의 `webServer`가 빌드를 호출하므로 CI의 브라우저 검사는 로컬과 같은 빌드 경로를 지난다. 실패하면 `test-results/`를 `browser-test-results` 아티팩트로 올린다. 아티팩트는 CI 실행이 끝난 뒤에도 내려받을 수 있게 GitHub에 보관하는 결과 파일 묶음이다. 포맷 검사는 이 워크플로에 없으므로 로컬의 `npm run format:check`로 확인한다. `postgres` 작업은 `postgres:17` 서비스를 띄우고 `TEST_DATABASE_URL`을 지정해 `npm run test:api`로 API 테스트만 실행한다. 10회차의 테스트가 PGlite 대신 실제 PostgreSQL에서도 통과하는지는 이 작업이 확인한다. CI 성공 여부는 실제로 원격에 푸시한 뒤 해당 실행 기록에서 확인한다.

마지막으로 `README.md`를 **전체 파일**로 작성한다. **Run locally**, **Check the project**, **Deploy** 세 절에서 새 작업자가 로컬 실행, 검사, 배포 전제를 한 곳에서 찾을 수 있다.

````md
# Rental Record

Record move-in and move-out conditions room by room, with notes and photos. Completed reports keep their original contents. Reports can be printed or shared with a link that can be revoked.

## Run locally

Use Node.js 24. From the project root:

```bash
npm ci
npm run dev
```

Open <http://127.0.0.1:5173>. Sign in as `jordan@example.com` or `taylor@example.com` with `demo-pass-123`. Demo data stays in `.data`; no Supabase account or PostgreSQL server is needed for local use.

## Check the project

```bash
npm run format:check
npm run check
npx playwright install chromium
npm run test:e2e
```

`npm run check` runs type checking, lint, unit and API tests, then builds the app. Playwright uses a separate demo server on port 4173. GitHub Actions also runs the API tests against PostgreSQL. The Compose file starts PostgreSQL only; it does not run the app.

## Deploy

Demo mode is for local use. For a hosted app, set `APP_MODE=supabase`, `NODE_ENV=production` and an HTTPS `APP_URL`. Fill in the database and Supabase settings shown in `.env.example`, keep the storage bucket private, and configure the auth redirect URLs. Never put the service-role key in browser code or commit `.env`.

```bash
npm ci
npm run db:migrate
npm run build
npm run start
```

The server serves the API and built web app from one origin. Back up the database and photo storage together; reports refer to stored photos.
````

두 번째 작업의 변경 파일은 다음과 같다.

| 두 번째 작업 | 추가                                                                                                                                 | 수정 | 삭제 |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------ | ---- | ---- |
| 빌드·전달    | `.dockerignore`, `.env.example`, `Dockerfile`, `docker-compose.yml`, `scripts/build.mjs`, `.github/workflows/check.yml`, `README.md` | 없음 | 없음 |

## 전체 실행과 전달을 확인한다

Node.js 24, 프로젝트 루트, `npm ci`로 설치된 의존성을 전제로 차례로 실행한다. Playwright 설치 명령은 Chromium 브라우저를 받으므로 인터넷 연결이 필요하다.

```sh
node --version
npm run format:check
npm run check
npx playwright install chromium
npm run test:e2e
```

예상 결과는 Node.js `v24` 표시, 포맷 검사·`check` 종료 코드 0, Chromium 설치 완료, E2E **4개 사례 통과**와 전체 명령 종료 코드 0이다. `npm run check`는 타입 검사·린트·Vitest·빌드를 순서대로 실행하며, 빌드 명령 안에서 타입 검사를 한 번 더 한다. E2E 사례가 화면에서 `ok`로 보여도 프로세스가 끝나지 않았다면 전체 성공으로 기록하지 않는다. 작성자 환경에서는 `npm run check`, `npx playwright install chromium`, `npm run test:e2e`를 실행하지 않았으므로, 빌드와 E2E 통과는 학생이 확인할 예상 결과이다. 자동 사례는 화면 배치나 인쇄 결과가 읽기 좋은지까지 판단하지 못한다. 그래서 11~14회차에서 다룬 데스크톱·390px·키보드·인쇄 미리보기 항목을 브라우저에서 한 번 더 직접 확인한다.

전체 명령과 수동 확인이 끝나면 두 번째 커밋을 만들고, 원격 저장소가 연결된 경우 푸시한다. `chore: add build, CI, and project README`도 현재는 **제안 메시지**이다. `git status --short`로 새 파일 외에 로컬 데이터·테스트 결과가 섞이지 않았는지 확인한다.

```sh
git status --short
git add .dockerignore .env.example Dockerfile docker-compose.yml scripts/build.mjs .github/workflows/check.yml README.md
git diff --cached --check
git commit -m "chore: add build, CI, and project README"
git push origin main
```

두 작업이 제안한 메시지로 커밋됐는지 `git log`에서 확인하고, 푸시한 뒤에는 GitHub Actions의 `app`·`postgres` 작업 결과를 확인한다.
