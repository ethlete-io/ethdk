import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { codexParserOf } from './codex-json.mjs';
import { roundOfPath, roundStartsOf, workPlacesOf } from './round-starts.mjs';

const root = '/design';
const sessionOf = (key = 'chat') => ({ key, root, cwd: join(root, 'p'), layoutBrief: null });
const trackerOf = () => {
  const refreshed = [];
  const starts = roundStartsOf({ refresh: (key, productId) => refreshed.push([key, productId]) });

  return { starts, refreshed };
};
const write = (path) => ({ type: 'tool', id: path, name: 'Write', path: join(root, 'p', path) });
const shownOf = (round, key = 'variants') => round[key].map(({ id, name, drawing }) => [id, name, drawing]);

test('a layout round 2 shows a placeholder per variant as soon as the agent starts writing it', () => {
  const { starts } = trackerOf();
  const session = sessionOf();
  const landed = { number: 1, variants: [{ id: 'a', name: 'Alt', page: {} }] };
  const state = { pageId: 'start', page: null, layoutRounds: [landed] };
  starts.event(session, write('pages/start/layouts-round-2/ruhig.html'));
  starts.event(session, write('pages/start/layouts-round-2/laut.html'));
  const shown = starts.marked('p', state, () => session).layoutRounds;
  assert.deepEqual(
    shown.map(({ number }) => number),
    [1, 2],
  );
  assert.deepEqual(shownOf(shown[1]), [
    ['laut', 'Variante 2', 'Wird gezeichnet\nZeichnet eine Variante'],
    ['ruhig', 'Variante 1', 'Wird gezeichnet\nZeichnet eine Variante'],
  ]);
  const half = { number: 2, variants: [{ id: 'ruhig', name: 'Ruhig', page: {} }] };
  const replaced = starts.marked('p', { ...state, layoutRounds: [landed, half] }, () => session).layoutRounds[1];
  assert.deepEqual(
    replaced.variants.map(({ id, drawing }) => [id, !!drawing]),
    [
      ['laut', true],
      ['ruhig', false],
    ],
  );
  starts.turnEnded(session);
  assert.equal(starts.marked('p', state, () => session).layoutRounds.length, 1);
  starts.clear();
});

test('a further page whose turn ended without a file is listed only while the work goes on', () => {
  const { starts } = trackerOf();
  const session = sessionOf();
  starts.event(session, write('pages/werkstatt/layouts-round-1/a.html'));
  const page = [{ id: 'werkstatt', name: 'Neue Seite' }];
  assert.deepEqual(starts.shownPagesOf('p', true), page);
  starts.turnEnded(session);
  assert.deepEqual(starts.shownPagesOf('p', true), page);
  assert.deepEqual(starts.shownPagesOf('p', false), []);
  starts.clear();
});

test('the brief turn shows one planning round that the fan-out ends with its named placeholders', () => {
  const { starts } = trackerOf();
  const session = sessionOf();
  starts.open('chat', 'p', { kind: 'layout', pageId: 'start', held: true });
  const state = { pageId: 'start', page: null, layoutRounds: [] };
  const [round] = starts.marked('p', state, () => session).layoutRounds;
  assert.deepEqual(shownOf(round), [
    ['plant-1', 'Variante 1', 'Wird geplant'],
    ['plant-2', 'Variante 2', 'Wird geplant'],
    ['plant-3', 'Variante 3', 'Wird geplant'],
  ]);
  starts.event(session, { type: 'thinking' });
  assert.equal(starts.marked('p', state, () => session).layoutRounds[0].variants[0].drawing, 'Wird geplant\nÜberlegt');
  session.layoutBrief = { result: '{}' };
  starts.turnEnded(session);
  assert.equal(starts.marked('p', state, () => session).layoutRounds.length, 1);
  starts.end('p', 'layout');
  assert.equal(starts.marked('p', state, () => session).layoutRounds.length, 0);
  starts.clear();
});

