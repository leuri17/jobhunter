import { test, expect } from '@playwright/test';

test('renders the Profile page with its six tabs', async ({ page }) => {
  await page.goto('/profile');
  await expect(page.getByRole('heading', { name: 'Profile', exact: true })).toBeVisible();
  for (const tab of [
    'Overview',
    'Experience',
    'Skills',
    'Education',
    'Warnings',
    'Version history',
  ]) {
    await expect(page.getByRole('tab', { name: new RegExp(tab, 'i') })).toBeVisible();
  }
});

test('approving a draft from version history invalidates the profiles query and refreshes related queries', async ({
  page,
}) => {
  const profileGets: string[] = [];
  const jobsGets: string[] = [];
  const runsGets: string[] = [];
  page.on('request', (req) => {
    const url = req.url();
    if (url.includes('/api/profile') && !url.includes('/import') && req.method() === 'GET') {
      profileGets.push(url);
    }
    if (url.includes('/api/jobs') && req.method() === 'GET') {
      jobsGets.push(url);
    }
    if (url.includes('/api/runs') && req.method() === 'GET') {
      runsGets.push(url);
    }
  });

  const listResponse = page.waitForResponse(/\/api\/profile/);
  await page.goto('/profile');
  await listResponse;

  await page.getByRole('tab', { name: /version history/i }).click();

  // The seeded drafts render Approve actions; wait for the first enabled
  // one so TanStack Query's post-response state update has landed.
  const approveButton = page.getByRole('button', { name: /^approve$/i }).first();
  await expect(approveButton).toBeEnabled({ timeout: 5_000 });

  const approveResponse = page.waitForResponse(/\/api\/profile\/[^/]+\/approve\b/);
  await approveButton.click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Approve & publish' }).click();
  await approveResponse;

  // Wait for the invalidation-driven refetch on /api/profile (list).
  const profileGetsBefore = profileGets.length;
  await expect
    .poll(() => profileGets.length, { timeout: 5_000 })
    .toBeGreaterThan(profileGetsBefore);

  // Cross-route invalidation cluster (issue #66): jobs + runs
  // queries are also invalidated. Mount each route and confirm a
  // fresh GET fires.
  const jobsBefore = jobsGets.length;
  const jobsResponse = page.waitForResponse(/\/api\/jobs/);
  await page.getByRole('link', { name: 'Jobs' }).click();
  await jobsResponse;
  expect(jobsGets.length).toBeGreaterThan(jobsBefore);

  const runsBefore = runsGets.length;
  const runsResponse = page.waitForResponse(/\/api\/runs/);
  await page.getByRole('link', { name: 'Runs' }).click();
  await runsResponse;
  expect(runsGets.length).toBeGreaterThan(runsBefore);
});

test('rejecting a draft from version history invalidates the profiles query', async ({ page }) => {
  const profileGets: string[] = [];
  page.on('request', (req) => {
    const url = req.url();
    if (url.includes('/api/profile') && !url.includes('/import') && req.method() === 'GET') {
      profileGets.push(url);
    }
  });

  const listResponse = page.waitForResponse(/\/api\/profile/);
  await page.goto('/profile');
  await listResponse;

  await page.getByRole('tab', { name: /version history/i }).click();

  // Use the last seeded draft so the approve test's state mutation
  // doesn't gate this one — the fixture state is shared across tests
  // in the same playwright run.
  const rejectButton = page.getByRole('button', { name: /^reject$/i }).last();
  await expect(rejectButton).toBeEnabled({ timeout: 5_000 });

  const profileGetsBefore = profileGets.length;
  const rejectResponse = page.waitForResponse(/\/api\/profile\/[^/]+\/reject\b/);
  await rejectButton.click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Reject draft' }).click();
  await rejectResponse;

  await expect
    .poll(() => profileGets.length, { timeout: 5_000 })
    .toBeGreaterThan(profileGetsBefore);
});

test('a long responsibility wraps inside its card and can still be removed (#290)', async ({
  page,
}) => {
  const sentence =
    'Led the migration of the monolithic payments platform to a service-based architecture across four teams, and kept every release on schedule while traffic doubled.';
  const longWord = 'w'.repeat(120);
  const values = [sentence, longWord];

  await page.goto('/profile');
  await page.getByRole('tab', { name: /experience/i }).click();
  await page.getByRole('button', { name: 'Add experience' }).click();

  const input = page.getByPlaceholder('Add a responsibility…');
  for (const value of values) {
    await input.fill(value);
    await input.press('Enter');
  }

  const removeButton = (value: string) => page.getByRole('button', { name: `Remove ${value}` });

  for (const value of values) {
    const layout = await removeButton(value)
      .locator('..')
      .evaluate((chip) => {
        const textNode = [...chip.childNodes].find((n) => n.nodeType === Node.TEXT_NODE)!;
        const range = document.createRange();
        range.selectNodeContents(textNode);
        const edges = (node: Element) => {
          const { left, right } = node.getBoundingClientRect();
          return { left, right };
        };
        const list = chip.parentElement!;
        return {
          chip: edges(chip),
          card: edges(chip.closest('[data-slot="card"]')!),
          button: edges(chip.querySelector('button')!),
          listScrollWidth: list.scrollWidth,
          listClientWidth: list.clientWidth,
          lines: [...range.getClientRects()].map(({ left, right }) => ({ left, right })),
        };
      });

    expect(layout.listScrollWidth).toBeLessThanOrEqual(layout.listClientWidth);
    expect(layout.chip.right).toBeLessThanOrEqual(layout.card.right);
    expect(layout.button.right).toBeLessThanOrEqual(layout.chip.right);
    expect(layout.lines.length).toBeGreaterThan(1);
    expect(new Set(layout.lines.map((line) => Math.round(line.left))).size).toBe(1);
  }

  await removeButton(sentence).click();
  await expect(removeButton(sentence)).toHaveCount(0);

  await input.focus();
  await page.keyboard.press('Shift+Tab');
  await expect(removeButton(longWord)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(removeButton(longWord)).toHaveCount(0);
});
