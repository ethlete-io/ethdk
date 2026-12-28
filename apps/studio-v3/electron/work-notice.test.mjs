import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { BRIEF, busyEnds, studioWith, TEST_LIMIT_MS, until, LOGO_PICK } from './fixtures/fan-out-studio.mjs';
import { CASES } from './fixtures/names-turn-studio.mjs';
import { begun } from './fixtures/stop-checks-studio.mjs';
import { workNoticesOf } from './work-notice.mjs';

const desktop = ({ focused = false, supported = true } = {}) => {
  const notices = [];
  const seen = { focused, shows: 0 };
  class Notification {
    static isSupported = () => supported;
    constructor(options) {
      this.options = options;
    }
    on(name, listener) {
      this[name] = listener;
    }
    show() {
      notices.push(this);
    }
    close() {
      this.isClosed = true;
    }
  }
  const notify = workNoticesOf({ Notification, isFocused: () => seen.focused, show: () => seen.shows++ });

  return { notices, seen, notify, lines: () => notices.map(({ options }) => options.body) };
};
const settled = () => delay(300);

const [one] = CASES;
const opened = async (t, cli = 'claude') => {
  const screen = desktop({ focused: true });
  const studio = await begun(t, one, cli, { more: { notify: screen.notify } });
  await settled();
  assert.deepEqual(screen.lines(), [], 'none while Studio has the focus');
  screen.seen.focused = false;
  studio.looks.end.resolve();
  studio.events.length = 0;

  return { ...studio, screen };
};

test('a system without notifications gets none', () => {
  const { notify, notices } = desktop({ supported: false });
  notify({ key: 'a', product: 'A', outcome: 'done', open: () => undefined });
  assert.equal(notices.length, 0);
});

test('an ended turn gives one silent notice, and its click leads to the chat', async (t) => {
  const { screen, send, idle, events } = await opened(t);
  await send('Hallo noch einmal.');
  await idle();
  await until(() => screen.notices.length, 'the notice');
  await settled();
  assert.deepEqual(screen.lines(), ['Die Arbeit ist fertig.']);
  const [{ options, click }] = screen.notices;
  assert.equal(options.silent, true);
  assert.ok(options.title);
  click();
  assert.equal(screen.seen.shows, 1);
  assert.deepEqual(events.at(-1), { key: 'tomflix', type: 'chat-asked' });
});

for (const [text, line] of [
  ['Frag mich.', 'Eine Frage wartet auf deine Antwort.'],
  ['Baue neu.', 'Neue Vorschläge sind da.'],
])
  test(`the notice says what is there: ${line}`, async (t) => {
    const { screen, send, idle } = await opened(t);
    await send(text);
    await idle();
    await until(() => screen.notices.length, 'the notice');
    await settled();
    assert.deepEqual(screen.lines(), [line]);
  });

test('a message that waits for the running one gives no notice of its own', async (t) => {
  const { screen, call, chats, idle } = await opened(t);
  const before = (await chats()).length;
  await Promise.all([
    call('chat:send', { text: 'Baue neu.', step: 'startseite', messageId: 'eins' }),
    call('chat:send', { text: 'Hallo.', step: 'logo', messageId: 'zwei' }),
  ]);
  await until(async () => (await chats()).length === before + 2, 'both messages');
  await idle();
  await until(() => screen.notices.length, 'the notice');
  await settled();
  assert.equal(screen.lines().length, 1);
});

for (const cli of ['claude', 'codex'])
  test(`${cli}: an agent that dies gives one notice, a stop gives none`, async (t) => {
    const { screen, call, reached, idle, chats } = await opened(t, cli);
    await call('chat:send', { text: 'Entwürfe.', step: 'startseite', messageId: 'eins' });
    await reached();
    assert.equal((await call('chat:stop', { messageId: 'eins' })).isStopped, true);
    await idle();
    await settled();
    assert.deepEqual(screen.lines(), []);

    const before = (await chats()).length;
    await call('chat:send', { text: 'Entwürfe, nur halb.', step: 'startseite', messageId: 'zwei' });
    await until(async () => (await chats()).length > before, 'the second message');
    await delay(500);
    process.kill((await chats()).at(-1).pid, 'SIGKILL');
    await until(() => screen.notices.length, 'the notice');
    await settled();
    assert.deepEqual(screen.lines(), ['Die Arbeit ist abgebrochen.']);
  });

test('a round of several pages gives one notice, at its end', { timeout: TEST_LIMIT_MS }, async (t) => {
  const screen = desktop();
  const studio = await studioWith({ notify: screen.notify });
  t.after(studio.close);
  await studio.call('option:adopt', { ...studio.request, ...LOGO_PICK });
  await studio.open('parent-1');
  const [first, ...rest] = BRIEF.variants.map(({ id }) => id);
  await studio.open(`${first}-1`);
  await until(() => studio.published(first), 'the first page');
  await settled();
  assert.deepEqual(screen.lines(), []);
  for (const id of rest) await studio.open(`${id}-1`);
  await until(() => busyEnds(studio.events) === 1, 'the end of the round');
  await until(() => screen.notices.length, 'the notice');
  await settled();
  assert.deepEqual(screen.lines(), ['Neue Vorschläge sind da.']);
});
