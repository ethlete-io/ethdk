import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { canvasProductOf, launchCanvasApp, waitFor } from './fixtures/canvas-app.mjs';
import { markSectionIn } from './fixtures/explorer-rows.mjs';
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
const settled = async (page) => {
  await page.waitForTimeout(1_500);

  return viewOf(page);
};

/** The start of the frame id of the opened component `id`: a component drawn as a table names the use after it. */
const drawingOf = (id) => `drawing-${id}-${id}`;

/** The canvas draws the frame `id` before Studio's own view of it follows: only then are its place and zoom the ones that stay. */
const taken = (page, id) =>
  waitFor(
    () =>
      page.evaluate((wanted) => {
        const view = window.ng.getComponent(document.querySelector('et-canvas'));

        return (
          view.fittedKey() === view.held.fitKey() && view.layout().frames.some((frame) => frame.id.startsWith(wanted))
        );
      }, id),
    `Studio shows ${id} at its own zoom`,
    30_000,
  );

const written = (path) => waitFor(() => existsSync(path), `the agent wrote ${path}`, 60_000);
const standsStill = async (page, before, what) => assert.deepEqual(await settled(page), before, what);
const wholeInWidth = async (page, { scale, tx }, frames) => {
  const room = await page.locator('et-canvas').boundingBox();
  for (const { id, x, w } of frames) {
    const left = tx + x * scale;
    assert.ok(left >= 0 && left + w * scale <= room.width, `${id} stands whole in the width of the view`);
  }
};

const logoSvg = (name, color) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 60"><circle cx="30" cy="30" r="20" fill="${color}"/><text x="62" y="40" font-family="Inter" font-size="28" fill="${color}">${name}</text></svg>`;

const PRODUCTS = [
  { id: 'zahnpasta-shop', brand: 'Frischling', color: '#4f7a5c', logos: ['a', 'b', 'c'] },
  { id: 'lagerleitstand', brand: 'Halle 9', color: '#1d4ed8', logos: ['a', 'b', 'c', 'd'] },
];

const TONE = 'Ruhig und klar';
const WISH = 'Zeig mir andere Farben.';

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

const firstOf = (files) => Object.fromEntries(Object.entries(files).filter(([path]) => /\/a\.[^/]+$/u.test(path)));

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

const withText = (files, path, pairs) => ({
  ...files,
  [path]: pairs.reduce((text, [from, to]) => {
    assert.ok(text.includes(from), `${path} holds ${from}`);

    return text.replace(from, to);
  }, files[path]),
});

/** An input that is on or off makes the standing drawing a table, whatever the uses give it: here it is a text, the same in both uses. */
const CLUB_WITHOUT_TABLE = [
  [
    'pages/start/page.component.ts',
    [
      ['heim: true', "heim: 'ja'"],
      ['heim: false', "heim: 'ja'"],
    ],
  ],
  ['elements/spieltag/spieltag.component.ts', [['heim: boolean', 'heim: string']]],
  ['components/spiel/spiel.component.ts', [['heim = input.required<boolean>', 'heim = input.required<string>']]],
].reduce((files, [path, pairs]) => withText(files, path, pairs), CLUB);

const SPLIT = [
  { id: 'kaffeeladen', files: SHOP, section: 'regal', component: 'sorte' },
  { id: 'sportverein', files: CLUB, section: 'spieltag', component: 'spiel' },
];

const SPLIT_ONCE = SPLIT.map((one) => (one.files === CLUB ? { ...one, files: CLUB_WITHOUT_TABLE } : one));

