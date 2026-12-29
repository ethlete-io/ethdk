import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { dropSection, moveSection } from './adopt.mjs';
import { DESIGN_DEVICES } from '../src/app/design-devices.ts';
import { waitFor } from './fixtures/canvas-app.mjs';
import { readInFrame } from './fixtures/read-in-frame.mjs';
import { OVERLAP, SECTION_CSS, SPACING_PAGES, spacingPageOf } from './fixtures/section-spacing.mjs';
import {
  BOTH,
  chipSettled,
  CLUB,
  copyOf,
  differentPixels,
  element,
  openProduct,
  roundIds,
  roundShown,
  sectionPixels,
  SHOP,
  squeezed,
  STUDIO_CHROME_OFF,
  writeRound,
} from './fixtures/split-canvas.mjs';
import { stepButtonsOf } from './fixtures/step-buttons.mjs';
import { splitOf } from './split-start-page.mjs';

const fakeAgent = fileURLToPath(new URL('../e2e/fake-agent.mjs', import.meta.url));

/** A `claude` that answers by `entries`. */
const agentOf = async (t, entries) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-section-agent-'));
  const [bin, script] = ['bin', 'script.json'].map((name) => join(dir, name));
  await mkdir(bin);
  await writeFile(join(bin, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${fakeAgent}" "$@"\n`);
  await chmod(join(bin, 'claude'), 0o755);
  await writeFile(script, JSON.stringify(entries));
  const previous = { ...process.env };
  Object.assign(process.env, {
    PATH: [bin, process.env.PATH].join(delimiter),
    FAKE_AGENT_PROJECT: dir,
    FAKE_AGENT_SCRIPT: script,
    STUDIO_V3_RECORD: '',
  });
  t.after(async () => {
    process.env = previous;
    await rm(dir, { recursive: true, force: true });
  });
};

const BROKEN_FRAME_SENTENCE =
  'Wegen eines Fehlers wird hier nichts gezeichnet – bleibt das so, bitte im Chat darum, ihn zu beheben.';

const CHECKED = [
  ['shop', SHOP, { regal: BOTH, filter: BOTH, kopf: BOTH }],
  ['club', CLUB, { spieltag: BOTH, leiste: ['phone'] }],
];

const pickOnItsDevice = async (app, { id, devices }) => {
  const label = id[0].toUpperCase() + id.slice(1);
  if (!devices.includes('desktop')) {
    const row = app.page.locator(`nav[aria-label="Explorer"] .et-tree-node-label [title="${label}"]`);
    assert.equal(await row.count(), 0, `Desktop lists no ${label}`);
    await app.page.getByRole('radio', { name: 'Mobil', exact: true }).click();
  }
  await app.pick(label);
};

/** Per device the box of the real section on the page, and per frame of the round what it shows. */
const seenIn = (canvas, id) =>
  canvas.locator('body').evaluate((body, section) => {
    const boxOf = (element) => element.getBoundingClientRect().toJSON();
    const shownIn = (frame) =>
      [...frame.querySelectorAll('[data-section]')]
        .filter((element) => element.getClientRects().length && getComputedStyle(element).visibility === 'visible')
        .map((element) => element.dataset.section);
    const pages = [...body.querySelectorAll('[data-frame-box^="page:"]')].map((frame) => {
      const real = frame.querySelector(`[studio-element-${section}]`);

      return [
        frame.dataset.frameBox.slice('page:'.length),
        { box: boxOf(frame), real: boxOf(real), shown: shownIn(frame) },
      ];
    });
    const frames = [...body.querySelectorAll('[data-frame-box^="section:"]')].map((frame) => [
      frame.dataset.frameBox,
      {
        box: boxOf(frame),
        shown: shownIn(frame),
        text: frame.innerText,
        error: frame.querySelector('[data-design-error]')?.textContent ?? null,
      },
    ]);

    return { pages: Object.fromEntries(pages), frames: Object.fromEntries(frames) };
  }, id);

/** The full height of the section `id` on the page and the part of it above the frame's end and above a bar fixed there. */
const seenHeightOf = (app, { device, id }) =>
  readInFrame(app.canvas(), `[data-frame-box="page:${device}"] [studio-element-${id}]`, (section) => {
    const { top, height } = section.getBoundingClientRect();
    const frame = section.closest('[data-frame-box]');
    const bar = frame.querySelector('[studio-element-leiste]')?.getBoundingClientRect();
    const end = Math.min(frame.getBoundingClientRect().bottom, bar?.height ? bar.top : Infinity);

    return { height, seen: Math.min(height, end - top) };
  });

const near = (actual, expected, what) =>
  assert.ok(Math.abs(actual - expected) <= 1, `${what}: ${actual} instead of ${expected}`);

const sectionBoxes = (app, frameId) =>
  app
    .canvas()
    .locator(`[data-frame-box="${frameId}"] [data-section]`)
    .evaluateAll((sections) =>
      sections.map((section) => {
        const { top, bottom, height } = section.getBoundingClientRect();

        return { id: section.dataset.section, top, bottom, scale: height / section.offsetHeight };
      }),
    );

for (const product of SPACING_PAGES) {
  test(
    `paired sections overlap only while adjacent on the canvas (${product.name})`,
    { timeout: 300_000 },
    async (t) => {
      const drawn = spacingPageOf(product);
      const { ids, left, right } = drawn;
      const { labels, moveAt, delta, name } = product;
      const { files } = splitOf(drawn);
      const app = await openProduct(t, files);
      await app.page.setViewportSize({ width: 2400, height: 1200 });
      const button = (label) => app.page.getByRole('button', { name: label, exact: true });

      const measure = async (frameId, order, gaps) => {
        const read = await waitFor(
          async () => {
            const boxes = await sectionBoxes(app, frameId);

            return boxes.map(({ id }) => id).join() === order.join() && boxes.every(({ scale }) => scale > 0)
              ? boxes
              : null;
          },
          `${frameId} shows ${order.join(', ')}`,
        );
        for (const [at, gap] of gaps.entries()) {
          near((read[at + 1].top - read[at].bottom) / read[at + 1].scale, gap, `${frameId} at ${order[at + 1]}`);
        }
      };
      const pageBoxes = (order, gaps) => Promise.all(BOTH.map((device) => measure(`page:${device}`, order, gaps)));
      const shot = async (state) => {
        await button('Einpassen').click();
        await app.shot(`section-spacing-${name}-${state}`);
      };

      await pageBoxes(ids, [0, OVERLAP, 0]);
      await app.pick(labels[moveAt]);
      await shot('before');
      await moveSection(app.product, ids[moveAt], { after: ids[delta < 0 ? moveAt - 2 : moveAt + 1] ?? null });
      const to = moveAt + delta;
      await pageBoxes(ids.with(moveAt, ids[to]).with(to, ids[moveAt]), [0, 0, 0]);
      await shot('moved');
      await stepButtonsOf(app.page).undo.click();
      await pageBoxes(ids, [0, OVERLAP, 0]);
      await shot('undone');

      const alternative = { recommended: true, files: { html: '<strong>Neu</strong>', css: SECTION_CSS } };
      const rightRound = `section:${right}:r1:a`;
      const take = async (prefix) => {
        await chipSettled(app, `${prefix}:desktop`);
        await app.page.locator(`[data-chip="${prefix}:desktop"] [role="button"]`).click();
        await button(prefix.startsWith('new:') ? 'Einfügen' : 'Übernehmen').click();
        await waitFor(
          async () => !(await app.framesOf()).some(({ id }) => id.startsWith(`${prefix}:`)),
          'the round closes',
        );
      };
      await writeRound(app.product, `${right}-round-1`, { a: alternative });
      await app.pick(labels[2]);
      await roundShown(app, { id: right, alternatives: ['a'], devices: BOTH });
      for (const device of BOTH) await measure(`${rightRound}:${device}`, ids, [0, OVERLAP, 0]);
      await take(rightRound);
      await app
        .canvas()
        .locator(`[data-frame-box="page:desktop"] [data-section="${right}"]`)
        .getByText('Neu')
        .waitFor();
      await pageBoxes(ids, [0, OVERLAP, 0]);

      await writeRound(app.product, 'new-sections-round-1', {
        a: { ...alternative, section: { id: 'dazu', name: 'Dazu', after: left } },
      });
      await app.pick(labels[1]);
      const added = [ids[0], left, 'dazu', right, ids[3]];
      const prefix = await waitFor(async () => {
        const frames = (await app.framesOf()).filter(({ id }) => id.endsWith(':r1:a:desktop'));
        const [frame] = frames;

        return frames.length === 1 && frame.ready ? frame.id.replace(/:desktop$/u, '') : null;
      }, 'the new-section round paints');
      for (const device of BOTH) await measure(`${prefix}:${device}`, added, [0, 0, 0, 0]);
      await take(prefix);
      await pageBoxes(added, [0, 0, 0, 0]);
      await dropSection(app.product, 'dazu');
      await pageBoxes(ids, [0, OVERLAP, 0]);
    },
  );
}

for (const [name, files, sections] of CHECKED) {
  test(
    `the alternatives of a split page's section stand below the page, each as the whole page (${name})`,
    { timeout: 300_000 },
    async (t) => {
      const app = await openProduct(t, files);
      for (const [id, devices] of Object.entries(sections)) {
        const copy = copyOf(files, id);
        await writeRound(app.product, `${id}-round-1`, {
          a: { ...copy, recommended: true },
          b: { files: { ...copy.files, html: `<h3>Andere Fassung</h3>${copy.files.html}` } },
          c: { files: { ...copy.files, html: '<p>{{ fehlt }}</p>' } },
        });
        await pickOnItsDevice(app, { id, devices });
        await roundShown(app, { id, alternatives: ['a', 'b', 'c'], devices });
        const seen = await waitFor(async () => {
          const read = await seenIn(app.canvas(), id);
          const settled = devices.every((device) => {
            const { width, height } = read.pages[device].box;
            const screen = (width * DESIGN_DEVICES[device].height) / DESIGN_DEVICES[device].width;

            return Math.abs(read.frames[`section:${id}:r1:a:${device}`].box.height - Math.min(height, screen)) <= 3;
          });

          return settled ? read : null;
        }, `the page with the copy of ${id} is one screen high, or as tall as a shorter page`);
        await app.shot(`${name}-${id}`);

        assert.deepEqual(Object.keys(seen.frames).sort(), roundIds(id, ['a', 'b', 'c'], devices).sort());
        const lowestPage = Math.max(...Object.values(seen.pages).map(({ box }) => box.bottom));
        for (const [frameId, { box }] of Object.entries(seen.frames)) {
          assert.ok(box.top >= lowestPage, `${frameId} stands below the page`);
        }
        for (const device of devices) {
          const [a, b, c] = ['a', 'b', 'c'].map((option) => seen.frames[`section:${id}:r1:${option}:${device}`]);
          assert.deepEqual(a.shown, seen.pages[device].shown, `the whole page shows around ${id} on ${device}`);
          assert.deepEqual(b.shown, a.shown);
          assert.match(b.text, /Andere Fassung/u);
          assert.doesNotMatch(a.text, /Andere Fassung/u);
          assert.equal(squeezed(c.text), BROKEN_FRAME_SENTENCE);
          assert.match(squeezed(c.error), /c\.html: "fehlt" gibt es weder in der Klasse noch in der Vorlage/u);
        }
        const chipOf = (option) =>
          app.page.locator(`[data-chip="section:${id}:r1:${option}:${devices[0]}"]`).evaluate((chip) => {
            const { bottom } = chip.getBoundingClientRect();
            const seen = [...chip.children].filter((label) => label.getBoundingClientRect().bottom <= bottom + 1);

            return seen.map((label) => label.textContent.trim()).join(' ');
          });
        assert.match(await chipOf('a'), /^A .*Empfehlung$/u);
        assert.match(await chipOf('b'), /^B\b(?!.*Empfehlung)/u);
        assert.match(await chipOf('c'), /^C\b(?!.*Empfehlung)/u);
      }
    },
  );
}

for (const [name, files, sections] of CHECKED) {
  test(
    `an unchanged copy of a section looks the same as the section on the page (${name})`,
    { timeout: 300_000 },
    async (t) => {
      const app = await openProduct(t, files, { exactPixels: true });
      await app.page.setViewportSize({ width: 2400, height: 1200 });
      const counts = {};
      for (const [id, devices] of Object.entries(sections)) {
        const copy = copyOf(files, id);
        await writeRound(app.product, `${id}-round-1`, {
          a: { ...copy, recommended: true },
          b: { files: { ...copy.files, html: `<h3>Andere Fassung</h3>${copy.files.html}` } },
        });
        await pickOnItsDevice(app, { id, devices });
        await roundShown(app, { id, alternatives: ['a', 'b'], devices });
        await app.canvas().addStyleTag({ content: STUDIO_CHROME_OFF });
        assert.equal(await app.page.locator('[data-in-work]').count(), 0, 'a round without an error is not in work');
        for (const device of devices) {
          const real = await sectionPixels(app, { frameId: `page:${device}`, id });
          await app.shot(`pixel-${name}-${id}-${device}-real`);
          const drawn = await sectionPixels(app, { frameId: `section:${id}:r1:a:${device}`, id });
          await app.shot(`pixel-${name}-${id}-${device}-copy`);
          counts[`${id} ${device}`] = differentPixels(real.image, drawn.image);
        }
      }
      assert.deepEqual(counts, Object.fromEntries(Object.keys(counts).map((key) => [key, 0])));
    },
  );
}

const withNote = ({ files: { html, css, 'component.ts': source } }) => ({
  html: `${html}<p class="hinweis">{{ hinweis }}</p>`,
  css: `${css} .hinweis { margin: 0; line-height: 40px; }`,
  'component.ts': source.replace(/ \}$/u, " protected readonly hinweis = 'Zuerst'; }"),
});