test('a foundation step opened at turn start shows its round until the round file lands', () => {
  const { starts } = trackerOf();
  const session = sessionOf();
  starts.open('chat', 'p', { kind: 'farben' });
  const state = { colorRounds: [] };
  const [round] = starts.marked('p', state, () => session).colorRounds;
  assert.deepEqual(shownOf(round, 'palettes'), [['plant-1', 'Palette 1', 'Wird geplant']]);
  starts.event(session, write('start/colors-round-1.json'));
  assert.equal(
    starts.marked('p', state, () => session).colorRounds[0].palettes[0].drawing,
    'Wird gezeichnet\nSchreibt Farbvorschläge',
  );
  const written = { colorRounds: [{ number: 1, palettes: [{ id: 'a' }] }] };
  assert.deepEqual(
    starts.marked('p', written, () => session),
    written,
  );
  starts.turnEnded(session);
  assert.deepEqual(
    starts.marked('p', state, () => session),
    state,
  );
  starts.clear();
});

test('a section round shows a placeholder per alternative as soon as the agent writes into it', () => {
  const { starts } = trackerOf();
  const root = mkdtempSync(join(tmpdir(), 'studio-v3-section-round-'));
  const session = { ...sessionOf(), root, cwd: join(root, 'p') };
  const named = (path) => {
    mkdirSync(join(root, 'p', path, '..'), { recursive: true });
    writeFileSync(join(root, 'p', path), '{}');
    starts.event(session, { type: 'tool', id: path, name: 'Write', path: join(root, 'p', path) });
  };
  const settled = { section: 'hero', number: 2, alternatives: [{ id: 'a', name: 'Alt' }] };
  const state = { pageId: 'start', sectionRounds: [settled] };
  named('pages/start/hero-round-3/b.json');
  named('pages/start/new-sections-round-1/a.json');
  named('pages/sammlung/kopf-round-2/a.json');
  const shown = starts.marked('p', state, () => session).sectionRounds;
  assert.deepEqual(
    shown.map(({ section, number, after }) => [section, number, !!after]),
    [
      ['hero', 2, false],
      ['hero', 3, false],
      ['new-sections', 1, true],
    ],
  );
  assert.deepEqual(
    shownOf(
      shown.find(({ number }) => number === 3),
      'alternatives',
    ),
    [['b', 'Alternative 1', 'Wird gezeichnet\nZeichnet eine Alternative']],
  );
  assert.deepEqual(
    shown.find(({ after }) => after).alternatives.map(({ name }) => name),
    ['Vorschlag 1'],
  );
  const whole = [{ id: 'x' }, { id: 'y' }];
  const landed = { section: 'hero', number: 3, alternatives: [{ id: 'b', name: 'Breit' }, ...whole] };
  const after = { section: 'new-sections', after: true, number: 1, alternatives: [{ id: 'a', name: 'Neu' }, ...whole] };
  assert.deepEqual(
    starts.marked('p', { ...state, sectionRounds: [settled, landed, after] }, () => session).sectionRounds,
    [settled, landed, after],
  );
  const halfWritten = { ...landed, alternatives: [{ id: 'b', name: 'Breit', unreadable: true }] };
  const roundThree = (rounds) => rounds.find(({ number }) => number === 3);
  const whileDrawn = starts.marked('p', { ...state, sectionRounds: [settled, halfWritten] }, () => session);
  assert.deepEqual(shownOf(roundThree(whileDrawn.sectionRounds), 'alternatives'), [
    ['b', 'Alternative 1', 'Wird gezeichnet\nZeichnet eine Alternative'],
  ]);
  starts.turnEnded(session);
  assert.deepEqual(
    roundThree(starts.marked('p', { ...state, sectionRounds: [settled, halfWritten] }, () => session).sectionRounds),
    halfWritten,
  );
  assert.deepEqual(
    starts.marked('p', state, () => session),
    state,
  );
  starts.clear();
  rmSync(root, { recursive: true });
});

test("the class file of a section alternative starts its placeholder, Studio's generated files do not", () => {
  const of = (file) => roundOfPath(`pages/start/regal-round-2/${file}`)?.variantId ?? null;
  assert.deepEqual(['a.component.ts', 'a.page.component.ts', 'a.page.html'].map(of), ['a', null, null]);
});