for (const { id, files, section, component } of SPLIT_ONCE) {
  test(
    `${id}: a section and a component round have their frames as soon as the agent draws them, and nothing moves when they land`,
    { timeout: 300_000 },
    async (t) => {
      const dir = await mkdtemp(join(tmpdir(), 'studio-v3-placeholders-'));
      t.after(() => rm(dir, { recursive: true, force: true }));
      const script = join(dir, 'script.json');
      await fakeAgentOf(t, { dir, project: dir, script });
      const { page, product, pick, canvas } = await openProduct(t, files);
      const titleOf = (name) => name[0].toUpperCase() + name.slice(1);
      const roundOf = (folder, name, round) => {
        const copy = Object.fromEntries(
          ['html', 'css', 'component.ts'].flatMap((type) => {
            const text = files[`${folder === 'components' ? folder : 'elements'}/${name}/${name}.${type}`];

            return text ? [[type, text]] : [];
          }),
        );
        const at = `${folder === 'components' ? `components/${name}` : 'pages/start'}/${name}-round-${round}`;

        return ['a', 'b', 'c'].map((key) =>
          alternativeOf(at, key, { html: copy.html, css: copy.css, source: copy['component.ts'] }),
        );
      };
      const turns = [
        ['section', 1, 'Bitte ruhiger.', roundOf('pages', section, 1)],
        ['section', 2, 'Und jetzt lauter.', roundOf('pages', section, 2)],
        ['component', 1, 'Mehr Abstand hier.', roundOf('components', component, 1)],
        ['component', 2, 'Weniger Abstand hier.', roundOf('components', component, 2)],
      ].map(([kind, round, when, alternatives]) => {
        const gate = join(dir, `${kind}-${round}-gate`);
        const all = Object.assign({}, ...alternatives);
        const steps = [{ starts: Object.keys(alternatives[0]), files: alternatives[0] }];

        return {
          kind,
          round,
          isMovedByHand: round === 2,
          when,
          gate,
          first: Object.keys(alternatives[0]).at(-1),
          steps,
          files: all,
          say: 'Gezeichnet.',
        };
      });
      await writeFile(script, JSON.stringify(turns));
      await waitFor(
        async () => (await canvas().locator('[data-frame-box="page:desktop"] [data-ready]').count()) > 0,
        'the page paints',
      );
      await taken(page, 'page:desktop');
      for (const { kind, when, gate, first, round, isMovedByHand } of turns) {
        if (kind === 'section') await markSectionIn(page, titleOf(section));
        else await pick(titleOf(component));
        if (kind === 'component') await taken(page, drawingOf(component));
        const before = await settled(page);
        const input = page.getByLabel('Nachricht an den Agent');
        await input.fill(when);
        await input.press('Enter');
        await written(join(product, first));
        const ofRound = ({ frames }) =>
          frames.filter(({ id }) => id.startsWith(`${kind}:`) && id.includes(`:r${round}:`));
        await waitFor(async () => ofRound(await viewOf(page)).length === 2, `${kind}: the frames stand`, 30_000);
        const drawing = await settled(page);
        await shot(page, `${id}-${kind}-${round}-1-drawing`);
        assert.ok(ofRound(drawing).every(({ inWork }) => inWork));
        assert.equal(drawing.scale, before.scale, `${kind}: the zoom stays`);
        const { height } = await page.locator('et-canvas').boundingBox();
        const top = drawing.ty + Math.min(...ofRound(drawing).map(({ y }) => y)) * drawing.scale;
        assert.ok(top >= 0 && top < height / 2, `${kind}: the round starts in the upper half of the view, at ${top}`);
        if (round === 2) assert.equal(await page.locator('[data-chip*=":r1:"]').count(), 0, 'the older round folds');
        if (isMovedByHand) {
          const box = await page.locator('et-canvas').boundingBox();
          await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
          await page.mouse.wheel(90, 0);
        }
        const moved = await settled(page);
        assert.equal(moved.tx !== drawing.tx, isMovedByHand);
        await writeFile(gate, '');
        await waitFor(async () => ofRound(await viewOf(page)).length === 6, `${kind}: the whole round stands`, 60_000);
        const after = await settled(page);
        await shot(page, `${id}-${kind}-${round}-2-after`);
        t.diagnostic(`${kind} ${JSON.stringify([before, after].map(cameraOf))}`);
        assert.equal(ofRound(after).length, 6);
        assert.ok(ofRound(after).every(({ inWork }) => !inWork));
        assert.deepEqual(cameraOf(after), cameraOf(moved), `${kind}: the view stays`);
        const sizesOf = (view) =>
          ofRound(view)
            .slice(0, kind === 'component' ? 1 : 2)
            .map(({ w, h }) => [w, h]);
        assert.deepEqual(sizesOf(drawing), sizesOf(after), `${kind}: the empty frames have the size of the variant`);
      }
    },
  );
}

