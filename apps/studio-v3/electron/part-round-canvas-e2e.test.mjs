import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { BOTH, CLUB, element, openProduct, SHOP } from './fixtures/further-canvas.mjs';

const partsFile = (id, record) => JSON.stringify({ parts: { [id]: record }, settledAt: {} });

const CASES = [
  {
    name: 'shop',
    part: { id: 'kaufen', name: 'Kaufknopf', kind: 'button', appearance: { variant: 'filled', size: 'md' } },
    looks: [
      { variant: 'tonal', size: 'md' },
      { variant: 'outline', size: 'xl' },
      { variant: 'filled', size: 'sm' },
    ],
    files: {
      ...SHOP,
      ...element('regal', {
        tag: 'section',
        html: '<h2>{{ titel() }}</h2><p>Huila, 14 Euro</p><studio-part ref="kaufen">In den Korb</studio-part>',
        css: SHOP['elements/regal/regal.css'],
        source: SHOP['elements/regal/regal.component.ts'],
      }),
      ...element('fuss', {
        tag: 'footer',
        html: '<p>Versand ab 39 Euro frei</p><studio-part ref="kaufen">Gutschein kaufen</studio-part>',
        css: SHOP['elements/fuss/fuss.css'],
      }),
      'pages/team/content.html':
        '<section class="leute" data-section="leute" data-name="Leute"><h1>Wir rösten</h1><studio-part ref="kaufen">Kurs buchen</studio-part></section>',
      'pages/team/content.component.ts': 'export class Inhalt {}',
    },
    start: { section: 'regal', text: 'Huila, 14 Euro', uses: 2 },
    team: { section: 'leute', text: 'Wir rösten', uses: 2 },
  },
  {
    name: 'club',
    part: { id: 'tafel', name: 'Tafel', kind: 'card', appearance: { variant: 'outlined' } },
    looks: [
      { variant: 'filled' },
      { variant: 'outlined', '--et-card-border-radius': '32px' },
      { variant: 'elevated', '--et-card-border-radius': '0px' },
    ],
    files: {
      ...CLUB,
      ...element('spieltag', {
        tag: 'section',
        html: '<h1>Spieltag</h1><studio-part ref="tafel"><p>Gegen Nord, Samstag um 15 Uhr</p></studio-part>',
        css: CLUB['elements/spieltag/spieltag.css'],
      }),
      ...element('fuss', {
        tag: 'footer',
        html: '<studio-part ref="tafel"><p>Am Hafen 3</p></studio-part>',
        css: CLUB['elements/fuss/fuss.css'],
      }),
      'pages/team/content.html':
        '<section class="kader" data-section="kader" data-name="Kader"><h1>Der Kader</h1><studio-part ref="tafel"><p>Tor: Mika</p></studio-part></section>',
    },
    start: { section: 'spieltag', text: 'Gegen Nord', uses: 2 },
    team: { section: 'kader', text: 'Der Kader', uses: 2 },
  },
];

const OPTIONS = ['a', 'b', 'c'];

/** What a person sees in `frameId`: its height, the shown sections, their text, and the look of each shown `part`. */
const seenIn = (canvas, { frameId, part }) =>
  canvas.locator(`[data-frame-box="${frameId}"]`).evaluate((frame, id) => {
    const isShown = (node) => node.getClientRects().length && getComputedStyle(node).visibility === 'visible';

    return {
      ready: !!frame.querySelector('[data-ready] [data-design-host]'),
      height: frame.getBoundingClientRect().height,
      sections: [...frame.querySelectorAll('[data-section]')].filter(isShown).map((node) => node.dataset.section),
      text: frame.innerText,
      looks: [...frame.querySelectorAll(`[data-part-id="${id}"]`)].filter(isShown).map((node) => {
        const style = getComputedStyle(node);

        return [
          style.backgroundColor,
          style.borderRadius,
          style.borderTopWidth,
          style.borderTopColor,
          style.boxShadow,
          style.paddingLeft,
          style.minHeight,
        ].join(' | ');
      }),
    };
  }, part);

