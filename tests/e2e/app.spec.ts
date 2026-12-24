import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const errors: string[] = [];
test.beforeEach(({ page }) => { errors.length = 0; page.on('pageerror', (e) => errors.push(e.message)); });
test.afterEach(() => { expect(errors).toEqual([]); });

const call = (page: Page, method: string, path: string, body?: unknown) => page.evaluate(async ([m, p, b]) =>
  (await fetch(`/api${p}`, { method: m as string, headers: { 'x-fitness-app': '1', ...(b ? { 'content-type': 'application/json' } : {}) }, body: b ? JSON.stringify(b) : undefined })).json(), [method, path, body] as const);
const synced = (page: Page) => expect.poll(() => page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('fit.live') ?? '{}').pending ?? {}).length)).toBe(0);

test('create, edit and delete my own exercise', async ({ page }) => {
  await page.goto('/exercises/new');
  await page.getByLabel('Name', { exact: true }).fill('Towel Row');
  await page.getByLabel('Category').selectOption('Back');
  await page.getByRole('group', { name: 'Primary' }).getByRole('button', { name: 'Lats' }).click();
  await page.getByLabel(/^Steps/).fill('Loop the towel\nPull to your ribs');
  await page.locator('input[type=file]').setInputFiles('web/public/icon-192.png');
  await expect(page.locator('.pic img')).toBeVisible();
  await page.getByRole('button', { name: 'Save exercise' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Towel Row' })).toBeVisible();
  await page.getByRole('link', { name: 'Edit' }).click();
  await page.getByLabel(/^Form tips/).fill('Keep your chest up');
  await page.getByRole('button', { name: 'Save exercise' }).click();
  await expect(page.getByText('Keep your chest up')).toBeVisible();
  await page.goto('/exercises');
  await page.getByLabel('Search exercises').fill('towel');
  await expect(page.locator('.ex-grid a')).toHaveCount(1);
  await page.locator('.ex-grid a').click();
  await page.getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('button', { name: 'Delete exercise' }).click();
  await page.getByLabel('Search exercises').fill('towel');
  await expect(page.getByText('No exercises match')).toBeVisible();
});

test('build a routine, schedule it weekly, and move one day', async ({ page }) => {
  await page.goto('/routines/new');
  await page.getByLabel('Name', { exact: true }).fill('Garage Day');
  for (const name of ['Goblet Squat', 'Push-Up']) {
    await page.getByRole('button', { name: 'Add exercise' }).click();
    await page.getByLabel('Search exercises').fill(name);
    await page.locator('dialog .list').getByRole('button', { name: new RegExp(`^${name}`) }).first().click();
  }
  await page.getByRole('button', { name: 'Move Push-Up up' }).click();
  await page.getByRole('button', { name: /^Goblet Squat/ }).click();
  await page.getByLabel('Start weight (lb)').fill('30');
  await page.getByRole('button', { name: 'Save routine' }).click();
  await expect(page.locator('.list .row b').first()).toHaveText('Push-Up');
  await expect(page.getByText('30 lb')).toBeVisible();
  await page.getByRole('button', { name: 'Schedule' }).click();
  await page.getByText('Repeat every week').click();
  await page.getByRole('button', { name: 'Save' }).click();
  await page.goto('/calendar');
  const item = page.locator('.plan', { hasText: 'Garage Day' });
  await expect(item).toBeVisible();
  await item.getByRole('button', { name: 'Move', exact: true }).click();
  await page.locator('dialog').getByRole('button', { name: 'Tomorrow' }).click();
  await page.locator('dialog').getByRole('button', { name: 'Move', exact: true }).click();
  await expect(page.getByText('Garage Day was moved to')).toBeVisible();
});

test('do a full workout, with a refresh, a pause and a lost connection on the way', async ({ page, context }) => {
  await page.goto('/routines');
  await page.getByRole('link', { name: /Foundation · Workout A/ }).click();
  await page.getByRole('button', { name: 'Start workout' }).click();
  await page.getByRole('button', { name: 'Skip' }).click();
  await page.getByRole('textbox', { name: 'Weight' }).fill('25');
  await page.getByRole('button', { name: 'Complete set 1' }).click();
  await expect(page.getByRole('timer', { name: 'Rest timer' })).toBeVisible();
  await page.reload();
  await expect(page.locator('.sets .done')).toHaveText(/25 lb × 12/);
  await expect(page.getByRole('textbox', { name: 'Weight' })).toHaveValue('25');
  await expect(page.getByRole('timer', { name: 'Rest timer' })).toBeVisible();

  await context.setOffline(true);
  await page.getByRole('button', { name: 'Complete set 2' }).click();
  await expect(page.getByText('All sets done')).toBeVisible();
  await context.setOffline(false);
  await synced(page);

  await page.getByRole('button', { name: 'Pause workout' }).click();
  await expect(page.getByText('Paused. Tap to resume.')).toBeVisible();
  await page.getByRole('button', { name: 'Resume workout' }).click();
  await page.getByRole('button', { name: 'Next exercise', exact: true }).first().click();
  for (let i = 0; i < 20 && !(await page.getByText('That was the last one').isVisible()); i++) {
    const done = page.locator('.complete');
    if (await done.isVisible()) await done.click(); else await page.locator('.set-done .btn').click();
  }
  await page.getByRole('button', { name: 'Finish' }).click();
  await expect(page.locator('dialog').getByText('10/10')).toBeVisible();
  await page.getByRole('button', { name: /^7,/ }).click();
  await page.getByRole('button', { name: 'Finish and save' }).click();
  await expect(page.getByRole('heading', { name: 'Nice work' })).toBeVisible();
  await expect(page.getByText('25 lb × 12').first()).toBeVisible();
  await synced(page);
  const h = await call(page, 'GET', '/history?kind=workout');
  expect(h[0]).toMatchObject({ name: 'Foundation · Workout A', sets: 10, effort: 7 });

  // The next session shows what was done last time.
  const routines = await call(page, 'GET', '/routines');
  const b = await call(page, 'GET', `/routines/${routines.find((r: any) => r.slug === 'p1-a').id}/build`);
  expect(b.exercises[0].hint.lastSets).toHaveLength(2);
});

test('walk timer keeps time while the page is asleep, reloaded or offline', async ({ page, context }) => {
  await page.clock.install();
  await page.goto('/activity');
  await page.getByRole('button', { name: 'Start walk' }).click();
  await synced(page);
  await page.clock.fastForward('20:00');
  await expect(page.locator('.timer-num')).toHaveText(/^20:0\d$/);
  await page.reload();
  await expect(page.locator('.timer-num')).toHaveText(/^20:[01]\d$/);
  await page.getByRole('button', { name: 'Pause' }).click();
  await page.clock.fastForward('10:00');
  await expect(page.locator('.timer-num')).toHaveText(/^20:[01]\d$/);
  await page.getByRole('button', { name: 'Resume' }).click();
  await page.clock.fastForward('05:00');
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Finish' }).click();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText("Can't reach your NAS")).toBeVisible();
  await context.setOffline(false);
  await page.clock.fastForward('00:10');
  await synced(page);
  const h = await call(page, 'GET', '/history?kind=activity');
  expect(h[0].kind).toBe('walk');
  expect(Math.round(h[0].minutes)).toBe(25);
});

test('log a past ride and a past workout by hand', async ({ page }) => {
  await page.goto('/log?type=cycle');
  await page.getByLabel('Active minutes').fill('42');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page).toHaveURL(/history/);
  await expect.poll(async () => (await call(page, 'GET', '/history?kind=activity')).some((x: any) => x.kind === 'cycle' && x.minutes === 42)).toBe(true);
  await page.goto('/log');
  await page.getByLabel('Which workout?').selectOption({ label: 'Foundation · Workout B' });
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Set 1 weight').first().fill('30');
  await page.getByRole('button', { name: 'Save workout' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Foundation · Workout B' })).toBeVisible();
  await expect(page.getByText('30 lb × 12').first()).toBeVisible();
});

test('back up, change data, and restore from the settings page', async ({ page }) => {
  await page.goto('/settings');
  const before = (await call(page, 'GET', '/history')).length;
  expect(before).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Back up now' }).click();
  await expect(page.getByText('Backup created')).toBeVisible();
  for (const x of await call(page, 'GET', '/history')) await call(page, 'DELETE', `/${x.kind === 'workout' ? 'sessions' : 'activities'}/${x.id}`);
  expect(await call(page, 'GET', '/history')).toHaveLength(0);
  const row = page.locator('.row', { hasText: 'Manual' }).first();
  const [file] = await Promise.all([page.waitForEvent('download'), row.getByRole('link', { name: 'Download backup' }).click()]);
  await page.locator('input[type=file]').setInputFiles({ name: 'b.tar.gz', mimeType: 'application/gzip', buffer: await import('node:fs').then(async (fs) => fs.readFileSync(await file.path())) });
  await page.getByRole('button', { name: 'Replace my data' }).click();
  await expect(page.getByText('Backup restored')).toBeVisible();
  await expect.poll(async () => (await call(page, 'GET', '/history').catch(() => [])).length).toBe(before);
});

test('opens without the server once installed', async ({ page, context }) => {
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect(page.getByText('This week')).toBeVisible();
  await page.waitForLoadState('networkidle');
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByText('This week')).toBeVisible();
  await context.setOffline(false);
});

for (const theme of ['light', 'dark'] as const) {
  test(`pages pass accessibility checks and fit the screen (${theme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
    await page.goto('/');
    await call(page, 'POST', '/sample');
    const routines = await call(page, 'GET', '/routines'), ex = await call(page, 'GET', '/exercises');
    const paths = ['/', '/calendar', '/routines', `/routines/${routines[0].id}`, `/routines/${routines[0].id}/edit`, '/exercises', `/exercises/${ex[0].id}`, '/exercises/new', '/activity', '/progress', '/program', '/history', '/settings', '/log', '/more'];
    for (const path of paths) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await page.waitForLoadState('networkidle');
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect.soft(violations.map((v) => `${path} ${v.id}: ${v.nodes[0]!.target} ${v.nodes[0]!.failureSummary}`)).toEqual([]);
      expect.soft(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${path} is wider than the screen`).toBeLessThanOrEqual(0);
    }
    await call(page, 'DELETE', '/sample');
  });
}
