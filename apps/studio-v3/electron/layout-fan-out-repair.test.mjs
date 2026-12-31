import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { completeJsonlLines } from './jsonl-lines.mjs';
import {
  BRIEF,
  LOGO_PICK,
  TEST_LIMIT_MS,
  announcements,
  busyEnds,
  lastStart,
  studioWith,
  until,
  workersOf,
} from './fixtures/fan-out-studio.mjs';
import { draftOf, lookedRoundOf } from './fixtures/looked-round.mjs';
import { startStateOf } from './product-state.mjs';
import { renderedFindingLinesOf } from './round-render.mjs';

const FINDING = {
  device: 'phone',
  kind: 'broken-image',
  sectionId: 'regal',
  element: 'img',
  selector: 'img',
  text: null,
  numbers: {},
};

const NOT_DRAWN = { ...FINDING, kind: 'not-drawn', sectionId: null, element: 'Seite', text: 'boom' };
const SET = { name: 'Werte', fields: { titel: 'Titel' }, rows: [{ titel: 'Eins' }] };
const notDrawnWhenBroken = (html) => (html.includes('kaputt') ? [NOT_DRAWN] : []);

test(
  'a repair that breaks a class is rendered and seen again, and its fix is rendered too',
  { timeout: TEST_LIMIT_MS },
  async () => {
    const drafts = ['shrink-0 pr-3 text-inherit', 'shrink-0text-inherit', 'shrink-0 text-inherit'].map((classes) =>
      draftOf(`<a class="${classes}">Film</a>`),
    );
    const { turns, rendered, final } = await lookedRoundOf(drafts);

    assert.equal(turns.length, 3, 'drawn, looked at, looked at again; no third look');
    assert.match(turns[1], /pille-desktop\.png/u);
    assert.match(turns[2], /nach deiner Änderung/u);
    assert.match(turns[2], /pille-desktop\.png/u);
    assert.deepEqual(rendered, drafts, 'every version was rendered, the last one included');
    assert.equal(final, drafts[2]);
  },
);

for (const [what, broken, findingsOf] of [
  ['has more findings', '<p>kaputt</p>', (html) => (html.includes('kaputt') ? [FINDING] : [])],
  [
    'fails to render',
    '<p>kaputt</p>',
    (html) => {
      if (html.includes('kaputt')) throw new Error('round render timed out after 30000 ms');

      return [];
    },
  ],
  ['Studio cannot draw', '@for (one of fehlt(); track $index) {<p>Film</p>}', () => []],
  ['is not drawn', '<p>kaputt</p>', (html) => (html.includes('kaputt') ? [NOT_DRAWN] : [])],
]) {
  test(`a repair that ${what} does not replace the version before it`, { timeout: TEST_LIMIT_MS }, async () => {
    const first = draftOf('<p>Film</p>');
    const { turns, final } = await lookedRoundOf([first, draftOf(broken)], { findingsOf });

    assert.equal(final, first);
    assert.ok(turns.length <= 3, 'no open loop');
  });
}

test(
  'the one repair names the errors of the template and of the class together, and the variant stays',
  { timeout: TEST_LIMIT_MS },
  async () => {
    const classOf = (body) => `export class Page {\n  filme = () => ['Film'];\n  film = () => 'Film';\n${body}}\n`;
    const clash = draftOf('@for (film of filme(); track $index) {<p>{{ film }}</p>}<b>{{ film() }}</b>');
    const drawn = draftOf('@for (one of filme(); track $index) {<p>{{ one }}</p>}<b>{{ film() }}</b>');
    const { turns, final } = await lookedRoundOf([clash, drawn], {
      classes: [classOf('  breit = () => window.innerWidth;\n  oben = () => document.title;\n'), classOf('')],
    });

    assert.match(turns[1], /film is also a name of the template/u);
    assert.match(turns[1], /"window" ist im Design-Code nicht erlaubt/u);
    assert.match(turns[1], /"document" ist im Design-Code nicht erlaubt/u);
    assert.match(turns[1], /Korrigiere .*`pages\/start\/layouts-round-1\/pille\.component\.ts`/u);
    assert.equal(final, drawn);
  },
);

test('the version before a worse repair comes back with its class', { timeout: TEST_LIMIT_MS }, async () => {
  const first = draftOf('<p>{{ before() }}</p>');
  const { final, finalClass } = await lookedRoundOf([first, draftOf('<p>kaputt {{ after() }}</p>')], {
    classes: ['before', 'after'].map((name) => `export class Page {\n  ${name} = () => 'Film';\n}\n`),
    findingsOf: (html) => (html.includes('kaputt') ? [FINDING] : []),
  });

  assert.equal(final, first);
  assert.match(finalClass, /before = /u);
  assert.doesNotMatch(finalClass, /after = /u);
});