const EDITED = [
  ['shop', SHOP, 'regal'],
  ['club', CLUB, 'spieltag'],
];

for (const [name, files, id] of EDITED) {
  test(
    `a new-section round shows every alternative, one that cannot be read with its error (${name})`,
    { timeout: 300_000 },
    async (t) => {
      const app = await openProduct(t, files);
      const css = ':host { display: block; padding: 24px; } h2 { margin: 0; }';
      const section = { id: 'dazu', name: 'Dazu', after: id };
      await writeRound(app.product, 'new-sections-round-1', {
        a: { section, recommended: true, files: { html: '<h2>Dazu schmal</h2>', css } },
        b: { section, files: { html: '<h2>Dazu breit</h2><p>Mit Text</p>', css: css.replace('24px', '64px') } },
        c: { section: { id, name: 'Doppelt', after: id }, files: { html: '<h2>Doppelt</h2>', css } },
      });
      await app.pick(id[0].toUpperCase() + id.slice(1));
      const frames = await waitFor(async () => {
        const drawn = (await app.framesOf()).filter((frame) => /:r1:[abc]:(?:desktop|phone)$/u.test(frame.id));

        return drawn.length === 6 && drawn.every((frame) => frame.ready && frame.box.height > 0) ? drawn : null;
      }, 'three alternatives paint on desktop and phone');
      await app.shot(`new-round-${name}-${id}`);

      for (const device of BOTH) {
        const [a, b, c] = ['a', 'b', 'c'].map((option) =>
          frames.find((frame) => frame.id.endsWith(`:r1:${option}:${device}`)),
        );
        const [narrow, wide] = await Promise.all(
          [a, b].map((frame) =>
            readInFrame(app.canvas(), `[data-frame-box="${frame.id}"] [data-section="dazu"]`, (section) => ({
              text: section.innerText,
              height: section.getBoundingClientRect().height,
            })),
          ),
        );
        assert.equal(squeezed(narrow.text), 'Dazu schmal');
        assert.equal(squeezed(wide.text), 'Dazu breit Mit Text');
        assert.ok(wide.height > narrow.height * 1.5, `b has its own css on ${device}`);
        assert.equal(squeezed(c.text), BROKEN_FRAME_SENTENCE);
        assert.equal(
          squeezed(await readInFrame(app.canvas(), `[data-design-error="${c.id}"]`, (error) => error.textContent)),
          `c.json ist ungültig: Abschnitt "${id}" gibt es auf der Seite schon`,
        );
      }
      const chipOf = (option) =>
        app.page.locator(
          `[data-chip="${frames.find(({ id: frame }) => frame.includes(`:r1:${option}:`)).id}"] [role="button"]`,
        );
      assert.equal(await chipOf('b').getAttribute('aria-disabled'), null);
      assert.equal(await chipOf('c').getAttribute('aria-disabled'), 'true');
    },
  );
}

