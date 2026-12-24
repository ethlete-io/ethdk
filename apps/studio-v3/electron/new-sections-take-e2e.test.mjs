import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { waitFor } from './fixtures/canvas-app.mjs';
import { pageRowIn, sectionRowsIn } from './fixtures/explorer-rows.mjs';
import { PICKS, writeSectionPick } from './fixtures/section-pick.mjs';
import { BOTH, chipSettled, openProduct, writeRound } from './fixtures/split-canvas.mjs';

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

/** A `claude` that answers every turn with one sentence. */
const agentOf = async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-take-agent-'));
  const [bin, scriptPath] = ['bin', 'script.json'].map((name) => join(dir, name));
  await mkdir(bin);
  await writeFile(join(bin, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${fakeAgent}" "$@"\n`);
  await chmod(join(bin, 'claude'), 0o755);
  await writeFile(scriptPath, JSON.stringify([{ when: 'bernommen', say: 'Gut.', files: {} }]));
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
};

const splitFilesOf = async (t, one) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-take-product-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await writeSectionPick(dir, one);
  const paths = (await readdir(dir, { recursive: true, withFileTypes: true }))
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name).slice(dir.length + 1))
    .filter((path) => /^(?:elements|components|data|assets)\/|^pages\/start\/page\.|^parts\.json$/u.test(path));

  return Object.fromEntries(
    await Promise.all(paths.map(async (path) => [path, await readFile(join(dir, path), 'utf8')])),
  );
};

/** Per device the shown sections of the page in document order, with their boxes. */
const pagesOf = (canvas) =>
  canvas.locator('body').evaluate((body, devices) => {
    const sectionsIn = (frame) =>
      [...(frame?.querySelectorAll('[data-section]') ?? [])]
        .filter((element) => element.getClientRects().length && getComputedStyle(element).visibility === 'visible')
        .map((element) => ({
          id: element.dataset.section,
          shared: element.hasAttribute('data-shared'),
          box: element.getBoundingClientRect().toJSON(),
        }));

    return Object.fromEntries(
      devices.map((device) => [device, sectionsIn(body.querySelector(`[data-frame-box="page:${device}"]`))]),
    );
  }, BOTH);

const overlapOf = (one, other) =>
  Math.min(one.right, other.right) - Math.max(one.left, other.left) > 1 &&
  Math.min(one.bottom, other.bottom) - Math.max(one.top, other.top) > 1;

for (const one of PICKS) {
  const { name } = one;
  const places = PLACES[name];

  test(
    `${name}: two of three proposals for new sections are taken in the window, an undo opens the second again`,
    { timeout: 270_000 },
    async (t) => {
      const files = await splitFilesOf(t, one);
      await agentOf(t);
      const app = await openProduct(t, files);
      const { page, product, canvas, framesOf, errors } = app;
      await page.setViewportSize({ width: 2400, height: 1500 });

      const showPage = async () => {
        const row = pageRowIn(page, 'Startseite').first();
        const item = page
          .locator('et-tree[aria-label="Seiten"] [role="treeitem"]')
          .filter({ hasText: 'Startseite' })
          .first();
        if ((await item.getAttribute('aria-selected')) !== 'true') await row.click();
      };
      const fit = () => page.getByRole('button', { name: 'Einpassen' }).click();
      const takeButton = page.getByRole('button', { name: 'Übernehmen', exact: true });
      const chipOf = (key) => `new:new-sections:r1:${key}:desktop`;
      const select = async (key) => {
        await showPage();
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
        await showPage();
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
            assert.ok(its.box.height > 40, `${sectionIdOf(key)} has a height on ${device}`);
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

      await showPage();
      const painted = await waitFor(async () => {
        const now = await pagesOf(canvas());

        return BOTH.every((device) => places.every((id) => now[device].some((section) => section.id === id))) && now;
      }, 'the page paints');
      Object.assign(before, painted);
      await writeRound(product, 'new-sections-round-1', roundOf(places));
      await standsAs([], ['a', 'b', 'c'], '0-round');

      await select('a');
      await takeButton.click();
      await standsAs(['a'], ['b', 'c'], '1-first-taken');

      await select('c');
      await takeButton.click();
      await standsAs(['a', 'c'], ['b'], '2-second-taken');
      await select('b');
      assert.equal(await takeButton.isEnabled(), true, 'the third can still be taken');

      const undo = page.getByRole('button', { name: 'Rückgängig', exact: true });
      await waitFor(async () => (await undo.count()) === 1 && (await undo.isEnabled()), 'the pick can be undone');
      await undo.click();
      await standsAs(['a'], ['b', 'c'], '3-undone');
      await select('c');
      assert.equal(await takeButton.isEnabled(), true, 'the second can be taken again');
      assert.deepEqual(errors, []);
    },
  );
}