test(
  'a first version that is not drawn goes back with its error and no picture, and its repair gets the look',
  { timeout: TEST_LIMIT_MS },
  async () => {
    const fixed = draftOf('<p>Film</p>');
    const { turns, final } = await lookedRoundOf([draftOf('<p>kaputt</p>'), fixed], {
      findingsOf: notDrawnWhenBroken,
    });

    assert.match(turns[1], /nicht gezeichnet, sie zeigt nur diesen Fehler: boom/u);
    assert.doesNotMatch(turns[1], /\.png/u);
    assert.match(turns[2], /je als ganze Seite/u);
    assert.equal(final, fixed);
  },
);

const briefOf = (names) => ({
  variants: BRIEF.variants.map((variant, at) => ({
    ...variant,
    name: names[at],
    direction: `${names[at]} für die Arbeit am Tag; zählt: gut lesbar.`,
    why: `${names[at]} hilft sofort.`,
  })),
});
const IDS = BRIEF.variants.map(({ id }) => id);

for (const [product, brief, drafts] of [
  ['films', BRIEF, null],
  [
    'a warehouse',
    briefOf(['Schichtplan', 'Hallenkarte', 'Zahlenwand']),
    Object.fromEntries(
      IDS.map((id, at) => [
        id,
        [
          `<section data-section="zahlen"><h1>Tor ${at + 1}</h1><table><tr><td>Pakete</td><td>1.204</td></tr></table></section>`,
        ],
      ]),
    ),
  ],
]) {
  const names = brief.variants.map(({ name }) => name);
  const brokenStudio = async (t, broken) => {
    const studio = await studioWith({
      brief,
      renderCheck: async (_state, _round, id) => ({ frames: [], findings: broken.has(id) ? [NOT_DRAWN] : [] }),
    });
    t.after(() => studio.close());
    if (drafts) await writeFile(join(studio.dir, 'drafts.json'), JSON.stringify(drafts));
    const sets = Object.fromEntries(IDS.map((id) => [id, [{ sets: { [`${id}-werte`]: SET } }]]));
    await writeFile(join(studio.dir, 'data.json'), JSON.stringify(sets));
    await studio.call('product:watch', studio.request);
    await studio.call('option:adopt', { ...studio.request, ...LOGO_PICK });
    await Promise.all(
      ['parent-1', 'parent-2', ...IDS.flatMap((id) => [1, 2, 3].map((at) => `${id}-${at}`))].map((gate) =>
        studio.open(gate),
      ),
    );

    return studio;
  };
  const endsOf = (studio) =>
    studio.events
      .filter(({ type }) => type === 'text' || type === 'error')
      .map(({ text }) => text)
      .filter((text) => /^(?:Eine Seite|Zwei Seiten|Drei Seiten|Die Entwürfe|Studio hat)/u.test(text));
  const offeredBy = (studio) =>
    lastStart(studio.events).layoutRounds.flatMap(({ variants }) => variants.map(({ name }) => name));

  test(`only the page that is drawn is offered (${product})`, { timeout: TEST_LIMIT_MS }, async (t) => {
    const studio = await brokenStudio(t, new Set(IDS.slice(0, 2)));
    await until(() => endsOf(studio).length, 'the end of the round');

    assert.deepEqual(endsOf(studio), [
      `Eine Seite ist fertig: „${names[2]}“. „${names[0]}“ und „${names[1]}“ sind nicht dabei, weil die Entwürfe nicht gelungen sind.`,
    ]);
    assert.deepEqual(offeredBy(studio), [names[2]]);
  });

  test(
    `the chat and the window recommend the same page once the planned one is not drawn (${product})`,
    { timeout: TEST_LIMIT_MS },
    async (t) => {
      const planned = brief.variants.find(({ recommended }) => recommended);
      const studio = await brokenStudio(t, new Set([planned.id]));
      await until(() => endsOf(studio).length, 'the end of the round');

      const shown = lastStart(studio.events).layoutRounds[0].variants;
      const marked = shown.filter(({ recommended }) => recommended).map(({ name }) => name);
      assert.equal(shown.length, 2);
      assert.equal(marked.length, 1);
      assert.ok(endsOf(studio)[0].includes(` Empfohlen: „${marked[0]}“. „${planned.name}“ ist nicht dabei`));
    },
  );

  test(
    `a round without a page that is drawn ends, and the next message draws the start page again (${product})`,
    { timeout: TEST_LIMIT_MS },
    async (t) => {
      const broken = new Set(IDS);
      const studio = await brokenStudio(t, broken);
      const drawersOf = async () => workersOf(await studio.launches()).length;
      await until(() => endsOf(studio).length && busyEnds(studio.events), 'the end of the round');

      assert.deepEqual(endsOf(studio), ['Die Entwürfe der Startseite sind nicht gelungen.']);
      assert.equal(await drawersOf(), 3, 'no page is drawn again unasked');
      for (const id of IDS) {
        const kept = await readFile(join(studio.roundDir, `${id}.html`), 'utf8');
        assert.ok(kept.includes(drafts ? drafts[id][0] : '<'), 'the drawn draft stays');
        assert.ok(!studio.published(id));
      }
      const restarted = await startStateOf(join(studio.roundDir, '../../..'));
      assert.deepEqual(restarted.layoutRounds, [], 'a new Studio offers none of them');
      assert.deepEqual(restarted.errors, []);
      assert.deepEqual(offeredBy(studio), []);

      broken.clear();
      await studio.call('chat:send', {
        ...studio.request,
        text: 'Versuch es noch einmal.',
        step: null,
        context: null,
        contextSection: null,
        commentIds: [],
      });
      await until(() => endsOf(studio).length === 2, 'the end of the second round');

      assert.match(endsOf(studio)[1], /^Drei Seiten zur Auswahl: /u);
      assert.equal(await drawersOf(), 6);
      const again = (await studio.turns()).filter(({ role, n }) => role === 'worker' && n === 1).slice(3);
      for (const { text } of again) {
        assert.match(text, /Read them first and repair them/u);
        assert.match(text, /nur diesen Fehler: boom/u);
      }
      assert.deepEqual(offeredBy(studio).sort(), [...names].sort());
    },
  );
}

