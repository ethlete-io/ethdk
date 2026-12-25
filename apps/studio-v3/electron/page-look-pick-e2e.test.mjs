import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { adoptOption } from './adopt.mjs';
import { launchCanvasApp, studioDirOf, waitFor } from './fixtures/canvas-app.mjs';
import { writeFiles } from './fixtures/section-pick.mjs';
import { startStateOf } from './product-state.mjs';

const FAKE_AGENT = fileURLToPath(new URL('../e2e/fake-agent.mjs', import.meta.url));
const shotDir = process.env['STUDIO_SHOT_DIR'];
const COLOR_KEYS = 'primary accent background surface border text textMuted success warning danger'.split(' ');
const ROUND_DIR = 'pages/start/layouts-round-1';

const lookOf = (hexes, { heading, base, md, icons }) => ({
  colors: Object.fromEntries(COLOR_KEYS.map((key, at) => [key, `#${hexes.split(' ')[at]}`])),
  typography: { heading: { font: heading, weight: 600 }, body: { font: 'Inter' } },
  spacing: { base, steps: [1, 2, 3, 5, 8, 13, 20], radius: { sm: 0, md, lg: 24 } },
  icons,
});
const PAPER = lookOf('7a4a21 2f5d50 faf6ef f1e9dc d8c9b2 2a2018 6b5a48 2f7d4a a86a12 b3362d', {
  heading: 'Fraunces',
  base: 5,
  md: 2,
  icons: { set: 'drawn', name: 'Kerbe', style: 'grob geschnitten' },
});
const NIGHT = lookOf('38d6c4 ffb020 0b0f14 141b23 2a3644 eef3f7 9fb0c0 3ddc84 ffc53d ff5c5c', {
  heading: 'Jost',
  base: 4,
  md: 13,
  icons: { set: 'material-sharp' },
});

const PRODUCTS = [
  {
    id: 'tischlerei',
    title: 'Möbel nach Maß',
    text: 'Aufmaß, Entwurf und Einbau aus einer Hand.',
    looks: { a: PAPER, b: NIGHT },
  },
  {
    id: 'lagerleitstand',
    base: '@ethlete/components',
    title: 'Tor 4 wartet',
    text: 'Zwei Lieferungen ohne Platz, eine Störung am Band.',
    looks: { a: NIGHT, b: PAPER },
  },
];

const ICON =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M4 11h16v3H4z" fill="currentColor"/></svg>';
const LOGO =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 24"><path d="M0 0h90v24H0z" fill="#8a5a2b"/></svg>';

const variantOf = ({ title, text, base }, id, look) => ({
  [`${ROUND_DIR}/${id}.json`]: JSON.stringify({
    name: `Entwurf ${id}`,
    why: 'Passt zur Aufgabe.',
    recommended: id === 'a',
    foundations: look,
  }),
  [`${ROUND_DIR}/${id}.html`]: `<main><section data-section="inhalt" class="inhalt"><h1>${title}</h1><p>${text}</p><p class="stufe"${base ? ` etProvideSurface="${look === NIGHT ? 'dark' : 'light'}-elevated"` : ''}><studio-icon name="search"></studio-icon> Entwurf ${id}</p></section></main>`,
  [`${ROUND_DIR}/${id}.css`]: `.inhalt { display: grid; gap: var(--space-4); padding: var(--space-6); min-height: 600px; align-content: start; background: var(--et-surface-background); color: var(--et-surface-text); }
.inhalt h1 { font-family: var(--et-font-family-heading); font-size: 6rem; font-weight: 600; }
.stufe { padding: var(--space-4); border-radius: var(--et-radius-md); background: ${base ? 'var(--et-surface-background)' : 'var(--et-surface-next-background)'}; }`,
  ...(look.icons.name && { [`${ROUND_DIR}/icons/${id}/search.svg`]: ICON }),
});

