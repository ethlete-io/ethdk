import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { chmod, cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { adoptOption } from './adopt.mjs';
import { askAbout } from './fixtures/ask.mjs';
import { alternativeOf, CASES, productOf } from './fixtures/further-studio.mjs';
import { OPEN_ROUND, rewrittenOf, STANDING, withThird } from './fixtures/open-round.mjs';
import { readComments } from './comments.mjs';
import { componentRoundsOf } from './page.mjs';
import { startStateOf } from './product-state.mjs';
import { PICKS, writeComponentPick, writeFiles, writeSectionPick } from './fixtures/section-pick.mjs';
import { completeJsonlLines } from './jsonl-lines.mjs';
import { chatLooksOf } from './round-look.mjs';
import { registerStudioIpc } from './studio-ipc.mjs';

const fakeAgent = fileURLToPath(new URL('../e2e/fake-agent.mjs', import.meta.url));
const TYPOGRAPHY_ROUND = fileURLToPath(new URL('./fixtures/typography-round-1.json', import.meta.url));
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

const FAKE_CODEX = `import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
const { FAKE_AGENT_PROJECT, FAKE_AGENT_SCRIPT, FAKE_AGENT_TURN_LOG } = process.env;
const text = readFileSync(0, 'utf8');
appendFileSync(FAKE_AGENT_TURN_LOG, JSON.stringify(text) + '\\n');
const step = JSON.parse(readFileSync(FAKE_AGENT_SCRIPT, 'utf8')).find(({ when }) => text.includes(when));
for (const [path, content] of Object.entries(step?.files ?? {})) {
  const file = join(FAKE_AGENT_PROJECT, '.ethlete/design/produkt-a', path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
}
const line = (event) => console.log(JSON.stringify(event));
line({ type: 'thread.started', thread_id: 'thread-1' });
const changes = Object.keys(step?.files ?? {}).map((path) => ({ path, kind: 'update' }));
if (changes.length) line({ type: 'item.completed', item: { id: 'i0', type: 'file_change', status: 'completed', changes } });
line({ type: 'item.completed', item: { id: 'i1', type: 'agent_message', text: step?.say ?? 'ok' } });
line({ type: 'turn.completed', usage: {} });
`;

const studioWith = async (
  t,
  one,
  { render, script = [], files = {}, number = 2, prepare = null, cli = 'claude', window = {}, env = {} },
) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-look-'));
  const { project, product } = await productOf(dir, one);
  await prepare?.(product);
  const shownRound = `pages/start/layouts-round-${number}`;
  const bin = join(dir, 'bin');
  await mkdir(bin);
  await writeFile(join(bin, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${fakeAgent}" "$@"\n`);
  await chmod(join(bin, 'claude'), 0o755);
  await writeFile(join(dir, 'studio-v3-agent.json'), JSON.stringify({ cli }));
  await writeFile(join(bin, 'codex'), `#!/bin/sh\nexec "${process.execPath}" "${join(dir, 'codex.mjs')}"\n`);
  await chmod(join(bin, 'codex'), 0o755);
  await writeFile(join(dir, 'codex.mjs'), FAKE_CODEX);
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
    ...env,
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
    ...window,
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
    dir,
    product,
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

const assertNotDropped = async (studio, round) => {
  const settled = () => readFile(join(studio.product, 'start/adopted.json'), 'utf8').catch(() => null);
  const before = await settled();
  await assert.rejects(
    studio.call('option:adopt', { ...studio.request, step: 'startseite', round, drop: true, text: 'Weg damit.' }),
    /Die Runde ist noch in Arbeit/u,
  );
  assert.equal(await settled(), before);
  assert.equal(studio.picked(), false);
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
  assert.ok(!studio.events.some(({ text }) => text === 'Repariert.'), 'no late sentence of the look');
  gate.open();
  await delay(1_000);
  assert.deepEqual(await studio.looks(), []);
  assert.equal(studio.inWork(), false);
  await studio.pick('a');
  assert.ok(studio.picked());
});

for (const one of [lager, tischlerei]) {
  test(`${one.id}: a typeface round with the number of the page round being looked at is picked`, async (t) => {
    const gate = gateOf(t);
    const studio = await studioWith(t, one, {
      render: async () => {
        await gate.wait;

        return [];
      },
      prepare: async (product) => {
        await mkdir(join(product, 'start'), { recursive: true });
        await cp(TYPOGRAPHY_ROUND, join(product, 'start/typography-round-2.json'));
      },
    });
    await studio.say(WISH);
    await until(() => studio.rendered.length, 'the look runs');
    await assert.rejects(studio.pick('a'), /Die Runde ist noch in Arbeit/u);
    await assertNotDropped(studio, 2);
    await studio.call('option:adopt', { ...studio.request, step: 'schrift', round: 2, id: 'a', text: 'Schrift.' });
    const typography = await readFile(join(studio.product, 'foundations/typography/typography.json'), 'utf8');
    assert.deepEqual([JSON.parse(typography).round, JSON.parse(typography).id], [2, 'a']);
    gate.open();
    await studio.opened();
    await studio.pick('a');
    assert.ok(studio.picked());
  });
}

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
    await assertNotDropped(studio, 1);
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

const PAGE = { width: 8, height: 3000 };
const SECTIONS = [0, 1000, 2000].map((y, at) => ({ id: `teil-${at}`, x: 0, y, width: 8, height: 1000 }));
const SPACE = /Abstand der Abschnitte/u;
const pageSpace = {
  device: 'desktop',
  kind: 'section-space',
  sectionId: null,
  element: 'Abstand der Abschnitte',
  selector: '',
  text: 'eins: 0 px oben, 96 px unten',
  numbers: {},
};

/** What the agent hears after a turn that changed `file` of a round, when each changed page carries space between its sections and a box that is too wide. */
const toldAbout = async (product, file) => {
  const session = { key: 'chat', productId: 'produkt-a', openTurns: { quiet: false }, items: [] };
  const told = [];
  const findings = [pageSpace, wideOf('h1')];
  const looks = chatLooksOf({
    chat: { liveSession: () => session, send: async (_key, _product, text) => told.push(text) },
    watch: {
      tracked: (read) => read(),
      refresh: async () => undefined,
      openRoundFindingsOf: () => [],
      variantLooked: () => undefined,
    },
    productFolderOf: () => product,
    renderCheck: async () => ({ findings, shots: [] }),
    renderBitmaps: async (_state, _number, id, { device }) => {
      const isPageNow = id.startsWith('jetzt') || id.startsWith('nochmal');
      const bitmap = Buffer.alloc(PAGE.width * PAGE.height * 4, isPageNow ? 10 : 200);

      return {
        shots: [{ device, ...PAGE, bitmap, sections: SECTIONS }],
        findings: isPageNow ? [] : findings,
      };
    },
    savePng: async () => undefined,
    shotRoot: { dir: async () => join(product, '..', 'shots'), clear: () => undefined },
  });
  looks.turnStarted(session);
  await writeFiles(product, { [file]: `${await readFile(join(product, file), 'utf8')}\n${CALM}` });
  looks.turnEnded(session);
  await looks.run(session.key, session);

  return told.join('\n');
};

for (const one of PICKS) {
  const inFolder = async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-v3-look-space-'));
    t.after(() => rm(dir, { recursive: true, force: true }));

    return dir;
  };
  const rounds = {
    'a section': (product) => writeSectionPick(product, one, { replaces: true }),
    'a new section': (product) => writeSectionPick(product, one),
    'a component': (product) => writeComponentPick(product, one),
  };
  for (const [what, write] of Object.entries(rounds))
    test(`${one.name}: a round of ${what} says nothing about the space between the sections of the page`, async (t) => {
      const product = join(await inFolder(t), 'produkt-a');
      const { dir } = await write(product);
      const told = await toldAbout(product, `${dir}/${what === 'a component' ? 'nested' : 'like'}.css`);
      assert.match(told, /ragt über den Rand/u);
      assert.doesNotMatch(told, SPACE);
    });

  test(`${one.name}: a round of a whole page still names the space between its sections`, async (t) => {
    const { product } = await productOf(
      await inFolder(t),
      CASES.find(({ id }) => id === one.name),
    );
    const told = await toldAbout(product, `${OPEN_ROUND}/zweite.css`);
    assert.match(told, /ragt über den Rand/u);
    assert.match(told, SPACE);
  });
}

/** A window whose pages show a box in their first and their last section once their css is `CALM`. */
const boxWindow = () => ({
  savePng: (path) => writeFile(path, 'PNG'),
  renderBitmaps: async ({ layoutRounds, page }, number, id, { device }) => {
    const shown = layoutRounds.find((round) => round.number === number).variants.find((variant) => variant.id === id);
    const isChanged = JSON.stringify(shown?.page ?? page).includes(CALM);
    const bitmap = Buffer.alloc(PAGE.width * PAGE.height * 4, 10);
    if (isChanged && device === 'desktop') for (const y of [100, 2500]) bitmap.fill(200, y * 32, (y + 50) * 32);

    return { shots: [{ device, ...PAGE, bitmap, sections: SECTIONS }] };
  },
});

for (const cli of ['claude', 'codex']) {
  for (const how of ['words', 'picture', 'comments']) {
    test(`${cli}: a variant changed on ${how} is compared with what the person asked for`, async (t) => {
      const studio = await studioWith(t, tischlerei, {
        cli,
        number: 1,
        prepare: withThird,
        render: () => [],
        window: boxWindow(),
        script: [
          { when: LOOK, say: 'Stimmt.' },
          { when: REWRITE, say: 'Fertig.', files: { [`${OPEN_ROUND}/zweite.css`]: CALM } },
        ],
      });
      await until(() => studio.variants().length === 3, 'the open round');
      const more = {};
      if (how === 'picture') {
        const path = join(studio.dir, 'vorbild.png');
        await writeFile(
          path,
          Buffer.from(
            'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
            'base64',
          ),
        );
        more.picked = [{ path, name: 'vorbild.png', pasted: true }];
      }
      if (how === 'comments') {
        const place = { step: 'startseite', round: 1, option: 'zweite', optionName: 'Zweite', x: 1, y: 2 };
        for (const text of ['Hier enger', 'Dort heller'])
          await studio.call('comment:add', { ...studio.request, comment: { ...place, text } });
        more.commentIds = (await readComments(studio.product)).comments.map(({ id }) => id);
      }
      await studio.call('chat:send', { ...studio.request, text: REWRITE, ...more });
      await until(async () => (await studio.looks()).length, 'the look');
      await studio.opened();
      const [look, ...others] = await studio.looks();
      assert.deepEqual(others, []);
      assert.ok(look.includes(REWRITE), 'the words of the person');
      assert.match(look, /ist der Rest unverändert\?/u);
      assert.doesNotMatch(look, /laut Brief/u);
      assert.equal(look.match(/Desktop \(8×1160|Desktop \(8×1080/gu)?.length, 2, 'both changed places, nothing else');
      assert.match(look, /Mobil, ganze Seite: sieht aus wie vorher/u);
      if (how === 'picture') assert.match(look, /- \S+\.png/u);
      if (how === 'comments') for (const text of ['Hier enger', 'Dort heller']) assert.ok(look.includes(text));
    });
  }

  test(`${cli}: the first drawing of a variant keeps the question for a better page`, async (t) => {
    const studio = await studioWith(t, lager, { cli, render: () => [], window: boxWindow() });
    await studio.say(WISH);
    await until(async () => (await studio.looks()).length, 'the look');
    const [look] = await studio.looks();
    assert.match(look, /laut Brief zuerst braucht/u);
    assert.doesNotMatch(look, /Das hat die Person verlangt/u);
  });
}

const PROMISE = 'Das prüfe ich gleich.';
const REPAIRED = 'Ich habe den Rand behoben.';
const saidIn = ({ events }) => new Set(events.filter(({ type }) => type === 'text').map(({ text }) => text));
const askedFor = { when: WISH, say: PROMISE, files: alternativeOf(ROUND, 'a', { html: htmlOf('Hallo'), css: FAULTY }) };

/** A window whose page shows a box while its condition presses something. */
const pressWindow = () => ({
  savePng: (path) => writeFile(path, 'PNG'),
  renderBitmaps: async ({ layoutRounds, page }, number, id, { device }) => {
    const shown = layoutRounds.find((round) => round.number === number).variants.find((variant) => variant.id === id);
    const isOpen = !!(shown?.page ?? page).component.condition?.press;
    const bitmap = Buffer.alloc(PAGE.width * PAGE.height * 4, isOpen ? 200 : 10);

    return {
      shots: [
        {
          device,
          ...PAGE,
          bitmap,
          sections: SECTIONS,
          ...(isOpen && { opened: { top: 100, bottom: 300, screen: 844 } }),
        },
      ],
    };
  },
});

for (const cli of ['claude', 'codex']) {
  test(`${cli}: the chat ends with what the last look repaired, not with a step between`, async (t) => {
    const studio = await studioWith(t, lager, {
      cli,
      render: () => [],
      script: [
        { when: 'nach deiner Änderung', say: REPAIRED },
        {
          when: LOOK,
          say: 'Ich ändere den Rand.',
          files: { [`${ROUND}/a.css`]: CALM },
          starts: [`${ROUND}/a.css`],
        },
        askedFor,
      ],
    });
    await studio.say(WISH);
    await until(async () => (await studio.looks()).length === 2, 'both looks');
    await until(() => saidIn(studio).has(REPAIRED), 'the outcome');
    assert.deepEqual([...saidIn(studio)], [PROMISE, REPAIRED]);
  });

  for (const one of CASES)
    test(`${cli}, ${one.id}: a look that changes nothing adds no line to the chat`, async (t) => {
      const studio = await studioWith(t, one, {
        cli,
        render: () => [],
        script: [{ when: LOOK, say: 'Passt.' }, askedFor],
      });
      await studio.say(WISH);
      await until(async () => (await studio.looks()).length === 1, 'the look');
      await until(() => !studio.events.findLast(({ type }) => type === 'busy').busy, 'the end of the work');
      assert.deepEqual([...saidIn(studio)], [PROMISE]);
    });

  test(`${cli}: a stop during the look leaves no late sentence`, async (t) => {
    const gate = await gateFileOf(t);
    const studio = await studioWith(t, lager, {
      cli,
      render: () => [],
      script: [
        { when: 'nach deiner Änderung', say: REPAIRED, gate },
        { when: LOOK, say: 'Passt.', files: { [`${ROUND}/a.css`]: CALM } },
        askedFor,
      ],
    });
    await studio.say(WISH);
    await until(async () => (await studio.looks()).length === 2, 'the second look');
    assert.equal((await studio.call('chat:stop', studio.request)).isStopped, true);
    await writeFile(gate, '');
    await until(() => !studio.events.findLast(({ type }) => type === 'busy').busy, 'the stop');
    assert.ok(!saidIn(studio).has('Passt.') && !saidIn(studio).has(REPAIRED));
  });

  test(`${cli}: the look shows each state the drawings of a page variant open`, async (t) => {
    const drawings = '<page data-drawing="Ruhe"></page><page data-drawing="Teil offen" data-press="auf"></page>';
    const html = htmlOf('Hallo').replace('</h1>', '</h1><button id="auf">Auf</button>');
    const files = { ...alternativeOf(ROUND, 'a', { html, css: FAULTY }), [`${ROUND}/a.drawings.html`]: drawings };
    const studio = await studioWith(t, lager, {
      cli,
      render: () => [],
      window: pressWindow(),
      script: [
        { when: LOOK, say: 'Passt.' },
        { ...askedFor, files },
      ],
    });
    await studio.say(WISH);
    await until(async () => (await studio.looks()).length, 'the look');
    const [look] = await studio.looks();
    assert.match(look, /Desktop, „Teil offen“ \(8×844 px\)/u);
    assert.match(look, /Mobil, „Teil offen“ \(8×844 px\)/u);
    assert.doesNotMatch(look, /„Ruhe“/u);
  });
}

for (const [one, section, component] of [
  [lager, 'kennzahlen', 'kennzahl'],
  [tischlerei, 'fragen', 'frage'],
])
  for (const [kind, own, round] of [
    ['section', `elements/${section}/${section}`, `pages/start/${section}-round-1`],
    ['component', `components/${component}/${component}`, `components/${component}/${component}-round-1`],
  ])
    test(`${one.id}: the look at a ${kind} round shows each state its drawings open`, async (t) => {
      const pick = { step: 'startseite', round: 1, id: 'seite', pageId: 'start' };
      const studio = await studioWith(t, one, {
        render: () => [],
        prepare: (product) => adoptOption(product, pick),
        env: { FAKE_AGENT_NAMES_GATE: '/never' },
        window: pressWindow(),
      });
      const read = (ending) => readFile(join(studio.product, `${own}.${ending}`), 'utf8');
      const [html, css, source] = [await read('html'), await read('css').catch(() => ''), await read('component.ts')];
      const drawings = '<page data-drawing="Ruhe"></page><page data-drawing="Teil offen" data-press="auf"></page>';
      const files = {
        ...alternativeOf(round, 'a', { html: `${html}<button id="auf">Auf</button>`, css, source }),
        ...alternativeOf(round, 'b', { html: `${html}<p>Mehr</p>`, css, source }),
        [`${round}/a.drawings.html`]: drawings,
      };
      const script = [
        { when: LOOK, say: 'Passt.' },
        { when: WISH, say: PROMISE, files },
      ];
      await writeFile(join(studio.dir, 'script.json'), JSON.stringify(script));
      await studio.say(WISH);
      await until(async () => (await studio.looks()).length, 'the look');
      const [look] = await studio.looks();
      assert.match(look, /Desktop, „Teil offen“ \(8×844 px\)/u);
      assert.match(look, /Mobil, „Teil offen“ \(8×844 px\)/u);
      assert.doesNotMatch(look, /„Ruhe“/u);
    });

const BESIDE = {
  step: 'startseite',
  whileDrawing: true,
  questions: [{ id: 'ton', text: 'Welcher Ton?', choice: 'single', options: [{ id: 'a', label: 'Ruhig' }] }],
};

for (const one of CASES) {
  test(`${one.id}: an answer beside the drawing leaves the round its one look`, async (t) => {
    const gate = gateOf(t);
    const studio = await studioWith(t, one, {
      render: async () => {
        await gate.wait;

        return [];
      },
      script: [
        { when: LOOK, say: 'Passt.' },
        { when: 'Welcher Ton?', say: 'Danke.' },
      ],
      files: { 'start/questions.json': JSON.stringify(BESIDE) },
    });
    await studio.say(WISH);
    await until(() => studio.rendered.length, 'the look runs');
    const asked = studio.events.find(({ type, set }) => type === 'questions' && set.whileDrawing);
    await studio.call('chat:answer-beside', { ...studio.request, set: asked.set, answers: { ton: ['a'] } });
    await until(() => studio.events.some(({ text }) => text === 'Danke.'), 'the answer is read');
    gate.open();
    await until(async () => (await studio.looks()).length, 'the look');
    await studio.opened();
    await delay(500);
    const looks = await studio.looks();
    assert.equal(looks.length, 1);
    assert.match(looks[0], /Weg a[^]*Weg b/u);
    assert.equal((await studio.turns()).filter((turn) => turn.includes('Welcher Ton?')).length, 1);
    await studio.pick('a');
    assert.ok(studio.picked());
  });

  test(`${one.id}: the pick leaves a state behind that throws only while it is drawn`, async (t) => {
    const window = pressWindow();
    const throwing = async (...input) => {
      if (JSON.stringify(input[0]).includes('"press":["wirft"]')) throw new Error('kaputt');

      return window.renderBitmaps(...input);
    };
    const html = htmlOf('Hallo').replace('</h1>', '</h1><button id="auf">Auf</button><button id="wirft">Zu</button>');
    const drawings =
      '<page data-drawing="Teil offen" data-press="auf"></page>\n<page data-drawing="Bricht" data-press="wirft"></page>';
    const studio = await studioWith(t, one, {
      render: () => [],
      window: { ...window, renderBitmaps: throwing },
      script: [{ when: LOOK, say: 'Passt.' }],
      files: { ...alternativeOf(ROUND, 'a', { html, css: FAULTY }), [`${ROUND}/a.drawings.html`]: drawings },
    });
    await studio.say(WISH);
    await until(async () => (await studio.looks()).length, 'the look');
    assert.match((await studio.looks())[0], /„Bricht“: kaputt/u);
    await studio.opened();
    await studio.pick('a');
    await until(() => studio.picked(), 'the pick');
    const page = await readFile(join(studio.product, 'pages/start/page.drawings.html'), 'utf8');
    assert.match(page, /Teil offen/u);
    assert.doesNotMatch(page, /Bricht/u);
  });
}

for (const one of CASES)
  test(`${one.id}: a questions file that broke before Studio opened goes to the agent, the chat holds nothing of it`, async (t) => {
    const studio = await studioWith(t, one, {
      render: () => [],
      prepare: async (product) => {
        await mkdir(join(product, 'start'), { recursive: true });
        await writeFile(join(product, 'start/questions.json'), '{"questions":"nope"}');
      },
      script: [{ when: WISH, say: PROMISE }],
    });
    await studio.say(WISH);
    await until(
      async () => (await studio.turns()).some((turn) => turn.includes('start/questions.json ist ungültig')),
      'the agent gets the file back',
    );
    await until(() => !studio.events.findLast(({ type }) => type === 'busy').busy, 'the end of the work');
    assert.deepEqual(
      studio.events.filter(({ type }) => type === 'error').map(({ text }) => text),
      [],
    );
  });

for (const one of CASES)
  test(`${one.id}: a questions file the agent gave up on leaves the chat usable and goes back with the next message`, async (t) => {
    const next = 'Und noch etwas ruhiger.';
    const studio = await studioWith(t, one, {
      render: () => [],
      script: [
        { when: next, say: 'Gern.' },
        { when: WISH, say: PROMISE, files: { 'start/questions.json': '{"questions":"nope"}' } },
      ],
    });
    const asks = async () =>
      (await studio.turns()).filter((turn) => turn.includes('start/questions.json ist ungültig')).length;
    const ended = () => until(() => !studio.events.findLast(({ type }) => type === 'busy').busy, 'the end of the work');
    await studio.say(WISH);
    await until(async () => (await asks()) === 3, 'the last repair');
    await ended();
    await studio.say(next);
    await until(() => saidIn(studio).has('Gern.'), 'the answer to the next message');
    await until(async () => (await asks()) > 3, 'the file goes back to the agent');
    await ended();
    assert.deepEqual(
      studio.events.filter(({ type }) => type === 'error').map(({ text }) => text),
      [],
    );
  });

const UNREADABLE = [
  ['json', '{ "name": "Weg b", ', 'b'],
  ['html', '', 'Weg b'],
];

const HEAD_WISH = 'Mach den Kopf neu.';
const DRAWN = { html: '<p>Neu</p>', css: 'p { margin: 0; }' };

const sectionRoundOf = async (t, one, { files, script = [] }) => {
  const { id: section } = one.header;
  const studio = await studioWith(t, one, {
    render: () => [],
    prepare: async (product) => {
      await adoptOption(product, { step: 'startseite', round: 1, id: 'seite' });
      askAbout(product, [section]);
    },
    script: [{ when: HEAD_WISH, say: 'Gezeichnet.', files: files(`pages/start/${section}-round-1`) }, ...script],
  });

  return {
    ...studio,
    shown: () =>
      studio.events
        .findLast(({ type }) => type === 'start')
        ?.sectionRounds.find((round) => round.section === section && round.number === 1)?.alternatives ?? null,
    asks: async (error) => (await studio.turns()).filter((turn) => turn.includes(error)).length,
    isIdle: () => studio.events.findLast(({ type }) => type === 'busy')?.busy === false,
    errorLines: () => studio.events.filter(({ type }) => type === 'error').map(({ text }) => text),
  };
};

for (const one of CASES) {
  for (const [ext, broken, name] of UNREADABLE)
    test(`${one.id}: an alternative whose ${ext} file cannot be read leaves the round once the agent gave up`, async (t) => {
      const studio = await sectionRoundOf(t, one, {
        files: (dir) => ({
          ...alternativeOf(dir, 'a', DRAWN),
          ...alternativeOf(dir, 'b', DRAWN),
          [`${dir}/b.${ext}`]: broken,
        }),
      });
      const asks = () => studio.asks(`b.${ext} ist ungültig`);
      await studio.say(HEAD_WISH);
      await until(async () => (await asks()) === 3 && studio.shown() && studio.isIdle(), 'the round after the repairs');

      assert.deepEqual(
        studio.shown().map(({ id, recommended, inWork }) => [id, recommended, inWork]),
        [['a', false, false]],
      );
      assert.deepEqual(studio.errorLines(), [`„${name}“ ist nicht dabei, weil der Entwurf nicht gelungen ist.`]);

      await studio.say(MEANWHILE);
      await until(async () => (await studio.turns()).some((turn) => turn.includes(MEANWHILE)), 'the next message');
      await until(studio.isIdle, 'the end of the next turn');
      assert.equal(await asks(), 3, 'what the agent gave up does not go back to it');
    });

  test(`${one.id}: an alternative the agent broke stays in its round while the agent repairs it`, async (t) => {
    const breaking = 'Mach den zweiten Weg kräftiger.';
    const error = 'b.html ist ungültig';
    const dir = `pages/start/${one.header.id}-round-1`;
    const folder = await mkdtemp(join(tmpdir(), 'studio-v3-gate-'));
    t.after(() => rm(folder, { recursive: true, force: true }));
    const gate = join(folder, 'open');
    const studio = await sectionRoundOf(t, one, {
      files: () => ({ ...alternativeOf(dir, 'a', DRAWN), ...alternativeOf(dir, 'b', DRAWN) }),
      script: [
        { when: error, say: 'Gut.', gate },
        { when: breaking, say: 'Kräftiger.', files: { [`${dir}/b.html`]: '' } },
      ],
    });
    const ids = () => studio.shown()?.map(({ id }) => id);
    await studio.say(HEAD_WISH);
    await until(() => ids()?.length === 2 && studio.isIdle(), 'the round of two');
    await studio.say(breaking);
    await until(async () => (await studio.asks(error)) === 1, 'the first repair');
    await studio.call('product:watch', studio.request);
    await delay(300);

    assert.deepEqual(ids(), ['a', 'b']);
    assert.deepEqual(studio.errorLines(), []);
    await writeFile(gate, '');
    await until(() => ids()?.length === 1 && studio.isIdle(), 'the round after the repairs');
    assert.deepEqual(ids(), ['a']);
  });

  test(`${one.id}: a round whose place Studio cannot carry out leaves once the agent gave up`, async (t) => {
    const place = { name: 'Weg a', why: 'Weil.', direct: true, after: 'nirgends' };
    const error = 'a.json ist ungültig';
    const studio = await sectionRoundOf(t, one, {
      files: (dir) => ({
        ...alternativeOf(dir, 'b', { ...DRAWN, more: { replace: true } }),
        [`${dir}/a.json`]: JSON.stringify(place),
      }),
    });
    await studio.say(HEAD_WISH);
    await until(async () => (await studio.asks(error)) === 3 && studio.isIdle(), 'the end of the repairs');
    await until(() => studio.errorLines().length === 2, 'the lines of the round');

    assert.equal(studio.shown(), null);
    assert.deepEqual(
      studio.errorLines(),
      ['Weg a', 'Weg b'].map((name) => `„${name}“ ist nicht dabei, weil der Entwurf nicht gelungen ist.`),
    );
  });
}

const FAILS = { 'cannot be read': '', 'cannot be picked': '<et-buton>Los</et-buton>' };
const SECOND_PAGE = {
  'pages/zweite/page.json': JSON.stringify({ free: true, split: true, name: 'Zweite' }),
  'pages/zweite/content.html': '<section data-section="dort" data-name="Dort"><h1>Dort</h1></section>',
  'pages/zweite/content.css': '',
};

const furtherHtmlOf = (title) => `<section data-section="ort" data-name="Ort"><h1>${title}</h1></section>`;

const PLACES = {
  'start page': async () => ({ dir: ROUND, kind: 'page', htmlOf }),
  page: async (product) => {
    await adoptOption(product, { step: 'startseite', round: 1, id: 'seite' });

    return {
      dir: 'pages/neue/layouts-round-1',
      kind: 'page',
      pageId: 'neue',
      htmlOf: furtherHtmlOf,
      page: { name: 'Neue' },
    };
  },
  section: async (product, { header }) => {
    await adoptOption(product, { step: 'startseite', round: 1, id: 'seite' });
    await writeFiles(product, SECOND_PAGE);
    askAbout(product, [header.id]);

    return { dir: `pages/start/${header.id}-round-1`, target: header.id };
  },
  'shared section': async (product, one) => ({
    ...(await PLACES.section(product, one)),
    kind: 'section',
    pageId: 'zweite',
  }),
  component: async (product) => {
    await adoptOption(product, { step: 'startseite', round: 1, id: 'seite' });
    const [{ id }] = (await startStateOf(product)).page.components;
    askAbout(product, [id, `components/${id}`]);

    return { dir: `${componentRoundsOf(id).dir}/${id}-round-1`, target: id };
  },
};

const failedRoundOf = async (t, one, kind, { fail, broken, recommended = 'a', more = {}, newer = [] }) => {
  let place;
  const studio = await studioWith(t, one, {
    render: () => [],
    prepare: async (product) => {
      place = await PLACES[kind](product, one);
      for (const id of ['a', 'b', 'c']) {
        const html = broken.includes(id) ? FAILS[fail] : (place.htmlOf?.(id) ?? `<p>${id}</p>`);
        const own = { recommended: id === recommended, ...(place.page ? { page: place.page } : {}), ...more };
        await writeFiles(product, alternativeOf(place.dir, id, { html, css: 'p { margin: 0; }', more: own }));
        if (newer.includes(id))
          await writeFiles(
            product,
            alternativeOf(
              place.dir.replace(/\d+$/u, (number) => Number(number) + 1),
              id,
              {
                html: FAILS[fail],
                css: '',
                more: own,
              },
            ),
          );
      }
    },
  });
  const start = () => studio.events.findLast(({ type }) => type === 'start');
  await until(start, 'the first state');
  if (place.pageId) {
    await studio.call('page:show', { ...studio.request, pageId: place.pageId });
    await until(() => start().pageId === place.pageId, 'the page of the round');
  }
  const { layoutRounds, sectionRounds, pages } = start();
  const options =
    place.kind === 'page'
      ? layoutRounds.at(-1).variants
      : sectionRounds.find(({ section }) => section === place.target).alternatives;

  const pick = async (id) => {
    const { target: section, pageId = 'start' } = place;
    const shown = options.find((option) => option.id === id);
    const isComponent = kind === 'component';
    await studio.call('option:adopt', {
      ...studio.request,
      ...{ step: 'startseite', round: 1, id, pageId, section, shown, text: `Weg ${id}.` },
      ...(isComponent ? { component: true } : {}),
    });

    return studio.picked();
  };

  return {
    pick,
    ids: options.map(({ id }) => id),
    recommended: options.filter((option) => option.recommended).map(({ id }) => id),
    counts: pages.flatMap(({ openRounds }) =>
      openRounds.filter((round) => round.kind === (place.kind ?? kind)).map(({ count }) => count),
    ),
  };
};

for (const one of CASES)
  for (const kind of Object.keys(PLACES)) {
    const counted = (count) =>
      ({ 'start page': [], section: [count, count], 'shared section': [count, count] })[kind] ?? [count];
    for (const fail of Object.keys(FAILS))
      test(`${one.id}: a ${kind} round whose recommended draft ${fail} recommends one that is left and counts what is left`, async (t) => {
        const shownOf = async (broken) => {
          const { ids, recommended, counts } = await failedRoundOf(t, one, kind, { fail, broken });

          return { ids, recommended, counts };
        };
        assert.deepEqual(await shownOf(['a']), {
          ids: ['b', 'c'],
          recommended: ['b'],
          counts: counted(2),
        });
        assert.deepEqual(await shownOf(['a', 'b']), {
          ids: ['c'],
          recommended: [],
          counts: counted(1),
        });
        assert.deepEqual(
          (await failedRoundOf(t, one, kind, { fail, broken: ['a'], recommended: null })).recommended,
          [],
          'the agent recommended none',
        );
      });

    for (const fail of Object.keys(FAILS))
      test(`${one.id}: an older ${kind} round is open again once every draft of the newer one ${fail}`, async (t) => {
        const { ids, counts } = await failedRoundOf(t, one, kind, { fail, broken: [], newer: ['a', 'b'] });
        assert.deepEqual({ ids, counts }, { ids: ['a', 'b', 'c'], counts: counted(3) });
      });

    if (['section', 'shared section', 'component'].includes(kind))
      test(`${one.id}: a draft of a ${kind} round whose recommendation changed with a failed one can be picked`, async (t) => {
        for (const [broken, recommended] of [
          [['a'], 'a'],
          [['a', 'b'], 'c'],
        ]) {
          const { ids, pick } = await failedRoundOf(t, one, kind, { fail: 'cannot be picked', broken, recommended });
          assert.ok(await pick(ids[0]), `${ids[0]} of ${ids}`);
        }
      });

    test(`${one.id}: of two drafts of a ${kind} round with one name only the failed one leaves`, async (t) => {
      const { ids } = await failedRoundOf(t, one, kind, {
        fail: 'cannot be picked',
        broken: ['a'],
        more: { name: 'Weg' },
      });
      assert.deepEqual(ids, ['b', 'c']);
    });
  }

const FAILED_B = '„Weg b“ ist nicht dabei, weil der Entwurf nicht gelungen ist.';
const RUN_ERROR = 'h1 fehlt';
const AGAIN = 'Versuch es noch einmal.';
const BREAK = 'Mach den zweiten Weg anders.';
const GOOD_CSS = 'p { margin: 1px; }';

const runRoundOf = async (t, one, kind, { text, first = FAULTY }) => {
  const isPage = kind === 'start page';
  const isDrawn = (css) => css.includes('margin: 1px');
  const findingsOf = (id, css) => (/(?:^|-)b$/u.test(id) && !isDrawn(css) ? [{ ...undrawnOf('h1'), text }] : []);
  const window = pressWindow();
  let place;
  const cssOf = (id) => readFile(join(studio.product, `${place.dir}/${id}.css`), 'utf8').catch(() => '');
  const studio = await studioWith(t, one, {
    render: findingsOf,
    window: isPage
      ? {}
      : {
          ...window,
          renderBitmaps: async (state, number, id, options) => {
            const drawn = await window.renderBitmaps(state, number, id, options);

            const findings = findingsOf(id, await cssOf('b'));
            const bitmap = Buffer.alloc(PAGE.width * PAGE.height * 4, 99);

            return findings.length ? { shots: drawn.shots.map((shot) => ({ ...shot, bitmap })), findings } : drawn;
          },
        },
    prepare: async (product) => {
      place = await PLACES[kind](product, one);
    },
    script: [],
  });
  const html = (id) => (isPage ? htmlOf(id) : `<p>${id}</p>`);
  const drawing = (id, css) => alternativeOf(place.dir, id, { html: html(id), css });
  await writeFile(
    join(studio.dir, 'script.json'),
    JSON.stringify([
      { when: AGAIN, say: 'Neu.', files: drawing('b', GOOD_CSS) },
      { when: BREAK, say: 'Anders.', files: drawing('b', FAULTY) },
      { when: LOOK, say: 'Passt.' },
      { when: WISH, say: 'Gezeichnet.', files: { ...drawing('a', FAULTY), ...drawing('b', first) } },
    ]),
  );
  const start = () => studio.events.findLast(({ type }) => type === 'start');
  const shown = () =>
    (isPage
      ? studio.variants()
      : start()?.sectionRounds.find(({ section }) => section === place.target)?.alternatives) ?? [];

  return {
    ...studio,
    shown: () => shown().map(({ id, recommended }) => [id, recommended]),
    isIdle: () => studio.events.findLast(({ type }) => type === 'busy')?.busy === false,
    asks: async () => (await studio.turns()).filter((turn) => turn.includes('Die Seite wird nicht gezeichnet')).length,
    errorLines: () => studio.events.filter(({ type }) => type === 'error').map((event) => event.text),
  };
};

for (const one of CASES)
  for (const kind of ['start page', 'section', 'component']) {
    test(`${one.id}: a draft of a ${kind} round that still shows only its error after the repair leaves it until it is drawn`, async (t) => {
      const studio = await runRoundOf(t, one, kind, { text: RUN_ERROR });
      await studio.say(WISH);
      await until(() => studio.shown().length === 1 && studio.isIdle(), 'one draft is left');

      assert.deepEqual(studio.shown(), [['a', false]]);
      assert.equal(await studio.asks(), 1, 'one repair came first');
      assert.deepEqual(studio.errorLines(), [FAILED_B]);

      await studio.say(AGAIN);
      await until(() => studio.shown().length === 2 && studio.isIdle(), 'the draft that is drawn now is back');
      assert.deepEqual(studio.errorLines(), [FAILED_B]);
    });

    test(`${one.id}: a draft of a ${kind} round that is only not ready stays in it`, async (t) => {
      const studio = await runRoundOf(t, one, kind, { text: null });
      await studio.say(WISH);
      await until(async () => (await studio.asks()) === 1, 'the repair');
      await until(() => studio.shown().length === 2 && studio.isIdle(), 'the round');
      await delay(1_000);

      assert.deepEqual(studio.shown(), [
        ['a', true],
        ['b', false],
      ]);
      assert.deepEqual(studio.errorLines(), []);
    });
  }

for (const one of CASES)
  for (const kind of ['start page', 'section', 'component'])
    test(`${one.id}: undo brings a draft of a ${kind} round back that an edit broke, redo takes it away again`, async (t) => {
      const studio = await runRoundOf(t, one, kind, { text: RUN_ERROR, first: GOOD_CSS });
      const step = async (channel, count) => {
        await studio.call(channel, studio.request);
        await delay(1_000);
        assert.equal(studio.shown().length, count, channel);
      };
      const canUndo = () => studio.events.findLast(({ steps }) => steps)?.steps.undo;
      await studio.say(WISH);
      await until(() => studio.shown().length === 2 && studio.isIdle() && canUndo(), 'both drafts');
      await studio.say(BREAK);
      await until(() => studio.shown().length === 1 && studio.isIdle() && canUndo(), 'the broken draft left');
      await delay(1_000);

      await step('state:undo', 2);
      await step('state:redo', 1);
      await step('state:undo', 2);
      assert.deepEqual(studio.errorLines(), [FAILED_B]);
    });

for (const one of CASES)
  test(`${one.id}: a draft of a shared section that still shows only its error after the repair is not offered on a further page either`, async (t) => {
    const studio = await runRoundOf(t, one, 'section', { text: RUN_ERROR });
    const ids = () => studio.shown().map(([id]) => id);
    await studio.say(WISH);
    await until(() => ids().length === 1 && studio.isIdle(), 'one draft is left');

    await studio.call('page:show', { ...studio.request, pageId: 'zweite' });
    const start = () => studio.events.findLast(({ type }) => type === 'start');
    await until(() => start().pageId === 'zweite', 'the further page');
    assert.deepEqual(ids(), ['a']);
    assert.deepEqual(
      start().pages.map(({ openRounds }) => openRounds.map(({ count }) => count)),
      [[1], [1]],
    );

    await studio.say(AGAIN);
    await until(() => ids().length === 2 && studio.isIdle(), 'the draft that is drawn now is back');
  });

const openedBrokenOf = async (t, one, kind, { isRepaired = false } = {}) => {
  let place;
  const studio = await studioWith(t, one, {
    render: () => [],
    prepare: async (product) => {
      place = await PLACES[kind](product, one);
      const drawn = (id) => place.htmlOf?.(id) ?? `<p>${id}</p>`;
      for (const id of ['a', 'b'])
        await writeFiles(product, alternativeOf(place.dir, id, { html: drawn(id), css: 'p { margin: 0; }' }));
      place.drawn = drawn('b');
      await writeFile(
        join(product, `${place.dir}/b.html`),
        place.drawn.replace('</', `${FAILS['cannot be picked']}</`),
      );
    },
  });
  const broken = `${place.dir}/b.html, Variante`;
  await writeFile(
    join(studio.dir, 'script.json'),
    JSON.stringify([
      { when: broken, say: 'Gut.', files: isRepaired ? { [`${place.dir}/b.html`]: place.drawn } : {} },
      { when: AGAIN, say: 'Gern.' },
    ]),
  );
  const start = () => studio.events.findLast(({ type }) => type === 'start');
  const shown = () =>
    (place.kind === 'page'
      ? start()?.layoutRounds.at(-1)?.variants
      : start()?.sectionRounds.find(({ section }) => section === place.target)?.alternatives) ?? [];
  await until(() => shown().length, 'the round');

  return {
    ...studio,
    ids: () => shown().map(({ id }) => id),
    asks: async () => (await studio.turns()).filter((turn) => turn.includes(broken)).length,
    isIdle: () => studio.events.findLast(({ type }) => type === 'busy')?.busy === false,
    errorLines: () => studio.events.filter(({ type }) => type === 'error').map(({ text }) => text),
  };
};

for (const one of CASES)
  for (const kind of ['start page', 'section', 'component']) {
    test(`${one.id}: a draft of a ${kind} round that was broken when Studio opened goes to the agent with the next message, the chat names it once`, async (t) => {
      const studio = await openedBrokenOf(t, one, kind);
      await studio.call('product:watch', studio.request);
      await delay(500);
      assert.deepEqual(studio.ids(), ['a']);
      assert.deepEqual(studio.errorLines(), []);
      assert.equal(await studio.asks(), 0, 'no turn starts by itself');

      await studio.say(AGAIN);
      await until(async () => (await studio.asks()) === 3 && studio.isIdle(), 'the last repair');
      await until(() => studio.errorLines().length, 'the line in the chat');
      assert.deepEqual(studio.ids(), ['a']);

      await studio.say(MEANWHILE);
      await until(async () => (await studio.turns()).some((turn) => turn.includes(MEANWHILE)), 'the next message');
      await until(studio.isIdle, 'the end of the next turn');
      await studio.call('product:watch', studio.request);
      assert.equal(await studio.asks(), 3);
      assert.deepEqual(studio.errorLines(), [FAILED_B]);
    });

    test(`${one.id}: a draft of a ${kind} round that was broken when Studio opened is back once the agent repaired it`, async (t) => {
      const studio = await openedBrokenOf(t, one, kind, { isRepaired: true });
      assert.deepEqual(studio.ids(), ['a']);
      await studio.say(AGAIN);
      await until(() => studio.ids().length === 2 && studio.isIdle(), 'both drafts');
      assert.equal(await studio.asks(), 1);
      assert.deepEqual(studio.errorLines(), []);
    });
  }