test(
  'a variant whose only version is not drawn is dropped, and the run record holds both refusals',
  { timeout: TEST_LIMIT_MS },
  async () => {
    await mkdir(join(homedir(), '.cache'), { recursive: true });
    const recordRoot = await mkdtemp(join(homedir(), '.cache', 'studio-fan-out-record-'));
    const studio = await studioWith({
      recordRoot,
      renderCheck: async (_state, _round, variantId) => ({
        frames: [],
        findings: variantId === 'pille' ? [NOT_DRAWN] : [],
      }),
    });
    try {
      await writeFile(
        join(studio.dir, 'classes.json'),
        JSON.stringify({ pille: ['export class Pille {\n  protected readonly offen = true;\n}\n'] }),
      );
      await studio.call('product:watch', studio.request);
      await studio.call('option:adopt', { ...studio.request, ...LOGO_PICK });
      const gates = ['kopfleiste', 'pille', 'seitenleiste'].flatMap((id) => [`${id}-1`, `${id}-2`, `${id}-3`]);
      await Promise.all(['parent-1', ...gates].map((gate) => studio.open(gate)));
      await until(() => announcements(studio.events).length === 1, 'the announcement');

      const pille = (await studio.turns()).filter(({ variant }) => variant === 'pille');
      assert.equal(pille.length, 2, 'drawn and repaired once');
      assert.deepEqual(
        (await readdir(studio.roundDir, { recursive: true })).filter((name) => name.includes('pille')).sort(),
        ['pille.component.ts', 'pille.css', 'pille.html', 'pille.undrawn.json'],
        'its files stay',
      );
      const { name } = BRIEF.variants.find(({ id }) => id === 'pille');
      assert.ok(
        announcements(studio.events)[0].text.endsWith(
          ` „${name}“ ist nicht dabei, weil der Entwurf nicht gelungen ist.`,
        ),
        'the chat says that it is missing',
      );
      assert.deepEqual(
        lastStart(studio.events).layoutRounds[0].variants.map(({ id }) => id),
        ['kopfleiste', 'seitenleiste'],
      );
      assert.equal(studio.published('pille'), false);
      const [run] = await readdir(recordRoot);
      const recorded = async (name) =>
        completeJsonlLines(await readFile(join(recordRoot, run, name), 'utf8')).filter(({ key, event }) =>
          (key ?? event.key)?.endsWith('/pille'),
        );
      assert.match((await recorded('sent.jsonl'))[1].message, /nur diesen Fehler: boom/u, 'the refusal it repairs');
      const refused = (await recorded('verdicts.jsonl')).filter(({ event }) => event.type === 'round-refused');
      assert.equal(refused.length, 1);
      assert.match(refused[0].event.lines[0], /nur diesen Fehler: boom/u, 'the refusal that drops it');
      await until(async () => existsSync(join(recordRoot, run, 'meta.json')), 'the end of the record');
    } finally {
      await studio.close();
      await rm(recordRoot, { recursive: true, force: true });
    }
  },
);

