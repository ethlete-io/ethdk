import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { adoptOption } from './adopt.mjs';
import { launchCanvasApp, studioDirOf, waitFor } from './fixtures/canvas-app.mjs';
import { writeFiles } from './fixtures/section-pick.mjs';
import { startStateOf } from './product-state.mjs';

const shotDir = process.env['STUDIO_SHOT_DIR'];
const COLOR_KEYS = 'primary accent background surface border text textMuted success warning danger'.split(' ');
const ROUND_DIR = 'pages/start/layouts-round-1';

const lookOf = (hexes, { heading, base, md, set }) => ({
  colors: Object.fromEntries(COLOR_KEYS.map((key, at) => [key, `#${hexes.split(' ')[at]}`])),
  typography: { heading: { font: heading, weight: 600 }, body: { font: 'Inter' } },
  spacing: { base, steps: [1, 2, 3, 5, 8, 13, 20], radius: { sm: 0, md, lg: 24 } },
  icons: set ? { set } : { set: 'drawn', name: 'Kerbe', style: 'grob geschnitten' },
});

const EARTH = '7a4a21 2f5d50 faf6ef f1e9dc d8c9b2 2a2018 6b5a48 2f7d4a a86a12 b3362d';
const DEEP = '38d6c4 ffb020 0b0f14 141b23 2a3644 eef3f7 9fb0c0 3ddc84 ffc53d ff5c5c';
const PLAIN = '111111 5a5a5a ffffff f2f2f2 000000 000000 333333 166534 92400e b91c1c';
const LOUD = 'ffd400 ffffff 1a0a2e 2a1546 f5f5f5 f5f5f5 bdbdbd 3ddc84 ffc53d ff7a7a';

const PRODUCTS = [
  {
    id: 'tischlerei',
    title: 'Möbel nach Maß',
    text: 'Aufmaß, Entwurf und Einbau aus einer Hand.',
    own: lookOf(PLAIN, { heading: 'Inter', base: 3, md: 1, set: 'material-sharp' }),
    looks: {
      a: lookOf(EARTH, { heading: 'Fraunces', base: 5, md: 2 }),
      b: lookOf(DEEP, { heading: 'Jost', base: 4, md: 12, set: 'material-sharp' }),
      c: lookOf(LOUD, { heading: 'Inter', base: 7, md: 0, set: 'material-rounded-fill' }),
    },
  },
  {
    id: 'lagerleitstand',
    base: '@ethlete/components',
    title: 'Tor 4 wartet',
    text: 'Zwei Lieferungen ohne Platz, eine Störung am Band.',
    own: lookOf(EARTH, { heading: 'Fraunces', base: 6, md: 4, set: 'material-rounded-fill' }),
    looks: {
      a: lookOf(PLAIN, { heading: 'Jost', base: 4, md: 0, set: 'material-sharp' }),
      b: lookOf(LOUD, { heading: 'Fraunces', base: 6, md: 16 }),
      c: lookOf(DEEP, { heading: 'Inter', base: 3, md: 8, set: 'material-rounded-fill' }),
    },
  },
];

const ICON =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M4 11h16v3H4z" fill="currentColor"/></svg>';
const LOGO =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 24"><path d="M0 0h90v24H0z" fill="#8a5a2b"/><circle cx="106" cy="12" r="12" fill="#5b8bd0"/></svg>';

const isDark = ({ colors }) => parseInt(colors.background.slice(1, 3), 16) < 128;
const rgbOf = (hex) => `rgb(${[1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)).join(', ')})`;

const variantOf = ({ title, text, base }, id, { shown, foundations }) => ({
  [`${ROUND_DIR}/${id}.json`]: JSON.stringify({
    name: `Entwurf ${id}`,
    why: 'Passt zur Aufgabe.',
    recommended: id === 'a',
    foundations,
  }),
  [`${ROUND_DIR}/${id}.html`]: `<main class="seite" data-section="inhalt"><studio-logo></studio-logo><h1>${title}</h1><p>${text}</p><p class="stufe"${base ? ` etProvideSurface="${isDark(shown) ? 'dark' : 'light'}-elevated"` : ''}><studio-icon name="search"></studio-icon> Entwurf ${id}</p></main>`,
  [`${ROUND_DIR}/${id}.css`]: `.seite { display: grid; gap: var(--space-4); padding: var(--space-6); min-height: 600px; align-content: start; background: var(--et-surface-background); color: var(--et-surface-text); }
.seite h1 { font-family: var(--et-font-family-heading); font-size: 6rem; font-weight: 600; }
.stufe { padding: var(--space-4); border-radius: var(--et-radius-md); background: ${base ? 'var(--et-surface-background)' : 'var(--et-surface-next-background)'}; }`,
});

