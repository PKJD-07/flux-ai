import { expect, test, vi } from 'vitest';
import { scrub } from './errors';

test('a report holds nothing personal', () => {
  vi.stubGlobal('window', { location: { pathname: '/learn/asha@example.com' } });
  const secret = 'spent 4521.75 at Dr Mehta clinic, asha@example.com, can I afford a car';
  const report = scrub({
    type: undefined,
    message: secret,
    user: { email: 'asha@example.com' },
    request: { url: `https://flux.example/transactions?q=${secret}` },
    breadcrumbs: [{ message: secret }],
    extra: { secret },
    exception: {
      values: [{
        type: 'TypeError',
        value: secret,
        stacktrace: { frames: [{ filename: 'https://flux.example/a.js?q=4521.75', function: 'save', lineno: 3, vars: { secret } }] },
      }],
    },
  });

  const sent = JSON.stringify(report);
  for (const part of ['4521.75', 'Mehta', 'asha@', 'afford']) expect(sent).not.toContain(part);
  expect(report.exception?.values?.[0].type).toBe('TypeError');
  expect(report.exception?.values?.[0].stacktrace?.frames?.[0]).toMatchObject({ function: 'save', lineno: 3 });
});