const useAgent = async (t, dir) => {
  const [bin, script] = ['bin', 'script.json'].map((name) => join(dir, name));
  await mkdir(bin);
  await writeFile(join(bin, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${FAKE_AGENT}" "$@"\n`);
  await chmod(join(bin, 'claude'), 0o755);
  await writeFile(script, JSON.stringify([{ when: 'bernommen', say: 'Gut.', files: {} }]));
  const previous = { ...process.env };
  t.after(() => (process.env = previous));
  Object.assign(process.env, {
    PATH: [bin, process.env.PATH].join(delimiter),
    FAKE_AGENT_PROJECT: join(dir, 'project'),
    FAKE_AGENT_SCRIPT: script,
    STUDIO_V3_RECORD: '',
  });
};

const studioOf = async (t, one) => {
  const dir = await studioDirOf(t, 'studio-page-look-pick-');
  const project = join(dir, 'project');
  const design = join(project, '.ethlete/design');
  const folder = join(design, one.id);
  await mkdir(design, { recursive: true });
  await writeFile(
    join(design, 'config.json'),
    JSON.stringify({ products: { [one.id]: one.base ? { base: one.base } : {} } }),
  );
  await writeFiles(folder, {
    'product.json': JSON.stringify({ name: one.id }),
    'start/logo-round-1.json': JSON.stringify({
      replies: ['Ruhiger'],
      logos: ['a', 'b', 'c'].map((id) => ({
        id,
        name: `Zeichen ${id}`,
        why: 'Passt.',
        colors: { primary: '#8a5a2b', background: '#ffffff', text: '#1a1a1a' },
        recommended: id === 'a',
      })),
    }),
    ...Object.fromEntries(
      ['a', 'b', 'c'].flatMap((id) => ['', '-small'].map((size) => [`start/logo-round-1-${id}${size}.svg`, LOGO])),
    ),
  });
  assert.equal((await adoptOption(folder, { step: 'logo', round: 1, id: 'a' })).refusal, undefined);
  await writeFiles(
    folder,
    Object.assign({}, ...Object.entries(one.looks).map(([id, look]) => variantOf(one, id, look))),
  );
  assert.deepEqual((await startStateOf(folder)).errors, []);
  await useAgent(t, dir);
  const { page } = await launchCanvasApp(t, { dir, project });
  await page.locator('et-select').first().click({ timeout: 90_000 });
  await page.locator('et-select-option').filter({ hasText: one.id }).click();

  return { page, folder, root: page.frameLocator('iframe').first() };
};

const pathOf = (svg) => / d="([^"]+)"/u.exec(svg)[1];
const rgbOf = (hex) => `rgb(${[1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)).join(', ')})`;