for (const [name, files, id] of EDITED) {
  test(
    `an edit of an open alternative arrives in its frame, a new section stands after the section it follows (${name})`,
    { timeout: 300_000 },
    async (t) => {
      const app = await openProduct(t, files);
      const first = withNote(copyOf(files, id));
      const folder = await writeRound(app.product, `${id}-round-1`, { a: { files: first }, b: copyOf(files, id) });
      await app.pick(id[0].toUpperCase() + id.slice(1));
      await roundShown(app, { id, alternatives: ['a', 'b'], devices: BOTH });
      await app.page.evaluate(() => {
        window.studioSession = 'before the edits';
      });
      const note = (device) => app.canvas().locator(`[data-frame-box="section:${id}:r1:a:${device}"] .hinweis`);
      const arrives = async (read, wanted, what) => {
        for (const device of BOTH) {
          await waitFor(async () => (await read(note(device))) === wanted, `${what} on ${device}`, 30_000);
        }
      };
      const textOf = (locator) => locator.textContent({ timeout: 500 });
      const colorOf = (locator) =>
        locator.evaluate((element) => getComputedStyle(element).backgroundColor, null, { timeout: 500 });
      const sectionHeight = () =>
        readInFrame(
          app.canvas(),
          `[data-frame-box="section:${id}:r1:a:desktop"] [data-section="${id}"]`,
          (section) => section.offsetHeight,
        );
      await arrives(textOf, 'Zuerst', 'the note paints');

      await writeFile(join(folder, 'a.component.ts'), first['component.ts'].replace('Zuerst', 'Danach'));
      await arrives(textOf, 'Danach', 'the edit of a.component.ts arrives');
      await writeFile(join(folder, 'a.html'), first.html.replace('{{ hinweis }}', '{{ hinweis }} neu'));
      await arrives(textOf, 'Danach neu', 'the edit of a.html arrives');
      const before = await sectionHeight();
      await writeFile(
        join(folder, 'a.css'),
        first.css.replace('line-height: 40px;', 'line-height: 240px; background: rgb(1, 2, 3);'),
      );
      await arrives(colorOf, 'rgb(1, 2, 3)', 'the edit of a.css arrives');
      await waitFor(async () => (await sectionHeight()) > before + 100, 'the section grows', 30_000);
      await app.shot(`edit-${name}-${id}`);

      await writeRound(app.product, 'new-sections-round-1', {
        a: {
          section: { id: 'dazu', name: 'Dazu', after: id },
          files: { html: '<h2>Dazu</h2>', css: ':host { display: block; padding: 24px; } h2 { margin: 0; }' },
        },
      });
      const placed = await waitFor(async () => {
        const read = await app
          .canvas()
          .locator('body')
          .evaluate((body) =>
            [...body.querySelectorAll('[data-frame-box] [studio-element-dazu]')].map((section) => {
              const frame = section.closest('[data-frame-box]');

              return {
                frame: frame.dataset.frameBox,
                after: section.previousElementSibling?.dataset.section,
                section: section.getBoundingClientRect().height,
                height: frame.getBoundingClientRect().height,
              };
            }),
          );
        const settled = read.length === 2 && read.every(({ section, height }) => section && height > section);

        return settled ? read : null;
      }, 'the new section is drawn on desktop and phone, in the page around it');
      await app.shot(`new-${name}-${id}`);
      assert.deepEqual(
        placed.map(({ after }) => after),
        [id, id],
      );
      assert.equal(await app.page.evaluate(() => window.studioSession), 'before the edits', 'Studio never reloaded');
    },
  );
}

