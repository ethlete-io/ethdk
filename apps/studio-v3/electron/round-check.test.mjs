import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { adoptOption, pickErrorOf } from './adopt.mjs';
import { PRODUCTS, writeSplitPage } from './fixtures/split-page.mjs';
import { startStateOf } from './product-state.mjs';
import {
  isFailure,
  markFindingsOf,
  recommendedOf,
  roundFindingsOf,
  withoutFailedOf,
  withDrawnRecommendationsOf,
  withRoundsInWorkOf,
} from './round-check.mjs';
import { roundStartsOf } from './round-starts.mjs';
import { checkTrackerOf, roundGaveUpLinesOf, turnCheckOf } from './turn-check.mjs';

const WIDE = '.a { width: 100vw; }';

test('a start page layout round of free pages gets no finding, whatever their number', () => {
  const free = (id) => ({
    id,
    name: `Var ${id}`,
    why: 'w',
    recommended: id === 'a',
    page: {
      free: { html: '<main data-section="kopf"><p style="width: 100vw">x</p></main>', css: WIDE },
      sections: [{ id: 'kopf', name: 'kopf' }],
    },
  });
  const state = {
    base: 'sdk',
    pageId: 'start',
    page: null,
    layoutRounds: [{ number: 1, files: 2, variants: [free('a'), free('b')] }],
    sectionRounds: [],
  };
  assert.deepEqual(roundFindingsOf({ state }), []);
  for (const ids of [['b'], ['a', 'b', 'c', 'd']]) {
    const layoutRounds = [{ number: 2, files: ids.length, variants: ids.map(free) }];
    assert.deepEqual(roundFindingsOf({ state: { ...state, layoutRounds } }), []);
  }
});

for (const product of ['tischlerei', 'lagerleitstand']) {
  test(`${product}: a page round and a section round of one get no finding, no second frame and no recommendation`, async (t) => {
    const folder = mkdtempSync(join(tmpdir(), 'studio-round-of-one-'));
    t.after(() => rmSync(folder, { recursive: true, force: true }));
    cpSync(fileURLToPath(new URL(`./fixtures/split-pages/${product}`, import.meta.url)), folder, { recursive: true });
    const root = join(folder, '..');
    const id = basename(folder);
    const session = { key: 'chat', root, cwd: folder, productId: id };
    const startsWith = (path) => {
      const starts = roundStartsOf({ refresh: () => null });
      t.after(() => starts.clear());
      starts.event(session, { type: 'tool', id: path, name: 'Write', path: join(folder, path) });

      return starts;
    };
    const write = (path, text) => {
      mkdirSync(dirname(join(folder, path)), { recursive: true });
      writeFileSync(join(folder, path), text);
    };
    const meta = JSON.stringify({ name: 'Eine', why: 'Weil.', recommended: true });
    const optionsOf = (round) => (round.variants ?? round.alternatives).map((one) => [one.id, one.recommended]);
    const shownOf = async (path, key, isRound) => {
      const state = await startStateOf(folder);
      const round = startsWith(path)
        .marked(id, state, () => session)
        [key].find(isRound);

      return [optionsOf(round), roundFindingsOf({ state }).filter(({ rule }) => rule.startsWith('round-'))];
    };

    const page = 'pages/start/layouts-round-2/eine';
    write(`${page}.html`, readFileSync(join(folder, 'pages/start/layouts-round-1/seite.html'), 'utf8'));
    write(`${page}.json`, meta);
    assert.deepEqual(await shownOf(`${page}.html`, 'layoutRounds', ({ number }) => number === 2), [
      [['eine', false]],
      [],
    ]);

    await adoptOption(folder, { step: 'startseite', round: 1, id: 'seite' });
    const section = (await startStateOf(folder)).page.sections[0].id;
    const alternative = `pages/start/${section}-round-1/eine`;
    write(`${alternative}.html`, '<h2>Neu</h2>');
    write(`${alternative}.json`, meta);
    assert.deepEqual(await shownOf(`${alternative}.json`, 'sectionRounds', (round) => round.section === section), [
      [['eine', false]],
      [],
    ]);
  });
}

const refused = (id, refusals = []) => ({
  id,
  name: `Var ${id}`,
  why: 'w',
  recommended: id === 'a',
  page: {
    free: { html: '<main data-section="liste"></main>', css: WIDE },
    sections: [{ id: 'liste', name: 'liste' }],
    component: { file: `/p/${id}.component.ts`, refusals },
  },
});