const SHOP_WITH_NARROW_TABLE = [
  [
    'pages/start/page.component.ts',
    [
      ['preis: 14', 'preis: 14, neu: true'],
      ['preis: 17', 'preis: 17, neu: false'],
    ],
  ],
  [
    'elements/regal/regal.component.ts',
    [['{ name: string; preis: number }', '{ name: string; preis: number; neu: boolean }']],
  ],
  ['elements/regal/regal.html', [['[preis]="sorte.preis"', '[preis]="sorte.preis" [neu]="sorte.neu"']]],
  [
    'elements/regal/regal.css',
    [
      [
        'ul { list-style: none;',
        'ul { display: grid; grid-template-columns: repeat(3, 1fr); gap: 20px; list-style: none;',
      ],
    ],
  ],
  [
    'components/sorte/sorte.component.ts',
    [
      [
        'public preis = input.required<number>();',
        'public preis = input.required<number>(); public neu = input.required<boolean>();',
      ],
    ],
  ],
  ['components/sorte/sorte.html', [[' Euro</span>', ' Euro</span>@if (neu()) {<em>Neu</em>}']]],
  [
    'components/sorte/sorte.css',
    [
      ['display: flex;', 'display: flex; flex-wrap: wrap;'],
      ['font-size: 22px; }', 'font-size: 22px; } em { flex-basis: 100%; }'],
    ],
  ],
].reduce((files, [path, pairs]) => withText(files, path, pairs), SHOP);

for (const { id, files, component, isNarrow } of [
  { id: 'kaffeeladen', files: SHOP_WITH_NARROW_TABLE, component: 'sorte', isNarrow: true },
  { id: 'sportverein', files: CLUB, component: 'spiel', isNarrow: false },
]) {
  test(
    `${id}: the empty frame of a component drawn as a table of inputs has the size of one component`,
    { timeout: 300_000 },
    async (t) => {
      const dir = await mkdtemp(join(tmpdir(), 'studio-v3-placeholders-'));
      t.after(() => rm(dir, { recursive: true, force: true }));
      const script = join(dir, 'script.json');
      const gate = join(dir, 'gate');
      await fakeAgentOf(t, { dir, project: dir, script });
      const { page, pick, canvas } = await openProduct(t, files);
      const [html, css, source] = ['html', 'css', 'component.ts'].map(
        (type) => files[`components/${component}/${component}.${type}`],
      );
      const alternatives = ['a', 'b'].map((key) =>
        alternativeOf(`components/${component}/${component}-round-1`, key, { html, css, source }),
      );
      await writeFile(
        script,
        JSON.stringify([
          {
            when: 'Mehr Abstand hier.',
            steps: [{ starts: Object.keys(alternatives[0]), files: alternatives[0] }],
            gate,
            files: Object.assign({}, ...alternatives),
            say: 'Gezeichnet.',
          },
        ]),
      );
      await waitFor(
        async () => (await canvas().locator('[data-frame-box="page:desktop"] [data-ready]').count()) > 0,
        'the page paints',
      );
      await pick(component[0].toUpperCase() + component.slice(1));
      await taken(page, drawingOf(component));
      const [table] = (await settled(page)).frames;
      const input = page.getByLabel('Nachricht an den Agent');
      await input.fill('Mehr Abstand hier.');
      await input.press('Enter');
      const ofRound = ({ frames }) => frames.filter((frame) => frame.id.startsWith('component:'));
      await waitFor(async () => ofRound(await viewOf(page)).length === 2, 'the empty frames stand', 30_000);
      const empty = await settled(page);
      assert.ok(ofRound(empty).every(({ inWork }) => inWork));
      await shot(page, `${id}-table-1-empty`);
      await writeFile(gate, '');
      await waitFor(
        async () => {
          const frames = ofRound(await viewOf(page));

          return frames.length === 4 && frames.every(({ inWork }) => !inWork);
        },
        'the round lands',
        60_000,
      );
      await waitFor(
        () =>
          canvas().evaluate(() => {
            const sites = [...document.querySelectorAll('[data-frame-box^="component:"] et-design-component-site')];

            return sites.length === 4 && sites.every((site) => window.ng.getComponent(site).isFinished());
          }),
        'every frame of the round is drawn',
        30_000,
      );
      const landed = await settled(page);
      await shot(page, `${id}-table-2-landed`);
      const [before, after] = [empty, landed].map((view) => ofRound(view).slice(0, 2));
      t.diagnostic(JSON.stringify({ table, before, after }));
      assert.ok(table.h > after[0].h, 'the table is taller than one component');
      assert.equal(after[0].w < 640, isNarrow, 'the component is as wide as its place');
      const boxOf = ({ x, y, w, h }) => ({ x, y, w, h });
      assert.deepEqual(boxOf(before[0]), boxOf(after[0]), 'the frame stays as it is when the variant lands in it');
      assert.deepEqual(cameraOf(landed), cameraOf(empty), 'the view stays');
    },
  );
}

