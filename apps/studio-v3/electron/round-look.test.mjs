import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { alternativeOf, CASES, productOf } from './fixtures/further-studio.mjs';
import { OPEN_ROUND, rewrittenOf, STANDING, withThird } from './fixtures/open-round.mjs';
import { completeJsonlLines } from './jsonl-lines.mjs';
import { chatLooksOf } from './round-look.mjs';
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

const studioWith = async (t, one, { render, script = [], files = {}, number = 2, prepare = null }) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-look-'));
  const { project, product } = await productOf(dir, one);
  await prepare?.(product);
  const shownRound = `pages/start/layouts-round-${number}`;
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
      renderCheck: async (_state, _number, id, { shotDir }) => {
        const css = await readFile(join(product, shownRound, `${id}.css`), 'utf8');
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
  const rounds = () => events.findLast(({ type }) => type === 'start')?.layoutRounds ?? [];
  const variants = () => rounds().find((round) => round.number === number)?.variants ?? [];
  await call('product:watch', request);

  return {
    events,
    rendered,
    call,
    request,
    say: (text) => call('chat:send', { ...request, text }),
    looks: async () => (await turns()).filter((turn) => turn.includes(LOOK)),
    turns,
    css: (id) => readFile(join(product, shownRound, `${id}.css`), 'utf8'),
    rounds,
    variants,
    opened: () =>
      until(
        () =>
          variants().length >= 2 &&
          variants().every(({ inWork }) => !inWork) &&
          !events.findLast(({ type }) => type === 'busy').busy,
        'the round opens',
      ),
    inWork: () => variants().some(({ inWork }) => inWork),
    pick: (id) => call('option:adopt', { ...request, step: 'startseite', round: number, id, text: `Weg ${id}.` }),
    failures: () =>
      events
        .filter(({ type, text }) => type === 'error' && /fehlgeschlagen|render/u.test(text))
        .map(({ text }) => text),
    picked: () => events.some(({ type, text }) => type === 'noted' && /^Weg/u.test(text)),
  };
};

const gateOf = (t) => {
  const { promise, resolve } = Promise.withResolvers();
  t.after(resolve);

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
  const gate = gateOf(t);
  const studio = await studioWith(t, lager, {
    render: async () => {
      await gate.wait;

      return [wideOf('h1')];
    },
  });
  await studio.say(WISH);
  await until(() => studio.rendered.length, 'the look runs');
  assert.deepEqual(studio.variants(), [], 'the round is not there while its agent looks at it');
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

const REWRITE = 'Zeichne die Varianten mit mehr Luft.';
const CALM = 'h1 { margin: 0; }';

const OWN_LOOK = {
  colors: Object.fromEntries(
    'primary accent background surface border text textMuted success warning danger'
      .split(' ')
      .map((key, at) => [key, `#${at}${at}4444`]),
  ),
  typography: { heading: { font: 'Jost', weight: 700 }, body: { font: 'Inter' } },
  spacing: { base: 4, steps: [1, 2, 3, 4, 6, 9, 12], radius: { sm: 0, md: 4, lg: 8 } },
  icons: { set: 'material-sharp' },
};

const rewriteOf = (ids, gate) => ({
  when: REWRITE,
  say: 'Neu gezeichnet.',
  steps: [rewrittenOf(ids, { html: (id) => htmlOf(`Neu ${id}`), css: () => FAULTY })],
  gate,
  files: {},
});

const startsSince = (studio, from) => studio.events.slice(from).filter(({ type }) => type === 'start');

const landingsSince = (studio, from) => startsSince(studio, from).filter(({ changing }) => !changing);

const markedIn = (studio, from) => startsSince(studio, from).at(-1)?.changing?.length;

const assertOnlyMarked = (studio, from, ids, what) => {
  const before = studio.events.slice(0, from).findLast(({ type }) => type === 'start');
  const starts = startsSince(studio, from);
  assert.ok(starts.length, `${what}: the variants in work are marked`);
  for (const start of starts)
    assert.deepEqual({ ...start, changing: undefined }, { ...before, changing: undefined }, what);
  assert.deepEqual(
    starts
      .at(-1)
      .changing?.map(({ drawn }) => drawn)
      .sort((a, b) => a.option.localeCompare(b.option)),
    ids.map((option) => ({ kind: null, round: 1, option })),
    `${what}: the mark names the variants in work`,
  );
};

const gateFileOf = async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-look-gate-'));
  t.after(() => rm(dir, { recursive: true, force: true }));

  return join(dir, 'turn');
};

