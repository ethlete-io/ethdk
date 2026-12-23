import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { canvasProductOf, launchCanvasApp, waitFor } from './canvas-app.mjs';
import { writeSplitPage } from './split-page.mjs';

export const shotDir = process.env['STUDIO_SHOT_DIR'];
const LINKS = `protected readonly ziele = [{ seite: 'start', name: 'Start' }, { seite: 'spiele', name: 'Spiele' }, { seite: 'team', name: 'Team' }];`;

export const element = (id, { tag, html, css, source }) => ({
  [`elements/${id}/${id}.json`]: JSON.stringify({ name: id[0].toUpperCase() + id.slice(1), page: 'start', tag }),
  [`elements/${id}/${id}.html`]: html,
  [`elements/${id}/${id}.css`]: css,
  ...(source ? { [`elements/${id}/${id}.component.ts`]: source } : {}),
});

export const SHOP = {
  'pages/start/page.html': `<header studio-element-kopf data-section="kopf" data-shared data-name="Kopf" [laden]="laden"></header>
<main class="spalte"><section studio-element-regal data-section="regal" data-name="Regal" [titel]="titel"></section></main>
<footer studio-element-fuss data-section="fuss" data-shared data-name="Fuss"></footer>`,
  'pages/start/page.css':
    'body { font-family: Georgia, serif; background: rgb(250, 244, 232); color: rgb(38, 30, 24); padding-top: 72px; } .spalte { max-width: 960px; margin: 0 auto; }',
  'pages/start/page.component.ts':
    "export class Seite { protected readonly laden = 'Rösterei Nord'; protected readonly titel = 'Frisch geröstet'; }",
  ...element('kopf', {
    tag: 'header',
    html: '<strong>{{ laden() }}</strong><nav><a class="aktiv" data-page="start" data-current="aktiv">Kaffee</a><a data-page="team" data-current="aktiv">Team</a></nav>',
    css: ':host { position: fixed; inset: 0 0 auto; z-index: 5; height: 72px; box-sizing: border-box; display: flex; align-items: center; justify-content: space-between; padding: 0 24px; background: rgb(38, 30, 24); color: rgb(250, 240, 225); font-size: 20px; } nav { display: flex; gap: 24px; } .aktiv { color: rgb(255, 180, 60); }',
    source: 'export class Kopf { public laden = input.required<string>(); }',
  }),
  ...element('regal', {
    tag: 'section',
    html: '<h2>{{ titel() }}</h2><p>Huila, 14 Euro</p>',
    css: ':host { display: block; padding: 40px 32px; } h2 { font-size: 40px; margin: 0 0 24px; } p { font-size: 22px; }',
    source: 'export class Regal { public titel = input.required<string>(); }',
  }),
  ...element('fuss', {
    tag: 'footer',
    html: '<p>Versand ab 39 Euro frei</p><nav><a data-page="start">Kaffee</a> <a data-page="team">Team</a></nav>',
    css: ':host { display: block; padding: 32px; background: rgb(60, 48, 38); color: rgb(250, 240, 225); font-size: 18px; } p { margin: 0 0 12px; }',
  }),
  'pages/team/page.json': '{ "free": true, "split": true, "name": "Team" }',
  'pages/team/content.html':
    '<section class="leute" data-section="leute" data-name="Leute"><h1>Wir rösten</h1>@for (name of leute; track name) {<p>{{ name }}</p>}</section>',
  'pages/team/content.css':
    '.leute { padding: 48px 32px; } .leute h1 { font-size: 44px; margin: 0 0 16px; } .leute p { font-size: 22px; margin: 0 0 8px; }',
  'pages/team/content.component.ts': "export class Inhalt { protected readonly leute = ['Ada', 'Bela', 'Cleo']; }",
};