test('a page asked for while another round is drawn outlives that turn and takes none of its files', () => {
  const { starts } = trackerOf();
  const [first, second] = [Symbol('first'), Symbol('second')];
  const session = { ...sessionOf(), unanswered: [{ round: first }] };
  const pageOf = (pageId, turn) => starts.open('chat', 'p', { kind: 'layout', pageId, turn });
  pageOf('kurse', first);
  pageOf('mitglied-werden', second);
  const idsOf = () => starts.pagesOf('p').map(({ id }) => id);
  assert.deepEqual(idsOf(), ['kurse', 'mitglied-werden']);
  starts.event(session, write('pages/kurse/layouts-round-1/a.html'));
  assert.deepEqual(idsOf().sort(), ['kurse', 'mitglied-werden']);
  const waiting = { pageId: 'mitglied-werden', page: null, layoutRounds: [] };
  assert.equal(starts.marked('p', waiting, () => session).layoutRounds[0].variants[0].drawing, 'Wird geplant');
  starts.turnEnded(session, [first]);
  assert.deepEqual(idsOf(), ['mitglied-werden']);
  session.unanswered = [{ round: second }];
  starts.event(session, write('pages/mitglied/layouts-round-1/a.html'));
  assert.deepEqual(idsOf(), ['mitglied']);
  starts.turnEnded(session, [second]);
  assert.deepEqual(idsOf(), []);
  starts.clear();
});

test('variants written name first show those names, and the round has as many placeholders as names', () => {
  const root = mkdtempSync(join(tmpdir(), 'studio-v3-round-names-'));
  const { starts } = trackerOf();
  const session = { ...sessionOf(), root, cwd: join(root, 'p') };
  const dir = join(root, 'p', 'pages', 'werkstatt', 'layouts-round-1');
  const writeOf = (file) => starts.event(session, { type: 'tool', id: file, name: 'Write', path: join(dir, file) });
  mkdirSync(dir, { recursive: true });
  starts.open('chat', 'p', { kind: 'layout', pageId: 'die-werkstatt' });
  for (const [id, name] of [
    ['an-der-bank', 'An der Bank'],
    ['holz-zuerst', 'Holz zuerst'],
  ]) {
    writeFileSync(join(dir, `${id}.json`), JSON.stringify({ name, page: { name: 'Werkstatt' } }));
    writeOf(`${id}.json`);
  }
  writeOf('an-der-bank.html');
  assert.deepEqual(starts.pagesOf('p'), [{ id: 'werkstatt', name: 'Werkstatt' }]);
  const state = { pageId: 'werkstatt', page: null, layoutRounds: [] };
  const [round] = starts.marked('p', state, () => session).layoutRounds;
  assert.deepEqual(
    round.variants.map(({ name }) => name),
    ['An der Bank', 'Holz zuerst'],
  );
  starts.clear();
  rmSync(root, { recursive: true });
});

test('the first logo round leads out of the questions as soon as the agent draws it', () => {
  const { starts } = trackerOf();
  const session = sessionOf();
  const state = { step: null, logoRounds: [] };
  assert.equal(starts.marked('p', state, () => session).step, null);
  starts.event(session, write('start/logo-round-1-a.svg'));
  assert.equal(starts.marked('p', state, () => session).step, 'logo');
  assert.equal(starts.marked('p', { ...state, step: 'startseite' }, () => session).step, 'startseite');
  starts.clear();
});