for (const one of CASES) {
  test(`${one.id}: a rewrite of all three variants of the open round shows once, after its look and its repair`, async (t) => {
    const gate = await gateFileOf(t);
    const studio = await studioWith(t, one, {
      number: 1,
      prepare: withThird,
      render: (id, css) => (id === 'zweite' && css === FAULTY ? [wideOf('h1')] : []),
      script: [
        { when: SECOND_LOOK, say: 'Passt.' },
        { when: LOOK, say: 'Repariert.', files: { [`${OPEN_ROUND}/zweite.css`]: CALM } },
        rewriteOf(STANDING, gate),
      ],
    });
    await until(() => studio.variants().length === 3, 'the open round');
    const names = studio.variants().map(({ id, name }) => [id, name]);
    const from = studio.events.length;
    await studio.say(REWRITE);
    await until(async () => (await studio.css('zweite')) === FAULTY, 'the round is rewritten');
    await until(() => markedIn(studio, from) === 3, 'the marks');
    await delay(500);
    assertOnlyMarked(studio, from, STANDING, 'the open round stands still during the turn');
    await writeFile(gate, '');
    await until(async () => (await studio.looks()).length === 2, 'the look and the look after the repair');
    assertOnlyMarked(studio, from, STANDING, 'the open round stands still during the looks');
    await until(() => landingsSince(studio, from).length, 'the rewritten round');
    await studio.opened();
    await delay(1_000);
    const [first, second, ...more] = await studio.looks();
    for (const [, name] of names) assert.ok(first.includes(`Variante „${name}“`), `${name} is looked at`);
    assert.match(second, /Variante „Zweite“/u);
    assert.equal(second.match(/Variante „/gu).length, 1, 'only the repaired variant is sent again');
    assert.deepEqual(more, []);
    assert.equal(await studio.css('zweite'), CALM);
    assert.deepEqual(
      studio.variants().map(({ id, name }) => [id, name]),
      names,
    );
    const seen = landingsSince(studio, from);
    assert.equal(seen.length, 1, 'the rewrite lands once');
    assert.equal(seen[0].layoutRounds.length, 1);
    assert.ok(seen[0].layoutRounds[0].variants.every(({ inWork }) => !inWork));
  });

  test(`${one.id}: a rewrite of one variant of the open round leaves the others pickable`, async (t) => {
    const gate = await gateFileOf(t);
    const render = gateOf(t);
    const studio = await studioWith(t, one, {
      number: 1,
      prepare: withThird,
      render: async () => {
        await render.wait;

        return [];
      },
      script: [rewriteOf(['dritte'], gate)],
    });
    await until(() => studio.variants().length === 3, 'the open round');
    const before = await Promise.all(['seite', 'zweite'].map(studio.css));
    const from = studio.events.length;
    await studio.say(REWRITE);
    await until(async () => (await studio.css('dritte')) === FAULTY, 'the variant is rewritten');
    await writeFile(gate, '');
    await until(() => studio.rendered.length, 'the look runs');
    assert.deepEqual(studio.rendered, ['dritte']);
    await until(() => markedIn(studio, from) === 1, 'the mark');
    assertOnlyMarked(studio, from, ['dritte'], 'the open round stands still while its agent looks');
    await studio.pick('dritte').catch(() => null);
    assert.equal(studio.picked(), false, 'the variant under the look is locked');
    assert.deepEqual(await Promise.all(['seite', 'zweite'].map(studio.css)), before);
    await studio.pick('zweite');
    assert.ok(studio.picked(), 'an untouched variant is picked during the look');
    render.open();
    await delay(1_000);
    assert.deepEqual(await studio.looks(), [], 'a picked round gets no look');
  });
}

for (const [what, change] of [
  ['look', { json: { foundations: OWN_LOOK } }],
  ['drawing', { drawings: '<page data-drawing="Offen" data-press="mehr"></page>' }],
]) {
  test(`${tischlerei.id}: a changed ${what} of one variant of the open round is looked at again`, async (t) => {
    const gate = await gateFileOf(t);
    const base = 'pages/start/layouts-round-1/zweite';
    const studio = await studioWith(t, tischlerei, {
      number: 1,
      prepare: withThird,
      render: () => [],
      script: [
        {
          when: REWRITE,
          gate,
          say: 'Fertig.',
          files: {
            [`${base}.json`]: JSON.stringify({ name: 'Zweite', why: 'Passt.', recommended: false, ...change.json }),
            ...(change.drawings && { [`${base}.drawings.html`]: change.drawings }),
          },
        },
      ],
    });
    await until(() => studio.variants().length === 3, 'the open round');
    await studio.say(REWRITE);
    await writeFile(gate, '');
    await until(() => studio.rendered.length, 'the look runs');
    assert.deepEqual(studio.rendered, ['zweite']);
  });
}

for (const [isFanOut, looked] of [
  [true, []],
  [false, [{ round: 'layout:1', only: new Set(['zweite']) }]],
]) {
  test(`${tischlerei.id}: a rewritten round ${isFanOut ? 'the fan-out owns gets no look of the chat' : 'of the chat is looked at'}`, async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-v3-look-'));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const { product } = await productOf(dir, tischlerei);
    const session = { key: 'chat', productId: 'produkt-a', openTurns: { quiet: false } };
    const looks = chatLooksOf({
      chat: { liveSession: () => session },
      watch: {},
      productFolderOf: () => product,
      renderCheck: () => assert.fail('nothing renders here'),
      shotRoot: { dir: async () => dir, clear: () => undefined },
      isFanOutRound: () => isFanOut,
    });
    looks.turnStarted(session);
    await writeFile(join(product, OPEN_ROUND, 'zweite.css'), CALM);
    looks.turnEnded(session);
    assert.deepEqual(looks.openOf(product, { pageId: 'start' }), looked);
  });
}