const SAID = {
  regal: ['{{ titel() }}', 'Heute frisch'],
  sorte: [' Euro', ' Taler'],
  spieltag: ['Spieltag', 'Heimrunde'],
  spiel: ['Gegen ', 'Zu Gast: '],
};

for (const { id, files, section, component } of SPLIT)
  for (const [kind, name] of [
    ['section', section],
    ['component', component],
  ])
    test(
      `${id}: an option of the older ${kind} round is picked while the newer one is drawn, which stays open`,
      { timeout: 300_000 },
      async (t) => {
        const dir = await mkdtemp(join(tmpdir(), 'studio-v3-older-round-'));
        t.after(() => rm(dir, { recursive: true, force: true }));
        const script = join(dir, 'script.json');
        const gate = join(dir, 'gate');
        await fakeAgentOf(t, { dir, project: dir, script });
        const { page, product, pick, canvas } = await openProduct(t, files);
        const home = `${kind === 'component' ? 'components' : 'elements'}/${name}/${name}`;
        const [html, css, source] = ['html', 'css', 'component.ts'].map((type) => files[`${home}.${type}`]);
        const [from, to] = SAID[name];
        const said = html.replace(from, to);
        assert.notEqual(said, html);
        const roundOf = (number) =>
          ['a', 'b'].map((key) =>
            alternativeOf(
              `${kind === 'component' ? `components/${name}` : 'pages/start'}/${name}-round-${number}`,
              key,
              { html: number === 1 && key === 'b' ? said : html, css, source },
            ),
          );
        const [older, newer] = [roundOf(1), roundOf(2)];
        const say = 'Gezeichnet.';
        await writeFile(
          script,
          JSON.stringify([
            { when: 'Bitte ruhiger.', files: Object.assign({}, ...older), say },
            {
              when: 'Und jetzt lauter.',
              steps: [{ starts: Object.keys(newer[0]), files: newer[0] }],
              gate,
              files: Object.assign({}, ...newer),
              say,
            },
            { when: 'bernommen', files: {}, say: 'Gut.' },
          ]),
        );
        await waitFor(
          async () => (await canvas().locator('[data-frame-box="page:desktop"] [data-ready]').count()) > 0,
          'the page paints',
        );
        await taken(page, 'page:desktop');
        const title = name[0].toUpperCase() + name.slice(1);
        if (kind === 'section') await markSectionIn(page, title);
        else await pick(title);
        const input = page.getByLabel('Nachricht an den Agent');
        const framesOf = async (number) =>
          (await viewOf(page)).frames.filter((frame) => frame.id.startsWith(`${kind}:${name}:r${number}:`));
        const row = (number) => page.locator(`[data-row="round-${number}"]`);
        const chip = (key) => page.locator(`[data-chip="${key}"]`);
        const button = page.getByRole('button', { name: 'Übernehmen', exact: true });
        const status = page.locator('et-chat-panel span.whitespace-pre-line');
        const read = () => readFile(join(product, `${home}.html`), 'utf8');

        await input.fill('Bitte ruhiger.');
        await input.press('Enter');
        await waitFor(async () => (await framesOf(1)).length === 4, 'the older round stands', 60_000);
        await waitFor(async () => (await status.count()) === 0, 'the agent is free', 60_000);
        await input.fill('Und jetzt lauter.');
        await input.press('Enter');
        await waitFor(async () => (await framesOf(2)).length === 2, 'the newer round is in work', 60_000);
        await waitFor(async () => (await framesOf(1)).length === 0, 'the older round folds');
        await settled(page);

        await row(1)
          .getByRole('button', { name: /Runde 1/u })
          .click();
        await waitFor(async () => (await framesOf(1)).length === 4, 'the older round opens');
        await settled(page);
        const olderFrame = `${kind}:${name}:r1:b:desktop`;
        await page.getByRole('button', { name: 'Einpassen' }).click();
        await settled(page);
        assert.equal(await row(1).getByText('Empfehlung').count(), 0);
        assert.equal(await chip(`${kind}:${name}:r1:a:desktop`).getByText('Empfehlung').count(), 0);
        await chip(olderFrame).locator('[role="button"]').click();
        await shot(page, `${id}-${kind}-older-1-chosen`);
        await button.click({ timeout: 20_000 });
        await waitFor(async () => (await read()).includes(to), 'the older option is taken', 30_000);
        await waitFor(async () => (await row(1).count()) === 0, 'the picked round closes', 20_000);
        await settled(page);
        await shot(page, `${id}-${kind}-older-2-picked`);
        assert.equal(await status.count(), 1, 'the agent still works');
        assert.deepEqual(
          (await framesOf(2)).map(({ inWork }) => inWork),
          [true, true],
          'the newer round stays, in work',
        );

        await writeFile(gate, '');
        await waitFor(
          async () => {
            const frames = await framesOf(2);

            return frames.length === 4 && frames.every(({ inWork }) => !inWork);
          },
          'the newer round lands open',
          60_000,
        );
        await shot(page, `${id}-${kind}-older-3-landed`);
        assert.ok((await read()).includes(to), 'the pick stands');
      },
    );

