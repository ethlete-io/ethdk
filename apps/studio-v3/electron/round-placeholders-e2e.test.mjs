import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { canvasProductOf, launchCanvasApp, waitFor } from './fixtures/canvas-app.mjs';
import { alternativeOf, BOTH, CASES, pageTurnOf, studioOf } from './fixtures/further-studio.mjs';
import {
  shotDir,
  shot,
  viewOf,
  cameraOf,
  settled,
  taken,
  written,
  wholeInWidth,
  fakeAgentOf,
} from './fixtures/placeholder-rounds.mjs';

const fixture = (name) => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));

const standsStill = async (page, before, what) => assert.deepEqual(await settled(page), before, what);

const logoSvg = (name, color) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 60"><circle cx="30" cy="30" r="20" fill="${color}"/><text x="62" y="40" font-family="Inter" font-size="28" fill="${color}">${name}</text></svg>`;

const PRODUCTS = [
  { id: 'zahnpasta-shop', brand: 'Frischling', color: '#4f7a5c', logos: ['a', 'b', 'c'] },
  { id: 'lagerleitstand', brand: 'Halle 9', color: '#1d4ed8', logos: ['a', 'b', 'c', 'd'] },
];

const TONE = 'Ruhig und klar';

const WISH = 'Zeig mir andere Farben.';

const foundationStudioOf = async (t, { brand }) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-placeholders-'));
  const { project } = await canvasProductOf(dir);
  const product = join(project, '.ethlete/design/produkt-a');
  await rm(product, { recursive: true });
  await mkdir(join(product, 'start'), { recursive: true });
  await writeFile(join(product, 'product.json'), JSON.stringify({ name: 'Produkt A' }));
  await writeFile(
    join(product, 'start/brief.json'),
    JSON.stringify({ idea: brand, wishes: [{ text: 'Kontakt', met: false }] }),
  );
  const question = {
    id: 'ton',
    text: 'Welcher Ton passt?',
    choice: 'single',
    options: [TONE, 'Laut und schnell'].map((label, at) => ({ id: `o${at}`, label })),
    recommended: ['o0'],
    why: 'Das bestimmt das Logo.',
  };
  const questions = { step: 'fragen', questions: [question] };
  await writeFile(join(product, 'start/questions.json'), JSON.stringify(questions));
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
  const answer = async () => {
    const chat = page.locator('et-chat-panel');
    await chat.getByRole('radio', { name: TONE }).first().click({ timeout: 60_000 });
    await chat.getByRole('button', { name: 'Antworten', exact: true }).click();
  };
  const take = async () => {
    const chip = page.locator('[data-chip^="r1:"] [role="button"]').first();
    await chip.waitFor({ timeout: 60_000 });
    await settled(page);
    await chip.click();
    await page.getByRole('button', { name: 'Übernehmen', exact: true }).click();
  };

  return {
    page,
    product,
    answer,
    take,
    script: (entries) => writeFile(script, JSON.stringify(entries)),
    gate: (name) => join(dir, name),
    open: (name) => writeFile(join(dir, name), ''),
  };
};

const firstOf = (files) => Object.fromEntries(Object.entries(files).filter(([path]) => /\/a\.[^/]+$/u.test(path)));

