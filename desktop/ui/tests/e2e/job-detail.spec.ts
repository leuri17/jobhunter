import { test, expect } from '@playwright/test';

const PLATFORM = 'Platform Engineer';
const PRINCIPAL = 'Principal SRE';

// The fixture sidecar is one shared process across workers, so this spec never
// resets it: a reset from here could land in the middle of another spec's
// assertion. Every test that writes a decision clears it again instead.

test('opens a job from the list and renders the reading order', async ({ page }) => {
  await page.goto('/jobs');
  await expect(page.getByText(PLATFORM)).toBeVisible();

  await page.getByRole('link', { name: PLATFORM }).click();

  await expect(page).toHaveURL(/\/jobs\/job_7$/);
  await expect(page.getByRole('heading', { level: 1, name: PLATFORM })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Filter verdict' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Description' })).toBeVisible();
  // The stored description is one long line; the split view puts the breaks back.
  await expect(page.getByText('Requirements')).toBeVisible();
  await expect(page.getByText('Go and Kubernetes.')).toBeVisible();
});

test('renders bullets from a description that carries them', async ({ page }) => {
  await page.goto('/jobs/job_4');

  await expect(page.getByRole('heading', { level: 1, name: PRINCIPAL })).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: 'On-call rotation' })).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: 'Incident reviews' })).toBeVisible();
});

test('triage keys reach the sidecar for every status', async ({ page }) => {
  const writes: (string | null)[] = [];
  page.on('request', (request) => {
    if (request.method() !== 'PUT' || !request.url().includes('/decision')) return;
    const body = JSON.parse(request.postData() ?? '{}') as { status?: string | null };
    writes.push(body.status ?? null);
  });
  await page.goto('/jobs/job_7');
  await expect(page.getByRole('heading', { level: 1, name: PLATFORM })).toBeVisible();

  const expectations: readonly (readonly [string, string | null])[] = [
    ['s', 'saved'],
    ['a', 'applied'],
    ['h', 'hidden'],
    ['c', null],
  ];
  for (const [key, status] of expectations) {
    const pending = page.waitForRequest((request) => {
      if (request.method() !== 'PUT' || !request.url().includes('/decision')) return false;
      const body = JSON.parse(request.postData() ?? '{}') as { status?: string | null };
      return (body.status ?? null) === status;
    });
    await page.keyboard.press(key);
    await pending;
  }

  expect(writes).toEqual(['saved', 'applied', 'hidden', null]);
});

test('undo after hiding restores the previous status and brings the row back', async ({ page }) => {
  await page.goto('/jobs');
  await expect(page.getByText(PLATFORM)).toBeVisible();
  await page.getByRole('link', { name: PLATFORM }).click();
  await expect(page.getByRole('heading', { level: 1, name: PLATFORM })).toBeVisible();

  // Saved first, so Undo has a previous status to restore.
  await page.keyboard.press('s');
  await expect(page.getByRole('button', { name: 'Saved' })).toHaveAttribute('aria-pressed', 'true');

  await page.keyboard.press('h');
  await expect(page.getByRole('button', { name: 'Hidden' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  // Undo becomes available once the write lands, which is also when the hint
  // line grows its `u undo` entry.
  await expect(page.getByTestId('job-detail-shortcuts')).toContainText('u undo');

  const restored = page.waitForRequest((request) => {
    if (request.method() !== 'PUT' || !request.url().includes('/decision')) return false;
    const body = JSON.parse(request.postData() ?? '{}') as { status?: string | null };
    return body.status === 'saved';
  });
  await page.keyboard.press('u');
  await restored;

  await expect(page.getByRole('button', { name: 'Saved' })).toHaveAttribute('aria-pressed', 'true');

  // Leave the shared fixture as we found it: no decision on this job. Done here
  // rather than on the list, where the shortcut needs the row to hold focus.
  const cleared = page.waitForRequest((request) => {
    if (request.method() !== 'PUT' || !request.url().includes('/decision')) return false;
    const body = JSON.parse(request.postData() ?? '{}') as { status?: string | null };
    return body.status === null;
  });
  await page.keyboard.press('c');
  await cleared;

  // Back on the list, the job is no longer hidden and the row is there.
  await page.keyboard.press('Escape');
  await expect(page.getByRole('link', { name: PLATFORM })).toBeVisible();
});

test('j and k walk the result set and keep the search params', async ({ page }) => {
  await page.goto('/jobs?sort=company');
  await expect(page.getByText(PLATFORM)).toBeVisible();
  await page.getByRole('link', { name: PLATFORM }).click();

  await expect(page).toHaveURL(/\/jobs\/job_7\?sort=company$/);
  // Prev/next is scoped to the list query, so wait until it knows where the
  // job sits before walking away from it.
  await expect(page.getByText('1 of 2')).toBeVisible();
  const first = page.url();

  await page.keyboard.press('j');
  await expect(page).not.toHaveURL(first);
  await expect(page).toHaveURL(/\/jobs\/job_4\?sort=company$/);

  await page.keyboard.press('k');
  await expect(page).toHaveURL(/\/jobs\/job_7\?sort=company$/);
});

test('Escape returns to the list with the row focused and the URL intact', async ({ page }) => {
  await page.goto('/jobs?sort=company');
  await expect(page.getByText(PLATFORM)).toBeVisible();
  await page.getByRole('link', { name: PLATFORM }).click();
  await expect(page.getByRole('heading', { level: 1, name: PLATFORM })).toBeVisible();

  await page.keyboard.press('Escape');

  await expect(page).toHaveURL(/\/jobs\?sort=company$/);
  await expect(page.getByRole('link', { name: PLATFORM })).toBeFocused();
});

test('a job with no score renders no score section and no placeholder', async ({ page }) => {
  await page.goto('/jobs/job_4');

  await expect(page.getByRole('heading', { level: 1, name: PRINCIPAL })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Description' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Score' })).toBeHidden();
  await expect(page.getByText('Not scored')).toBeHidden();
  await expect(page.getByText(/score pending/i)).toBeHidden();
});

test('re-evaluate opens the plan dialog and Cancel sends nothing more', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (request) => {
    if (request.url().endsWith('/api/jobs/reevaluate')) requests.push(request.postData() ?? '');
  });
  await page.goto('/jobs/job_7');
  await expect(page.getByRole('heading', { level: 1, name: PLATFORM })).toBeVisible();

  await page.getByRole('button', { name: 'Re-evaluate' }).click();

  await expect(page.getByRole('alertdialog')).toBeVisible();
  await expect(page.getByText('Re-runs the filters for this job')).toBeVisible();
  await expect(
    page.getByText('Sends 1 scoring request to gpt-5.6-sol (reasoning effort: medium)'),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Cancel' }).click();

  await expect(page.getByRole('alertdialog')).toBeHidden();
  expect(requests).toHaveLength(1);
  expect(JSON.parse(requests[0] ?? '{}')).toEqual({ scope: 'job', jobId: 7, dryRun: true });
});

test('a job that is not in the library says so', async ({ page }) => {
  await page.goto('/jobs/job_999999');

  await expect(page.getByText("This job isn't in your library")).toBeVisible();
  await expect(page.getByRole('link', { name: 'Back to jobs' })).toBeVisible();
});