test('a logo stays a placeholder until its picture lands, and a fourth one gets its own', () => {
  const { starts } = trackerOf();
  const session = sessionOf();
  starts.open('chat', 'p', { kind: 'logo' });
  for (const id of ['a', 'b', 'c', 'd']) starts.event(session, write(`start/logo-round-1-${id}.svg`));
  for (const file of ['a-small', 'a-inverse']) starts.event(session, write(`start/logo-round-1-${file}.svg`));
  assert.equal(starts.marked('p', { logoRounds: [] }, () => session).logoRounds[0].logos.length, 4);
  const logos = [
    { id: 'a', name: 'Hobel' },
    { id: 'b', name: 'Zinken' },
  ];
  const landed = { logoRounds: [{ number: 1, logos }], logoSvgs: { '1:a': '<svg/>' } };
  assert.deepEqual(
    starts.marked('p', landed, () => session).logoRounds[0].logos.map(({ name, inWork }) => [name, inWork ?? false]),
    [
      ['Hobel', false],
      ['Zinken', true],
    ],
  );
  starts.clear();
});

test('a correction in a round that already stands adds no placeholder', () => {
  const { starts } = trackerOf();
  const session = sessionOf();
  starts.event(session, { ...write('pages/start/hero-round-1/a.html'), name: 'Edit' });
  const alternatives = [{ id: 'a' }, { id: 'b' }];
  const state = { pageId: 'start', sectionRounds: [{ section: 'hero', number: 1, alternatives }] };
  assert.deepEqual(
    starts.marked('p', state, () => session),
    state,
  );
  starts.clear();
});

for (const { product, section, component } of [
  { product: 'tischlerei', section: 'werkstatt', component: 'preisschild' },
  { product: 'lagerleitstand', section: 'bestand', component: 'ampel' },
]) {
  test(`${product}: before the first .json a round shows one frame, then a direct change or a round`, () => {
    const root = mkdtempSync(join(tmpdir(), 'studio-v3-round-open-'));
    for (const { target, folder, state, isComponent } of [
      { target: section, folder: `pages/start/${section}-round-1`, state: { pageId: 'start' }, isComponent: false },
      {
        target: component,
        folder: `components/${component}/${component}-round-1`,
        state: { pageId: 'start', page: { components: [{ id: component }] } },
        isComponent: true,
      },
    ]) {
      for (const direct of [true, false]) {
        const { starts } = trackerOf();
        const session = { ...sessionOf(), root, cwd: join(root, product) };
        const dir = join(root, product, folder);
        const writeOf = (file, text) => {
          writeFileSync(join(dir, file), text);
          starts.event(session, { type: 'tool', id: file, name: 'Write', path: join(dir, file) });
        };
        const shown = () => starts.marked(product, { ...state, sectionRounds: [] }, () => session);
        mkdirSync(dir, { recursive: true });
        writeOf('a.html', '<p>Neu</p>');
        const [open, ...others] = shown().sectionRounds;
        assert.deepEqual(
          [others.length, open.open, open.alternatives.map(({ id, name }) => [id, name])],
          [0, true, [['a', '']]],
        );
        writeOf('a.json', JSON.stringify({ name: 'Ruhiger', ...(direct ? { direct } : {}) }));
        const after = shown();
        if (direct) {
          assert.deepEqual(after.sectionRounds, []);
          const landed = { section: target, component: isComponent, number: 1, direct: true, alternatives: [] };
          starts.turnEnded(session);
          const waiting = starts.marked(product, { ...state, sectionRounds: [landed] }, () => session);
          assert.deepEqual(waiting.sectionRounds, []);
        } else {
          assert.deepEqual(
            [after.sectionRounds[0].open, after.sectionRounds[0].alternatives.map(({ name }) => name)],
            [undefined, ['Ruhiger']],
          );
        }
        starts.clear();
        rmSync(dir, { recursive: true });
      }
    }
    rmSync(root, { recursive: true });
  });
}