const OTHER_COPY = { regal: ['{{ titel() }}', 'Neu geröstet'], spieltag: ['Spieltag', 'Spielplan'] };

for (const [name, files, id, others, newName] of [
  ['shop', SHOP, 'regal', ['kopf', 'filter', 'fuss'], 'Anfahrt'],
  ['club', CLUB, 'spieltag', ['verein']],
]) {
  test(
    `a picked alternative and a picked new section stand on the page, every other section stays (${name})`,
    { timeout: 300_000 },
    async (t) => {
      const app = await openProduct(t, files, { exactPixels: true });
      await app.page.setViewportSize({ width: 2400, height: 1200 });
      const copy = copyOf(files, id);
      const label = id[0].toUpperCase() + id.slice(1);
      const renaming = newName ? { replace: true, section: { name: newName } } : {};
      const labelNow = newName ?? label;
      const pixelsOf = async (frameOf, ids) => {
        await app.canvas().addStyleTag({ content: STUDIO_CHROME_OFF });
        const read = {};
        for (const device of BOTH) {
          for (const one of ids)
            read[`${one} ${device}`] = await sectionPixels(app, { frameId: frameOf(device), id: one });
        }

        return read;
      };
      const pageFrame = (device) => `page:${device}`;
      const same = (one, other, what) =>
        assert.deepEqual(
          Object.fromEntries(Object.keys(one).map((key) => [key, differentPixels(one[key].image, other[key].image)])),
          Object.fromEntries(Object.keys(one).map((key) => [key, 0])),
          what,
        );
      const overview = () =>
        app.page.evaluate(() => {
          const canvasView = window.ng.getComponent(document.querySelector('et-canvas'));
          canvasView.scale.set(0.35);
          canvasView.tx.set(60);
          canvasView.ty.set(80);
        });
      const take = async (prefix, row) => {
        await overview();
        await chipSettled(app, `${prefix}:desktop`);
        await app.page.locator(`[data-chip="${prefix}:desktop"] [role="button"]`).click();
        await app.shot(`pick-${name}-${row}-before`);
        await app.page.getByRole('button', { name: prefix.startsWith('new:') ? 'Einfügen' : 'Übernehmen' }).click();
        await waitFor(
          async () => (await app.framesOf()).every((frame) => frame.id.startsWith('page:') && frame.ready),
          `the round of ${row} is closed`,
          60_000,
        );
      };
      const orderOf = () =>
        readInFrame(app.canvas(), '[data-frame-box="page:desktop"]', (frame) =>
          [...frame.querySelectorAll('[data-section]')].map((one) => one.dataset.section),
        );

      const order = await waitFor(async () => {
        const read = await orderOf().catch(() => []);

        return read.length ? read : null;
      }, 'the page paints');
      const before = await pixelsOf(pageFrame, others);
      await writeRound(app.product, `${id}-round-1`, {
        a: { ...copy, recommended: true },
        b: {
          ...renaming,
          files: {
            ...copy.files,
            html: copy.files.html.replace(...OTHER_COPY[id]),
            css: `${copy.files.css} :host { background: rgb(190, 225, 200); }`,
          },
        },
        ...(newName ? { c: { ...renaming, files: copy.files } } : {}),
      });
      await app.pick(label);
      await roundShown(app, { id, alternatives: newName ? ['a', 'b', 'c'] : ['a', 'b'], devices: BOTH });
      const alternative = await pixelsOf((device) => `section:${id}:r1:b:${device}`, [id]);
      await take(`section:${id}:r1:b`, id);
      const picked = await waitFor(async () => {
        const text = await app.canvas().locator(`[data-frame-box="page:phone"] [studio-element-${id}]`).innerText();

        return text.includes(OTHER_COPY[id][1]);
      }, 'the page holds the picked alternative');
      assert.ok(picked);
      same(alternative, await pixelsOf(pageFrame, [id]), 'the picked section looks like the alternative');
      same(before, await pixelsOf(pageFrame, others), 'the other sections stay');
      if (newName) {
        await app.page.locator(`.et-tree-node-label [title="${newName}"]`).waitFor();
        assert.equal(await app.page.locator(`.et-tree-node-label [title="${label}"]`).count(), 0);
        await app.pick(newName);
        await app.page.getByText(`› ${newName}`).first().waitFor({ timeout: 10_000 });
      }
      assert.deepEqual(await orderOf(), order);
      await overview();
      await app.shot(`pick-${name}-${id}-after`);

      const section = { id: 'dazu', name: 'Dazu', after: id };
      const css = ':host { display: block; padding: 24px; background: rgb(250, 215, 120); } h2 { margin: 0; }';
      await writeRound(app.product, 'new-sections-round-1', {
        a: { section, recommended: true, files: { html: '<h2>Dazu schmal</h2>', css } },
        b: { section, files: { html: '<h2>Dazu breit</h2><p>Mit Text</p>', css: css.replace('24px', '64px') } },
      });
      await app.pick(labelNow);
      const drawn = await waitFor(async () => {
        const frames = (await app.framesOf()).filter((frame) => /:r1:[ab]:(?:desktop|phone)$/u.test(frame.id));

        return frames.length === 4 && frames.every((frame) => frame.ready && frame.box.height > 0) ? frames : null;
      }, 'the new-section round paints');
      const prefix = drawn.find((frame) => frame.id.endsWith(':r1:b:desktop')).id.replace(/:desktop$/u, '');
      const inserted = await pixelsOf((device) => `${prefix}:${device}`, ['dazu']);
      await take(prefix, 'dazu');
      const at = order.indexOf(id) + 1;
      await waitFor(
        async () => (await orderOf()).join() === [...order.slice(0, at), 'dazu', ...order.slice(at)].join(),
        'the new section stands after the section it follows',
      );
      same(inserted, await pixelsOf(pageFrame, ['dazu']), 'the new section looks like the alternative');
      const now = await pixelsOf(pageFrame, others);
      const cut = (pixels, rows) => ({
        image: { ...pixels.image, height: rows, data: pixels.image.data.subarray(0, rows * pixels.image.width * 4) },
      });
      const seen = {};
      for (const key of Object.keys(now)) {
        const [one, device] = key.split(' ');
        const rows = Math.round((await seenHeightOf(app, { device, id: one })).seen);
        assert.ok(rows > 40, `${key} can be seen`);
        seen[key] = [cut(before[key], rows), cut(now[key], rows)];
      }
      const side = (index) => Object.fromEntries(Object.entries(seen).map(([key, pair]) => [key, pair[index]]));
      same(side(0), side(1), 'the other sections still stay, as far as the inserted one leaves them in the frame');
      await app.pick('Dazu');
      await overview();
      await app.shot(`pick-${name}-dazu-after`);
    },
  );
}

