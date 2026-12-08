import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { PENDING_CACHE, PENDING_KEY, parsePendingTarget } from '../../mobile-app/utils/pendingTarget.ts';
import { mergeMessages } from '../../mobile-app/utils/chatMessages.ts';

const NOW = Date.UTC(2026, 11, 4, 12, 0);
const stored = (url: unknown, ageMs = 1000) => JSON.stringify({ url, at: NOW - ageMs });

test('a fresh survey target from a notification click is opened', () => {
  assert.equal(parsePendingTarget(stored('/survey/abc?scheduleId=def'), NOW), '/survey/abc?scheduleId=def');
});

test('an old click does not hijack a later app launch', () => {
  assert.equal(parsePendingTarget(stored('/survey/abc', 11 * 60_000), NOW), null);
});

test('anything but an in-app survey path is ignored', () => {
  for (const url of ['/', '/chat', 'https://evil.example/survey/a', '//evil.example/survey/a', 42]) {
    assert.equal(parsePendingTarget(stored(url), NOW), null);
  }
  assert.equal(parsePendingTarget('not json', NOW), null);
  assert.equal(parsePendingTarget('null', NOW), null);
});

const msg = (id: string, minute: number) => ({ id, created_at: new Date(NOW + minute * 60_000).toISOString() });

test('a refetch adds messages missed in the background, in time order', () => {
  const merged = mergeMessages([msg('a', 0), msg('c', 2)], [msg('a', 0), msg('b', 1), msg('c', 2)]);
  assert.deepEqual(merged.map((m) => m.id), ['a', 'b', 'c']);
});

test('a message that arrived live is kept when an older refetch lacks it', () => {
  const merged = mergeMessages([msg('a', 0), msg('b', 1)], [msg('a', 0)]);
  assert.deepEqual(merged.map((m) => m.id), ['a', 'b']);
});

test('an unchanged refetch keeps the same list, so the chat does not jump', () => {
  const current = [msg('a', 0)];
  assert.equal(mergeMessages(current, [msg('a', 0)]), current);
});

const SURVEY = '20000000-0000-0000-0000-000000000001';
const SCHEDULE = '30000000-0000-0000-0000-000000000001';

test('a tapped notification leaves a target the app can read, then focuses the app', async () => {
  const stored = new Map<string, Response>();
  const posted: unknown[] = [];
  const handlers: Record<string, (event: any) => void> = {};
  const client = {
    url: 'https://app.test/',
    postMessage: (message: unknown) => posted.push(message),
    focus: async () => {},
  };
  const self = {
    registration: { scope: 'https://app.test/' },
    clients: { matchAll: async () => [client], openWindow: async () => {} },
    addEventListener: (type: string, handler: (event: any) => void) => (handlers[type] = handler),
  };
  const caches = {
    open: async (name: string) => ({
      put: async (key: string, value: Response) => stored.set(name + key, value),
    }),
  };
  runInNewContext(readFileSync(new URL('../../mobile-app/public/sw.js', import.meta.url), 'utf8'), {
    self, caches, Response,
  });

  let done: Promise<unknown> = Promise.resolve();
  handlers.notificationclick({
    notification: { close() {}, data: { surveyId: SURVEY, scheduleId: SCHEDULE } },
    waitUntil: (p: Promise<unknown>) => (done = p),
  });
  await done;

  const raw = await stored.get(PENDING_CACHE + PENDING_KEY)!.text();
  assert.equal(parsePendingTarget(raw, Date.now()), `/survey/${SURVEY}?scheduleId=${SCHEDULE}`);
  assert.equal(posted.length, 1);
});
