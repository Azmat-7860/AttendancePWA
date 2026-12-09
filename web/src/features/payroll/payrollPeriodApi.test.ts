import { describe, expect, it, vi } from 'vitest';
import { PayrollPeriodApiClient } from './payrollPeriodApi';

describe('PayrollPeriodApiClient (T3-06)', () => {
  it('lists, creates, locks, and unlocks payroll periods', async () => {
    const fetchFn = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify([]), { status: 200, headers: { 'Content-Type': 'application/json' } })
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: 'p-1',
            startDate: '2026-11-01',
            endDate: '2026-11-30',
            status: 'OPEN',
            lockedBy: null,
            createdAt: '2026-11-30T10:00:00Z',
            updatedAt: '2026-11-30T10:00:00Z',
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: 'p-1',
            startDate: '2026-11-01',
            endDate: '2026-11-30',
            status: 'LOCKED',
            lockedBy: 'owner-1',
            createdAt: '2026-11-30T10:00:00Z',
            updatedAt: '2026-11-30T10:05:00Z',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: 'p-1',
            startDate: '2026-11-01',
            endDate: '2026-11-30',
            status: 'OPEN',
            lockedBy: null,
            createdAt: '2026-11-30T10:00:00Z',
            updatedAt: '2026-11-30T10:06:00Z',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );

    const client = new PayrollPeriodApiClient({
      getAccessToken: () => 'token-123',
      fetchFn: fetchFn as unknown as typeof fetch,
    });

    expect(await client.listPeriods()).toEqual([]);
    const created = await client.createPeriod('2026-11-01', '2026-11-30');
    expect(created.status).toBe('OPEN');
    const locked = await client.lockPeriod('p-1');
    expect(locked.status).toBe('LOCKED');
    const unlocked = await client.unlockPeriod('p-1');
    expect(unlocked.status).toBe('OPEN');
  });
});