for (const [name, files, { id, by, others }] of [
  ['shop', SHOP, { id: 'regal', by: -1, others: ['kopf', 'fuss'] }],
  ['club', CLUB, { id: 'spieltag', by: 1, others: ['verein'] }],
]) {
  test(`a moved section trades places with its neighbour and comes back (${name})`, { timeout: 300_000 }, async (t) => {
    const app = await openProduct(t, files, { exactPixels: true });
    await app.page.setViewportSize({ width: 2400, height: 1200 });
    const pageHtml = () => readFile(join(app.product, 'pages/start/page.html'), 'utf8');
    const orderOf = () =>
      app
        .canvas()
        .locator('[data-frame-box="page:desktop"]')
        .evaluate((frame) => [...frame.querySelectorAll('[data-section]')].map((one) => one.dataset.section))
        .catch(() => []);
    const pixelsOf = async (ids) => {
      await app.canvas().addStyleTag({ content: STUDIO_CHROME_OFF });
      const read = {};
      for (const device of BOTH) {
        for (const one of ids) {
          const { height, seen } = await seenHeightOf(app, { device, id: one });
          const rows = Math.floor((seen / height) * 1000) / 1000;
          const { image } = await sectionPixels(app, { frameId: `page:${device}`, id: one });
          read[`${one} ${device}`] = { image, rows: Math.floor(rows * image.height) };
        }
      }

      return read;
    };
    const same = (one, other, what) => {
      for (const key of Object.keys(one)) {
        const rows = Math.min(one[key].rows, other[key].rows);
        assert.ok(rows > 40, `${key} can be seen`);
        const [first, second] = [one[key].image, other[key].image].map((image) => ({
          ...image,
          height: rows,
          data: image.data.subarray(0, rows * image.width * 4),
        }));
        assert.equal(one[key].image.height, other[key].image.height, `${what}: height of ${key}`);
        assert.equal(differentPixels(first, second), 0, `${what}: ${key}`);
      }
    };
    const shoot = async (state) => {
      await app.page.evaluate(() => {
        const canvasView = window.ng.getComponent(document.querySelector('et-canvas'));
        canvasView.scale.set(0.35);
        canvasView.tx.set(60);
        canvasView.ty.set(80);
      });
      await app.shot(`move-${name}-${state}`);
    };

    const order = await waitFor(async () => {
      const read = await orderOf();

      return read.length ? read : null;
    }, 'the page paints');
    const html = await pageHtml();
    const all = [id, ...others];
    const before = await pixelsOf(all);
    await app.pick(id[0].toUpperCase() + id.slice(1));
    await shoot('before');
    const at = order.indexOf(id);
    const to = at + by;
    const moved = order.with(at, order[to]).with(to, id);
    await moveSection(app.product, id, { after: order[by < 0 ? at - 2 : at + 1] ?? null });
    await waitFor(async () => (await orderOf()).join() === moved.join(), 'the section stands in its new place');
    await waitFor(async () => (await pageHtml()) !== html, 'the move is written');
    same(before, { ...before, ...(await pixelsOf(others)) }, 'the other sections stay');
    await shoot('after');
    await stepButtonsOf(app.page).undo.click();
    await waitFor(async () => (await orderOf()).join() === order.join(), 'the section is back');
    await waitFor(async () => (await pageHtml()) === html, 'the page is written as before');
    same(before, await pixelsOf(all), 'every section is as before');
  });
}