for (const { id, files, section } of SPLIT) {
  test(
    `${id}: a view moved past the page while the agent draws stays there when the round lands`,
    { timeout: 300_000 },
    async (t) => {
      const dir = await mkdtemp(join(tmpdir(), 'studio-v3-moved-past-'));
      t.after(() => rm(dir, { recursive: true, force: true }));
      const script = join(dir, 'script.json');
      const gate = join(dir, 'gate');
      await fakeAgentOf(t, { dir, project: dir, script });
      const { page, product, canvas } = await openProduct(t, files);
      const [html, css, source] = ['html', 'css', 'component.ts'].map(
        (type) => files[`elements/${section}/${section}.${type}`],
      );
      const alternatives = ['a', 'b', 'c'].map((key) =>
        alternativeOf(`pages/start/${section}-round-1`, key, { html, css, source }),
      );
      const when = 'Bitte ruhiger.';
      const turn = { when, gate, steps: [{ files: alternatives[0] }], files: Object.assign({}, ...alternatives) };
      await writeFile(script, JSON.stringify([{ ...turn, say: 'Gezeichnet.' }]));
      await waitFor(
        async () => (await canvas().locator('[data-frame-box="page:desktop"] [data-ready]').count()) > 0,
        'the page paints',
      );
      await taken(page, 'page:desktop');
      await markSectionIn(page, section[0].toUpperCase() + section.slice(1));
      await settled(page);
      const input = page.getByLabel('Nachricht an den Agent');
      await input.fill(when);
      await input.press('Enter');
      await written(join(product, Object.keys(alternatives[0]).at(-1)));
      await settled(page);
      const area = await page.locator('et-canvas').boundingBox();
      const isPast = ({ scale, ty, frames }) => frames.every(({ y }) => ty + y * scale > area.height);
      for (let drag = 0; drag < 6 && !isPast(await viewOf(page)); drag += 1) {
        await page.mouse.move(area.x + 12, area.y + 100);
        await page.mouse.down();
        await page.mouse.move(area.x + 12, area.y + area.height - 150, { steps: 5 });
        await page.mouse.up();
      }
      const moved = await settled(page);
      assert.ok(isPast(moved), 'no frame is in view');
      await shot(page, `${id}-moved-past-1`);
      await writeFile(gate, '');
      const ofRound = ({ frames }) => frames.filter((frame) => frame.id.startsWith('section:'));
      await waitFor(async () => ofRound(await viewOf(page)).length === 6, 'the whole round stands', 60_000);
      const after = await settled(page);
      await shot(page, `${id}-moved-past-2`);
      assert.deepEqual(cameraOf(after), cameraOf(moved), 'the view stays where the person left it');
    },
  );
}

