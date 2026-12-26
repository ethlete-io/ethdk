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
  lastStart,
  studioWith,
  until,
} from './fixtures/fan-out-studio.mjs';
import { draftOf, lookedRoundOf } from './fixtures/looked-round.mjs';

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
        (await readdir(studio.roundDir, { recursive: true })).filter((name) => name.includes('pille')),
        [],
        'no file of it stays, also not its class',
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
