const STORAGE_KEY = 'attendance_session';

export class ApiHttpError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiHttpError';
    this.status = status;
  }
}

export async function refreshStoredSession(
  authBaseUrl: string,
  fetchFn: typeof fetch
): Promise<boolean> {
  try {
    const res = await fetchFn(`${authBaseUrl}/refresh`, {
      method: 'POST',
      credentials: 'include',
    });
    if (!res.ok) {
      return false;
    }
    const data = (await res.json()) as { user?: unknown; accessToken?: string };
    if (!data?.accessToken || !data?.user) {
      return false;
    }
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ user: data.user, accessToken: data.accessToken })
      );
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('attendance-session-updated', {
          detail: { user: data.user, accessToken: data.accessToken },
        })
      );
    }
    return true;
  } catch {
    return false;
  }
}

export async function toApiHttpError(res: Response): Promise<ApiHttpError> {
  const raw = await res.text().catch(() => '');
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as {
        detail?: string;
        title?: string;
        message?: string;
      };
      const clean = parsed.detail || parsed.message || parsed.title;
      if (clean && typeof clean === 'string') {
        return new ApiHttpError(res.status, clean);
      }
    } catch {
      // Plain text error body
    }
    return new ApiHttpError(res.status, raw);
  }
  return new ApiHttpError(res.status, `HTTP ${res.status}`);
}