test('a layout round of an unpicked further page is checked per variant and named by its own file', () => {
  const state = {
    base: 'none',
    pageId: 'spiele',
    page: null,
    layoutRounds: [{ number: 2, variants: [refused('a', ['nein']), refused('b')] }],
    sectionRounds: [],
  };
  const findings = roundFindingsOf({ state });
  assert.equal(findings.length, 1);
  assert.equal(findings[0].round, 'layout:2');
  assert.match(findings[0].text, /^pages\/spiele\/layouts-round-2\/a\.html, Variante „Var a“: /u);

  const marked = withRoundsInWorkOf(state, findings);
  assert.deepEqual(
    marked.layoutRounds[0].variants.map((entry) => entry.inWork),
    [true, true],
  );
  assert.deepEqual(
    withRoundsInWorkOf(state, []).layoutRounds[0].variants.map((entry) => entry.inWork),
    [false, false],
  );
});

test('a start page that shares nothing with the further pages of its product is no finding', () => {
  const rulesOf = (html, furtherId) => {
    const page = { free: { html, css: '' } };
    const variants = ['a', 'b'].map((id) => ({ id, name: id, recommended: id === 'a', page }));

    return roundFindingsOf({
      state: {
        pageId: 'start',
        layoutRounds: [{ number: 1, files: 2, variants }],
        pages: [{ id: 'start' }, { id: furtherId }],
      },
    }).map(({ rule }) => rule);
  };
  const shop = '<header data-section="kopf"></header><main data-section="regal"></main>';
  const tool = '<section data-section="auftraege"></section><aside data-section="protokoll"></aside>';

  assert.deepEqual(rulesOf(shop, 'kontakt'), []);
  assert.deepEqual(rulesOf(tool, 'einstellungen'), []);
});

test('a picked page is not checked again, its open section round is', () => {
  const page = {
    split: true,
    free: { html: '<header data-section="kopf"></header>', css: '' },
    sections: [{ id: 'kopf', name: 'kopf' }],
  };
  const state = {
    base: 'none',
    pageId: 'start',
    page,
    layoutRounds: [{ number: 1, variants: [refused('a', ['nein'])] }],
    sectionRounds: [
      {
        section: 'kopf',
        number: 3,
        alternatives: [
          {
            id: 'x',
            name: 'Neu',
            section: { id: 'kopf' },
            free: { html: '<p>x</p>', css: WIDE },
            component: { file: '/p/x.component.ts', refusals: ['nein'] },
          },
        ],
      },
    ],
  };
  const findings = roundFindingsOf({ state });
  assert.deepEqual(
    findings.map(({ round }) => round),
    ['section:kopf:3'],
  );
  assert.match(findings[0].text, /^pages\/start\/kopf-round-3\/x\.html, /u);
});

test('a round finding goes back to the agent, and after its one repair it is released with one chat line', () => {
  const finding = { rule: 'unknown-icon', key: 'round:k', round: 'layout:1', variant: 'Var a', text: 'f: t' };
  const tracker = checkTrackerOf();
  const first = turnCheckOf({
    tracker,
    userTurn: 1,
    questionErrors: [],
    refusals: [],
    findings: [],
    roundFindings: [finding],
  });
  assert.match(first.message, /Korrigiere die Runden-Datei/u);
  assert.deepEqual(first.released, []);
  const last = turnCheckOf({
    tracker,
    userTurn: 1,
    questionErrors: [],
    refusals: [],
    findings: [],
    roundFindings: [finding],
  });
  assert.equal(last.message, null);
  assert.deepEqual(last.released, ['round:k']);
  assert.match(last.giveUp[0], /„Var a“/u);
});

