import * as Sentry from '@sentry/react';

export function scrubSentryEvent<T extends Sentry.Event>(event: T): T {
  if (event.user) {
    delete event.user.email;
    delete event.user.username;
    delete event.user.ip_address;
  }
  if (event.request) {
    delete event.request.cookies;
    if (event.request.headers) {
      const cleaned: Record<string, string> = {};
      for (const [key, val] of Object.entries(event.request.headers)) {
        const lower = key.toLowerCase();
        if (lower !== 'authorization' && lower !== 'cookie') {
          cleaned[key] = val;
        }
      }
      event.request.headers = cleaned;
    }
  }
  return event;
}

export function initSentry(): void {
  const dsn = import.meta.env.VITE_SENTRY_DSN;
  if (!dsn || typeof dsn !== 'string' || dsn.trim().length === 0) {
    return;
  }

  Sentry.init({
    dsn: dsn.trim(),
    environment: import.meta.env.MODE,
    sendDefaultPii: false,
    tracesSampleRate: 0.1,
    beforeSend(event) {
      return scrubSentryEvent(event);
    },
  });
}
