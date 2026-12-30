import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { chmod, cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { canvasProductOf, launchCanvasApp, studioDirOf, waitFor } from './fixtures/canvas-app.mjs';
import {
  BOTH,
  chipSettled,
  chooseProduct,
  CLUB,
  copyOf,
  openProduct,
  roundShown,
  SHOP,
  writeRound,
} from './fixtures/split-canvas.mjs';

const fakeAgent = fileURLToPath(new URL('../e2e/fake-agent.mjs', import.meta.url));
const splitPages = fileURLToPath(new URL('./fixtures/split-pages', import.meta.url));
const shotDir = process.env['STUDIO_SHOT_DIR'];
const WISH = 'Bitte ändern.';
const LANDED = 'rgb(1, 2, 3)';
// A property that draws nothing without columns: the change is readable and moves no box.
const changed = (css, selector) => `${css}\n${selector} { column-rule-color: ${LANDED}; }\n`;

const viaRound = (files, folder, id) => {
  const dir = folder === 'elements' ? `pages/start/${id}-round-1` : `components/${id}/${id}-round-1`;
  const {
    html,
    css,
    'component.ts': source,
  } = copyOf(
    Object.fromEntries(Object.entries(files).map(([path, text]) => [path.replace(`${folder}/`, 'elements/'), text])),
    id,
  ).files;

  return [
    { [`${dir}/a.html`]: html, [`${dir}/a.css`]: changed(css, ':host') },
    {
      ...(source ? { [`${dir}/a.component.ts`]: source } : {}),
      [`${dir}/a.json`]: JSON.stringify({ name: 'Andere Linie', why: 'Weil.', direct: true }),
    },
  ];
};

const inPlace = (files, folder, id) => {
  const path = `${folder}/${id}/${id}`;

  return [
    { [`${path}.css`]: changed(files[`${path}.css`], ':host') },
    { [`${path}.html`]: `${files[`${path}.html`]}<!-- neu -->` },
  ];
};

const placeOn = (host, section) =>
  BOTH.map((device) => ({ frame: `page:${device}`, section: `[studio-element-${section}]`, host }));

const openVariants = async (t, name) => {
  const dir = await studioDirOf(t, 'studio-work-mark-');
  const { project } = await canvasProductOf(dir);
  const product = join(project, '.ethlete', 'design', 'produkt-a');
  const round = join(product, 'pages/start/layouts-round-1');
  await rm(round, { recursive: true });
  await cp(join(splitPages, name), product, { recursive: true });
  for (const ending of ['html', 'css', 'component.ts'])
    await cp(join(round, `seite.${ending}`), join(round, `andere.${ending}`));
  await writeFile(join(round, 'andere.json'), JSON.stringify({ name: 'Andere', why: 'Weil.' }));
  const { page } = await launchCanvasApp(t, { dir, project });
  await chooseProduct(page, /Tischlerei|Lager|Produkt A/u);

  return { page, canvas: () => page.frames().find((frame) => frame.url().includes('canvas.html')), product };
};

const variantCase = (name) => ({
  name: `${name}: a page variant`,
  open: (t) => openVariants(t, name),
  steps: async () => {
    const path = 'pages/start/layouts-round-1/seite';
    const read = (ending) => readFile(join(splitPages, name, `${path}.${ending}`), 'utf8');

    return [
      { [`${path}.css`]: changed(await read('css'), '[data-section]') },
      { [`${path}.html`]: `${await read('html')}<!-- neu -->` },
    ];
  },
  places: BOTH.map((device) => ({ frame: `r1:seite:${device}`, section: null, host: '[data-section]' })),
});

const partCase = ({ name, files, what, stepsOf, folder, id, section }) => ({
  name: `${name}: a ${what}`,
  open: (t) => openProduct(t, files),
  steps: async () => stepsOf(files, folder, id),
  places: placeOn(folder === 'elements' ? `[studio-element-${id}]` : `[studio-component-${id}]`, section),
});

const SECTION = { what: 'section', folder: 'elements' };
const COMPONENT = { what: 'component', folder: 'components' };
const CASES = [
  partCase({ ...SECTION, name: 'shop', files: SHOP, stepsOf: viaRound, id: 'fuss', section: 'fuss' }),
  partCase({ ...SECTION, name: 'club', files: CLUB, stepsOf: inPlace, id: 'verein', section: 'verein' }),
  partCase({ ...COMPONENT, name: 'shop', files: SHOP, stepsOf: inPlace, id: 'sorte', section: 'regal' }),
  partCase({ ...COMPONENT, name: 'club', files: CLUB, stepsOf: viaRound, id: 'spiel', section: 'spieltag' }),
  variantCase('tischlerei'),
  variantCase('lagerleitstand'),
];

const agentOf = async (t, steps, { when = WISH, more = () => [] } = {}) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-work-mark-agent-'));
  const gates = [...steps.map((_, at) => join(dir, `gate-${at}`)), join(dir, 'gate-end')];
  const script = [
    {
      when,
      steps: steps.map((files, at) => ({ gate: gates[at], starts: Object.keys(files), files })),
      gate: gates.at(-1),
      files: {},
      say: 'Fertig.',
    },
    ...more((name) => join(dir, name)),
  ];
  await mkdir(join(dir, 'bin'));
  await writeFile(join(dir, 'bin', 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${fakeAgent}" "$@"\n`);
  await chmod(join(dir, 'bin', 'claude'), 0o755);
  await writeFile(join(dir, 'script.json'), JSON.stringify(script));
  const previous = { ...process.env };
  Object.assign(process.env, {
    PATH: [join(dir, 'bin'), process.env.PATH].join(delimiter),
    FAKE_AGENT_PROJECT: dir,
    FAKE_AGENT_SCRIPT: join(dir, 'script.json'),
    STUDIO_V3_RECORD: '',
  });
  t.after(async () => {
    process.env = previous;
    await rm(dir, { recursive: true, force: true });
  });

  return [...gates.map((gate) => () => writeFile(gate, '')), (name) => writeFile(join(dir, name), '')];
};

/** Records on every painted frame what the person would see move: the frames, the view and the marks. */
const recordIn = async ({ page, canvas }, { frame, host }) => {
  await canvas().evaluate(
    ({ frame, host, landed }) => {
      const record = (window.workRecord = { boxes: new Set(), landedAt: null });
      const look = () => {
        const boxes = [...document.querySelectorAll('[data-frame-box]')].map((one) => {
          const { x, y, width, height } = one.getBoundingClientRect();

          return [one.dataset.frameBox, x, y, width, height];
        });
        record.boxes.add(JSON.stringify(boxes));
        const element = document.querySelector(`[data-frame-box="${frame}"] ${host}`);
        if (!record.landedAt && element && getComputedStyle(element).columnRuleColor === landed)
          record.landedAt = Date.now();
        requestAnimationFrame(look);
      };
      look();
    },
    { frame, host, landed: LANDED },
  );
  await page.evaluate(() => {
    const record = (window.workRecord = { views: new Set(), marks: [] });
    const look = () => {
      const view = window.ng.getComponent(document.querySelector('et-canvas'));
      record.views.add(JSON.stringify([view.tx(), view.ty(), view.scale()]));
      const count = document.querySelectorAll('[data-changing]').length;
      if (record.marks.at(-1)?.count !== count) record.marks.push({ count, at: Date.now() });
      requestAnimationFrame(look);
    };
    look();
  });
};

const recorded = async ({ page, canvas }) => ({
  ...(await canvas().evaluate(({ workRecord: { boxes, landedAt } } = window) => ({ boxes: [...boxes], landedAt }))),
  ...(await page.evaluate(({ workRecord: { views, marks } } = window) => ({ views: [...views], marks }))),
});

const standsStill = async ({ page, canvas }, frames) => {
  let last = '';
  let still = 0;
  await waitFor(async () => {
    await page.waitForTimeout(300);
    const next = JSON.stringify(
      await canvas()
        .locator('[data-frame-box]')
        .evaluateAll((all) =>
          all.map((one) => [
            one.dataset.frameBox,
            one.getBoundingClientRect().toJSON(),
            !!one.querySelector('[data-ready]'),
          ]),
        ),
    );
    still =
      next === last && frames.every((frame) => next.includes(`"${frame}"`)) && !next.includes('false') ? still + 1 : 0;
    last = next;

    return still >= 4;
  }, 'the frames stand still').catch((error) => {
    throw new Error(`${error.message}: ${last}`);
  });
};

/** The mark of `frame` stands on the label of the frame and covers no words of the page, and its section is framed. */
const assertPlaceOf = async ({ page, canvas }, { frame, section }) => {
  const box = (locator) => locator.boundingBox();
  const inFrame = canvas().locator(`[data-frame-box="${frame}"]`);
  const frameBox = await box(inFrame);
  const boxesOf = (selector) =>
    page.locator(selector).evaluateAll((all) => all.map((one) => one.getBoundingClientRect().toJSON()));
  const isIn = (one, other) =>
    one.x >= other.x - 1 &&
    one.y >= other.y - 1 &&
    one.x + one.width <= other.x + other.width + 1 &&
    one.y + one.height <= other.y + other.height + 1;
  const canvasBox = await box(page.locator('et-canvas iframe').first());
  const words = (
    await inFrame.evaluate((root) => {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      const range = document.createRange();
      const all = [];
      while (walker.nextNode()) {
        const { currentNode: word } = walker;
        if (!word.textContent.trim() || !word.parentElement.checkVisibility()) continue;
        range.selectNodeContents(word);
        all.push(...[...range.getClientRects()].map((rect) => ({ text: word.textContent, ...rect.toJSON() })));
      }

      return all;
    })
  ).map((word) => ({ ...word, x: word.x + canvasBox.x, y: word.y + canvasBox.y }));
  const marks = await boxesOf('[data-changing]');
  const covered = words.filter((word) =>
    marks.some(
      (mark) =>
        mark.x < word.x + word.width &&
        mark.x + mark.width > word.x &&
        mark.y < word.y + word.height &&
        mark.y + mark.height > word.y,
    ),
  );
  assert.deepEqual(
    covered.map(({ text }) => text),
    [],
    `${frame}: the mark covers words of the page`,
  );
  const chip = await box(page.locator(`[data-chip="${frame}"]`));
  assert.equal(marks.filter((mark) => isIn(mark, chip)).length, 1, `${frame}: the label of the frame names the work`);
  if (!section) return;
  const place = await box(inFrame.locator(section).first());
  const right = Math.min(place.x + place.width, frameBox.x + frameBox.width);
  const bottom = Math.min(place.y + place.height, frameBox.y + frameBox.height);
  const shown = { x: place.x, y: place.y, width: right - place.x, height: bottom - place.y };
  assert.ok(
    (await boxesOf('[data-changing-box]')).some((one) => isIn(one, shown) && isIn(shown, one)),
    `${frame}: the section is framed`,
  );
};

for (const { name, open, steps: stepsOf, places } of CASES)
  test(`${name} is marked from the first write to the landing, and nothing moves`, { timeout: 240_000 }, async (t) => {
    const steps = await stepsOf();
    const [firstWrite, nextWrite, end] = await agentOf(t, steps);
    const app = await open(t);
    const { page } = app;
    const marks = page.locator('[data-changing]');
    const shot = async (at) => {
      if (shotDir) await page.screenshot({ path: join(shotDir, `${name.replace(/[^a-z]+/gu, '-')}-${at}.png`) });
    };
    const isMarked = async () => (await marks.count()) === places.length;
    await standsStill(
      app,
      places.map(({ frame }) => frame),
    );
    await recordIn(app, places[0]);
    await shot('1-before');

    const input = page.getByLabel('Nachricht an den Agent');
    await input.fill(WISH);
    await input.press('Enter');
    await page.getByText(WISH, { exact: true }).first().waitFor();
    await page.waitForTimeout(1000);
    assert.equal(await marks.count(), 0, 'before the first write only the chat speaks');

    await firstWrite();
    await waitFor(isMarked, 'a mark on each frame that shows the place', 10_000).catch(async (error) => {
      await shot('2-failed');
      throw new Error(`${error.message}: ${await marks.count()} marks`);
    });
    await shot('2-first-write');
    assert.deepEqual(
      await marks.allTextContents(),
      places.map(() => 'in Arbeit'),
    );
    for (const { frame, section } of places) await assertPlaceOf(app, { frame, section });

    await nextWrite();
    await page.waitForTimeout(1500);
    assert.ok(await isMarked(), 'the mark stands while the agent goes on');
    assert.equal((await recorded(app)).landedAt, null, 'the unfinished work does not show');

    await end();
    await waitFor(async () => (await recorded(app)).landedAt, 'the change is on the page', 60_000);
    await waitFor(async () => (await marks.count()) === 0, 'the mark goes', 10_000);
    await waitFor(() => input.isEnabled(), 'the agent is free');
    await page.waitForTimeout(1500);
    await shot('3-landed');

    const seen = await recorded(app);
    const gone = seen.marks.at(-1);
    t.diagnostic(`${name}: the mark went ${gone.at - seen.landedAt} ms after the change was there`);
    assert.deepEqual(
      seen.marks.map(({ count }) => count),
      [0, places.length, 0],
      'the mark comes once and goes once',
    );
    assert.ok(Math.abs(gone.at - seen.landedAt) <= 1000, `${gone.at - seen.landedAt} ms between change and mark`);
    assert.equal(seen.boxes.length, 1, `the frames moved: ${seen.boxes.join('\n')}`);
    assert.equal(seen.views.length, 1, `the view moved: ${seen.views.join(' ')}`);
  });

const PICKS = [
  { name: 'shop', files: SHOP, picked: ['regal', 'Regal'], unasked: 'filter', asked: 'fuss', devices: BOTH },
  { name: 'club', files: CLUB, picked: ['verein', 'Verein'], unasked: 'spieltag', asked: 'leiste', devices: ['phone'] },
];

for (const { name, files, picked, unasked, asked, devices } of PICKS)
  test(
    `${name}: work after a pick marks nothing, a message beside it marks its place`,
    { timeout: 240_000 },
    async (t) => {
      const [askedWrite] = viaRound(files, 'elements', asked);
      const [firstWrite, nextWrite, end, open] = await agentOf(t, viaRound(files, 'elements', unasked), {
        when: 'bernommen',
        more: (gateOf) => [
          {
            when: WISH,
            steps: [{ gate: gateOf('asked'), starts: Object.keys(askedWrite), files: askedWrite }],
            gate: gateOf('asked-end'),
            files: viaRound(files, 'elements', asked)[1],
            say: 'Geändert.',
          },
        ],
      });
      const app = await openProduct(t, files);
      const { page, canvas, pick, shot } = app;
      const [id, label] = picked;
      const marks = page.locator('[data-changing]');
      const isWorking = async () => (await page.locator('et-chat-panel span.whitespace-pre-line').count()) === 1;
      await waitFor(async () => (await canvas().locator('[data-ready]').count()) > 0, 'the page paints');
      const copy = copyOf(files, id);
      await writeRound(app.product, `${id}-round-1`, { a: { ...copy, recommended: true }, b: copy });
      await pick(label);
      await roundShown(app, { id, alternatives: ['a', 'b'], devices: BOTH });
      await waitFor(async () => !(await isWorking()), 'the agent is free');
      await page.getByRole('button', { name: 'Einpassen' }).click();
      const chip = `section:${id}:r1:b:desktop`;
      await chipSettled(app, chip);
      await page.locator(`[data-chip="${chip}"] [role="button"]`).click();
      await page.getByRole('button', { name: 'Übernehmen', exact: true }).click();
      await waitFor(isWorking, 'the agent works after the pick', 30_000);
      await recordIn(app, { frame: 'page:desktop', host: `[studio-element-${unasked}]` });

      await firstWrite();
      await page.waitForTimeout(1_500);
      await nextWrite();
      await page.waitForTimeout(1_500);
      assert.ok(await isWorking());
      await shot(`work-mark-pick-${name}`);
      assert.deepEqual(
        (await recorded(app)).marks.map(({ count }) => count),
        [0],
        'nothing of it is marked',
      );
      const section = canvas().locator(`[data-frame-box="page:desktop"] [data-section="${unasked}"]`);
      const box = await section.boundingBox();
      await page.mouse.click(box.x + box.width - 6, box.y + box.height - 6);
      const context = page.locator('et-chat-panel').getByText(/^Im Kontext:/u);
      const sectionName = JSON.parse(files[`elements/${unasked}/${unasked}.json`]).name;
      await waitFor(async () => (await context.innerText()).endsWith(sectionName), 'a section can be selected', 10_000);

      const input = page.getByLabel('Nachricht an den Agent');
      await input.fill(WISH);
      await input.press('Enter');
      await end();
      await open('asked');
      await waitFor(async () => (await marks.count()) === devices.length, 'the asked place is marked', 15_000).catch(
        async (error) => {
          await shot(`work-mark-beside-${name}-failed`);
          throw new Error(`${error.message}: ${await marks.count()} marks`);
        },
      );
      await page.waitForTimeout(1_000);
      await shot(`work-mark-beside-${name}`);
      assert.equal(await marks.count(), devices.length, 'the work after the pick stays unmarked');
      for (const device of devices)
        await assertPlaceOf(app, { frame: `page:${device}`, section: `[studio-element-${asked}]` });

      await open('asked-end');
      await waitFor(async () => (await recorded(app)).landedAt, 'the work after the pick is on the page', 60_000);
      await waitFor(async () => (await marks.count()) === 0, 'the mark goes', 10_000);
    },
  );

const framedIn = async ({ page, canvas }, frame) => {
  const canvasBox = await page.locator('et-canvas iframe').first().boundingBox();
  const sections = await canvas()
    .locator(`[data-frame-box="${frame}"] [data-section]`)
    .evaluateAll((all) =>
      all
        .filter((one) => one.getClientRects().length)
        .map((one) => ({ id: one.dataset.section, ...one.getBoundingClientRect().toJSON() })),
    );
  const boxes = await page
    .locator('[data-changing-box]')
    .evaluateAll((all) => all.map((one) => one.getBoundingClientRect().toJSON()));

  return sections
    .filter(({ x, y }) =>
      boxes.some((box) => Math.abs(box.x - x - canvasBox.x) <= 2 && Math.abs(box.y - y - canvasBox.y) <= 2),
    )
    .map(({ id }) => id);
};

const DIRECT = [
  { name: 'shop', files: SHOP, id: 'filter' },
  { name: 'club', files: CLUB, id: 'spieltag' },
];

for (const { name, files, id } of DIRECT)
  test(`${name}: a write straight into a section frames only that section`, { timeout: 240_000 }, async (t) => {
    const path = `elements/${id}/${id}.html`;
    const contents = {
      valid: `${files[path]}<!-- neu -->`,
      broken: `${files[path]}</section></div>`,
      repaired: `${files[path]}<!-- wieder ganz -->`,
    };
    const kinds = Object.keys(contents);
    const agent = await agentOf(
      t,
      kinds.map((kind) => ({ [path]: contents[kind] })),
    );
    const app = await openProduct(t, files);
    const { page } = app;
    await standsStill(
      app,
      BOTH.map((device) => `page:${device}`),
    );
    const input = page.getByLabel('Nachricht an den Agent');
    await input.fill(WISH);
    await input.press('Enter');
    const framed = {};
    for (const [at, kind] of kinds.entries()) {
      await agent[at]();
      await page.waitForTimeout(2_500);
      if (shotDir) await page.screenshot({ path: join(shotDir, `mark-direct-${name}-${at + 1}-${kind}.png`) });
      framed[kind] = {};
      for (const device of BOTH) framed[kind][device] = await framedIn(app, `page:${device}`);
    }
    t.diagnostic(JSON.stringify(framed));
    const only = { desktop: [id], phone: [id] };
    assert.deepEqual(framed, { valid: only, broken: only, repaired: only });
    await agent[kinds.length]();
    await waitFor(() => input.isEnabled(), 'the agent is free');
    await waitFor(async () => (await page.locator('[data-changing]').count()) === 0, 'the mark goes', 10_000);
  });

const labelsOf = (page) =>
  page.locator('[data-chip]').evaluateAll((all) =>
    all.map((chip) => {
      const row = chip.getBoundingClientRect();
      const parts = [...chip.children].map((one) => ({ one, box: one.getBoundingClientRect() }));

      return {
        id: chip.dataset.chip,
        marks: chip.querySelectorAll('[data-changing], [data-in-work]').length,
        cut: parts
          .filter(
            ({ one, box }) =>
              one.scrollWidth > one.clientWidth + 1 || box.right > row.right + 1 || box.bottom > row.bottom + 1,
          )
          .map(({ one }) => one.textContent.trim()),
        left: row.left,
        right: Math.max(...parts.map(({ box }) => box.right)),
        top: row.top,
      };
    }),
  );

const assertWhole = async (page, what, isMarked) => {
  const labels = await labelsOf(page);
  const marked = labels.filter(({ id }) => isMarked(id));
  assert.equal(marked.length, BOTH.length, `${what}: ${JSON.stringify(labels)}`);
  for (const { id, marks, cut, left, right, top } of marked) {
    assert.equal(marks, 1, `${what}: ${id} names the work`);
    assert.deepEqual(cut, [], `${what}: ${id} is cut`);
    for (const other of labels)
      if (other.id !== id && Math.abs(other.top - top) < 2 && other.left > left)
        assert.ok(right < other.left, `${what}: ${id} reaches ${other.id}`);
  }
};

for (const { name, files, id } of DIRECT)
  test(`${name}: name and mark stand whole in one line at every zoom`, { timeout: 240_000 }, async (t) => {
    const path = `elements/${id}/${id}.html`;
    const [change, draw, end] = await agentOf(t, [
      { [path]: `${files[path]}<!-- neu -->` },
      { [`pages/start/${id}-round-1/a.json`]: JSON.stringify({ name: 'Weg A', why: 'Weil.' }) },
    ]);
    const app = await openProduct(t, files);
    const { page } = app;
    const zoomTo = async (zoom) => {
      await page.evaluate((to) => {
        const canvas = window.ng.getComponent(document.querySelector('et-canvas'));
        canvas.zoomBy(to / canvas.scale());
      }, zoom);
      await page.waitForTimeout(500);
    };
    const shot = async (what) => {
      if (shotDir) await page.screenshot({ path: join(shotDir, `mark-room-${what}-${name}.png`) });
    };
    await standsStill(
      app,
      BOTH.map((device) => `page:${device}`),
    );
    const input = page.getByLabel('Nachricht an den Agent');
    await input.fill(WISH);
    await input.press('Enter');
    const check = async (what, isMarked) => {
      for (const zoom of [1, 0.41, 0.2, 0.1]) {
        await zoomTo(zoom);
        if (zoom === 0.2) await shot(what);
        await assertWhole(page, `${what} at ${zoom}`, isMarked);
      }
    };
    await change();
    await waitFor(async () => (await page.locator('[data-changing]').count()) === BOTH.length, 'the page is marked');
    await check('20', (chip) => chip.startsWith('page:'));
    await draw();
    await waitFor(async () => (await page.locator('[data-in-work]').count()) === BOTH.length, 'the round is marked');
    await page.getByRole('button', { name: 'Einpassen' }).click();
    await page.waitForTimeout(700);
    await shot('round');
    await check('in-round', (chip) => chip.startsWith(`section:${id}:r1:a`));
    await end();
    await waitFor(() => input.isEnabled(), 'the agent is free');
  });
