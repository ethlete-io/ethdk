import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { alternativeOf, CASES, productOf } from './fixtures/further-studio.mjs';
import { completeJsonlLines } from './jsonl-lines.mjs';
import { registerStudioIpc } from './studio-ipc.mjs';

const fakeAgent = fileURLToPath(new URL('../e2e/fake-agent.mjs', import.meta.url));
const [lager, tischlerei] = CASES;
const LOOK = 'So sieht deine Variante gerendert aus';
const SECOND_LOOK = 'Das ist die Seite nach deiner Änderung';
const WISH = 'Zeig mir die Seite ruhiger.';
const MEANWHILE = 'Warte, die Überschrift soll kürzer sein.';
const ROUND = 'pages/start/layouts-round-2';
const FAULTY = 'h1 { width: 1100px; }';
const WORSE = 'h1 { width: 1400px; }';

const htmlOf = (title) => `<section data-section="gruss" data-name="Gruß" data-shared><h1>${title}</h1></section>`;

const until = async (check, what) => {
  for (let tries = 0; tries < 800; tries++) {
    if (await check()) return;
    await delay(25);
  }
  assert.fail(`timed out: ${what}`);
};

const undrawnOf = (element) => ({
  device: 'phone',
  kind: 'not-drawn',
  sectionId: 'gruss',
  element,
  text: `${element} fehlt`,
  numbers: {},
});

const wideOf = (element) => ({
  device: 'phone',
  kind: 'overflow',
  sectionId: 'gruss',
  element,
  text: '',
  numbers: { shown: element, right: 1100, width: 390 },
});

/** A chat on a start page whose second round the agent draws; `render(id, css)` returns the findings of a variant or throws. */
const studioWith = async (t, one, { render, script = [], files = {} }) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-look-'));
  const { project, product } = await productOf(dir, one);
  const bin = join(dir, 'bin');
  await mkdir(bin);
  await writeFile(join(bin, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${fakeAgent}" "$@"\n`);
  await chmod(join(bin, 'claude'), 0o755);
  await writeFile(join(dir, 'studio-v3-agent.json'), JSON.stringify({ cli: 'claude' }));
  const variant = (key, title) => alternativeOf(ROUND, key, { html: htmlOf(title), css: FAULTY });
  await writeFile(
    join(dir, 'script.json'),
    JSON.stringify([
      ...script,
      { when: MEANWHILE, say: 'Ich kürze sie.' },
      {
        when: WISH,
        say: 'Zwei Wege gezeichnet.',
        files: { ...variant('a', 'Guten Morgen'), ...variant('b', 'Guten Abend'), ...files },
      },
    ]),
  );
  const previous = { ...process.env };
  Object.assign(process.env, {
    PATH: [bin, process.env.PATH].join(delimiter),
    STUDIO_V3_PROJECT: project,
    STUDIO_V3_RECORD: '',
    STUDIO_V3_AGENT_LOG: '',
    CLAUDE_CONFIG_DIR: join(dir, 'claude-config'),
    CODEX_HOME: join(dir, 'codex-config'),
    FAKE_AGENT_PROJECT: project,
    FAKE_AGENT_SCRIPT: join(dir, 'script.json'),
    FAKE_AGENT_TURN_LOG: join(dir, 'turns.log'),
  });
  const rendered = [];
  const handlers = new Map();
  const events = [];
  const stop = registerStudioIpc({
    ipcMain: { handle: (name, handler) => handlers.set(name, handler) },
    dialog: {},
    app: { getPath: () => dir },
    window: {
      isDestroyed: () => false,
      webContents: { on: () => undefined, send: (_name, event) => events.push(event) },
    },
    layoutFanOut: {
      renderCheck: async (_state, _round, id, { shotDir }) => {
        const css = await readFile(join(product, ROUND, `${id}.css`), 'utf8');
        rendered.push(id);
        const findings = await render(id, css);
        const path = join(shotDir, `${id}-phone.png`);
        await writeFile(path, 'PNG');

        return { findings, shots: [{ device: 'phone', width: 390, height: 844, path }] };
      },
    },
  });
  t.after(async () => {
    await stop();
    process.env = previous;
    await rm(dir, { recursive: true, force: true });
  });
  const call = (name, request) => handlers.get(name)({}, request);
  const request = { key: 'chat', productId: 'produkt-a' };
  const turns = async () => {
    const text = await readFile(join(dir, 'turns.log'), 'utf8').catch(() => '');

    return completeJsonlLines(text).map((content) => JSON.stringify(content));
  };
  const variants = () =>
    events.findLast(({ type }) => type === 'start')?.layoutRounds?.find(({ number }) => number === 2)?.variants ?? [];
  await call('product:watch', request);

  return {
    events,
    rendered,
    call,
    request,
    say: (text) => call('chat:send', { ...request, text }),
    looks: async () => (await turns()).filter((turn) => turn.includes(LOOK)),
    turns,
    css: (id) => readFile(join(product, ROUND, `${id}.css`), 'utf8'),
    opened: () =>
      until(
        () =>
          variants().length === 2 &&
          variants().every(({ inWork }) => !inWork) &&
          !events.findLast(({ type }) => type === 'busy').busy,
        'the round opens',
      ),
    inWork: () => variants().some(({ inWork }) => inWork),
    pick: (id) => call('option:adopt', { ...request, step: 'startseite', round: 2, id, text: `Weg ${id}.` }),
    failures: () =>
      events
        .filter(({ type, text }) => type === 'error' && /fehlgeschlagen|render/u.test(text))
        .map(({ text }) => text),
    picked: () => events.some(({ type, text }) => type === 'noted' && /^Weg/u.test(text)),
  };
};

const gateOf = () => {
  const { promise, resolve } = Promise.withResolvers();

  return { wait: promise, open: resolve };
};

test(`${lager.id}: a render that throws for one variant leaves the other its look and the round open`, async (t) => {
  const studio = await studioWith(t, lager, {
    render: (id) => {
      if (id === 'a') throw new Error('round render: no fresh frame');

      return [];
    },
  });
  await studio.say(WISH);
  await until(async () => (await studio.looks()).length, 'the look at the variant that renders');
  await studio.opened();
  const [look] = await studio.looks();
  assert.match(look, /Weg b/u);
  assert.doesNotMatch(look, /Weg a/u);
  assert.deepEqual(studio.failures(), []);
  await studio.pick('a');
  assert.ok(studio.picked(), 'the variant without a render is picked');
});

test(`${tischlerei.id}: renders that time out open the round without a look`, async (t) => {
  const studio = await studioWith(t, tischlerei, {
    render: async () => {
      await delay(200);
      throw new Error('round render timed out after 60000 ms');
    },
  });
  await studio.say(WISH);
  await until(() => studio.rendered.length === 2, 'both variants are rendered');
  await studio.opened();
  assert.deepEqual(await studio.looks(), []);
  assert.deepEqual(studio.failures(), []);
  await studio.pick('b');
  assert.ok(studio.picked());
});

test(`${lager.id}: a message during the render ends the look`, async (t) => {
  const gate = gateOf();
  const studio = await studioWith(t, lager, {
    render: async () => {
      await gate.wait;

      return [wideOf('h1')];
    },
  });
  await studio.say(WISH);
  await until(() => studio.rendered.length, 'the look runs');
  assert.ok(studio.inWork());
  await studio.say(MEANWHILE);
  await until(() => studio.events.some(({ text }) => text === 'Ich kürze sie.'), 'the message is answered');
  await studio.opened();
  gate.open();
  await delay(1_000);
  assert.deepEqual(await studio.looks(), []);
  assert.equal(studio.inWork(), false);
  await studio.pick('a');
  assert.ok(studio.picked());
});

test(`${tischlerei.id}: a message during the repair turn is answered and no further look follows`, async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-look-gate-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const gate = join(dir, 'repair');
  const studio = await studioWith(t, tischlerei, {
    render: (_id, css) => (css === FAULTY ? [wideOf('h1')] : []),
    script: [{ when: LOOK, say: 'Repariert.', gate, files: { [`${ROUND}/a.css`]: 'h1 { margin: 0; }' } }],
  });
  await studio.say(WISH);
  await until(async () => (await studio.looks()).length, 'the repair turn runs');
  await studio.say(MEANWHILE);
  await writeFile(gate, '');
  await until(() => studio.events.some(({ text }) => text === 'Ich kürze sie.'), 'the message is answered');
  await studio.opened();
  await delay(1_000);
  assert.equal((await studio.looks()).length, 1);
  assert.equal((await studio.turns()).filter((turn) => turn.includes(MEANWHILE)).length, 1);
  assert.equal(studio.inWork(), false);
  await studio.pick('a');
  assert.ok(studio.picked());
});

