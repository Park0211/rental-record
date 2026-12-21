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
