import { test, expect } from '@playwright/test';

test('renders the accepted jobs by default on a clean /jobs', async ({ page }) => {
  await page.goto('/jobs');

  await expect(page.getByRole('heading', { name: 'Jobs' })).toBeVisible();
  await expect(page.getByText('Platform Engineer')).toBeVisible();
  await expect(page.getByText('Principal SRE')).toBeVisible();
  // The scored jobs are not in the accepted view.
  await expect(page.getByText('Staff Backend Engineer')).toBeHidden();
  await expect(page).toHaveURL(/\/jobs$/);
});

test('the tab pair switches between the triage and the problem states', async ({ page }) => {
  await page.goto('/jobs');

  await page.getByRole('tab', { name: 'Problems' }).click();
  await expect(page).toHaveURL(/state=partial/);
  await expect(page.getByText('Partial Engineer')).toBeVisible();

  await page.getByRole('tab', { name: 'Jobs' }).click();
  await expect(page).toHaveURL(/\/jobs$/);
  await expect(page.getByText('Principal SRE')).toBeVisible();
});

test('a state chip writes the view to the URL', async ({ page }) => {
  await page.goto('/jobs');

  await page.getByRole('button', { name: 'Rejected' }).click();

  await expect(page).toHaveURL(/state=rejected/);
  await expect(page.getByText('Junior QA Engineer')).toBeVisible();
  await expect(page.getByText('Excluded company: Soylent')).toBeVisible();
});

test('the search box keeps a trailing space while the URL is trimmed', async ({ page }) => {
  await page.goto('/jobs');
  const search = page.getByRole('searchbox', { name: 'Search jobs' });

  await search.fill('engineer ');

  await expect(search).toHaveValue('engineer ');
  await expect(page).toHaveURL(/\/jobs\?q=engineer$/);
});

test('a keyboard decision reaches the sidecar and shows on the row', async ({ page }) => {
  const decision = page.waitForResponse(
    (response) =>
      response.request().method() === 'PUT' && response.url().endsWith('/api/jobs/job_7/decision'),
  );
  await page.goto('/jobs');
  await expect(page.getByText('Platform Engineer')).toBeVisible();

  await page.keyboard.press('j');
  await page.keyboard.press('s');
  await decision;

  await expect(page.getByText('Saved').first()).toBeVisible();
  await expect(page).toHaveURL(/\/jobs$/);
});

test('hidden jobs stay out of the default views and show under triage=hidden', async ({ page }) => {
  await page.goto('/jobs');
  await expect(page.getByText('Hidden Staff Engineer')).toBeHidden();

  await page.goto('/jobs?triage=hidden');
  await expect(page.getByText('Hidden Staff Engineer')).toBeVisible();
});

test('the bulk bar writes one status for the selection and clears it', async ({ page }) => {
  const bulk = page.waitForResponse(
    (response) =>
      response.request().method() === 'PUT' && response.url().endsWith('/api/jobs/decisions'),
  );
  await page.goto('/jobs');
  await expect(page.getByText('Principal SRE')).toBeVisible();

  await page.getByRole('checkbox', { name: 'Select Principal SRE' }).click();
  await page.getByRole('button', { name: 'Saved' }).click();
  await bulk;

  await expect(page.getByText('1 job selected')).toBeHidden();
});
