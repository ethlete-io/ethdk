import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { chmod, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { waitFor } from './fixtures/canvas-app.mjs';
import { pageRowIn, sectionRowsIn } from './fixtures/explorer-rows.mjs';
import { PICKS, writeSectionPick } from './fixtures/section-pick.mjs';
import { BOTH, chipSettled, openProduct, writeRound } from './fixtures/split-canvas.mjs';

const WISH = 'Entwirf neue Abschnitte für die Startseite.';
const ROUND_DIR = 'pages/start/new-sections-round-1';
const fakeAgent = fileURLToPath(new URL('../e2e/fake-agent.mjs', import.meta.url));

const PLACES = {
  lagerleitstand: ['kennzahlen', 'auftraege', 'einzelheit'],
  tischlerei: ['auftakt', 'leistungen', 'fragen'],
};

const PROPOSALS = [
  { key: 'a', name: 'Neu Eins', color: '250 215 120' },
  { key: 'b', name: 'Neu Zwei', color: '190 225 200' },
  { key: 'c', name: 'Neu Drei', color: '225 200 240' },
];

const sectionIdOf = (key) => `neu-${key}`;

const roundOf = (places) =>
  Object.fromEntries(
    PROPOSALS.map(({ key, name, color }, index) => [
      key,
      {
        files: {
          html: `<h2>${name}</h2><p>Ein Vorschlag mit eigenem Platz auf der Seite.</p>`,
          css: `:host { display: block; padding: 32px 24px; background: rgb(${color}); color: rgb(30 30 30); } h2 { margin: 0 0 8px; font-size: 32px; } p { margin: 0; font-size: 18px; }`,
        },
        section: { id: sectionIdOf(key), name, after: places[index] },
      },
    ]),
  );

const agentOf = async (t, proposals) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-take-agent-'));
  const [bin, scriptPath] = ['bin', 'script.json'].map((name) => join(dir, name));
  await mkdir(bin);
  await writeFile(join(bin, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${fakeAgent}" "$@"\n`);
  await chmod(join(bin, 'claude'), 0o755);
  const gate = join(dir, 'fertig');
  const files = Object.fromEntries(
    Object.entries(proposals).flatMap(([key, { files, section }]) => [
      ...Object.entries(files).map(([ending, text]) => [`${ROUND_DIR}/${key}.${ending}`, text]),
      [`${ROUND_DIR}/${key}.json`, JSON.stringify({ name: section.name, why: 'Weil.', section })],
    ]),
  );
  const drawnFirst = Object.fromEntries(Object.entries(files).filter(([path]) => path.startsWith(`${ROUND_DIR}/a.`)));
  await writeFile(
    scriptPath,
    JSON.stringify([
      { when: WISH, steps: [{ files: drawnFirst }], gate, files, say: 'Gezeichnet.' },
      { when: 'eingefügt', say: 'Gut.', files: {} },
    ]),
  );
  const previous = { ...process.env };
  Object.assign(process.env, {
    PATH: [bin, process.env.PATH].join(delimiter),
    FAKE_AGENT_PROJECT: dir,
    FAKE_AGENT_SCRIPT: scriptPath,
    STUDIO_V3_RECORD: '',
  });
  t.after(async () => {
    process.env = previous;
    await rm(dir, { recursive: true, force: true });
  });

  return () => writeFile(gate, '');
};

const splitFilesOf = async (t, one) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-take-product-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await writeSectionPick(dir, one, { named: true });
  const paths = (await readdir(dir, { recursive: true, withFileTypes: true }))
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name).slice(dir.length + 1))
    .filter((path) => /^(?:elements|components|data|assets)\/|^pages\/start\/page\.|^parts\.json$/u.test(path));

  return Object.fromEntries(
    await Promise.all(paths.map(async (path) => [path, await readFile(join(dir, path), 'utf8')])),
  );
};