for (const [what, stateOf, dir] of [
  [
    'an open start page',
    (variants) => ({ pageId: 'start', page: null, layoutRounds: [{ number: 1, variants }] }),
    'pages/start/layouts-round-1',
  ],
  [
    'a further page',
    (variants) => ({ pageId: 'team', page: null, layoutRounds: [{ number: 1, variants }] }),
    'pages/team/layouts-round-1',
  ],
  [
    'a page that is taken',
    (variants) => ({ pageId: 'start', page: {}, layoutRounds: [{ number: 2, variants }] }),
    'pages/start/layouts-round-2',
  ],
]) {
  test(`${what}: exactly the rewritten variants of a standing round are in work, without a placeholder`, () => {
    const design = mkdtempSync(join(tmpdir(), 'studio-v3-rewrite-'));
    try {
      mkdirSync(join(design, 'p', dir), { recursive: true });
      for (const id of ['a', 'b']) writeFileSync(join(design, 'p', dir, `${id}.html`), '<h1>Alt</h1>');
      const { starts } = trackerOf();
      const session = { ...sessionOf(), root: design, cwd: join(design, 'p'), productId: 'p' };
      const state = stateOf(['a', 'b'].map((id) => ({ id, name: id, page: {}, inWork: false })));
      const shown = () =>
        starts
          .marked('p', state, () => session)
          .layoutRounds[0].variants.map(({ id, inWork, drawing }) => [id, inWork, drawing]);
      const writes = (file) => starts.event(session, { ...write(file), path: join(design, 'p', file) });
      starts.turnStarted(session);
      writes(`${dir}/data/b.json`);
      assert.deepEqual(shown(), [
        ['a', false, undefined],
        ['b', true, undefined],
      ]);
      writes(`${dir}/a.html`);
      assert.deepEqual(shown(), [
        ['a', true, undefined],
        ['b', true, undefined],
      ]);
      starts.turnEnded(session);
      assert.deepEqual(shown(), [
        ['a', false, undefined],
        ['b', false, undefined],
      ]);
      starts.clear();
    } finally {
      rmSync(design, { recursive: true, force: true });
    }
  });
}

test('a round of drafts Studio set aside does not stand: drawn again by a turn, it is one that turn opened', () => {
  const design = mkdtempSync(join(tmpdir(), 'studio-v3-aside-'));
  try {
    const dir = join(design, 'p', 'pages/start/layouts-round-1');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'a.html'), '<h1>Alt</h1>');
    writeFileSync(join(dir, 'a.undrawn.json'), '{}');
    const { starts } = trackerOf();
    const session = { ...sessionOf(), root: design, cwd: join(design, 'p'), productId: 'p' };
    starts.turnStarted(session);
    assert.deepEqual(starts.openedIn(session), []);
    writeFileSync(join(dir, 'a.json'), '{}');
    assert.deepEqual(
      starts.openedIn(session).map(({ kind, number }) => [kind, number]),
      [['page', 1]],
    );
    starts.clear();
  } finally {
    rmSync(design, { recursive: true, force: true });
  }
});

for (const { product, section } of [
  { product: 'tischlerei', section: 'werkstatt' },
  { product: 'lagerleitstand', section: 'bestand' },
]) {
  test(`${product}: exactly the rewritten alternative of a standing section round is in work, without a placeholder`, () => {
    const design = mkdtempSync(join(tmpdir(), 'studio-v3-rewrite-'));
    const dir = `pages/start/${section}-round-1`;
    mkdirSync(join(design, product, dir), { recursive: true });
    for (const id of ['a', 'b']) {
      writeFileSync(join(design, product, dir, `${id}.html`), '<p>Alt</p>');
      writeFileSync(join(design, product, dir, `${id}.json`), JSON.stringify({ name: id }));
    }
    const { starts } = trackerOf();
    const session = { ...sessionOf(), root: design, cwd: join(design, product), productId: product };
    const alternatives = ['a', 'b'].map((id) => ({ id, name: id, inWork: false }));
    const state = { pageId: 'start', page: {}, sectionRounds: [{ section, number: 1, alternatives }] };
    const shown = () =>
      starts
        .marked(product, state, () => session)
        .sectionRounds.map((round) => round.alternatives.map(({ id, inWork, drawing }) => [id, inWork, drawing]));
    const after = (inWork) => [
      [
        ['a', false, undefined],
        ['b', inWork, undefined],
      ],
    ];
    starts.turnStarted(session);
    starts.event(session, { ...write('b'), path: join(design, product, dir, 'b.html') });
    assert.deepEqual(shown(), after(true));
    starts.turnEnded(session);
    assert.deepEqual(shown(), after(false));
    starts.clear();
    rmSync(design, { recursive: true, force: true });
  });
}