const READ = {
  'pages/start/page.html': `@let summe = regalElement.summe();
<section studio-element-kopf data-section="kopf" data-name="Kopf" [summeIn]="summe" (auf)="regalElement.fenster().nativeElement.showModal()"></section>
<section studio-element-regal data-section="regal" data-name="Regal" #regalElement></section>
<p class="zeile" (click)="zeige()">Summe: {{ summe.text }} {{ regalElement.summe().text.length }}</p>
<section studio-element-fuss data-section="fuss" data-name="Fuss"></section>`,
  'pages/start/page.css':
    'body { font-family: Arial, sans-serif; background: rgb(255, 255, 255); color: rgb(20, 40, 90); } .zeile { padding: 24px 32px; font-size: 20px; }',
  'pages/start/page.component.ts':
    "export class Seite { protected readonly regal = viewChild<any>('regalElement'); protected zeige() { this.regal()!.fenster().nativeElement.showModal(); } }",
  ...element('kopf', {
    name: 'Kopf',
    tag: 'section',
    html: `@let summe = summeIn();
<h1>Laden</h1><button (click)="auf.emit(); setze(summe)">Korb {{ summe.text }}</button><b [title]="kurz()">{{ (summe.zahl + 1).toFixed(2) }}</b><ul>@for (zeile of summe.liste; track zeile) {<li studio-component-posten [posten]="summe.posten" [name]="zeile"></li>}</ul>`,
    css: ':host { display: block; padding: 32px; background: rgb(226, 206, 170); } h1 { margin: 0 0 12px; font-size: 40px; }',
    source: `export class Kopf {
  public summeIn = input.required<any>();
  public auf = output<void>();
  protected kurz = computed(() => { const { text } = this.summeIn(); const summe = this.summeIn(); return summe.text.slice(0, 2) + text; });
  protected setze(summe: any) { summe.offen = true; return [...summe.liste]; }
}`,
  }),
  ...element('regal', {
    name: 'Regal',
    tag: 'section',
    html: '<h2>Regal</h2><dialog #fensterRef>Fenster</dialog>',
    css: ':host { display: block; padding: 32px; } h2 { font-size: 32px; }',
    source:
      "export class Regal { public fenster = viewChild<any>('fensterRef'); public summe = computed(() => ({ text: 'Zwei', zahl: 2, liste: ['Huila', 'Nyeri'], posten: { preis: { euro: 14 } } })); }",
  }),
  ...element('fuss', {
    name: 'Fuss',
    tag: 'section',
    html: '<p>Versand ab 39 Euro frei</p>',
    css: ':host { display: block; padding: 32px; background: rgb(60, 48, 38); color: rgb(250, 240, 225); } p { margin: 0; font-size: 18px; }',
  }),
  'components/posten/posten.json': JSON.stringify({ name: 'Posten', tag: 'li' }),
  'components/posten/posten.html': '{{ name() }} {{ posten().preis.euro }} Euro',
  'components/posten/posten.css': '',
  'components/posten/posten.component.ts':
    'export class Posten { public posten = input.required<any>(); public name = input.required<string>(); }',
};
const WITHOUT = /^Laden Korb(?!.*Regal).*Summe:.*Versand ab 39 Euro frei$/u;