test('a variant whose time ends during a look keeps its rendered version', { timeout: TEST_LIMIT_MS }, async (t) => {
  const first = draftOf('<p>Film</p>');
  const workerTimeoutMs = 9 * 60_000;
  const timeEnds = [];
  const { setTimeout: startTimer } = globalThis;
  t.mock.method(globalThis, 'setTimeout', (callback, ms, ...args) => {
    if (ms === workerTimeoutMs) timeEnds.push(callback);

    return startTimer(callback, ms, ...args);
  });
  const { turns, final } = await lookedRoundOf([first], {
    answers: 1,
    workerTimeoutMs,
    whileDrawing: async (studio) => {
      const looks = async () => (await studio.turns()).filter(({ variant, n }) => variant === 'pille' && n === 2);
      await until(async () => (await looks()).length === 1, 'the look of pille');
      timeEnds[BRIEF.variants.findIndex(({ id }) => id === 'pille')]();
    },
  });

  assert.equal(turns.length, 2, 'the look got no answer');
  assert.equal(final, first);
});

for (const [product, name, text] of [
  ['a library', 'werke', 'Der Hafen'],
  ['a joinery', 'hoelzer', 'Eiche'],
]) {
  test(
    `a page whose data keeps an error after its repair stays and can be picked (${product})`,
    { timeout: TEST_LIMIT_MS },
    async (t) => {
      const studio = await studioWith({ renderCheck: async () => ({ frames: [], findings: [FINDING] }) });
      t.after(() => studio.close());
      const page = draftOf(`@for (one of ${name}(); track $index) {<p>{{ one.titel }} {{ one.menge }}</p>}`);
      const rows = [{ titel: text, menge: '2' }, 'kaputt'];
      const data = { sets: { [name]: { name: 'Liste', fields: { titel: 'Titel' }, rows }, leer: { name: 'Leer' } } };
      const forAll = (versions) => JSON.stringify(Object.fromEntries(IDS.map((id) => [id, versions])));
      await writeFile(join(studio.dir, 'drafts.json'), forAll([page, page, page]));
      await writeFile(join(studio.dir, 'data.json'), forAll([data, data, data]));
      await studio.call('product:watch', studio.request);
      await studio.call('option:adopt', { ...studio.request, ...LOGO_PICK });
      await Promise.all(
        ['parent-1', 'parent-2', ...IDS.flatMap((id) => [1, 2, 3].map((at) => `${id}-${at}`))].map((gate) =>
          studio.open(gate),
        ),
      );
      await until(() => busyEnds(studio.events), 'the end of the round');

      const offered = lastStart(studio.events).layoutRounds.flatMap(({ variants }) => variants);
      assert.deepEqual(offered.map(({ id }) => id).sort(), [...IDS].sort());
      const turns = (await studio.turns()).filter(({ variant }) => variant === 'pille');
      assert.equal(turns.length, 3, 'one repair and one look');
      assert.ok(turns[2].text.includes(renderedFindingLinesOf([FINDING])[0]), turns[2].text);
      assert.doesNotMatch(turns[2].text, /unbekannte Feld/u);
      for (const error of [/unbekannte Feld "menge"/u, /Zeile 2 braucht ein Objekt/u, /"leer": /u])
        assert.match(turns[1].text, error);

      await studio.call('option:adopt', { ...studio.request, step: 'startseite', round: 1, id: 'pille' });
      const { page: split, dataRows, errors } = await startStateOf(join(studio.roundDir, '../../..'));
      assert.equal(split.split, true);
      assert.deepEqual(dataRows[name], [{ titel: text, menge: '2' }]);
      assert.deepEqual(
        errors.filter((error) => error.startsWith('data/')),
        [],
      );
    },
  );
}

