import { test, expect } from '@playwright/test';

test('app shell loads successfully', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('h1')).toContainText('Jay Mahaveer Engineers');
  await expect(page.getByRole('button', { name: /Continue with Google/i })).toBeVisible();
  await expect(page.getByRole('button', { name: /Sign in as Owner/i })).toBeVisible();
});