/** Per device the shown sections of the page in document order, with their boxes on the screen and their heights in page px. */
const pagesOf = (canvas) =>
  canvas.locator('body').evaluate((body, devices) => {
    const sectionsIn = (frame) => {
      const zoom = frame ? frame.getBoundingClientRect().width / frame.offsetWidth : 1;

      return [...(frame?.querySelectorAll('[data-section]') ?? [])]
        .filter((element) => element.getClientRects().length && getComputedStyle(element).visibility === 'visible')
        .map((element) => {
          const box = element.getBoundingClientRect().toJSON();

          return {
            id: element.dataset.section,
            shared: element.hasAttribute('data-shared'),
            box,
            pageHeight: box.height / zoom,
          };
        });
    };

    return Object.fromEntries(
      devices.map((device) => [device, sectionsIn(body.querySelector(`[data-frame-box="page:${device}"]`))]),
    );
  }, BOTH);

const overlapOf = (one, other) =>
  Math.min(one.right, other.right) - Math.max(one.left, other.left) > 1 &&
  Math.min(one.bottom, other.bottom) - Math.max(one.top, other.top) > 1;

const selectedRowIn = (page, tree) =>
  page.locator(`et-tree[aria-label="${tree}"] [role="treeitem"][aria-selected="true"]`);