test('the files of the work name the places that stand: a section, a component or a drawn option', () => {
  const state = {
    pageId: 'start',
    layoutRounds: [{ number: 2, variants: [{ id: 'ruhig' }] }],
    sectionRounds: [{ section: 'hof', number: 1, alternatives: [{ id: 'a' }] }],
  };
  const placesOf = (...paths) => workPlacesOf(paths, state);
  const hof = { id: 'hof', component: false };
  assert.deepEqual(placesOf('elements/hof/hof.css', 'elements/hof/hof.html', 'pages/start/hof-round-2/a.html'), [hof]);
  assert.deepEqual(placesOf('components/tor/tor.component.ts', 'components/tor/tor-round-1/a.css'), [
    { id: 'tor', component: true },
  ]);
  assert.deepEqual(placesOf('pages/start/layouts-round-2/ruhig.css'), [
    { id: 'ruhig', component: false, drawn: { kind: null, round: 2, option: 'ruhig' } },
  ]);
  const [option] = placesOf('pages/start/hof-round-1/a.css');
  assert.deepEqual([option.id, option.drawn.round, option.drawn.option], ['hof', 1, 'a']);
  assert.deepEqual(
    placesOf(
      'pages/start/layouts-round-2/neu.html',
      'pages/start/layouts-round-3/ruhig.html',
      'pages/kontakt/hof-round-1/a.html',
      'start/answers.json',
      'elements/hof/hof.json',
    ),
    [],
    'a new variant, another page and files that draw nothing have no place',
  );
});

for (const product of ['kaffee-shop', 'lagerleitstand'])
  test(`${product}: a later page round stands in work from its first file until the work is over, a direct one never does`, async (t) => {
    const folder = mkdtempSync(join(tmpdir(), 'studio-later-rounds-'));
    t.after(() => rmSync(folder, { recursive: true, force: true }));
    const round = (number) => join(folder, product, `pages/start/layouts-round-${number}`);
    mkdirSync(round(1), { recursive: true });
    writeFileSync(join(round(1), 'a.html'), '<p>a</p>');
    const { starts } = trackerOf();
    const session = { key: product, root: folder, cwd: folder, productId: product, layoutBrief: null };
    const shown = { pageId: 'start', page: null, layoutRounds: [{ number: 1, variants: [{ id: 'a' }] }] };
    const markedOf = (state, isWorkedOn = true) =>
      starts.marked(product, state, () => session, { isHeldOnly: true, isWorkedOn }).layoutRounds;
    const writes = (number, id) =>
      starts.event(session, { type: 'tool', name: 'Write', path: join(round(number), `${id}.html`) });

    starts.turnStarted(session);
    writes(1, 'a');
    assert.deepEqual(markedOf(shown), shown.layoutRounds);
    writes(2, 'b');
    assert.deepEqual(
      markedOf(shown).map(({ number }) => number),
      [1, 2],
    );
    assert.equal(markedOf(shown)[1].variants[0].id, 'b');
    const grown = { ...shown, layoutRounds: [...shown.layoutRounds, { number: 2, variants: [{ id: 'b' }] }] };
    assert.equal(markedOf(grown)[1].variants[0].inWork, true);
    await starts.turnEnded(session);
    assert.equal(markedOf(grown)[1].variants[0].inWork, true);
    assert.deepEqual(markedOf(grown, false), grown.layoutRounds);

    mkdirSync(round(3), { recursive: true });
    writeFileSync(join(round(3), 'c.json'), JSON.stringify({ direct: true }));
    writes(3, 'c');
    assert.deepEqual(markedOf(shown), shown.layoutRounds);
  });