/** Opens the component again after the page: its first view fits the page's width, only the next one its own. */
const reopen = async ({ page, pick }, { component, title }) => {
  const stands = () => taken(page, drawingOf(component));
  await pick(title);
  await stands();
  await settled(page);
  await pick('Startseite');
  await settled(page);
  await pick(title);
  await stands();

  return settled(page);
};

/** A width that reaches beyond the page from where the page places the component. */
const WIDER = {
  kaffeeladen: ':host { min-width: 1240px; }',
  sportverein: ':host { min-width: 1600px; }',
};

/** What the frame `id` shows of the component alone: its edges on the screen, and the share of its middle row in the colour of the empty frame. */
const drawnIn = async ({ page, canvas }, { id, component }) => {
  const frame = canvas().locator(`[data-frame-box="${id}"]`);
  const box = await frame.boundingBox();
  const drawing = await frame.locator(`[studio-component-${component}][data-studio-alone]`).boundingBox();
  const last = await frame.locator(`[studio-component-${component}][data-studio-alone] > :last-child`).boundingBox();
  const empty = await frame.evaluate((element) => getComputedStyle(element).backgroundColor.match(/\d+/gu).map(Number));
  const { width, height, data } = PNG.sync.read(await page.screenshot({ clip: box }));
  const row = Array.from({ length: width - 4 }, (_, x) => [
    ...data.subarray((Math.floor(height / 2) * width + x + 2) * 4).subarray(0, 3),
  ]);

  return {
    box,
    drawing,
    last,
    emptyShare: row.filter((rgb) => rgb.every((value, at) => value === empty[at])).length / row.length,
  };
};

