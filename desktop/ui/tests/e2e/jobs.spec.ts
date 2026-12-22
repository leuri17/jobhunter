import { test, expect } from '@playwright/test';

test('renders the Jobs heading', async ({ page }) => {
  await page.goto('/jobs');
  await expect(page.getByRole('heading', { name: 'Jobs' })).toBeVisible();
});

test('the accepted view is the default and the state chips narrow it via GET /api/jobs', async ({
  page,
}) => {
  const jobsRequests: { state: string | null }[] = [];
  page.on('request', (req) => {
    if (req.url().includes('/api/jobs')) {
      const state = new URL(req.url()).searchParams.get('state');
      jobsRequests.push({ state });
    }
  });

  // Register the wait BEFORE goto so the initial GET isn't missed.
  const initialJobsResponse = page.waitForResponse(
    (r) => r.url().includes('/api/jobs') && r.url().includes('state=accepted'),
  );
  await page.goto('/jobs');
  await initialJobsResponse;

  // The default view is `accepted`; the fixture seeds 1 accepted job.
  await expect(page.getByRole('heading', { name: 'Jobs' })).toBeVisible();
  await expect(page.getByText('Principal SRE')).toBeVisible();
  await expect(page.getByText('Staff Backend Engineer')).toBeHidden();
  const acceptedRows = await page.locator('tbody tr').count();
  expect(acceptedRows).toBe(1);

  // Click the `Scored` chip. The fixture seeds 3 scored jobs.
  const scoredResponse = page.waitForResponse(
    (r) => r.url().includes('/api/jobs') && r.url().includes('state=scored'),
  );
  await page.getByRole('button', { name: 'Scored', exact: true }).click();
  await scoredResponse;

  await expect(page.getByText('Staff Backend Engineer')).toBeVisible();
  await expect(page.getByText('Principal SRE')).toBeHidden();
  const scoredRows = await page.locator('tbody tr').count();
  expect(scoredRows).toBeGreaterThan(1);
  expect(jobsRequests.some((r) => r.state === 'scored')).toBe(true);
});

test('the list state lives in the URL', async ({ page }) => {
  await page.goto('/jobs');
  await expect(page.getByRole('heading', { name: 'Jobs' })).toBeVisible();
  await page.getByRole('button', { name: 'Rejected', exact: true }).click();
  await expect(page).toHaveURL(/state=rejected/);
});