test('a layout variant whose design template Studio refuses gets one design-refusal finding per line, named by its file', () => {
  const refusals = ['<et-buton> ist kein SDK-Element: nimm einen Selektor aus @ethlete/components oder normales HTML'];
  const page = (component) => ({
    free: { html: '<main data-section="kopf"></main>', css: '' },
    sections: [{ id: 'kopf', name: 'kopf' }],
    component,
  });
  const state = {
    base: 'sdk',
    pageId: 'start',
    page: null,
    layoutRounds: [
      {
        number: 2,
        files: 2,
        variants: [
          {
            id: 'a',
            name: 'Var a',
            recommended: true,
            page: page({ file: '/p/pages/start/layouts-round-2/variante-a.component.ts', refusals }),
          },
          {
            id: 'b',
            name: 'Var b',
            page: page({ file: '/p/pages/start/layouts-round-2/b.component.ts', refusals }),
          },
        ],
      },
    ],
    sectionRounds: [],
  };
  const findings = roundFindingsOf({ state });
  assert.deepEqual(
    findings.map(({ rule, round, text }) => ({ rule, round, text })),
    [
      {
        rule: 'design-refusal',
        round: 'layout:2',
        text: `pages/start/layouts-round-2/a.html, Variante „Var a“: ${refusals[0]}`,
      },
      {
        rule: 'design-refusal',
        round: 'layout:2',
        text: `pages/start/layouts-round-2/b.html, Variante „Var b“: ${refusals[0]}`,
      },
    ],
  );
});

const emptyProduct = (t) => {
  const base = mkdtempSync(join(tmpdir(), 'studio-pickable-'));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const folder = join(base, '.ethlete', 'design', 'produkt-a');
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, 'product.json'), JSON.stringify({ name: 'Produkt A' }));

  return folder;
};

const startVariantOf = async (t, fault) => {
  const folder = emptyProduct(t);
  const round = join(folder, 'pages', 'start', 'layouts-round-1');
  mkdirSync(round, { recursive: true });
  const fixture = fileURLToPath(new URL('./fixtures/design-component-round/layouts-round-1', import.meta.url));
  for (const id of ['variante-a', 'variante-b']) {
    for (const type of ['html', 'css', 'json', 'component.ts']) {
      cpSync(join(fixture, `${id}.${type}`), join(round, `${id}.${type}`));
    }
  }
  const template = join(round, 'variante-a.html');
  writeFileSync(template, readFileSync(template, 'utf8').replace('</section>', `${fault}</section>`));

  return {
    state: await startStateOf(folder),
    pick: () => pickErrorOf(folder, { round: 1, id: 'variante-a' }),
  };
};

const sectionAlternativeOf = async (t, fault) => {
  const folder = emptyProduct(t);
  const [{ files, split }] = PRODUCTS;
  const alternative = (id, html, recommended) => ({
    [`pages/start/regal-round-1/${id}.json`]: JSON.stringify({ name: id, why: 'Weil.', recommended }),
    [`pages/start/regal-round-1/${id}.html`]: html,
    [`pages/start/regal-round-1/${id}.css`]: ':host { display: block; }',
  });
  await writeSplitPage(folder, {
    ...files,
    ...split,
    'pages/start/changes.json': JSON.stringify({ asked: ['regal'] }),
    ...alternative('a', `<h2>Neu</h2>${fault}`, true),
    ...alternative('b', '<h2>Anders</h2>', false),
  });

  return {
    state: await startStateOf(folder),
    pick: () =>
      adoptOption(folder, { step: 'startseite', section: 'regal', round: 1, id: 'a', pageId: 'start' }).then(
        () => null,
        (error) => error.message,
      ),
  };
};

const furtherVariantOf = async (t, fault) => {
  const folder = emptyProduct(t);
  const [{ files, split }] = PRODUCTS;
  const variant = (id, html, recommended) => ({
    [`pages/angebot/layouts-round-1/${id}.json`]: JSON.stringify({
      name: id,
      why: 'Weil.',
      recommended,
      page: { name: 'Angebot' },
    }),
    [`pages/angebot/layouts-round-1/${id}.html`]: `<section data-section="preise" data-name="Preise">${html}</section>`,
    [`pages/angebot/layouts-round-1/${id}.css`]: '.neu { display: block; }',
  });
  await writeSplitPage(folder, {
    ...files,
    ...split,
    ...variant('a', `<h1>Neu</h1>${fault}`, true),
    ...variant('b', '<h1>Anders</h1>', false),
  });

  return {
    state: await startStateOf(folder, { pageId: 'angebot' }),
    pick: () => pickErrorOf(folder, { round: 1, id: 'a', pageId: 'angebot' }),
  };
};

