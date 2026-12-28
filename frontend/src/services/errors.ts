// Error reports to Sentry, holding nothing a person typed or owns. A report is rebuilt
// from a short list of safe parts, the same way as backend/app/errors.py.
import type { ErrorEvent } from '@sentry/browser';

// An address without its search words
const bare = (url?: string) => url?.split(/[?#]/)[0];

export function scrub(event: ErrorEvent): ErrorEvent {
  return {
    type: undefined,
    event_id: event.event_id,
    timestamp: event.timestamp,
    platform: event.platform,
    level: event.level,
    release: event.release,
    environment: event.environment,
    // Only the first part of the page address, such as "/goals"
    tags: { page: `/${window.location.pathname.split('/')[1]}` },
    exception: {
      values: event.exception?.values?.map((error) => ({
        type: error.type,
        value: '(message removed)', // messages can quote what was entered
        stacktrace: {
          frames: error.stacktrace?.frames?.map((frame) => ({
            filename: bare(frame.filename),
            function: frame.function,
            lineno: frame.lineno,
            colno: frame.colno,
            in_app: frame.in_app,
          })),
        },
      })),
    },
  };
}

// Loaded only when a Sentry address is set, so the app is no bigger without one
export async function startErrorTracking() {
  const dsn = import.meta.env.VITE_SENTRY_DSN;
  if (!dsn) return;
  const Sentry = await import('@sentry/browser');
  Sentry.init({
    dsn,
    // Only crashes: no recording of clicks, requests, console lines or visits
    defaultIntegrations: false,
    integrations: [Sentry.globalHandlersIntegration(), Sentry.dedupeIntegration()],
    maxBreadcrumbs: 0,
    sendClientReports: false,
    beforeSend: (event) => (event.exception?.values ? scrub(event) : null),
  });
}
