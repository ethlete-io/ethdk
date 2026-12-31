import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { adoptOption } from './adopt.mjs';
import { alternativeOf, CASES, productOf } from './fixtures/further-studio.mjs';
import { OPEN_ROUND, rewrittenOf, STANDING, withThird } from './fixtures/open-round.mjs';
import { readComments } from './comments.mjs';
import { PICKS, writeComponentPick, writeFiles, writeSectionPick } from './fixtures/section-pick.mjs';
import { chatLooksOf } from './round-look.mjs';
import {
  FAULTY,
  LOOK,
  MEANWHILE,
  PAGE,
  ROUND,
  SECTIONS,
  WISH,
  htmlOf,
  pressWindow,
  studioWith,
  undrawnOf,
  until,
} from './fixtures/look-studio.mjs';

const TYPOGRAPHY_ROUND = fileURLToPath(new URL('./fixtures/typography-round-1.json', import.meta.url));
const [lager, tischlerei] = CASES;
const SECOND_LOOK = 'Das ist die Seite nach deiner Änderung';
const WORSE = 'h1 { width: 1400px; }';

const wideOf = (element) => ({
  device: 'phone',
  kind: 'overflow',
  sectionId: 'gruss',
  element,
  text: '',
  numbers: { shown: element, right: 1100, width: 390 },
});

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
const DRAWN_A = 'Variante „Weg a“:';
const REFUSED_STATES = 'diese Zustände aus ihrer `.drawings.html` zeigt Studio nicht';
const REPAIRED = 'Ich habe den Rand behoben.';
const saidIn = ({ events }) => new Set(events.filter(({ type }) => type === 'text').map(({ text }) => text));
const askedFor = { when: WISH, say: PROMISE, files: alternativeOf(ROUND, 'a', { html: htmlOf('Hallo'), css: FAULTY }) };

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

for (const [one, section, component] of [
  [lager, 'kennzahlen', 'kennzahl'],
  [tischlerei, 'fragen', 'frage'],
])
  for (const [kind, own, round] of [
    ['section', `elements/${section}/${section}`, `pages/start/${section}-round-1`],
    ['component', `components/${component}/${component}`, `components/${component}/${component}-round-1`],
  ])
    test(`${one.id}: a ${kind} alternative that throws only in another state of the page goes to the agent before it is offered`, async (t) => {
      const window = pressWindow();
      const reason = 'Cannot read properties of null';
      const renderBitmaps = async (...given) => {
        const { file, condition } = given[0].layoutRounds[0].variants[0].page.component;
        const isPressed = (id) => condition?.press?.includes(id);
        const drawn = await window.renderBitmaps(...given);
        const isOfA = file.includes(`${round}/a.`);
        const isThrown = (isPressed('leer') && isOfA) || isPressed('alt');
        const text = isThrown ? reason : isPressed('ohne') && isOfA ? 'Nicht zu setzen: leer (Seite)' : null;

        return text ? { ...drawn, findings: [{ kind: 'not-drawn', device: 'desktop', text }] } : drawn;
      };
      const studio = await studioWith(t, one, {
        render: () => [],
        prepare: async (product) => {
          await adoptOption(product, { step: 'startseite', round: 1, id: 'seite', pageId: 'start' });
          const buttons = '<button id="leer">Leer</button><button id="alt">Alt</button><button id="ohne">Ohne</button>';
          const path = join(product, 'pages/start/page.html');
          await writeFile(path, `${await readFile(path, 'utf8')}${buttons}`);
          await writeFile(
            join(product, 'pages/start/page.drawings.html'),
            '<page data-drawing="Leer" data-press="leer"></page>\n<page data-drawing="Schon kaputt" data-press="alt"></page>\n<page data-drawing="Weggefallen" data-press="ohne"></page>\n',
          );
        },
        env: { FAKE_AGENT_NAMES_GATE: '/never' },
        window: { ...window, renderBitmaps },
      });
      const read = (ending) => readFile(join(studio.product, `${own}.${ending}`), 'utf8');
      const [markup, css, source] = [await read('html'), await read('css').catch(() => ''), await read('component.ts')];
      const files = {
        ...alternativeOf(round, 'a', { html: `${markup}<p>Neu</p>`, css, source }),
        ...alternativeOf(round, 'b', { html: `${markup}<p>Mehr</p>`, css, source }),
      };
      const script = [
        { when: DRAWN_A, say: 'Passt.' },
        { when: WISH, say: PROMISE, files },
      ];
      await writeFile(join(studio.dir, 'script.json'), JSON.stringify(script));
      await studio.say(WISH);
      const told = async () => (await studio.turns()).find((turn) => turn.includes(DRAWN_A));
      await until(told, 'the look');
      const look = await told();
      assert.ok(look.includes(REFUSED_STATES), 'the states that are not drawn');
      assert.equal(look.split(`„Leer“: ${reason}`).length, 2, 'only the alternative that throws');
      assert.doesNotMatch(look, /Schon kaputt|Weggefallen/u);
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
