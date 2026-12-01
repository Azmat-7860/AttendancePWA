import { test, expect } from '@playwright/test';

test.describe('T2-10 End-to-end offline attendance test', () => {
  test('marks attendance with network off, reconnects, verifies server mutation state matches and badge turns green', async ({
    page,
    context,
  }) => {
    let isOffline = false;
    const pushedMutations: Array<{
      mutationId: string;
      entity: string;
      entityId: string;
      op: string;
      payload: {
        workerId: string;
        siteId: string;
        workDate: string;
        status: string;
        otHours?: number;
        note?: string | null;
      };
    }> = [];

    const now = new Date().toISOString();

    const mockSessionPayload = {
      user: {
        id: 'user-supervisor-1',
        email: 'supervisor@test.example.com',
        name: 'Bob Supervisor',
        role: 'SUPERVISOR',
        organizationId: 'org-e2e-1',
      },
      accessToken: 'mock-jwt-supervisor',
    };

    // 1. Mock authentication endpoints (dev-login & refresh)
    await page.route('**/api/v1/auth/**', async (route) => {
      const url = route.request().url();
      if (url.includes('dev-login') || url.includes('refresh')) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(mockSessionPayload),
        });
      } else {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ status: 'ok' }),
        });
      }
    });

    // 2. Mock pull sync conforming to SyncPullResponseDto (TRD 11.4)
    await page.route('**/api/v1/sync/pull**', async (route) => {
      const url = new URL(route.request().url());
      const cursor = url.searchParams.get('cursor');

      // Incremental pull after initial load returns no new changes
      if (cursor && Number(cursor) >= 3) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            changes: [],
            nextCursor: 3,
            hasMore: false,
          }),
        });
        return;
      }

      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          changes: [
            {
              entity: 'site',
              id: 'site-metro-1',
              organizationId: 'org-e2e-1',
              serverVersion: 1,
              createdAt: now,
              updatedAt: now,
              deletedAt: null,
              data: {
                name: 'Metro Line 3',
                code: 'ML3',
                clientName: 'Metro Rail Corp',
                address: 'Station Road',
                active: true,
              },
            },
            {
              entity: 'worker',
              id: 'worker-ramesh-1',
              organizationId: 'org-e2e-1',
              serverVersion: 1,
              createdAt: now,
              updatedAt: now,
              deletedAt: null,
              data: {
                name: 'Ramesh Rout',
                phone: '+919876543210',
                skill: 'Carpenter',
                rate: '650.00',
                payType: 'DAILY',
                siteId: 'site-metro-1',
                active: true,
              },
            },
            {
              entity: 'worker',
              id: 'worker-suresh-2',
              organizationId: 'org-e2e-1',
              serverVersion: 1,
              createdAt: now,
              updatedAt: now,
              deletedAt: null,
              data: {
                name: 'Suresh Naik',
                phone: '+919876543211',
                skill: 'Mason',
                rate: '600.00',
                payType: 'DAILY',
                siteId: 'site-metro-1',
                active: true,
              },
            },
          ],
          nextCursor: 3,
          hasMore: false,
        }),
      });
    });

    // 3. Mock sync push endpoint conforming to SyncPushResponseDto (TRD 11.3)
    await page.route('**/api/v1/sync/push', async (route) => {
      if (isOffline) {
        await route.abort('failed');
        return;
      }
      try {
        const postData = route.request().postData();
        const req = postData ? JSON.parse(postData) : { mutations: [] };
        const mutations = req.mutations || [];
        pushedMutations.push(...mutations);

        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            results: mutations.map(
              (m: {
                mutationId: string;
                entity: string;
                entityId: string;
                payload: Record<string, unknown>;
              }) => ({
                mutationId: m.mutationId,
                entity: m.entity,
                entityId: m.entityId,
                status: 'applied',
                serverRecord: {
                  entity: m.entity,
                  id: m.entityId,
                  organizationId: 'org-e2e-1',
                  serverVersion: 1,
                  createdAt: now,
                  updatedAt: new Date().toISOString(),
                  deletedAt: null,
                  data: m.payload,
                },
              })
            ),
          }),
        });
      } catch {
        await route.abort('failed');
      }
    });

    // Step A: Load the application
    await page.goto('/');

    // Step B: Sign in as Supervisor
    const supervisorLoginBtn = page.getByRole('button', { name: /Sign in as Supervisor/i });
    await expect(supervisorLoginBtn).toBeVisible();
    await supervisorLoginBtn.click();

    // Step C: Verify Attendance screen loads with site and workers
    const siteSelect = page.locator('select');
    await expect(siteSelect).toHaveValue('site-metro-1', { timeout: 10000 });
    await expect(page.getByText('Ramesh Rout')).toBeVisible();
    await expect(page.getByText('Suresh Naik')).toBeVisible();

    // Initial state is clean & synced
    const topStatusBar = page.getByRole('status');
    await expect(topStatusBar).toContainText('All data synced');
    await expect(topStatusBar).toHaveClass(/bg-emerald-50/);

    // Step D: Cut the network (GO OFFLINE)
    isOffline = true;
    await context.setOffline(true);

    // Locate Ramesh Rout's worker card specifically
    const rameshCard = page.locator('div.bg-white.rounded-2xl').filter({ hasText: 'Ramesh Rout' });
    await expect(rameshCard).toBeVisible();

    // Step E: Mark attendance offline for Ramesh Rout (tap "P" for Present)
    const presentBtn = rameshCard.getByRole('button', { name: 'P', exact: true });
    await presentBtn.click();
    await expect(presentBtn).toHaveAttribute('aria-pressed', 'true');

    // Step F: Verify Offline UI state (amber pending badge & top bar)
    await expect(rameshCard.getByText('Not synced')).toBeVisible({ timeout: 5000 });
    await expect(rameshCard).toHaveClass(/border-amber-400/);

    await expect(topStatusBar).toContainText(/1 changes? not synced/i, { timeout: 5000 });
    await expect(topStatusBar).toHaveClass(/bg-amber-50/);

    // Confirm backend has NOT received any push request while offline
    expect(pushedMutations.length).toBe(0);

    // Step G: Reconnect network (GO ONLINE)
    isOffline = false;
    await context.setOffline(false);

    // Trigger online event to ensure SyncEngine immediately wakes up
    await page.evaluate(() => {
      window.dispatchEvent(new Event('online'));
    });

    // Step H: Verify Server State receives and matches the offline attendance record
    await expect
      .poll(() => pushedMutations.length, {
        message: 'Wait for SyncEngine to push mutations to backend',
        timeout: 10000,
        intervals: [300, 600, 1000],
      })
      .toBeGreaterThanOrEqual(1);

    const rameshMutation = pushedMutations.find(
      (m) => m.entity === 'attendance' && m.payload?.workerId === 'worker-ramesh-1'
    );
    expect(rameshMutation).toBeDefined();
    expect(rameshMutation?.payload.status).toBe('PRESENT');
    expect(rameshMutation?.payload.siteId).toBe('site-metro-1');
    expect(rameshMutation?.payload.workDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    // Step I: Verify UI badges turn Green ("Synced" and "All data synced")
    const syncedBadge = rameshCard.getByText('Synced', { exact: true });
    await expect(syncedBadge).toBeVisible({ timeout: 8000 });
    await expect(rameshCard.locator('span[aria-label="Synced"]')).toHaveClass(/bg-emerald-50/);

    await expect(topStatusBar).toContainText('All data synced', { timeout: 8000 });
    await expect(topStatusBar).toHaveClass(/bg-emerald-50/);
  });
});
