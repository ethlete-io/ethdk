import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { canvasProductOf, launchCanvasApp, waitFor } from './fixtures/canvas-app.mjs';
import { alternativeOf, BOTH, CASES, pageTurnOf, studioOf } from './fixtures/further-studio.mjs';
import { CLUB, openProduct, SHOP } from './fixtures/split-canvas.mjs';

const fixture = (name) => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));
const fakeAgent = fileURLToPath(new URL('../e2e/fake-agent.mjs', import.meta.url));
const shotDir = process.env['STUDIO_V3_PLACEHOLDER_SHOTS'];

const shot = async (page, name) => {
  if (!shotDir) return;
  await mkdir(shotDir, { recursive: true });
  await page.screenshot({ path: join(shotDir, `${name}.png`) });
};

const viewOf = (page) =>
  page.evaluate(() => {
    const view = window.ng.getComponent(document.querySelector('et-canvas'));
    const frames = view.layout().frames.map(({ id, x, y, w, h, inWork }) => ({ id, x, y, w, h, inWork }));

    return { scale: view.scale(), tx: view.tx(), ty: view.ty(), frames };
  });

const cameraOf = ({ scale, tx, ty }) => ({ scale, tx, ty });
const boxesOf = ({ frames }) => frames.map(({ x, y, w, h }) => ({ x, y, w, h }));
const drawnIn = (page, count) =>
  waitFor(
    async () => {
      const view = await viewOf(page);

      return view.frames.filter(({ inWork }) => inWork).length === count && view;
    },
    `${count} placeholders`,
    30_000,
  );
const settled = async (page) => {
  await page.waitForTimeout(1_500);

  return viewOf(page);
};

const logoSvg = (name, color) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 60"><circle cx="30" cy="30" r="20" fill="${color}"/><text x="62" y="40" font-family="Inter" font-size="28" fill="${color}">${name}</text></svg>`;

/** The steps after the logo: its step, the adopt message before it, the round file, its fixture and how many placeholders the step opens with. */
const LATER_STEPS = [
  ['farben', 'Logo „', 'colors-round-1.json', 'colors-round-glass.json', 3],
  ['schrift', 'Farben „', 'typography-round-1.json', 'typography-round-1.json', 4],
  ['abstaende', 'Schrift „', 'spacing-round-1.json', 'spacing-round-1.json', 3],
  ['icons', 'Abstände „', 'icons-round-1.json', 'icons-round-1.json', 3],
];

const PRODUCTS = [
  { id: 'zahnpasta-shop', brand: 'Frischling', color: '#4f7a5c', logos: ['a', 'b', 'c'] },
  { id: 'lagerleitstand', brand: 'Halle 9', color: '#1d4ed8', logos: ['a', 'b', 'c', 'd'] },
];