const seenIn = (host) =>
  host.evaluate((element) => {
    const head = element.querySelector('h1');
    const icon = element.querySelector('studio-icon');
    const [area, level] = [head, icon].map((node) => getComputedStyle(node.parentElement));

    return {
      background: area.backgroundColor,
      gap: area.rowGap,
      level: level.backgroundColor,
      radius: level.borderRadius,
      heading: getComputedStyle(head).fontFamily.split(',')[0].replaceAll(/["']/gu, ''),
      icon: decodeURIComponent(
        [icon, ...icon.querySelectorAll('*')].map((node) => getComputedStyle(node).maskImage).join(' '),
      ),
    };
  });

const VIEWS = { Farben: 'farben', Schrift: 'schrift', Abstände: 'abstaende', Icons: 'icons' };
const marksOf = ({ colors, typography, spacing }, svg) => ({
  Farben: [rgbOf(colors.primary), rgbOf(colors.accent)],
  Schrift: [typography.heading.font],
  Abstände: [`${spacing.radius.md} px`, `${spacing.steps[5] * spacing.base} px`],
  Icons: [pathOf(svg)],
});

/** Whether `mark` stands in `seen` on its own: "2 px" is not in "12 px". */
const has = (seen, mark) =>
  !!mark && new RegExp(`(?<![\\w#.])${mark.replace(/[.()]/gu, '\\$&')}(?!\\w)`, 'u').test(seen);

const viewTextOf = async (root, name) =>
  (
    await root.locator(`et-${VIEWS[name]}-view`).evaluateAll((views) =>
      views.map((view) =>
        [
          view.innerText,
          ...[...view.querySelectorAll('*')].flatMap((element) => {
            const { backgroundColor, maskImage } = getComputedStyle(element);
            const parts = /^color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)/u.exec(backgroundColor)?.slice(1);

            return [
              parts ? `rgb(${parts.map((part) => Math.round(part * 255)).join(', ')})` : backgroundColor,
              maskImage === 'none' ? '' : decodeURIComponent(maskImage),
            ];
          }),
        ].join('\n'),
      ),
    )
  ).join('\n');

const zoomToWhole = async (page, target) => {
  await page.getByRole('button', { name: 'Einpassen' }).click();
  await page.waitForTimeout(500);
  const { x, y, height } = await target.boundingBox();
  await page.mouse.move(x + 1, y + height / 2);
  await page.keyboard.down('Control');
  await waitFor(
    async () => {
      const now = parseInt(await page.getByText(/^\d+%$/u).innerText(), 10);
      if (now === 100) return true;
      await page.mouse.wheel(0, Math.log(now / 100) / 0.002);
      await page.waitForTimeout(200);

      return false;
    },
    'the canvas at 100 %',
    10_000,
  );
  await page.keyboard.up('Control');
  await page.waitForTimeout(1_000);
};

for (const one of PRODUCTS) {
  test(
    `${one.id}: a picked page keeps the look it was drawn with and sets the foundations, one undo opens the round for the other`,
    { timeout: 480_000 },
    async (t) => {
      const { page, folder, root } = await studioOf(t, one);
      const chat = page.locator('et-chat-panel');
      const undo = chat.getByRole('button', { name: 'Rückgängig', exact: true });
      const row = (name) =>
        page
          .locator('nav[aria-label="Explorer"] .et-tree-node-label')
          .filter({ has: page.locator(`[title="${name}"]`) })
          .first();
      const shot = async (name, target = null) => {
        if (!shotDir) return;
        await mkdir(shotDir, { recursive: true });
        if (target) await zoomToWhole(page, target);
        await page.screenshot({ path: join(shotDir, `${one.id}-${name}.png`) });
      };
      const hostOf = async (key) => {
        const host = root.locator(`[data-design-host="${key}:desktop"]`);
        await host.locator('h1').waitFor({ timeout: 90_000 });

        return host;
      };
      const roundStands = async () => {
        for (const id of 'ab') await page.locator(`[data-chip*="r1:${id}"]`).first().waitFor({ timeout: 90_000 });
      };
      const take = async (id) => {
        const drawn = await hostOf(`r1:${id}`);
        const before = await seenIn(drawn);
        await shot(`${id}-1-round`, drawn.locator('h1'));
        await page.getByRole('button', { name: 'Einpassen' }).click();
        await page.waitForTimeout(1_500);
        await page.locator(`[data-chip*="r1:${id}"]`).first().locator('[role="button"]').click();
        await page.getByRole('button', { name: 'Übernehmen', exact: true }).click();
        const picked = await hostOf('page');
        let after = null;
        await waitFor(
          async () => JSON.stringify((after = await seenIn(picked))) === JSON.stringify(before),
          'the page looks as it did in the round',
          30_000,
        ).catch(() => assert.deepEqual(after, before));
        await shot(`${id}-2-picked`, picked.locator('h1'));
      };
      const viewsShow = async (look, other) => {
        const svg = await readFile(join(folder, 'assets/icons/search.svg'), 'utf8');
        const marks = marksOf(look, svg);
        for (const name of Object.keys(VIEWS)) {
          await row(name).click();
          let seen = '';
          await waitFor(
            async () => {
              seen = await viewTextOf(root, name);

              return marks[name].every((mark) => has(seen, mark));
            },
            `${name} shows ${marks[name]}`,
            30_000,
          ).catch((error) => assert.fail(`${error.message}; seen: ${seen.slice(0, 600)}`));
          if (name !== 'Icons')
            for (const mark of marksOf(other, svg)[name]) assert.ok(!has(seen, mark), `${name} shows ${mark}`);
          await shot(`view-${VIEWS[name]}`);
        }
      };

      await row('Startseite').click({ timeout: 30_000 });
      await roundStands();
      await take('a');
      await viewsShow(one.looks.a, one.looks.b);
      await waitFor(() => undo.isEnabled(), 'the pick can be undone');
      await undo.click();
      await chat.getByText('Rückgängig gemacht:').first().waitFor();
      await row('Startseite').click();
      await roundStands();
      await shot('a-3-undone');
      const state = await startStateOf(folder);
      assert.deepEqual(
        ['page', 'adopted', 'colors', 'typography', 'spacing', 'icons'].filter((key) => state[key]),
        [],
      );
      await take('b');
      assert.equal((await startStateOf(folder)).spacing.base, one.looks.b.spacing.base);
    },
  );
}