test(`${lager.id}: a round written before a message in the same turn still gets its look`, async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-look-gate-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const gate = join(dir, 'turn');
  const drawn = (key, title) => alternativeOf(ROUND, key, { html: htmlOf(title), css: FAULTY });
  const studio = await studioWith(t, lager, {
    render: () => [],
    script: [
      {
        when: WISH,
        say: 'Zwei Wege gezeichnet.',
        steps: [{ files: { ...drawn('a', 'Guten Morgen'), ...drawn('b', 'Guten Abend') } }],
        gate,
        files: {},
      },
    ],
  });
  await studio.say(WISH);
  await until(() => studio.css('b').catch(() => null), 'the round is written');
  await studio.say(MEANWHILE);
  assert.deepEqual(studio.rendered, []);
  await writeFile(gate, '');
  await until(() => studio.events.some(({ text }) => text === 'Ich kürze sie.'), 'the message is answered');
  await until(async () => (await studio.looks()).length, 'the look at the round');
  await studio.opened();
  const [look, ...more] = await studio.looks();
  assert.deepEqual(more, []);
  assert.match(look, /Weg a/u);
  assert.match(look, /Weg b/u);
});

test(`${lager.id}: a repair with more findings brings the earlier version back`, async (t) => {
  const studio = await studioWith(t, lager, {
    render: (id, css) => {
      if (id === 'b') return [];

      return css === WORSE ? [wideOf('h1'), wideOf('p'), wideOf('ul')] : [wideOf('h1')];
    },
    script: [
      { when: SECOND_LOOK, say: 'So lasse ich sie.' },
      { when: LOOK, say: 'Repariert.', files: { [`${ROUND}/a.css`]: WORSE } },
    ],
  });
  await studio.say(WISH);
  await until(async () => (await studio.looks()).length === 2, 'the second look');
  await studio.opened();
  assert.equal(await studio.css('a'), FAULTY);
});

test(`${tischlerei.id}: a repair that leaves the page undrawn brings the earlier version back`, async (t) => {
  const studio = await studioWith(t, tischlerei, {
    render: (id, css) => {
      if (id === 'b') return [];

      return css === WORSE ? [undrawnOf('h1')] : [wideOf('h1')];
    },
    script: [{ when: LOOK, say: 'Repariert.', files: { [`${ROUND}/a.css`]: WORSE } }],
  });
  await studio.say(WISH);
  await until(async () => (await studio.looks()).length, 'the first look');
  await studio.opened();
  assert.equal(await studio.css('a'), FAULTY);
});