test(
  'a page still paints without an error after a section that others read is left out',
  { timeout: 300_000 },
  async (t) => {
    const wish = 'Lass das weg';
    const place = { name: 'Regal weggelassen', why: 'Weil.', direct: true, drop: true };
    await agentOf(t, [
      { said: wish, files: { 'pages/start/regal-round-1/a.json': JSON.stringify(place) }, say: 'Fertig.' },
    ]);
    const app = await openProduct(t, READ);
    const pageIn = (device) => app.canvas().locator(`[data-frame-box="page:${device}"]`);
    const textOf = async (device) => squeezed(await pageIn(device).innerText());
    const painted = (device, wanted) =>
      waitFor(async () => wanted.test(await textOf(device)), `the page paints on ${device}`, 30_000).catch(
        async (error) => {
          await app.shot('read-failed');
          throw new Error([error.message, await textOf(device), ...app.errors].join('\n'), { cause: error });
        },
      );
    await painted('desktop', /Korb Zwei.*Huila 14 Euro.*Summe: Zwei 4/u);
    assert.deepEqual(app.errors, [], 'no error before');
    await app.pick('Regal');
    await app.shot('read-before');
    const input = app.page.getByLabel('Nachricht an den Agent');
    await input.fill(wish);
    await input.press('Enter');
    for (const device of BOTH) await painted(device, WITHOUT);
    await app.page.waitForTimeout(1500);
    for (const device of BOTH) assert.doesNotMatch(await textOf(device), /NaN|undefined|null/u);
    await app.shot('read-after');
    for (const device of BOTH) {
      await painted(device, WITHOUT);
      await pageIn(device).locator('[studio-element-kopf] button').dispatchEvent('click');
      await pageIn(device).locator('.zeile').dispatchEvent('click');
    }
    await app.page.waitForTimeout(500);
    assert.deepEqual(app.errors, [], 'no error in the shell or the frame');
    const sentence = 'Ohne „Regal“ funktioniert das nicht mehr:';
    await waitFor(async () => (await app.page.getByText(sentence).count()) === 1, 'the chat says it once');
  },
);