export const CLUB = {
  'pages/start/page.html': `<header studio-element-kopf data-section="kopf" data-shared data-name="Kopf"></header>
<section studio-element-spieltag data-section="spieltag" data-name="Spieltag"></section>
<footer studio-element-fuss data-section="fuss" data-shared data-name="Fuss"></footer>
<nav studio-element-leiste data-section="leiste" data-shared data-name="Leiste" data-only="phone"></nav>`,
  'pages/start/page.css':
    'body { font-family: Arial, sans-serif; background: rgb(255, 255, 255); color: rgb(20, 40, 90); padding-bottom: 80px; }',
  'pages/start/page.component.ts': 'export class Seite {}',
  ...element('kopf', {
    tag: 'header',
    html: '<b data-page="start">SV Hafen</b><nav>@for (ziel of ziele; track ziel.seite) {<a [attr.data-page]="ziel.seite" data-current="aktiv" [class.aktiv]="ziel.seite === \'start\'">{{ ziel.name }}</a>}</nav>',
    css: ':host { display: flex; justify-content: space-between; padding: 24px; background: rgb(20, 40, 90); color: white; font-size: 20px; } nav { display: flex; gap: 24px; } .aktiv { color: rgb(255, 210, 60); } @media (max-width: 600px) { nav { display: none; } }',
    source: `export class Kopf { ${LINKS} }`,
  }),
  ...element('spieltag', {
    tag: 'section',
    html: '<h1>Spieltag</h1><p>Gegen Nord, Samstag um 15 Uhr</p>',
    css: ':host { display: block; padding: 32px; } h1 { font-size: 48px; margin: 0 0 24px; } p { font-size: 22px; }',
  }),
  ...element('fuss', {
    tag: 'footer',
    html: '<p>Am Hafen 3</p>',
    css: ':host { display: block; padding: 32px; background: rgb(240, 243, 250); font-size: 18px; } p { margin: 0; }',
  }),
  ...element('leiste', {
    tag: 'nav',
    html: '@for (ziel of ziele; track ziel.seite; let i = $index) {<a [attr.data-page]="ziel.seite" data-current="aktiv" [class.aktiv]="i === aktiv()">{{ ziel.name }}</a>}',
    css: ':host { display: none; } .aktiv { color: rgb(255, 210, 60); } @media (max-width: 600px) { :host { display: flex; justify-content: space-around; position: fixed; inset: auto 0 0; padding: 18px 0; background: rgb(20, 40, 90); color: white; font-size: 18px; } }',
    source: `export class Leiste { protected readonly aktiv = signal(0); ${LINKS} }`,
  }),
  'pages/team/page.json': '{ "free": true, "split": true, "name": "Team" }',
  'pages/team/content.html':
    '<section class="kader" data-section="kader" data-name="Kader"><h1>Der Kader</h1><p>Tor: Mika</p><p>Sturm: Jule</p></section>',
  'pages/team/content.css':
    '.kader { padding: 32px; background: rgb(255, 246, 214); } .kader h1 { font-size: 40px; margin: 0 0 16px; } .kader p { font-size: 22px; margin: 0 0 8px; }',
};

export const WIDTHS = { desktop: 1280, phone: 390 };
export const BOTH = Object.keys(WIDTHS);

export const openProduct = async (t, files) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-further-page-'));
  const { project } = await canvasProductOf(dir);
  const product = join(project, '.ethlete', 'design', 'produkt-a');
  await writeSplitPage(product, files);
  for (const unused of ['elements/liste', 'components/karte']) await rm(join(product, unused), { recursive: true });
  const { page } = await launchCanvasApp(t, { dir, project });
  t.after(() => rm(dir, { recursive: true, force: true }));
  await page.setViewportSize({ width: 2400, height: 1200 });
  await page.locator('et-select').first().click({ timeout: 90_000 });
  await page
    .locator('et-select-option')
    .filter({ hasText: /Produkt A/u })
    .first()
    .click();
  await page.getByText('Startseite', { exact: true }).first().click({ timeout: 30_000 });
  const canvas = () => page.frames().find((frame) => frame.url().includes('canvas.html'));
  const frameOf = (device) => canvas().locator(`[data-frame-box="page:${device}"]`);
  const shows = async (text) => {
    for (const device of BOTH)
      await waitFor(async () => {
        const isReady = (await frameOf(device).locator('[data-ready]').count()) > 0;

        return isReady && (await frameOf(device).innerText()).includes(text);
      }, `${device} shows ${text}`);
  };
  const open = async (name, text) => {
    const tree = page.locator('et-tree').filter({ hasText: 'Startseite' });
    await tree
      .locator('.et-tree-node-label')
      .filter({ has: page.locator(`[title="${name}"]`) })
      .first()
      .click({ timeout: 60_000 });
    await shows(text);
  };
  const shot = async (name) => {
    if (shotDir) await page.screenshot({ path: join(shotDir, `${name}.png`) });
  };

  return { page, product, canvas, frameOf, shows, open, shot };
};

const SAME_LOOK =
  '[data-frame-box] { border-radius: 0 !important; } .outline-et-tone-brand-fill { outline: none !important; } a.aktiv { color: inherit !important; }';

/** The section, or element of that html id, `id` as painted on `device` at scale 1 on whole pixels, the link mark painted like any other link. */
export const paintedOf = async ({ page, canvas, frameOf }, { device, id }) => {
  const style = await canvas().addStyleTag({ content: SAME_LOOK });
  const section = frameOf(device).locator(`[studio-element-${id}], [data-section="${id}"], #${id}`);
  const moveBy = (by) =>
    page.evaluate(({ x, y }) => {
      const view = window.ng.getComponent(document.querySelector('et-canvas'));
      view.scale.set(1);
      view.scrollStore.set({});
      view.tx.update((tx) => tx + x);
      view.ty.update((ty) => ty + y);
    }, by);
  await moveBy({ x: 0, y: 0 });
  const viewport = await page.locator('et-canvas').boundingBox();
  const target = { x: Math.ceil(viewport.x) + 40, y: Math.ceil(viewport.y) + 80 };
  const box = await waitFor(async () => {
    const at = await section.boundingBox();
    await moveBy({ x: target.x - at.x, y: target.y - at.y });
    await page.waitForTimeout(200);
    const moved = await section.boundingBox();

    return moved.x === target.x && moved.y === target.y ? moved : null;
  }, `${id} on ${device} stands on a whole pixel`);
  const image = PNG.sync.read(await page.screenshot({ clip: box }));
  await style.evaluate((node) => node.remove());

  return image;
};