const studioOf = async (t, one, hasLooks) => {
  const dir = await studioDirOf(t, 'studio-page-look-');
  const project = join(dir, 'project');
  const design = join(project, '.ethlete/design');
  const folder = join(design, one.id);
  const { id, own, looks, base } = one;
  await mkdir(design, { recursive: true });
  await writeFile(join(design, 'config.json'), JSON.stringify({ products: { [id]: base ? { base } : {} } }));
  const head = { id: 'a', name: 'Eigen', why: 'Passt.', recommended: true };
  await writeFiles(folder, {
    'product.json': JSON.stringify({ name: id }),
    'start/logo-round-1.json': JSON.stringify({
      replies: ['Ruhiger'],
      logos: ['a', 'b', 'c'].map((logo) => ({
        ...head,
        id: logo,
        name: `Zeichen ${logo}`,
        colors: { primary: '#8a5a2b', background: '#ffffff', text: '#1a1a1a' },
        recommended: logo === 'a',
      })),
    }),
    ...Object.fromEntries(
      ['a', 'b', 'c'].flatMap((logo) => ['', '-small'].map((size) => [`start/logo-round-1-${logo}${size}.svg`, LOGO])),
    ),
    'start/round-1.json': JSON.stringify({
      replies: ['Ruhiger'],
      directions: [
        { ...head, sample: { brand: id }, foundations: own },
        {
          ...head,
          id: 'b',
          name: 'Andere',
          recommended: false,
          sample: { brand: id },
          foundations: looks.a.icons.name ? looks.b : looks.a,
        },
      ],
    }),
  });
  assert.deepEqual((await startStateOf(folder)).errors, []);
  for (const step of ['logo', 'richtung']) {
    const { refusal } = await adoptOption(folder, { step, round: 1, id: 'a' });
    assert.equal(refusal, undefined);
  }
  await writeFiles(
    folder,
    Object.assign(
      {},
      ...Object.entries(looks).map(([variant, look]) =>
        variantOf(one, variant, { shown: hasLooks ? look : own, foundations: hasLooks ? look : undefined }),
      ),
      ...Object.entries(looks)
        .filter(([, look]) => hasLooks && look.icons.name)
        .map(([variant]) => ({ [`${ROUND_DIR}/icons/${variant}/search.svg`]: ICON })),
    ),
  );
  const state = await startStateOf(folder);
  assert.deepEqual(state.errors, []);
  const { page } = await launchCanvasApp(t, { dir, project });
  await page.locator('et-select').first().click({ timeout: 90_000 });
  await page.locator('et-select-option').filter({ hasText: id }).click();
  await page.getByText('Startseite', { exact: true }).first().click({ timeout: 30_000 });

  return { page, root: page.frameLocator('iframe').first(), state };
};

const seenIn = (root, id) =>
  root.locator(`[data-design-host="r1:${id}:desktop"]`).evaluate((host) => {
    const main = host.querySelector('.seite');
    const level = getComputedStyle(host.querySelector('.stufe'));
    const family = getComputedStyle(host.querySelector('h1')).fontFamily.split(',')[0].replaceAll(/["']/gu, '');
    const icon = host.querySelector('studio-icon');
    const masks = [icon, ...icon.querySelectorAll('*')].map((node) => getComputedStyle(node).maskImage).join(' ');

    return {
      background: getComputedStyle(main).backgroundColor,
      level: level.backgroundColor,
      radius: level.borderRadius,
      gap: getComputedStyle(main).rowGap,
      heading: family,
      isLoaded: [...host.ownerDocument.fonts].some(
        (face) => face.family.replaceAll(/["']/gu, '') === family && face.status === 'loaded',
      ),
      icon: decodeURIComponent(masks),
      logo: decodeURIComponent(host.querySelector('studio-logo img')?.src ?? ''),
    };
  });

const pathOf = (svg) => / d="([^"]+)"/u.exec(svg)[1];

const showsLook = (seen, { colors, typography, spacing }, svg) => {
  assert.deepEqual(
    { ...seen, icon: seen.icon.includes(pathOf(svg)), logo: seen.logo.includes('#5b8bd0') },
    {
      background: rgbOf(colors.background),
      level: rgbOf(colors.surface),
      radius: `${spacing.radius.md}px`,
      gap: `${spacing.steps[3] * spacing.base}px`,
      heading: typography.heading.font,
      isLoaded: true,
      icon: true,
      logo: true,
    },
  );
};

const zoomToWhole = async (page, target) => {
  await page.getByRole('button', { name: 'Einpassen' }).click();
  await page.waitForTimeout(500);
  const { x, y, height } = await target.boundingBox();
  await page.mouse.move(x + 1, y + height / 2);
  const percent = async () => parseInt(await page.getByText(/^\d+%$/u).innerText(), 10);
  await page.keyboard.down('Control');
  await waitFor(
    async () => {
      const now = await percent();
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
  for (const hasLooks of [true, false]) {
    test(
      `${one.id}: ${hasLooks ? 'every frame of a page round draws the look of its own file' : "a round without looks draws the product's own"}`,
      { timeout: 300_000 },
      async (t) => {
        const { page, root, state } = await studioOf(t, one, hasLooks);
        for (const id of 'abc') {
          await waitFor(
            async () => (await root.locator(`[data-design-host="r1:${id}:desktop"] .seite`).count()) === 1,
            `the page ${id}`,
            60_000,
          );
        }
        await root.locator('body').evaluate(async (body) => void (await body.ownerDocument.fonts.ready));
        if (shotDir) {
          await mkdir(shotDir, { recursive: true });
          const name = `${one.id}-${hasLooks ? 'looks' : 'own'}`;
          await page.getByRole('button', { name: 'Einpassen' }).click();
          await page.waitForTimeout(1_500);
          await page.screenshot({ path: join(shotDir, `${name}-fitted.png`) });
          for (const id of hasLooks ? 'abc' : 'a') {
            await zoomToWhole(page, root.locator(`[data-design-host="r1:${id}:desktop"] h1`));
            await page.screenshot({ path: join(shotDir, `${name}-100-${id}.png`) });
          }
        }
        for (const { id, look } of state.layoutRounds[0].variants) {
          const key = look?.foundations.icons.svgKey ?? state.icons.svgKey;
          showsLook(await seenIn(root, id), hasLooks ? one.looks[id] : one.own, state.iconSvgs[key].search);
        }
      },
    );
  }
}