for (const [name, files, { id, others, neighbour }] of [
  ['shop', SHOP, { id: 'filter', others: ['kopf', 'fuss'], neighbour: 'regal' }],
  ['club', CLUB, { id: 'spieltag', others: ['verein'] }],
]) {
  test(`a section left out leaves the others as they were (${name})`, { timeout: 300_000 }, async (t) => {
    const app = await openProduct(t, files, { exactPixels: true });
    await app.page.setViewportSize({ width: 2400, height: 1200 });
    const frameOf = (device) => app.canvas().locator(`[data-frame-box="page:${device}"]`);
    const widthOf = (one) =>
      readInFrame(
        app.canvas(),
        `[data-frame-box="page:desktop"] [studio-element-${one}]`,
        (section) => section.offsetWidth,
      );
    const pixels = async () => {
      await app.canvas().addStyleTag({ content: STUDIO_CHROME_OFF });
      const read = {};
      for (const device of BOTH) {
        for (const one of others) {
          const { image } = await sectionPixels(app, { frameId: `page:${device}`, id: one });
          const { height, seen } = await seenHeightOf(app, { device, id: one });
          read[`${one} ${device}`] = { image, rows: Math.floor((seen / height) * image.height) };
        }
      }

      return read;
    };
    const shoot = async (state) => {
      await app.page.evaluate(() => {
        const canvasView = window.ng.getComponent(document.querySelector('et-canvas'));
        canvasView.scale.set(0.35);
        canvasView.tx.set(60);
        canvasView.ty.set(80);
      });
      await app.shot(`drop-${name}-${state}`);
    };
    await waitFor(
      async () => (await frameOf('phone').locator(`[studio-element-${id}]`).count()) === 1,
      'the page paints',
    );
    const before = await pixels();
    const width = neighbour && (await widthOf(neighbour));
    await app.pick(id[0].toUpperCase() + id.slice(1));
    await shoot('before');
    await dropSection(app.product, id);
    for (const device of BOTH) {
      await waitFor(
        async () =>
          (await frameOf(device).locator(`[studio-element-${id}]`).count()) === 0 &&
          (await frameOf(device).locator(`[studio-element-${others[0]}]`).count()) === 1,
        `the section is gone on ${device}`,
      );
    }
    const after = await pixels();
    for (const key of Object.keys(before)) {
      const rows = Math.min(before[key].rows, after[key].rows);
      assert.ok(rows > 40, `${key} can be seen`);
      assert.equal(before[key].image.height, after[key].image.height, `height of ${key}`);
      const [one, other] = [before[key].image, after[key].image].map((image) => ({
        ...image,
        height: rows,
        data: image.data.subarray(0, rows * image.width * 4),
      }));
      assert.equal(differentPixels(one, other), 0, key);
      t.diagnostic(`${key}: 0 px differ over ${rows} rows`);
    }
    if (neighbour) assert.deepEqual([width, await widthOf(neighbour)], [980, 300], 'the columns stay as drawn');
    await shoot('after');
    assert.deepEqual(app.errors, []);
    assert.equal(await app.page.getByText('funktioniert das nicht mehr').count(), 0);
  });
}