for (const one of PRODUCTS) {
  test(
    `${one.id}: a logo and a colour round land whole, the first page round has its empty frames`,
    { timeout: 420_000 },
    async (t) => {
      const { page, product, answer, take, script, gate, open } = await foundationStudioOf(t, one);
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
      await script([
        {
          when: TONE,
          steps: [
            {
              files: { 'start/questions.json': JSON.stringify({ step: 'logo', questions: [] }) },
            },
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
        {
          when: WISH,
          steps: [{ starts: ['start/colors-round-1.json'] }],
          gate: gate('wished'),
          files: { 'start/colors-round-1.json': await readFile(fixture('colors-round-1.json'), 'utf8') },
          say: 'Drei Farbwelten gezeichnet.',
        },
      ]);
      const chips = page.locator('[data-chip^="r1:"]');
      const aktuell = page.locator('[data-row="current"]');
      await answer();
      await written(join(product, 'start/questions.json'));
      await open('first');
      await written(join(product, svgPathOf(first)));
      await page.waitForTimeout(1_500);
      assert.equal(await chips.count(), 0, 'no logo on the canvas while the agent draws the others');
      await shot(page, `${one.id}-logo-1-drawing`);
      await open('rest');
      await waitFor(async () => (await chips.count()) === one.logos.length, 'the whole logo round stands', 30_000);
      assert.equal(await aktuell.count(), 0, 'logo: no "Aktuell" while the first round is open');
      assert.ok((await settled(page)).frames.every(({ inWork }) => !inWork));
      await shot(page, `${one.id}-logo-2-after`);

      await take();
      await waitFor(
        async () => (await viewOf(page)).frames.some(({ inWork }) => inWork),
        'the first page round has its empty frames',
        60_000,
      );
      await shot(page, `${one.id}-start-page-drawing`);
      await page.locator('et-chat-panel').getByText('Drei Seiten zur Auswahl').waitFor({ timeout: 90_000 });
      await page.locator('et-tree').getByText('Logo', { exact: true }).first().click();
      await aktuell.waitFor({ timeout: 30_000 });
      await settled(page);
      await shot(page, `${one.id}-logo-4-adopted`);
      await page.locator('et-tree').getByText('Startseite', { exact: true }).first().click();
      await take();
      await page.locator('et-tree').getByText('Farben', { exact: true }).first().waitFor({ timeout: 60_000 });
      await page.locator('et-tree').getByText('Farben', { exact: true }).first().click();
      const before = await settled(page);
      const input = page.getByLabel('Nachricht an den Agent');
      await input.fill(WISH);
      await input.press('Enter');
      await standsStill(page, before, 'the canvas stands still while the agent draws palettes');
      await shot(page, `${one.id}-colours-1-drawing`);
      await open('wished');
      await waitFor(async () => (await chips.count()) === 3, 'the three wished palettes stand', 30_000);
      await shot(page, `${one.id}-colours-2-after`);
    },
  );
}

for (const one of CASES) {
  test(
    `${one.id}: a new page stands in the tree and on the canvas as soon as the agent draws it, and lands whole`,
    { timeout: 300_000 },
    async (t) => {
      const studio = await studioOf(t, one);
      const { page, row, shows, product } = studio;
      const [first, second] = one.pages;
      const gate = join(product, '..', 'page-gate');
      const turn = pageTurnOf(first);
      const started = firstOf(turn.files);
      await studio.script([
        { ...turn, steps: [{ starts: Object.keys(started), files: started }], gate },
        { said: second.wish, say: 'Doch nicht.', files: {} },
      ]);
      await shows('r1:seite:desktop', '');
      await studio.take('r1:seite');
      await shows('page:desktop', '');
      await studio.build(first.name);
      await written(join(product, `pages/${first.id}/layouts-round-1/a.json`));
      await taken(page, 'r1:a:desktop');
      const drawing = await settled(page);
      assert.deepEqual(
        drawing.frames.map(({ id, inWork }) => [id, inWork]),
        BOTH.map((device) => [`r1:a:${device}`, true]),
      );
      assert.equal(await row(first.name).count(), 1, 'the page stands in the tree once');
      await shot(page, `${one.id}-page-1-drawing`);

      await writeFile(gate, '');
      for (const id of ['a', 'b']) for (const device of BOTH) await shows(`r1:${id}:${device}`, first.text);
      await row(first.name).first().waitFor({ timeout: 10_000 });
      assert.deepEqual(await studio.chosen(), [first.name]);
      const after = await settled(page);
      await shot(page, `${one.id}-page-2-after`);
      assert.equal(after.frames.length, 4, 'both variants on both sizes');
      await wholeInWidth(page, after, after.frames);
      for (const { id, w } of after.frames) assert.equal(w, id.endsWith(':phone') ? 390 : 1280, id);
      if (shotDir) {
        await page.setViewportSize({ width: 1920, height: 1080 });
        await settled(page);
        await shot(page, `${one.id}-page-3-after-1920`);
        await page.setViewportSize({ width: 1280, height: 900 });
        await settled(page);
      }
    },
  );
}

for (const one of CASES) {
  test(
    `${one.id}: a new round of the start page has its frames as soon as the agent draws it, and nothing moves when it lands`,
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
          steps: [{ starts: Object.keys(firstOf(files)), files: firstOf(files) }],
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
      const framesOf = ({ frames }, round) => frames.filter(({ id }) => id.startsWith(`r${round}:`));
      const idsOf = (view, round) => framesOf(view, round).map(({ id }) => id);
      const assertStarted = async (view, round) => {
        assert.deepEqual(idsOf(view, round), [`r${round}:a:desktop`, `r${round}:a:phone`]);
        assert.ok(framesOf(view, round).every(({ inWork }) => inWork));
        const { height } = await page.locator('et-canvas').boundingBox();
        const top = view.ty + framesOf(view, round)[0].y * view.scale;
        assert.ok(top >= 0 && top < height / 2, `round ${round} starts in the upper half of the view, at ${top}`);
      };
      await settled(page);
      await say('Zeichne neue Wege.');
      await taken(page, 'r2:a:desktop');
      const drawing = await settled(page);
      await assertStarted(drawing, 2);
      await shot(page, `${one.id}-start-round-1-drawing`);
      const room = await page.locator('et-canvas').boundingBox();
      const assertStand = async (view) => {
        const [desktop, phone, nextDesktop, nextPhone] = framesOf(view, 2);
        assert.deepEqual([desktop.y, desktop.x], [phone.y, nextDesktop.x]);
        assert.equal(nextDesktop.y, nextPhone.y);
        assert.ok(nextDesktop.y > desktop.y + desktop.h, 'the second pair stands below the first');
        await wholeInWidth(page, view, [desktop, phone]);
      };
      await writeFile(gate, '');
      for (const id of ['a', 'b']) for (const device of BOTH) await shows(`r2:${id}:${device}`, 'Neuer Weg');
      const after = await settled(page);
      await shot(page, `${one.id}-start-round-2-after`);
      t.diagnostic(JSON.stringify({ drawing, after }));
      await assertStand(after);
      assert.deepEqual(cameraOf(after), cameraOf(drawing), 'zoom and position');
      const top = after.ty + framesOf(after, 2)[0].y * after.scale;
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

      await say('Zeichne eine Seite.');
      await taken(page, 'r3:a:desktop');
      const onlyDrawing = await settled(page);
      await assertStarted(onlyDrawing, 3);
      await shot(page, `${one.id}-one-1-drawing`);
      await writeFile(onlyGate, '');
      for (const device of BOTH) await shows(`r3:a:${device}`, 'Eine Seite');
      const onlyAfter = await settled(page);
      assert.deepEqual(idsOf(onlyAfter, 3), ['r3:a:desktop', 'r3:a:phone']);
      assert.deepEqual(cameraOf(onlyAfter), cameraOf(onlyDrawing), 'zoom and position');
      assert.equal(await page.locator('[data-chip^="r3:"]').getByText('Empfehlung').count(), 0);
      await shot(page, `${one.id}-one-2-after`);
    },
  );
}

const seeThrough = (name, color) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 100"><rect x="4" y="6" width="116" height="88" rx="30" fill="${color}" fill-opacity="0.45"/><text x="138" y="70" font-family="Figtree" font-size="48" fill="${color}" fill-opacity="0.9">${name}</text></svg>`;

const logoRoundOf = async (t, { repaired }) => {
  const one = { id: 'bootswerft', brand: 'Nordsteg', color: '#1d4ed8' };
  const studio = await foundationStudioOf(t, one);
  const { logos } = JSON.parse(await readFile(fixture('logo-round-1.json'), 'utf8'));
  const round = ['a', 'b'].map((id, at) => ({ ...logos[at], id, name: `Zeichen ${at + 1}`, recommended: !at }));
  const fileOf = (id, size = '') => `start/logo-round-1-${id}${size}.svg`;
  const drawingsOf = (id, svg) => ({ [fileOf(id)]: svg, [fileOf(id, '-small')]: logoSvg(one.brand, one.color) });
  const drawing = seeThrough(one.brand, one.color);
  const unreadable = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><linearGradient id="g"/></svg>`;
  await studio.script([
    {
      when: TONE,
      files: {
        'start/questions.json': JSON.stringify({ step: 'logo', questions: [] }),
        'start/logo-round-1.json': JSON.stringify({ note: 'Erste Zeichen', replies: ['Ruhiger'], logos: round }),
        ...drawingsOf('a', unreadable),
        ...drawingsOf('b', drawing),
      },
      say: 'Die Logos stehen.',
    },
    {
      when: `${fileOf('a')} ist ungültig: <linearGradient> ist nicht erlaubt`,
      gate: studio.gate('repair'),
      files: repaired ? { [fileOf('a')]: drawing } : {},
    },
  ]);
  await studio.answer();
  await written(join(studio.product, fileOf('b')));

  return { ...studio, chips: studio.page.locator('[data-chip^="r1:"]') };
};

test(
  'a logo Studio cannot read is repaired before the round shows, then the recommended one is drawn and taken',
  { timeout: 420_000 },
  async (t) => {
    const { page, product, open, chips } = await logoRoundOf(t, { repaired: true });
    await page.waitForTimeout(4_000);
    assert.equal(await chips.count(), 0);
    await shot(page, 'logo-offered-1-in-repair');
    await open('repair');
    await waitFor(async () => (await chips.count()) === 2, 'both logos are offered', 60_000);
    await settled(page);
    await shot(page, 'logo-offered-2-both');
    await chips.filter({ hasText: 'Zeichen 1' }).locator('[role="button"]').first().click();
    await page.getByRole('button', { name: 'Übernehmen', exact: true }).click();
    await written(join(product, 'assets/logo.svg'));
    assert.match(await readFile(join(product, 'assets/logo.svg'), 'utf8'), /fill-opacity="0\.45"/);
    await page.getByText('Logo', { exact: true }).first().click();
    await settled(page);
    await shot(page, 'logo-offered-3-taken');
  },
);

test('a logo that stays unreadable is not offered, the other one is', { timeout: 420_000 }, async (t) => {
  const { page, open, chips } = await logoRoundOf(t, { repaired: false });
  await open('repair');
  await waitFor(async () => (await chips.count()) === 1, 'only the readable logo is offered', 60_000);
  await settled(page);
  assert.equal(await chips.filter({ hasText: 'Zeichen 2' }).count(), 1);
  await shot(page, 'logo-offered-4-left-out');
});
