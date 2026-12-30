import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { markSectionIn } from './fixtures/explorer-rows.mjs';
import { alternativeOf } from './fixtures/further-studio.mjs';
import { CLUB, openProduct, SHOP } from './fixtures/split-canvas.mjs';
import {
  shot,
  viewOf,
  cameraOf,
  settled,
  drawingOf,
  taken,
  written,
  fakeAgentOf,
  withText,
  SPLIT_ONCE,
} from './fixtures/placeholder-rounds.mjs';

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