test('a variant that is not drawn or cannot be picked goes with its line, one with a small fault stays', async (t) => {
  const cases = [
    ['start variant, unknown element', startVariantOf, '<et-buton>Los</et-buton>', true],
    ['start variant, unknown icon', startVariantOf, '<studio-icon name="gibtsnicht"></studio-icon>', true],
    ['start variant, missing data set', startVariantOf, '@for (x of gibts(); track x) {<p>{{ x }}</p>}', true],
    ['start variant, broken template', startVariantOf, '<div>', false],
    ['further page variant, unknown element', furtherVariantOf, '<et-buton>Los</et-buton>', true],
    [
      'further page variant, missing data set',
      furtherVariantOf,
      '@for (x of gibts(); track x) {<p>{{ x }}</p>}',
      false,
    ],
    ['section alternative, unknown element', sectionAlternativeOf, '<et-buton>Los</et-buton>', false],
    ['section alternative, unknown name', sectionAlternativeOf, '<p>{{ fehlt }}</p>', false],
    ['section alternative, unknown icon', sectionAlternativeOf, '<studio-icon name="gibtsnicht"></studio-icon>', true],
  ];
  for (const [what, productOf, fault, pickable] of cases) {
    const { state, pick } = await productOf(t, fault);
    const findings = roundFindingsOf({ state: { ...state, icons: { svgKey: 'set' }, iconSvgs: { set: {} } } });
    const [line] = roundGaveUpLinesOf(findings.filter(({ variant }) => variant));
    assert.ok(line, `${what}: the fault is found`);
    const stays = what.endsWith('unknown icon');
    assert.equal(line.includes('ist nicht dabei'), !stays, `${what}: ${line}`);
    assert.doesNotMatch(line, /Schreib|Nimm|trotzdem/u, what);
    const left = withoutFailedOf(state, findings);
    const options = [
      ...left.layoutRounds.flatMap((one) => one.variants),
      ...left.sectionRounds.flatMap((one) => one.alternatives),
    ];
    assert.equal(
      options.some(({ name }) => name === findings.find(({ variant }) => variant).variant),
      stays,
      `${what}: shown`,
    );
    const refused = await pick();
    assert.equal(refused === null, pickable, `${what}: ${refused}`);
  }
});

test('a round recommends an option that is drawn, of a page as of a section', () => {
  const [good, bad] = [{}, { error: 'Fehler' }];
  const cases = [
    ['the planned one is drawn', [good, bad, good], {}, 'a'],
    ['the planned one is not drawn', [bad, bad, good], {}, 'c'],
    ['none is drawn', [bad, bad, bad], {}, null],
    ['the planned one is in work', [bad, good, good], { a: true }, 'a'],
    ['another one is in work', [bad, good, good], { c: true }, null],
  ];
  for (const [what, components, inWork, expected] of cases) {
    const options = components.map((component, at) => {
      const id = 'abc'[at];

      return { id, recommended: !at, inWork: !!inWork[id], component };
    });
    const state = withDrawnRecommendationsOf({
      layoutRounds: [{ variants: options.map(({ component, ...one }) => ({ ...one, page: { component } })) }],
      sectionRounds: [{ alternatives: options }],
    });
    for (const shown of [state.layoutRounds[0].variants, state.sectionRounds[0].alternatives]) {
      const marked = shown.filter(({ recommended }) => recommended).map(({ id }) => id);
      assert.deepEqual(marked, expected ? [expected] : [], what);
      assert.equal(recommendedOf(shown)?.id ?? null, expected, what);
    }
  }
  const single = withDrawnRecommendationsOf({ layoutRounds: [{ variants: [{ id: 'a', recommended: false }] }] });
  assert.equal(single.layoutRounds[0].variants[0].recommended, false, 'a round without a recommendation gets none');
});

test('a field the data lacks is named before the pick, with the file, for a page variant and a section alternative', () => {
  const html = '<main data-section="list">@for (one of titel(); track $index) {<p>{{ one.woche }}</p>}</main>';
  const setOf = (fields) => ({ id: 'titel', fields, images: [] });
  const findingsOf = (own) => {
    const variant = { id: 'a', name: 'A', recommended: true, page: { free: { html }, component: { dataSets: own } } };
    const round = { number: 2, files: 2, variants: [variant, { ...variant, id: 'b', recommended: false }] };
    const alternative = { id: 'c', name: 'C', recommended: true, free: { html }, component: { dataSets: own } };
    const dataSets = [setOf({ name: 'Name' })];
    const section = { section: 'list', number: 1, files: 1, alternatives: [alternative] };

    return [
      ...roundFindingsOf({ state: { dataSets, layoutRounds: [round] } }),
      ...roundFindingsOf({ state: { dataSets, page: { sections: [{ id: 'list' }] }, sectionRounds: [section] } }),
    ];
  };
  const found = findingsOf([]);
  assert.deepEqual(
    found.map(({ rule }) => rule),
    ['data-field', 'data-field', 'data-field'],
  );
  assert.match(found[0].text, /^pages\/start\/layouts-round-2\/a\.html, .*"woche", data\/titel\.json/u);
  assert.match(found[2].text, /^pages\/start\/list-round-1\/c\.html, /u);
  assert.deepEqual(findingsOf([setOf({ woche: 'Woche' })]), []);
});