for (const { product, page } of [
  { product: 'kaffee-shop', page: 'start' },
  { product: 'sportverein', page: 'termine' },
])
  test(`${product}: a new page round written by a command, which names no file, stands in work once the command is through`, (t) => {
    const folder = mkdtempSync(join(tmpdir(), 'studio-command-rounds-'));
    t.after(() => rmSync(folder, { recursive: true, force: true }));
    const { starts } = trackerOf();
    const session = { key: product, root: folder, cwd: folder, productId: product, layoutBrief: null };
    const state = { pageId: page, page: null, layoutRounds: [] };
    const command = (number, files) => {
      const dir = join(folder, product, `pages/${page}/layouts-round-${number}`);
      starts.event(session, { type: 'tool', id: `run-${number}`, name: 'Bash', path: null });
      mkdirSync(dir, { recursive: true });
      for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text);
      starts.event(session, { type: 'tool-result', id: `run-${number}`, error: false });
    };
    const shownIds = () =>
      starts
        .marked(product, state, () => session, { isHeldOnly: true })
        .layoutRounds.map(({ number, variants }) => [number, ...variants.map(({ id }) => id)]);

    starts.turnStarted(session);
    command(1, { 'a.html': '<p>a</p>', 'b.html': '<p>b</p>' });
    assert.deepEqual(shownIds(), [[1, 'a', 'b']]);
    starts.turnEnded(session);
    starts.marked(product, state, () => session, { isHeldOnly: true, isWorkedOn: false });

    starts.turnStarted(session);
    command(1, { 'a.html': '<p>neu</p>' });
    assert.deepEqual(shownIds(), [], 'a round that stood is no new one');
    command(2, { 'c.html': '<p>c</p>', 'c.json': JSON.stringify({ direct: true }) });
    assert.deepEqual(shownIds(), [], 'a direct change appears in one step');
    starts.clear();
  });

for (const { product, target, component } of [
  { product: 'kaffee-shop', target: 'regal', component: false },
  { product: 'sportverein', target: 'spiel', component: true },
])
  test(`${product}: a new ${component ? 'component' : 'section'} round stands in work from its first .json until the work is over, a direct one never does`, async (t) => {
    const root = mkdtempSync(join(tmpdir(), 'studio-section-starts-'));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    const { starts } = trackerOf();
    const session = { ...sessionOf(), key: product, root, cwd: root, productId: product };
    const place = { pageId: 'start', target, component };
    const state = { pageId: 'start', page: { components: [{ id: target }] }, sectionRounds: [] };
    const markedOf = (sectionRounds, isWorkedOn = true) =>
      starts.marked(product, { ...state, sectionRounds }, () => session, { isHeldOnly: true, isWorkedOn })
        .sectionRounds;
    const writes = (number, file, text) => {
      const dir = join(root, product, component ? `components/${target}` : 'pages/start', `${target}-round-${number}`);
      mkdirSync(dir, { recursive: true });
      starts.event(session, { type: 'tool', id: file, name: 'Write', path: join(dir, file) });
      writeFileSync(join(dir, file), text);
      starts.event(session, { type: 'tool-result', id: file, error: false });
    };

    starts.turnStarted(session);
    writes(2, 'a.html', '<p>a</p>');
    assert.deepEqual(markedOf([]), [], 'nothing tells a round from a direct change yet');
    writes(2, 'a.json', JSON.stringify({ name: 'Ruhig' }));
    assert.deepEqual(
      markedOf([]).map(({ number, alternatives }) => [
        number,
        ...alternatives.map(({ name, inWork }) => [name, inWork]),
      ]),
      [[2, ['Ruhig', true]]],
    );
    assert.deepEqual(starts.inWorkAt(product, place), [2]);
    writes(3, 'a.json', JSON.stringify({ name: 'Gleich', direct: true }));
    assert.deepEqual(
      markedOf([]).map(({ number }) => number),
      [2],
    );
    assert.deepEqual(starts.inWorkAt(product, place), [2]);
    const landed = [{ section: target, component, number: 2, alternatives: [{ id: 'a', name: 'Ruhig' }] }];
    await starts.turnEnded(session);
    assert.equal(markedOf(landed)[0].alternatives[0].inWork, true);
    assert.deepEqual(markedOf(landed, false), landed);
    starts.clear();
  });