for (const [product, name, text] of [
  ['a library', 'werke', 'Der Hafen'],
  ['a joinery', 'hoelzer', 'Eiche'],
]) {
  test(
    `a repair of the data leaves the one for a page that is not drawn (${product})`,
    { timeout: TEST_LIMIT_MS },
    async () => {
      const page = (body) => draftOf(`<h1>${text}</h1>${body}`);
      const drafts = [page('<p>eins</p>'), page('<p>kaputt</p>'), page('<p>zwei</p>')];
      const broken = { sets: { [name]: { name: 'Leer' } } };
      const { turns, final } = await lookedRoundOf(drafts, {
        findingsOf: notDrawnWhenBroken,
        data: [broken, { sets: {} }, { sets: {} }],
      });

      assert.match(turns[2], /nur diesen Fehler: boom/u);
      assert.equal(final, drafts[2]);
    },
  );

  test(
    `a data error told beside an unreadable page is told once (${product})`,
    { timeout: TEST_LIMIT_MS },
    async () => {
      const page = draftOf(`<h1>${text}</h1>`);
      const { turns, final } = await lookedRoundOf([`<main><h1>${text}</h1>`, page], {
        data: [{ sets: { [name]: { name: 'Leer' } } }],
      });

      assert.deepEqual(
        turns.map((turn) => turn.includes(`"${name}": `)),
        turns.map((_, at) => at === 1),
      );
      assert.equal(final, page);
    },
  );

  for (const [what, own, kept] of [
    ['with a fault', JSON.stringify({ foundations: { colors: { primary: text } } }), { colors: { primary: text } }],
    ['that is no JSON', `{ "foundations": ${text}`, `{ "foundations": ${text}`],
  ])
    test(
      `a set aside draft keeps the look its drawer wrote ${what} (${product})`,
      { timeout: TEST_LIMIT_MS },
      async (t) => {
        const studio = await studioWith({});
        t.after(() => studio.close());
        await studio.call('product:watch', studio.request);
        await studio.call('option:adopt', { ...studio.request, ...LOGO_PICK });
        await studio.open('parent-1');
        await until(async () => (await studio.turns()).some(({ variant }) => variant === 'pille'), 'the drawer');
        await writeFile(join(studio.roundDir, 'pille.json'), own);
        await Promise.all([1, 2].map((at) => studio.open(`pille-${at}`)));
        const note = join(studio.roundDir, 'pille.undrawn.json');
        await until(() => existsSync(note) && !studio.published('pille'), 'the draft set aside');

        const { foundations, refused } = JSON.parse(await readFile(note, 'utf8'));
        assert.deepEqual(foundations, kept);
        assert.ok(refused[0].startsWith('pages/start/layouts-round-1/pille.undrawn.json: '), refused[0]);
      },
    );

  for (const [end, whole] of ['its time is over', 'its session fails'].flatMap((one) => [
    [one, []],
    [one, [IDS[1]]],
  ])) {
    const title = `${whole.length ? 'a drawn draft is offered, a half one stays' : 'a half drawn draft stays'} when ${end}`;
    test(`${title} (${product})`, { timeout: TEST_LIMIT_MS }, async (t) => {
      const isError = end === 'its session fails';
      const half = `<section data-section="${name}"><h1>${text}</h1>`;
      const studio = await studioWith({
        growing: Object.fromEntries(
          IDS.map((id) => [id, [half, ...(isError ? [{ error: 'kaputt' }] : ['</section>'])]]),
        ),
        ...(isError ? {} : { workerTimeoutMs: 4000 }),
      });
      t.after(() => studio.close());
      await studio.call('product:watch', studio.request);
      await studio.call('option:adopt', { ...studio.request, ...LOGO_PICK });
      await studio.open('parent-1');
      await until(async () => (await studio.turns()).filter(({ role }) => role === 'worker').length === 3, 'drawers');
      const files = IDS.map((id) => join(studio.roundDir, `${id}.html`));
      const textFor = (id) => (whole.includes(id) ? `${half}</section>` : half);
      await Promise.all(IDS.map((id, at) => writeFile(files[at], textFor(id))));
      await Promise.all(IDS.flatMap((id) => [1, 2].map((at) => studio.open(`${id}-${at}`))));
      if (isError) await Promise.all(IDS.flatMap((id) => [1, 2].map((at) => studio.open(`${id}-piece-${at}`))));
      await until(
        () =>
          studio.events.some(({ text: line }) =>
            (whole.length ? /^Eine Seite ist fertig: /u : /Startseite sind nicht gelungen/u).test(line),
          ),
        'the end',
      );

      for (const [at, id] of IDS.entries()) {
        assert.ok((await readFile(files[at], 'utf8')).includes(textFor(id)));
        assert.equal(existsSync(files[at].replace(/html$/u, 'undrawn.json')), !whole.includes(id));
      }
      const { layoutRounds } = await startStateOf(join(studio.roundDir, '../../..'));
      assert.deepEqual(
        layoutRounds.flatMap(({ variants }) => variants.map(({ id }) => id)),
        whole,
      );
    });
  }
}
