import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { SyncApiClient } from '../syncApi';

describe('SyncApiClient (401 refresh & retry)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('refreshes access token once on 401 and retries sync push', async () => {
    const initialToken = 'expired-token';
    const fetchMock = vi
      .fn()
      // 1st call: /push -> 401
      .mockResolvedValueOnce(new Response('Unauthorized', { status: 401 }))
      // 2nd call: /api/v1/auth/refresh -> 200 with new accessToken
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            accessToken: 'fresh-token',
            user: {
              id: 'u1',
              email: 'owner@acme.example.com',
              name: 'Alice Owner',
              role: 'OWNER',
              organizationId: 'org-1',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      )
      // 3rd call: retried /push -> 200
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ results: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      );

    const client = new SyncApiClient({
      baseUrl: '/api/v1/sync',
      getAccessToken: () => {
        const stored = localStorage.getItem('attendance_session');
        if (stored) {
          return JSON.parse(stored).accessToken ?? initialToken;
        }
        return initialToken;
      },
      fetchFn: fetchMock,
    });

    const result = await client.push({ mutations: [] });

    expect(result).toEqual({ results: [] });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock.mock.calls[1][0]).toBe('/api/v1/auth/refresh');
    expect(JSON.parse(localStorage.getItem('attendance_session') ?? '{}').accessToken).toBe('fresh-token');
    expect(fetchMock.mock.calls[2][1]?.headers).toMatchObject({
      Authorization: 'Bearer fresh-token',
    });
  });

  it('throws 401 error when refresh fails', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('Unauthorized', { status: 401 }))
      .mockResolvedValueOnce(new Response('Unauthorized', { status: 401 }));

    const client = new SyncApiClient({
      baseUrl: '/api/v1/sync',
      getAccessToken: () => 'expired-token',
      fetchFn: fetchMock,
    });

    await expect(client.pull(0, 50)).rejects.toThrow('Sync pull failed (401)');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
