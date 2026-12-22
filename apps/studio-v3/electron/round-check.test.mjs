import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { roundFindingsOf, withRoundsInWorkOf } from './round-check.mjs';
import { checkTrackerOf, turnCheckOf } from './turn-check.mjs';

const section = (id, css, area) => ({ id, name: id, purpose: 'p', why: 'w', html: '<p class="a">x</p>', css, area });
const variant = (id, sections) => ({ id, name: `Var ${id}`, why: 'w', recommended: id === 'a', page: { sections } });
const WIDE = '.a { width: 100vw; }';

test('a start page layout round of free pages gets no markup finding: only its rendered check judges it', () => {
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
  assert.deepEqual(roundFindingsOf({ state, knownEtVars: null }), []);
  assert.deepEqual(
    roundFindingsOf({
      state: { ...state, layoutRounds: [{ number: 1, files: 1, variants: [free('a')] }] },
      knownEtVars: null,
    }).map(({ rule }) => rule),
    ['round-size'],
  );
});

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
  const findings = roundFindingsOf({ state, knownEtVars: null });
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

test('a further page round checks only its own main sections, never the frame of the start page', () => {
  const state = {
    base: 'none',
    pageId: 'spiele',
    page: null,
    layoutRounds: [{ number: 1, variants: [variant('a', [section('kopf', WIDE, 'top'), section('liste', '')])] }],
    sectionRounds: [],
  };
  assert.deepEqual(roundFindingsOf({ state, knownEtVars: null }), []);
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
  const findings = roundFindingsOf({ state, knownEtVars: null });
  assert.deepEqual(
    findings.map(({ round }) => round),
    ['section:kopf:3'],
  );
  assert.match(findings[0].text, /^pages\/start\/kopf-round-3\/x\.html, /u);
});

test('a round finding goes back to the agent, and after the asks run out it is released with one chat line', () => {
  const finding = { rule: 'viewport-width', key: 'round:k', round: 'layout:1', variant: 'Var a', text: 'f: t' };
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
  turnCheckOf({ tracker, userTurn: 1, questionErrors: [], refusals: [], findings: [], roundFindings: [finding] });
  turnCheckOf({ tracker, userTurn: 1, questionErrors: [], refusals: [], findings: [], roundFindings: [finding] });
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

test('a further page layout round names a part without a parts.json entry and a missing data set before the pick', () => {
  const body = {
    id: 'buehne',
    name: 'Bühne',
    purpose: 'p',
    why: 'w',
    html: '<section><studio-part ref="main-cta">Los</studio-part><studio-repeat set="news"><p><studio-field name="title"></p></studio-repeat></section>',
    css: '',
  };
  const state = {
    base: 'none',
    pageId: 'spiele',
    page: null,
    layoutRounds: [{ number: 1, variants: [variant('a', [body])] }],
    sectionRounds: [],
  };
  assert.deepEqual(
    roundFindingsOf({ state, knownEtVars: null }).map((finding) => finding.text),
    [
      'pages/spiele/layouts-round-1/a.json, Variante „Var a“: parts.json braucht einen Eintrag für das Teil "main-cta"',
      'pages/spiele/layouts-round-1/a.json, Variante „Var a“: Abschnitt "buehne" wiederholt den Datensatz "news", es fehlt data/news.json',
    ],
  );

  const written = {
    ...state,
    parts: [{ id: 'main-cta', kind: 'button' }],
    dataSets: [{ id: 'news', fields: { title: 'Titel' }, rows: [] }],
  };
  assert.deepEqual(roundFindingsOf({ state: written, knownEtVars: null }), []);
});

test('a free layout variant whose phone bar drifts from its desktop nav gets a nav-twin finding naming its file', () => {
  const html = readFileSync(new URL('./fixtures/b1989-per-breakpoint/page.html', import.meta.url), 'utf8');
  const free = (id, markup) => ({
    id,
    name: `Var ${id}`,
    why: 'w',
    recommended: id === 'a',
    page: { free: { html: markup, css: '' }, sections: [{ id: 'kopfzeile', name: 'Kopfzeile' }] },
  });
  const state = {
    base: 'sdk',
    pageId: 'start',
    page: null,
    layoutRounds: [
      {
        number: 1,
        files: 2,
        variants: [free('a', html), free('b', html.replace('<span>Themen</span>', '<span>Ideen</span>'))],
      },
    ],
    sectionRounds: [],
  };
  const findings = roundFindingsOf({ state, knownEtVars: null });
  assert.deepEqual(
    findings.map(({ rule, round, variant }) => [rule, round, variant]),
    [['nav-twin', 'layout:1', 'Var b']],
  );
  assert.match(
    findings[0].text,
    /^pages\/start\/layouts-round-1\/b\.html, Variante „Var b“: .*nur Desktop „Themen“; nur Mobil „Ideen“/u,
  );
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
            page: page({ file: '/p/pages/start/layouts-round-2/b/page.component.ts', refusals }),
          },
        ],
      },
    ],
    sectionRounds: [],
  };
  const findings = roundFindingsOf({ state, knownEtVars: null });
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
        text: `pages/start/layouts-round-2/b/page.component.html, Variante „Var b“: ${refusals[0]}`,
      },
    ],
  );
});