/** Puts a `claude` first on the path that answers from the file `script`. */
const fakeAgentOf = async (t, { dir, project, script }) => {
  const bin = join(dir, 'bin');
  await mkdir(bin);
  await writeFile(join(bin, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${fakeAgent}" "$@"\n`);
  await chmod(join(bin, 'claude'), 0o755);
  const previous = { ...process.env };
  Object.assign(process.env, {
    PATH: [bin, process.env.PATH].join(delimiter),
    FAKE_AGENT_PROJECT: project,
    FAKE_AGENT_SCRIPT: script,
    STUDIO_V3_RECORD: '',
  });
  t.after(() => (process.env = previous));
};

const foundationStudioOf = async (t, { brand }) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-placeholders-'));
  const { project } = await canvasProductOf(dir);
  const product = join(project, '.ethlete/design/produkt-a');
  await rm(product, { recursive: true });
  await mkdir(join(product, 'start'), { recursive: true });
  await writeFile(join(product, 'product.json'), JSON.stringify({ name: 'Produkt A' }));
  await writeFile(join(product, 'start/brief.json'), JSON.stringify({ idea: brand, pages: ['Kontakt'] }));
  const questions = { step: 'richtung', questions: [] };
  await writeFile(join(product, 'start/questions.json'), JSON.stringify(questions));
  await writeFile(join(product, 'start/answers.json'), '{}');
  const round = await readFile(fixture('round-1.json'), 'utf8');
  await writeFile(join(product, 'start/round-1.json'), round.replaceAll('Frischling', brand));
  const script = join(dir, 'script.json');
  await fakeAgentOf(t, { dir, project, script });
  const { page } = await launchCanvasApp(t, { dir, project });
  t.after(() => rm(dir, { recursive: true, force: true }));
  await page.locator('et-select').first().click({ timeout: 90_000 });
  await page
    .locator('et-select-option')
    .filter({ hasText: /Produkt A/u })
    .first()
    .click();
  const take = async () => {
    const chip = page.locator('[data-chip^="r1:"] [role="button"]').first();
    await chip.waitFor({ timeout: 60_000 });
    await settled(page);
    await chip.click();
    await page.getByRole('button', { name: 'Übernehmen', exact: true }).click();
  };

  return {
    page,
    take,
    script: (entries) => writeFile(script, JSON.stringify(entries)),
    gate: (name) => join(dir, name),
    open: (name) => writeFile(join(dir, name), ''),
  };
};

for (const one of PRODUCTS) {
  test(
    `${one.id}: every foundation round stands as placeholders as tall as its view, and the view stays when results land`,
    { timeout: 420_000 },
    async (t) => {
      const { page, take, script, gate, open } = await foundationStudioOf(t, one);
      const svgPathOf = (id) => `start/logo-round-1-${id}.svg`;
      const { logos } = JSON.parse(await readFile(fixture('logo-round-1.json'), 'utf8'));
      const round = one.logos.map((id, at) => ({
        ...logos[at % logos.length],
        id,
        name: `Zeichen ${at + 1}`,
        recommended: !at,
      }));
      const [first, ...others] = one.logos;
      const svgOf = (id) => [svgPathOf(id), logoSvg(one.brand, one.color)];
      const laterRounds = [];
      for (const [step, when, file, fixtureName, placeholders] of LATER_STEPS) {
        laterRounds.push({
          step,
          placeholders,
          when,
          gate: gate(step),
          files: { [`start/${file}`]: await readFile(fixture(fixtureName), 'utf8') },
          say: 'Gezeichnet.',
        });
      }
      await script([
        ...laterRounds,
        {
          when: 'Richtung „Ruhiger Salbei“ übernommen',
          steps: [
            { gate: gate('named'), starts: one.logos.map(svgPathOf) },
            {
              gate: gate('first'),
              files: {
                'start/logo-round-1.json': JSON.stringify({
                  note: 'Erste Zeichen',
                  replies: ['Ruhiger'],
                  logos: round,
                }),
                ...Object.fromEntries([svgOf(first)]),
              },
            },
          ],
          gate: gate('rest'),
          files: Object.fromEntries(others.map(svgOf)),
          say: 'Die Logos stehen.',
        },
      ]);
      const aktuell = page.locator('[data-row="current"]');
      await take();
      await drawnIn(page, 3);
      await open('named');
      await drawnIn(page, one.logos.length);
      const drawing = await settled(page);
      assert.equal(await aktuell.count(), 0, 'logo: no "Aktuell" while the first round is open');
      await shot(page, `${one.id}-logo-1-drawing`);
      await open('first');
      await drawnIn(page, one.logos.length - 1);
      const partly = await settled(page);
      await shot(page, `${one.id}-logo-2-first-landed`);
      await open('rest');
      await drawnIn(page, 0);
      const after = await settled(page);
      await shot(page, `${one.id}-logo-3-after`);
      t.diagnostic(JSON.stringify({ drawing, partly, after }));
      for (const [step, view] of Object.entries({ partly, after })) {
        assert.deepEqual(cameraOf(view), cameraOf(drawing), `${step}: zoom and position`);
        assert.equal(view.frames.length, drawing.frames.length, `${step}: one frame per placeholder`);
        assert.deepEqual(boxesOf(view), boxesOf(drawing), `${step}: every logo stands at its placeholder`);
      }

      for (const { step, placeholders } of laterRounds) {
        await take();
        await drawnIn(page, placeholders);
        const stepDrawing = await settled(page);
        assert.equal(await aktuell.count(), step === 'farben' ? 1 : 0, `${step}: "Aktuell" while the round is open`);
        const canvas = page.frames().find((frame) => frame.url().includes('canvas.html'));
        await waitFor(
          async () => (await canvas.locator('[data-drawing]').count()) === placeholders,
          `${step}: drawn placeholders`,
          10_000,
        );
        await shot(page, `${one.id}-${step}-1-drawing`);
        await open(step);
        await drawnIn(page, 0);
        const stepAfter = await settled(page);
        await shot(page, `${one.id}-${step}-2-after`);
        t.diagnostic(`${step} ${JSON.stringify({ drawing: stepDrawing, after: stepAfter })}`);
        assert.deepEqual(cameraOf(stepAfter), cameraOf(stepDrawing), `${step}: zoom and position`);
        const placed = boxesOf(stepDrawing).slice(0, stepAfter.frames.length);
        const landed = boxesOf(stepAfter);
        if (step === 'abstaende') {
          const placeOf = ({ x, y, w }) => ({ x, y, w });
          assert.deepEqual(landed.map(placeOf), placed.map(placeOf), `${step}: every result stands at its placeholder`);
        } else {
          assert.deepEqual(landed, placed, `${step}: every result stands at its placeholder, at its size`);
        }
      }

      await page.locator('et-tree').getByText('Logo', { exact: true }).first().click();
      await aktuell.waitFor({ timeout: 30_000 });
      await settled(page);
      await shot(page, `${one.id}-logo-4-adopted`);
    },
  );
}

for (const one of CASES) {
  test(
    `${one.id}: a new page stands in the tree and on the canvas at its start, and the view stays when it lands`,
    { timeout: 300_000 },
    async (t) => {
      const studio = await studioOf(t, one);
      const { page, row, shows, product } = studio;
      const [first, second] = one.pages;
      const gate = join(product, '..', 'page-gate');
      const turn = pageTurnOf(first);
      await studio.script([
        { ...turn, steps: [{ gate, files: {} }] },
        { when: second.name, say: 'Doch nicht.', files: {} },
      ]);
      await shows('r1:seite:desktop', '');
      await studio.take('r1:seite');
      const asked = Date.now();
      await studio.build(first.name);
      await row(first.name).first().waitFor({ timeout: 10_000 });
      await drawnIn(page, 2);
      t.diagnostic(`the page stands after ${Date.now() - asked} ms`);
      const drawing = await settled(page);
      assert.deepEqual(await studio.chosen(), [first.name]);
      await shot(page, `${one.id}-page-1-start`);
      const room = await page.locator('et-canvas').boundingBox();
      for (const { id, x, w } of drawing.frames) {
        const left = drawing.tx + x * drawing.scale;
        assert.ok(left >= 0 && left + w * drawing.scale <= room.width, `${id} stands whole in the width of the view`);
      }
      for (const { id, w } of drawing.frames) assert.equal(w, id.endsWith(':phone') ? 390 : 1280, id);

      await writeFile(gate, '');
      for (const device of ['desktop', 'phone']) await shows(`r1:a:${device}`, first.text);
      await drawnIn(page, 0);
      const after = await settled(page);
      await shot(page, `${one.id}-page-2-after`);
      if (shotDir) {
        await page.setViewportSize({ width: 1920, height: 1080 });
        await settled(page);
        await shot(page, `${one.id}-page-3-after-1920`);
        await page.setViewportSize({ width: 1280, height: 900 });
        await settled(page);
      }
      t.diagnostic(JSON.stringify({ drawing, after }));
      assert.deepEqual(cameraOf(after), cameraOf(drawing), 'zoom and position');
      assert.deepEqual(boxesOf(after)[0], boxesOf(drawing)[0], 'the first frame keeps its place');
    },
  );
}

for (const one of CASES) {
  test(
    `${one.id}: a new round of the start page stands pair below pair, and a landed variant shows`,
    { timeout: 300_000 },
    async (t) => {
      const { page, product, script, say, shows } = await studioOf(t, one);
      const gate = join(product, '..', 'start-gate');
      const dir = 'pages/start/layouts-round-2';
      const onlyGate = join(product, '..', 'only-gate');
      const onlyDir = 'pages/start/layouts-round-3';
      const draft = { html: `<section data-section="neu" data-name="Neu"><h1>Neuer Weg</h1></section>`, css: '' };
      const files = { ...alternativeOf(dir, 'a', draft), ...alternativeOf(dir, 'b', draft) };
      await script([
        {
          when: 'Zeichne neue Wege.',
          steps: [{ starts: [`${dir}/a.html`, `${dir}/b.html`] }],
          gate,
          files,
          say: 'Gezeichnet.',
        },
        {
          when: 'Zeichne eine Seite.',
          steps: [{ starts: [`${onlyDir}/a.html`] }],
          gate: onlyGate,
          files: alternativeOf(onlyDir, 'a', {
            ...draft,
            html: draft.html.replace('Neuer Weg', 'Eine Seite'),
            more: { recommended: true },
          }),
          say: 'Gezeichnet.',
        },
      ]);
      await shows('r1:seite:desktop', '');
      await say('Zeichne neue Wege.');
      await drawnIn(page, 4);
      const drawing = await settled(page);
      await shot(page, `${one.id}-start-round-1-drawing`);
      const room = await page.locator('et-canvas').boundingBox();
      const pairs = ({ frames }) => frames.filter(({ id }) => id.startsWith('r2:'));
      const assertStand = (view) => {
        const [desktop, phone, nextDesktop, nextPhone] = pairs(view);
        assert.deepEqual([desktop.y, desktop.x], [phone.y, nextDesktop.x]);
        assert.equal(nextDesktop.y, nextPhone.y);
        assert.ok(nextDesktop.y > desktop.y + desktop.h, 'the second pair stands below the first');
        for (const { id, x, w } of [desktop, phone]) {
          const left = view.tx + x * view.scale;
          assert.ok(left >= 0 && left + w * view.scale <= room.width, `${id} stands whole in the width of the view`);
        }
      };
      assertStand(drawing);

      await writeFile(gate, '');
      for (const device of BOTH) await shows(`r2:a:${device}`, 'Neuer Weg');
      await drawnIn(page, 0);
      const after = await settled(page);
      await shot(page, `${one.id}-start-round-2-after`);
      t.diagnostic(JSON.stringify({ drawing, after }));
      assertStand(after);
      assert.deepEqual(cameraOf(after), cameraOf(drawing), 'zoom and position');
      const top = after.ty + pairs(after)[0].y * after.scale;
      assert.ok(top >= 0 && top < room.height, 'the first landed variant starts in the view');
      const chips = page.locator('[data-chip^="r2:"] [role="button"]');
      await chips.first().focus();
      const reached = [];
      for (let step = 0; step < 4; step++) {
        reached.push(
          await page.evaluate(() => document.activeElement.closest('[data-chip]')?.getAttribute('data-chip')),
        );
        await page.keyboard.press('Tab');
      }
      assert.deepEqual(reached, ['r2:a:desktop', 'r2:a:phone', 'r2:b:desktop', 'r2:b:phone']);

      const onlyIds = async () => (await settled(page)).frames.map(({ id }) => id).filter((id) => id.startsWith('r3:'));
      await say('Zeichne eine Seite.');
      await drawnIn(page, 2);
      assert.deepEqual(await onlyIds(), ['r3:a:desktop', 'r3:a:phone']);
      await shot(page, `${one.id}-one-1-drawing`);
      await writeFile(onlyGate, '');
      for (const device of BOTH) await shows(`r3:a:${device}`, 'Eine Seite');
      await drawnIn(page, 0);
      assert.deepEqual(await onlyIds(), ['r3:a:desktop', 'r3:a:phone']);
      assert.equal(await page.locator('[data-chip^="r3:"]').getByText('Empfehlung').count(), 0);
      await shot(page, `${one.id}-one-2-after`);
    },
  );
}

const SPLIT = [
  { id: 'kaffeeladen', files: SHOP, section: 'regal', component: 'sorte' },
  { id: 'sportverein', files: CLUB, section: 'spieltag', component: 'spiel' },
];

for (const { id, files, section, component } of SPLIT) {
  test(
    `${id}: the placeholders of a section and a component are as tall as the section on the page today`,
    { timeout: 300_000 },
    async (t) => {
      const dir = await mkdtemp(join(tmpdir(), 'studio-v3-placeholders-'));
      t.after(() => rm(dir, { recursive: true, force: true }));
      const script = join(dir, 'script.json');
      await fakeAgentOf(t, { dir, project: dir, script });
      const { page, pick, canvas } = await openProduct(t, files);
      const titleOf = (name) => name[0].toUpperCase() + name.slice(1);
      const roundOf = (folder, name) => {
        const copy = Object.fromEntries(
          ['html', 'css', 'component.ts'].flatMap((type) => {
            const text = files[`${folder === 'components' ? folder : 'elements'}/${name}/${name}.${type}`];

            return text ? [[type, text]] : [];
          }),
        );
        const at = `${folder === 'components' ? `components/${name}` : 'pages/start'}/${name}-round-1`;

        return ['a', 'b', 'c'].map((key) =>
          alternativeOf(at, key, { html: copy.html, css: copy.css, source: copy['component.ts'] }),
        );
      };
      const turns = [
        ['section', 'Bitte ruhiger.', roundOf('pages', section)],
        ['component', 'Mehr Abstand hier.', roundOf('components', component)],
      ].map(([kind, when, alternatives]) => {
        const gate = join(dir, `${kind}-gate`);
        const all = Object.assign({}, ...alternatives);
        const starts = Object.keys(all).filter((path) => path.endsWith('.html'));

        // The first `.json` says it is a round; until then Studio shows one frame only.
        const [first] = Object.keys(all).filter((path) => path.endsWith('.json'));
        const steps = [{ files: { [first]: all[first] }, starts }];

        return { kind, when, gate, steps, files: all, say: 'Gezeichnet.' };
      });
      await writeFile(script, JSON.stringify(turns));
      await waitFor(
        async () => (await canvas().locator('[data-frame-box="page:desktop"] [data-ready]').count()) > 0,
        'the page paints',
      );
      for (const { kind, when, gate } of turns) {
        await pick(titleOf(kind === 'component' ? component : section));
        if (kind === 'component') {
          await canvas().locator(`[data-frame-box^="component-${component}:"]`).first().waitFor({ timeout: 30_000 });
        }
        const input = page.getByLabel('Nachricht an den Agent');
        await input.fill(when);
        await input.press('Enter');
        await drawnIn(page, 6);
        const drawing = await settled(page);
        await shot(page, `${id}-${kind}-1-drawing`);
        await writeFile(gate, '');
        await drawnIn(page, 0);
        const after = await settled(page);
        await shot(page, `${id}-${kind}-2-after`);
        const ofRound = (view) => boxesOf({ frames: view.frames.filter((frame) => frame.id.startsWith(`${kind}:`)) });
        t.diagnostic(`${kind} ${JSON.stringify([drawing, after].map((view) => ofRound(view).map(({ h }) => h)))}`);
        assert.deepEqual(ofRound(after), ofRound(drawing), `${kind}: every alternative stands at its placeholder`);
        assert.deepEqual(cameraOf(after), cameraOf(drawing), `${kind}: zoom and position`);
      }
    },
  );
}