for (const one of PICKS) {
  const { name } = one;
  const places = PLACES[name];

  test(
    `${name}: two of three proposals for new sections are taken in the window, an undo opens the second again`,
    { timeout: 270_000 },
    async (t) => {
      const files = await splitFilesOf(t, one);
      const finishDrawing = await agentOf(t, roundOf(places));
      const app = await openProduct(t, files);
      const { page, canvas, framesOf, errors } = app;
      await page.setViewportSize({ width: 2400, height: 1500 });

      const tools = page.getByRole('button', { name: 'Durch etwas anderes ersetzen', exact: true });
      const pageIsMarked = async () => {
        await selectedRowIn(page, 'Seiten').filter({ hasText: 'Startseite' }).waitFor();
        assert.equal(await selectedRowIn(page, 'Aufbau').count(), 0);
        assert.equal(await page.getByText(/^Im Kontext: Startseite(?: \([^)]*\))?$/u).count(), 1);
        for (const name of ['Nach oben', 'Weglassen', 'Durch etwas anderes ersetzen']) {
          assert.equal(await page.getByRole('button', { name, exact: true }).count(), 0);
        }
      };
      const fit = () => page.getByRole('button', { name: 'Einpassen' }).click();
      const takeButton = page.getByRole('button', { name: 'Einfügen', exact: true });
      const chipOf = (key) => `new:new-sections:r1:${key}:desktop`;
      const select = async (key) => {
        await fit();
        await chipSettled(app, chipOf(key));
        await page.locator(`[data-chip="${chipOf(key)}"] [role="button"]`).click();
        await takeButton.waitFor();
      };
      const openKeys = async () =>
        [
          ...new Set((await framesOf()).flatMap(({ id }) => /^new:new-sections:r1:([^:]+):/u.exec(id)?.[1] ?? [])),
        ].sort();

      const before = {};
      const standsAs = async (taken, open, shot) => {
        const expected = Object.fromEntries(
          BOTH.map((device) => {
            const ids = before[device].map(({ id }) => id);
            for (const key of taken) {
              const { after } = roundOf(places)[key].section;
              ids.splice(ids.indexOf(after) + 1, 0, sectionIdOf(key));
            }

            return [device, ids];
          }),
        );
        const pages = await waitFor(
          async () => {
            const now = await pagesOf(canvas());
            const frames = await framesOf();
            const isThere = BOTH.every(
              (device) =>
                now[device].map(({ id }) => id).join() === expected[device].join() &&
                open.every((key) =>
                  frames.some((frame) => frame.id === `new:new-sections:r1:${key}:${device}` && frame.ready),
                ),
            );

            return isThere && (await openKeys()).join() === open.join() ? now : null;
          },
          `${shot}: the page has ${expected.desktop.join()} and the proposals ${open.join()} are open`,
          30_000,
        ).catch(async (error) => {
          await app.shot(`${name}-${shot}-error`);
          const seen = await pagesOf(canvas());
          throw new Error(
            `${error.message}; desktop ${seen.desktop.map(({ id }) => id)}; phone ${seen.phone.map(({ id }) => id)}; open ${await openKeys()}`,
          );
        });
        await fit();
        await chipSettled(app, open.length ? chipOf(open[0]) : 'page:desktop').catch(() => undefined);
        await app.shot(`${name}-${shot}`);
        for (const device of BOTH) {
          for (const key of taken) {
            const its = pages[device].find(({ id }) => id === sectionIdOf(key));
            assert.ok(its.pageHeight > 40, `${sectionIdOf(key)} has a height on ${device}: ${its.pageHeight}`);
            for (const other of pages[device]) {
              if (other === its || other.shared) continue;
              assert.ok(!overlapOf(its.box, other.box), `${sectionIdOf(key)} overlaps ${other.id} on ${device}`);
            }
          }
        }
        for (const { key, name: label } of PROPOSALS) {
          const rows = await sectionRowsIn(page, label).count();
          assert.equal(rows, taken.includes(key) ? 1 : 0, `${label} in the tree`);
        }
        for (const frame of await framesOf()) {
          const key = /^new:new-sections:r1:([^:]+):/u.exec(frame.id)?.[1];
          if (key) assert.match(frame.text, new RegExp(PROPOSALS.find((its) => its.key === key).name, 'u'));
        }
      };

      const painted = await waitFor(async () => {
        const now = await pagesOf(canvas());

        return BOTH.every((device) => places.every((id) => now[device].some((section) => section.id === id))) && now;
      }, 'the page paints');
      Object.assign(before, painted);
      const old = await canvas()
        .locator(`[data-frame-box="page:desktop"] [data-section="${one.section}"]`)
        .getAttribute('data-name');
      await sectionRowsIn(page, old).first().click();
      await page.getByText(`Im Kontext: Startseite › ${old}`, { exact: true }).waitFor();
      await tools.waitFor();
      const idsNow = async () => (await framesOf()).map(({ id }) => id);
      const idsBefore = await idsNow();
      const input = page.getByLabel('Nachricht an den Agent');
      await input.fill(WISH);
      await input.press('Enter');
      const firstDrawn = join(app.product, ROUND_DIR, 'a.json');
      await waitFor(() => existsSync(firstDrawn), 'the agent has drawn the first proposal', 30_000);
      await page.waitForTimeout(1_500);
      assert.deepEqual(await openKeys(), [], 'no proposal on the canvas while the agent draws');
      assert.deepEqual(await idsNow(), idsBefore, 'the page stays as it was');
      await app.shot(`${name}-0-drawing`);
      await finishDrawing();
      await standsAs([], ['a', 'b', 'c'], '0-round');
      await pageIsMarked();

      await select('a');
      await takeButton.click();
      await standsAs(['a'], ['b', 'c'], '1-first-taken');
      await pageIsMarked();

      await select('c');
      await takeButton.click();
      await standsAs(['a', 'c'], ['b'], '2-second-taken');
      await pageIsMarked();
      await select('b');
      await waitFor(() => takeButton.isEnabled(), 'the third can still be taken');

      const undo = page.locator('et-chat-panel').getByRole('button', { name: 'Rückgängig', exact: true });
      await waitFor(async () => (await undo.count()) === 1 && (await undo.isEnabled()), 'the pick can be undone');
      await undo.click();
      await standsAs(['a'], ['b', 'c'], '3-undone');
      await select('c');
      await waitFor(() => takeButton.isEnabled(), 'the second can be taken again');
      await sectionRowsIn(page, PROPOSALS[0].name).first().click();
      await page.getByText('Im Kontext: Startseite › Neu Eins', { exact: true }).waitFor();
      await tools.waitFor();
      assert.deepEqual(errors, []);
    },
  );
}