for (const { id, files, component } of SPLIT_ONCE) {
  for (const isWider of [false, true]) {
    test(
      `${id}: a component round ${isWider ? 'with a variant wider than the view' : 'as wide as its component'} keeps the zoom when it lands`,
      { timeout: 300_000 },
      async (t) => {
        const dir = await mkdtemp(join(tmpdir(), 'studio-v3-component-zoom-'));
        t.after(() => rm(dir, { recursive: true, force: true }));
        const script = join(dir, 'script.json');
        await fakeAgentOf(t, { dir, project: dir, script });
        const { page, pick, canvas } = await openProduct(t, files);
        const [html, css, source] = ['html', 'css', 'component.ts'].map(
          (type) => files[`components/${component}/${component}.${type}`],
        );
        const round = Object.assign(
          {},
          ...['a', 'b', 'c'].map((key) =>
            alternativeOf(`components/${component}/${component}-round-1`, key, {
              html,
              css: isWider && key === 'b' ? `${css}\n${WIDER[id]}` : css,
              source,
            }),
          ),
        );
        await writeFile(script, JSON.stringify([{ when: 'Mehr Abstand hier.', files: round, say: 'Gezeichnet.' }]));
        await waitFor(
          async () => (await canvas().locator('[data-frame-box="page:desktop"] [data-ready]').count()) > 0,
          'the page paints',
        );
        const title = component[0].toUpperCase() + component.slice(1);
        const before = await reopen({ page, pick }, { component, title });
        const name = `${id}-${isWider ? 'wider' : 'same'}`;
        await shot(page, `${name}-1-before`);
        const input = page.getByLabel('Nachricht an den Agent');
        await input.fill('Mehr Abstand hier.');
        await input.press('Enter');
        const ofRound = ({ frames }) => frames.filter((frame) => frame.id.startsWith('component:'));
        await waitFor(async () => ofRound(await viewOf(page)).length === 6, 'the whole round stands', 60_000);
        const after = await settled(page);
        await shot(page, `${name}-2-after`);
        const widths = ofRound(after).map(({ w }) => w);
        const { x: left, y: upper, width, height } = await page.locator('et-canvas').boundingBox();
        t.diagnostic(JSON.stringify({ before, after: cameraOf(after), widths, width }));
        const reach = Math.max(...ofRound(after).map(({ x, w }) => x + w));
        assert.ok(reach * before.scale > width, 'the round is wider than the view');
        assert.equal(
          ofRound(after).some(({ w }) => w * before.scale > width),
          isWider,
          'only the wider round has a variant wider than the view',
        );
        assert.equal(after.scale, before.scale, 'the zoom stays');
        await wholeInWidth(page, after, ofRound(after).slice(0, 1));
        const top = after.ty + ofRound(after)[0].y * after.scale;
        assert.ok(top >= 0 && top < height / 2, `the round starts in the upper half of the view, at ${top}`);

        await page.mouse.move(left + width / 2, upper + height / 2);
        await page.mouse.wheel(Math.ceil(after.tx + reach * after.scale - width + 20), 0);
        const moved = await settled(page);
        await shot(page, `${name}-3-moved`);
        assert.equal(moved.scale, before.scale, 'the zoom stays while the canvas is moved');
        const end = moved.tx + reach * moved.scale;
        assert.ok(end > 0 && end <= width, `the right end of the round is reached by moving the canvas, at ${end}`);

        await page.getByRole('button', { name: 'Einpassen' }).click();
        const fitted = await settled(page);
        await shot(page, `${name}-4-fitted`);
        assert.ok(fitted.scale < before.scale, 'the fit a person asks for shows the whole round');
        await wholeInWidth(page, fitted, ofRound(fitted));
        for (const { id: frameId } of ofRound(after)) {
          const { box, drawing, last, emptyShare } = await drawnIn({ page, canvas }, { id: frameId, component });
          t.diagnostic(JSON.stringify({ frameId, box, drawing, last, emptyShare }));
          assert.equal(emptyShare, 0, `${frameId}: the drawing fills its frame`);
          assert.ok(drawing.x + drawing.width <= box.x + box.width + 1, `${frameId}: its right end is in the frame`);
          assert.ok(last.x + last.width <= box.x + box.width + 1, `${frameId}: its last element is in the frame`);
        }
      },
    );
  }
}