for (const { name, part, looks, files, start, team } of CASES) {
  test(
    `the proposals of a component round show the page's own section, each in its look (${name})`,
    { timeout: 420_000 },
    async (t) => {
      const { id, ...record } = part;
      const app = await openProduct(t, { ...files, 'parts.json': partsFile(id, record) });
      const { page, product, canvas } = app;
      await app.shows(start.text);
      const folder = join(product, 'parts', id);
      await mkdir(folder, { recursive: true });
      await writeFile(
        join(folder, 'round-1.json'),
        JSON.stringify({
          note: 'Anderer Auftritt',
          replies: ['Ruhiger'],
          alternatives: looks.map((appearance, index) => ({
            id: OPTIONS[index],
            name: `Fassung ${index + 1}`,
            why: 'Weil.',
            recommended: !index,
            appearance,
          })),
        }),
      );
      const rows = () => page.locator(`et-tree .et-tree-node-label [title="${record.name}"]`).count();
      const roundOn = async ({ section, text }) => {
        const seen = {};
        for (const device of BOTH) {
          for (const option of OPTIONS) {
            const frameId = `part:${id}:r1:${option}:${device}`;
            seen[`${option} ${device}`] = await waitFor(
              async () => {
                const read = await seenIn(canvas(), { frameId, part: id });

                return read.ready && read.text.includes(text) && read.looks.length ? read : null;
              },
              `${frameId} shows „${text}“`,
              30_000,
            );
          }
          const shown = OPTIONS.map((option) => seen[`${option} ${device}`]);
          for (const read of shown) {
            assert.deepEqual(read.sections, [section]);
            assert.ok(read.height > 40, `${device} is ${read.height} high`);
          }
          assert.equal(new Set(shown.map((read) => read.looks[0])).size, OPTIONS.length, `three looks on ${device}`);
        }

        return seen;
      };
      const shoot = async (label) => {
        await page.getByRole('button', { name: 'Einpassen' }).click();
        await page.waitForTimeout(800);
        await app.shot(`${name}-${label}`);
        for (const device of BOTH) {
          await page.evaluate(
            ({ x, y }) => {
              const view = window.ng.getComponent(document.querySelector('et-canvas'));
              view.scale.set(1);
              view.tx.set(x);
              view.ty.set(y);
            },
            { x: 0, y: 0 },
          );
          await page.waitForTimeout(300);
          const box = await canvas().locator(`[data-frame-box="part:${id}:r1:a:${device}"]`).boundingBox();
          const at = await page.locator('et-canvas').boundingBox();
          await page.evaluate(
            ({ x, y }) => {
              const view = window.ng.getComponent(document.querySelector('et-canvas'));
              view.tx.set(x);
              view.ty.set(y);
            },
            { x: at.x + 40 - box.x, y: at.y + 120 - box.y },
          );
          await page.waitForTimeout(500);
          await app.shot(`${name}-${label}-${device}`);
        }
      };

      await roundOn(start);
      assert.equal(await rows(), 2, 'the open round has a row under the page, beside the one in Teile');
      await shoot('start');
      await app.open('Team', team.text);
      await roundOn(team);
      await shoot('team');
      await app.open('Startseite', start.text);
      const seen = await roundOn(start);

      await page.getByRole('button', { name: 'Einpassen' }).click();
      await page.waitForTimeout(800);
      await page.locator(`[data-chip="part:${id}:r1:b:desktop"] [role="button"]`).click();
      await page.getByRole('button', { name: 'Übernehmen', exact: true }).click();
      const carriesOn = async (use) => {
        for (const device of BOTH) {
          const want = Array(use.uses).fill(seen[`b ${device}`].looks[0]);
          await waitFor(
            async () => {
              const { looks: now, text } = await seenIn(canvas(), { frameId: `page:${device}`, part: id });

              return text.includes(use.text) && JSON.stringify(now) === JSON.stringify(want);
            },
            `every use on ${use.section} ${device} carries the picked look`,
            30_000,
          );
        }
      };
      await carriesOn(start);
      await waitFor(
        async () => (await canvas().locator('[data-frame-box^="part:"]').count()) === 0,
        'the round closes',
        30_000,
      );
      await app.shot(`${name}-picked`);
      assert.equal(await rows(), 1, 'the component stands once in the explorer');
      await app.open('Team', team.text);
      await carriesOn(team);
    },
  );
}
