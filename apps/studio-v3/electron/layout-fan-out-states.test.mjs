import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { TEST_LIMIT_MS, announcements, studioWith, until, workersOf } from './fixtures/fan-out-studio.mjs';

const IDS = ['kopfleiste', 'pille', 'seitenleiste'];
const PAGE = { width: 8, height: 1200 };
const NAME = 'Falscher Zustand';
const GOOD = '<page data-drawing="Teil offen" data-press="auf"></page>';
const undrawnOf = (device) => ({
  device,
  kind: 'not-drawn',
  sectionId: null,
  element: 'Seite',
  text: 'boom',
  numbers: {},
});
const conditionIn = (state, id) =>
  state.layoutRounds[0].variants.find((variant) => variant.id === id)?.page.component.condition;
const isWrong = (condition) => condition?.press?.[0] === 'falsch';

const UNSHOWN = 'zeigt Studio nicht';
const UNREADABLE = {
  'whose tags do not close': '<page data-drawing="Offen" data-press="auf"></div>',
  'with a broken expression and no name': '<page><p>{{ auf( }}</p></page>',
};

const PRODUCTS = {
  tischlerei: '<main data-section="anfrage"><h1>Tisch nach Maß</h1><button id="auf">Maße</button></main>',
  lagerleitstand: '<section data-section="tore"><h2>Tor 4</h2><button id="auf">Schicht</button></section>',
};
const FAULTS = {
  'is invalid': { wrong: `<page data-drawing="${NAME}"><p [a]="fort"></p></page>`, reason: /keinen festen Wert/u },
  'cannot be drawn': { wrong: `<page data-drawing="${NAME}" data-press="falsch"></page>`, reason: /boom/u },
  'throws while it is rendered': {
    wrong: `<page data-drawing="${NAME}" data-press="falsch"></page>`,
    reason: /kaputt/u,
    throws: true,
  },
};

/** The first round of a product whose three variants are `html` with `drawings`, once it is announced. */
const announcedOf = async (t, { html, drawings, throws = false }) => {
  const studio = await studioWith({
    fixture: fileURLToPath(new URL('./fixtures/b1958-test-5/', import.meta.url)),
    renderCheck: async (state, _number, id, { shotDir }) => ({
      findings: isWrong(conditionIn(state, id)) ? [undrawnOf('desktop')] : [],
      shots: [{ device: 'desktop', ...PAGE, path: join(shotDir, `${id}.png`) }],
    }),
    window: {
      savePng: (path) => writeFile(path, 'PNG'),
      renderBitmaps: async (state, _number, id, { device }) => {
        const condition = conditionIn(state, id);
        if (throws && isWrong(condition)) throw new Error('kaputt');
        const bitmap = Buffer.alloc(PAGE.width * PAGE.height * 4, condition?.press ? 200 : 10);

        return { shots: [{ device, ...PAGE, bitmap }], findings: isWrong(condition) ? [undrawnOf(device)] : [] };
      },
    },
  });
  t.after(() => studio.close());
  await writeFile(join(studio.dir, 'drawings.json'), JSON.stringify(drawings));
  const drafts = Object.fromEntries(IDS.map((id) => [id, [html, html.replace('</', '!</')]]));
  await writeFile(join(studio.dir, 'drafts.json'), JSON.stringify(drafts));
  await studio.call('product:watch', studio.request);
  await studio.call('chat:send', {
    ...studio.request,
    text: 'Zeichne',
    step: 'startseite',
    context: null,
    contextSection: null,
    commentIds: [],
  });
  await studio.open('parent-1');
  await until(async () => workersOf(await studio.launches()).length === 3, 'the drawers');
  await Promise.all(IDS.flatMap((id) => [1, 2, 3].map((n) => studio.open(`${id}-${n}`))));
  await until(() => announcements(studio.events).length === 1, 'the announcement');

  return studio;
};
const looksOf = async (studio, id) => (await studio.turns()).filter(({ variant }) => variant === id).slice(1);
const pickOf = (studio) =>
  studio.call('option:adopt', { ...studio.request, step: 'startseite', round: 1, id: 'pille', text: 'Pille.' });
const textIn = (dir, path) => readFile(join(dir, path), 'utf8').catch(() => null);

for (const [product, html] of Object.entries(PRODUCTS)) {
  for (const [what, { wrong, reason, throws = false }] of Object.entries(FAULTS))
    for (const isFirst of throws ? [false] : [false, true])
      test(
        `${product}: a ${isFirst ? 'first' : 'later'} state that ${what} is told once and leaves the page`,
        { timeout: TEST_LIMIT_MS },
        async (t) => {
          const drawings = (isFirst ? [wrong, GOOD] : ['<page data-drawing="Ruhe"></page>', GOOD, wrong]).join('\n');
          const studio = await announcedOf(t, { html, drawings, throws });

          for (const id of IDS) {
            const [look, ...later] = await looksOf(studio, id);
            assert.equal(look.text.split(`„${NAME}“`).length, 2, look.text);
            assert.match(look.text, reason);
            assert.match(look.text, /So sieht deine Variante gerendert aus/u);
            assert.doesNotMatch(look.text, /nicht übernommen/u);
            for (const { text } of later) assert.doesNotMatch(text, new RegExp(NAME, 'u'));
            const left = await textIn(studio.roundDir, `${id}.drawings.html`);
            assert.ok(left.includes(GOOD) && !left.includes(NAME), left);
            assert.match(await textIn(studio.roundDir, `${id}.html`), /!<\//u);
          }
          await pickOf(studio);
          assert.match(await textIn(studio.folder, 'pages/start/page.drawings.html'), /Teil offen/u);
        },
      );

  for (const [what, drawings] of Object.entries(UNREADABLE))
    test(`${product}: drawings ${what} are told once and leave the page`, { timeout: TEST_LIMIT_MS }, async (t) => {
      const studio = await announcedOf(t, { html, drawings });

      for (const id of IDS) {
        const [look, ...later] = await looksOf(studio, id);
        assert.equal(look.text.split(UNSHOWN).length, 2, look.text);
        assert.doesNotMatch(look.text, /nicht übernommen/u);
        for (const { text } of later) assert.ok(!text.includes(UNSHOWN), text);
        assert.equal(await textIn(studio.roundDir, `${id}.drawings.html`), null);
        assert.match(await textIn(studio.roundDir, `${id}.html`), /!<\//u);
      }
      await pickOf(studio);
      assert.ok(await textIn(studio.folder, 'pages/start/page.html'));
      assert.equal(await textIn(studio.folder, 'pages/start/page.drawings.html'), null);
    });
}