for (const one of PICKS) {
  test(
    `${one.name}: a round of the page moves the mark from a section to the page`,
    { timeout: 180_000 },
    async (t) => {
      const app = await openProduct(t, await splitFilesOf(t, one));
      const { page, product, canvas, framesOf } = app;
      const marked = canvas().locator(`[data-frame-box="page:desktop"] [data-section="${one.section}"]`);
      const name = await marked.getAttribute('data-name', { timeout: 60_000 });
      await sectionRowsIn(page, name).first().click();
      await page.getByText(`Im Kontext: Startseite › ${name}`, { exact: true }).waitFor();
      const tools = page.getByRole('button', { name: 'Durch etwas anderes ersetzen', exact: true });
      await tools.waitFor();

      await writeRound(product, 'layouts-round-2', {
        a: {
          free: true,
          files: { html: `<section data-section="ganz" data-name="Ganz"><h2>Ganz neu</h2></section>`, css: '' },
        },
      });
      const markOf = async () => [
        await selectedRowIn(page, 'Aufbau').count(),
        (await page.getByText(/^Im Kontext:/u).innerText()).replace(/ \([^)]*\)$/u, ''),
        await tools.count(),
      ];
      const pageMark = [0, 'Im Kontext: Startseite', 0];
      await waitFor(async () => isDeepStrictEqual(await markOf(), pageMark), 'the page is marked', 30_000).catch(
        () => null,
      );
      await app.shot(`${one.name}-page-round`);
      assert.deepEqual(await markOf(), pageMark);
      await waitFor(
        async () => (await framesOf()).some(({ text }) => text.includes('Ganz neu')),
        'the page round stands',
      );
    },
  );
}

const FURTHER = {
  'pages/mehr/page.json': '{ "free": true, "split": true, "name": "Mehr" }',
  'pages/mehr/content.html':
    '<section data-section="eins" data-name="Eins"><h2>Erster Inhalt</h2></section>\n<section data-section="zwei" data-name="Zwei"><h2>Zweiter Inhalt</h2></section>',
  'pages/mehr/content.css': '',
  'pages/mehr/content.component.ts': 'export class Mehr {}',
};
const LAST_FRAME = { lagerleitstand: 'stand', tischlerei: 'fuss' };

for (const one of PICKS)
  test(
    `${one.name}: a new section taken as the first or after the shared last one stands where the chat says`,
    { timeout: 270_000 },
    async (t) => {
      const files = await splitFilesOf(t, one);
      await agentOf(t, roundOf([null, LAST_FRAME[one.name]]));
      const app = await openProduct(t, { ...files, ...FURTHER });
      const { page, product, canvas, framesOf, errors } = app;
      await page.setViewportSize({ width: 2400, height: 1500 });
      const desktopIds = async () => (await pagesOf(canvas())).desktop.map(({ id }) => id);
      const takeButton = page.getByRole('button', { name: 'Einfügen', exact: true });
      const [first, last] = PROPOSALS;
      const proposals = roundOf([null, LAST_FRAME[one.name]]);

      for (const pageId of ['start', 'mehr']) {
        const row = pageRowIn(page, pageId === 'start' ? 'Startseite' : 'Mehr').first();
        const marker = pageId === 'start' ? PLACES[one.name][0] : 'eins';
        await row.click();
        await waitFor(async () => (await desktopIds()).includes(marker), `the page ${pageId} paints`, 30_000);
        const before = await desktopIds();
        const shown = pageId === 'start' ? [first] : [first, last];
        await writeRound(
          product,
          `../${pageId}/new-sections-round-1`,
          Object.fromEntries(
            shown.map(({ key }) => [
              key,
              { ...proposals[key], section: { ...proposals[key].section, id: `${pageId}-${key}` } },
            ]),
          ),
        );
        for (const { key, name } of shown) {
          const frame = `new:new-sections:r1:${key}:desktop`;
          await waitFor(async () => (await framesOf()).some(({ id, ready }) => id === frame && ready), frame, 30_000);
          await page.getByRole('button', { name: 'Einpassen' }).click();
          await chipSettled(app, frame);
          await page.locator(`[data-chip="${frame}"] [role="button"]`).click();
          await takeButton.click();
          const id = `${pageId}-${key}`;
          await waitFor(async () => (await desktopIds()).includes(id), `${id} is on the page`, 30_000);
          const ids = await desktopIds();
          const next = key === 'a' ? marker : LAST_FRAME[one.name];
          assert.equal(ids[ids.indexOf(id) + 1], next, String(ids));
          const above = ids[ids.indexOf(id) - 1];
          const label = await canvas()
            .locator(`[data-frame-box="page:desktop"] [data-section="${above}"]`)
            .getAttribute('data-name');
          await page.getByText(`„${name}“ nach ${label} eingefügt.`).first().waitFor({ timeout: 15_000 });
          await app.shot(`${one.name}-${pageId}-${key}-first-last`);
        }
        assert.equal((await desktopIds()).length, before.length + shown.length);
      }
      assert.deepEqual(errors, []);
    },
  );