test('a field shown as a picture counts without a listing when each of its rows holds an asset id', () => {
  const html =
    '<main data-section="list">@for (one of titel(); track $index) {<studio-media kind="video" [asset]="one.film" purpose="Film" aspect="16:9"></studio-media>}</main>';
  const findingsOf = (rows) => {
    const dataSets = [{ id: 'titel', fields: { film: 'Film' }, images: [], rows }];
    const variant = { id: 'a', name: 'A', recommended: true, page: { free: { html }, component: {} } };
    const variants = [variant, { ...variant, id: 'b', recommended: false }];

    return roundFindingsOf({ state: { dataSets, layoutRounds: [{ number: 1, files: 2, variants }] } });
  };
  assert.deepEqual(findingsOf([{ film: 'clip-1' }, { film: '' }]), []);
  assert.equal(findingsOf([{ film: 'Ein Film' }]).length, 2);
});

test('the chat names what the person sees wrong in a variant, once each, and stays silent on what only Studio needs', () => {
  const linesOf = (html) => {
    const variant = (id) => ({ id, name: id.toUpperCase(), recommended: id === 'a', page: { free: { html } } });
    const state = {
      pages: [{ id: 'start' }, { id: 'kontakt' }],
      icons: { svgKey: 'set' },
      iconSvgs: { set: {} },
      dataSets: [{ id: 'termine', fields: { tag: 'Tag' }, images: [] }],
      layoutRounds: [{ number: 1, files: 2, variants: [variant('a'), variant('b')] }],
    };
    const findings = roundFindingsOf({ state }).filter(({ variant: name }) => name === 'A');
    const unseen = markFindingsOf({
      pageId: 'start',
      round: 1,
      variant: variant('a'),
      refused: [{ mark: 'Termin', reason: 'steht nur einmal' }],
    });
    assert.equal(unseen.length, 1);

    return roundGaveUpLinesOf([...findings, ...unseen]);
  };

  assert.deepEqual(linesOf('<main data-section="liste"><p>Text</p></main>'), []);
  assert.deepEqual(
    linesOf(
      '<main data-section="liste"><studio-icon name="x"></studio-icon><studio-icon name="y"></studio-icon>' +
        '@for (one of termine(); track $index) {<p>{{ one.ort }}</p>}</main>',
    ),
    ['In „A“ fehlt an einer Stelle der Inhalt und fehlt ein Icon.'],
  );
});

for (const { id, only, other } of [
  { id: 'fahrplan', only: 'phone', other: 'eine Abfahrt ohne Gleis' },
  { id: 'imkerei', only: 'desktop', other: 'ein Glas ohne Preis' },
]) {
  test(`${id}: all findings of a message go back together once, then what is left is told and blocks nothing`, () => {
    const tracker = checkTrackerOf();
    const file = `pages/start/${id}-round-1/a`;
    const about = { round: `section:${id}:1`, variant: id };
    const size = {
      ...about,
      rule: 'other-size',
      reason: 'ändert sich mehr',
      key: `round:${file}:other-size`,
      text: only,
    };
    const field = { ...about, rule: 'data-field', reason: 'fehlt der Inhalt', key: `round:${file}:data`, text: other };
    const check = (userTurn, roundFindings) =>
      turnCheckOf({ tracker, userTurn, questionErrors: [], refusals: [], findings: [], roundFindings });

    const { message, released } = check(1, [size, field]);
    assert.ok(message.includes(only) && message.includes(other));
    assert.deepEqual(released, []);
    const fresh = { ...field, key: `${field.key}:neu` };
    const left = check(1, [size, fresh]);
    assert.deepEqual([left.message, left.released], [null, [size.key, fresh.key]]);
    assert.deepEqual(left.giveUp, [`In „${id}“ ändert sich mehr und fehlt der Inhalt.`]);
    assert.ok(![size, fresh].some(isFailure), 'the change stays on offer');
    assert.ok(check(2, [{ ...field, key: `${field.key}:zwei` }]).message, 'the next message has its own repair');
  });
}