for (const { product, dir } of [
  { product: 'kaffee-shop', dir: 'pages/start/regal-round-1' },
  { product: 'sportverein', dir: 'components/spiel/spiel-round-1' },
])
  for (const direct of [false, true])
    test(`${product}: a ${direct ? 'direct change' : 'round'} whose .json Codex patches and whose drawings a command writes ends as ${direct ? 'no round' : 'a drawn one'}`, (t) => {
      const folder = mkdtempSync(join(tmpdir(), 'studio-patched-rounds-'));
      t.after(() => rmSync(folder, { recursive: true, force: true }));
      const { starts } = trackerOf();
      const session = { key: product, root: folder, cwd: folder, productId: product, layoutBrief: null };
      const parse = codexParserOf();
      const at = join(folder, product, dir);
      const works = (item, files) => {
        const tell = (type, more) => {
          for (const event of parse(JSON.stringify({ type, item: { ...item, ...more } }))) starts.event(session, event);
        };
        tell('item.started', { status: 'in_progress' });
        mkdirSync(at, { recursive: true });
        for (const [name, text] of Object.entries(files)) writeFileSync(join(at, name), text);
        tell('item.completed', { status: 'completed' });
      };
      const ids = direct ? ['a'] : ['a', 'b'];

      starts.turnStarted(session);
      works(
        {
          id: 'item_1',
          type: 'file_change',
          changes: ids.map((id) => ({ path: join(at, `${id}.json`), kind: 'add' })),
        },
        Object.fromEntries(ids.map((id) => [`${id}.json`, JSON.stringify({ name: id, direct })])),
      );
      assert.equal(starts.drawnIn(session).size, 0, 'nothing is drawn yet');
      works(
        { id: 'item_2', type: 'command_execution', command: 'cp', exit_code: 0 },
        Object.fromEntries(ids.map((id) => [`${id}.html`, `<p>${id}</p>`])),
      );
      assert.deepEqual(
        [...starts.drawnIn(session)].map(([id, rounds]) => [id, rounds.map((round) => round.ids)]),
        direct ? [] : [[product, [ids]]],
      );
      starts.clear();
    });

for (const { product, target, own } of [
  { product: 'kaffee-shop', target: 'fuss', own: 'regal' },
  { product: 'sportverein', target: 'leiste', own: 'spiel' },
])
  test(`${product}: a round of a shared section is in work on every page that shows it, one of another section only on its own`, (t) => {
    const root = mkdtempSync(join(tmpdir(), 'studio-shared-starts-'));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    const { starts } = trackerOf();
    const session = { ...sessionOf(), key: product, root, cwd: root, productId: product };
    starts.turnStarted(session);
    for (const section of [target, own]) {
      const dir = join(root, product, 'pages/start', `${section}-round-2`);
      const path = join(dir, 'a.json');
      mkdirSync(dir, { recursive: true });
      starts.event(session, { type: 'tool', id: section, name: 'Write', path });
      writeFileSync(path, JSON.stringify({ name: 'Ruhig' }));
      starts.event(session, { type: 'tool-result', id: section, error: false });
    }
    const frameSectionIds = [target];
    const inWorkOn = (pageId, sectionRounds = []) =>
      starts
        .marked(product, { pageId, page: {}, sectionRounds, frameSectionIds }, () => session, { isHeldOnly: true })
        .sectionRounds.map(({ section, alternatives }) => [section, alternatives.map(({ inWork }) => inWork)]);
    const landed = { section: target, number: 2, ownerId: 'start', alternatives: [{ id: 'a', name: 'Ruhig' }] };
    assert.deepEqual(inWorkOn('zweite'), [[target, [true]]]);
    assert.deepEqual(inWorkOn('zweite', [landed]), [[target, [true]]]);
    assert.equal(inWorkOn('start').length, 2);
    const numbersAt = (pageId, section) => starts.inWorkAt(product, { pageId, target: section, frameSectionIds });
    assert.deepEqual(numbersAt('zweite', target), [2]);
    assert.deepEqual(numbersAt('zweite', own), []);
    assert.deepEqual(numbersAt('start', own), [2]);
    starts.clear();
  });
