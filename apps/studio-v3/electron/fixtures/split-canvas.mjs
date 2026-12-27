import assert from 'node:assert/strict';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { storeBase } from '../sdk-base.mjs';
import { canvasProductOf, launchCanvasApp, startPageTreeOf, studioDirOf, waitFor } from './canvas-app.mjs';
import { writeSplitPage } from './split-page.mjs';

const shotDir = process.env['STUDIO_SHOT_DIR'];

/** The browser may lay a hairline anew when a layer beside it comes or goes: that moves a color value by up to 9 of 255. */
const HAIRLINE = 9;

export const isSamePicture = (one, other) => {
  const [a, b] = [PNG.sync.read(one).data, PNG.sync.read(other).data];

  return a.length === b.length && a.every((value, index) => Math.abs(value - b[index]) <= HAIRLINE);
};

const baustein = (dir, id, { html, css, source, ...meta }) => ({
  [`${dir}/${id}/${id}.json`]: JSON.stringify(meta),
  [`${dir}/${id}/${id}.html`]: html,
  [`${dir}/${id}/${id}.css`]: css,
  ...(source ? { [`${dir}/${id}/${id}.component.ts`]: source } : {}),
});
export const element = (id, meta) => baustein('elements', id, { page: 'start', ...meta });

export const SHOP = {
  'pages/start/page.html': `<header studio-element-kopf data-section="kopf" data-shared data-name="Kopf" [laden]="laden"></header>
<main class="spalten"><aside studio-element-filter data-section="filter" data-name="Filter" [sorten]="sorten"></aside>
<section studio-element-regal data-section="regal" data-name="Regal" [titel]="titel" [sorten]="sorten" (gewaehlt)="merke($event)"></section></main>
<footer studio-element-fuss data-section="fuss" data-shared data-name="Fuss"></footer>`,
  'pages/start/page.css':
    'body { font-family: Georgia, serif; background: rgb(250, 244, 232); color: rgb(38, 30, 24); padding-top: 72px; } .spalten { display: grid; grid-template-columns: 300px 1fr; } @media (max-width: 600px) { .spalten { grid-template-columns: 1fr; } }',
  'pages/start/page.component.ts':
    "export class Seite { protected readonly laden = 'Rösterei Nord'; protected readonly titel = 'Frisch geröstet'; protected readonly sorten = [{ name: 'Huila', preis: 14 }, { name: 'Nyeri', preis: 17 }]; protected merke(name: string) { console.info(name); } }",
  ...element('kopf', {
    name: 'Kopf',
    tag: 'header',
    html: '<strong>{{ laden() }}</strong><nav>Kaffee Zubehör</nav>',
    css: ':host { position: fixed; inset: 0 0 auto; z-index: 5; height: 72px; box-sizing: border-box; display: flex; align-items: center; justify-content: space-between; padding: 0 24px; background: rgb(38, 30, 24); color: rgb(250, 240, 225); font-size: 20px; }',
    source: 'export class Kopf { public laden = input.required<string>(); }',
  }),
  ...element('filter', {
    name: 'Filter',
    tag: 'aside',
    html: '<h2>Sorten</h2>@for (sorte of sorten(); track sorte.name) {<p>{{ sorte.name }}</p>}',
    css: ':host { display: block; padding: 40px 24px; background: rgb(226, 206, 170); } h2 { margin: 0 0 16px; font-size: 24px; } p { margin: 0 0 12px; font-size: 18px; }',
    source: 'export class Filter { public sorten = input.required<{ name: string; preis: number }[]>(); }',
  }),
  ...element('regal', {
    name: 'Regal',
    tag: 'section',
    html: `<h2>{{ titel() }}</h2>
<ul>@for (sorte of sorten(); track sorte.name) {<li studio-component-sorte [name]="sorte.name" [preis]="sorte.preis" (click)="gewaehlt.emit(sorte.name)"></li>}</ul>`,
    css: ':host { display: block; padding: 40px 32px; } h2 { font-size: 40px; margin: 0 0 24px; } ul { list-style: none; margin: 0; padding: 0; } li { border-top: 3px solid rgb(214, 140, 60); }',
    source:
      'export class Regal { public titel = input.required<string>(); public sorten = input.required<{ name: string; preis: number }[]>(); public gewaehlt = output<string>(); }',
  }),
  ...element('fuss', {
    name: 'Fuss',
    tag: 'footer',
    html: '<p>Versand ab 39 Euro frei</p>',
    css: ':host { display: block; padding: 32px; background: rgb(60, 48, 38); color: rgb(250, 240, 225); } p { margin: 0; font-size: 18px; }',
  }),
  ...baustein('components', 'sorte', {
    name: 'Sorte',
    tag: 'li',
    html: '<b>{{ name() }}</b><span>{{ preis() }} Euro</span>',
    css: ':host { display: flex; justify-content: space-between; padding: 20px 0; font-size: 22px; }',
    source: 'export class Sorte { public name = input.required<string>(); public preis = input.required<number>(); }',
  }),
};

export const CLUB = {
  'pages/start/page.html': `<section studio-element-spieltag data-section="spieltag" data-name="Spieltag" [spiele]="spiele"></section>
<section studio-element-verein data-section="verein" data-name="Verein"></section>
<nav studio-element-leiste data-section="leiste" data-name="Leiste" data-only="phone" [aktiv]="1"></nav>`,
  'pages/start/page.css':
    'body { font-family: Arial, sans-serif; background: rgb(255, 255, 255); color: rgb(20, 40, 90); }',
  'pages/start/page.component.ts':
    "export class Seite { protected readonly spiele = [{ gast: 'Nord', heim: true }, { gast: 'Süd', heim: false }]; }",
  ...element('spieltag', {
    name: 'Spieltag',
    tag: 'section',
    html: '<h1>Spieltag</h1>@for (spiel of spiele(); track spiel.gast) {<article studio-component-spiel [gast]="spiel.gast" [heim]="spiel.heim"></article>}',
    css: ':host { display: block; padding: 32px; } h1 { font-size: 48px; margin: 0 0 24px; }',
    source: 'export class Spieltag { public spiele = input.required<{ gast: string; heim: boolean }[]>(); }',
  }),
  ...element('verein', {
    name: 'Verein',
    tag: 'section',
    html: '<h2>Kommt vorbei</h2><p>Training am Dienstag um 18 Uhr</p>',
    css: ':host { display: block; padding: 32px; background: rgb(240, 243, 250); min-height: 700px; } h2 { margin: 0 0 12px; font-size: 32px; } p { margin: 0; font-size: 18px; }',
  }),
  ...element('leiste', {
    name: 'Leiste',
    tag: 'nav',
    html: '@for (ziel of ziele; track ziel; let i = $index) {<a [class.aktiv]="i === aktiv()">{{ ziel }}</a>}',
    css: ':host { display: none; } .aktiv { color: rgb(255, 210, 60); } @media (max-width: 600px) { :host { display: flex; justify-content: space-around; position: fixed; inset: auto 0 0; padding: 18px 0; background: rgb(20, 40, 90); color: white; font-size: 18px; } }',
    source:
      "export class Leiste { public aktiv = input.required<number>(); protected readonly ziele = ['Start', 'Spiele', 'Team']; }",
  }),
  ...baustein('components', 'spiel', {
    name: 'Spiel',
    tag: 'article',
    html: '<b>Gegen {{ gast() }}</b>@if (heim()) {<span>Heimspiel</span>}',
    css: ':host { display: flex; gap: 16px; align-items: center; padding: 20px; margin-bottom: 12px; border-left: 6px solid rgb(200, 30, 40); background: rgb(240, 243, 250); font-size: 22px; } span { color: rgb(200, 30, 40); }',
    source: 'export class Spiel { public gast = input.required<string>(); public heim = input.required<boolean>(); }',
  }),
};

export const BOTH = ['desktop', 'phone'];
export const squeezed = (text) => text.replace(/\s+/gu, ' ').trim();

/** Opens the start page of the product called `name`. */
export const chooseProduct = async (page, name) => {
  await page.locator('et-select').first().click({ timeout: 90_000 });
  await page.locator('et-select-option').filter({ hasText: name }).first().click();
  await startPageTreeOf(page);
};

export const openProduct = async (
  t,
  files,
  { args, exactPixels, launcher, beforeProduct, prepare, sdkBase = true } = {},
) => {
  const dir = await studioDirOf(t, 'studio-section-round-');
  const { project } = await canvasProductOf(dir);
  const product = join(project, '.ethlete', 'design', 'produkt-a');
  const sections = Object.keys(files).flatMap((path) => path.match(/^elements\/([^/]+)\/[^/]+\.html$/u)?.[1] ?? []);
  if (!sdkBase) await storeBase(join(project, '.ethlete', 'design'), 'produkt-a', null);
  await writeSplitPage(product, { ...files, 'pages/start/changes.json': JSON.stringify({ asked: sections }) });
  await Promise.all(
    ['elements/liste', 'components/karte'].map((unused) => rm(join(product, unused), { recursive: true })),
  );
  await prepare?.(join(project, '.ethlete', 'design'));
  const { app, page, output, stop } = await launchCanvasApp(t, { dir, project, args, exactPixels, launcher });
  const errors = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(String(error)));
  await beforeProduct?.(page);
  await chooseProduct(page, /Produkt A/u);
  const canvas = () => page.frames().find((frame) => frame.url().includes('canvas.html'));
  const pick = (row) =>
    page
      .locator('nav[aria-label="Explorer"]')
      .locator('.et-tree-node-label')
      .filter({ has: page.locator(`[title="${row}"]`) })
      .first()
      .click({ timeout: 60_000 });
  const framesOf = () =>
    canvas()
      .locator('[data-frame-box]')
      .evaluateAll((frames) =>
        frames.map((frame) => ({
          id: frame.dataset.frameBox,
          text: frame.innerText,
          ready: !!frame.querySelector('[data-ready]'),
          box: frame.getBoundingClientRect().toJSON(),
        })),
      );
  const shot = async (name) => {
    if (shotDir) await page.screenshot({ path: join(shotDir, `${name}.png`) });
  };

  return { app, page, dir, project, product, canvas, pick, framesOf, shot, errors, output, stop };
};

/** Writes files the way an agent does: the whole round at once, the alternative's json last. */
export const writeRound = async (product, dir, alternatives) => {
  const folder = join(product, 'pages', 'start', dir);
  await mkdir(folder, { recursive: true });
  for (const [id, { files, ...json }] of Object.entries(alternatives)) {
    for (const [ending, text] of Object.entries(files)) await writeFile(join(folder, `${id}.${ending}`), text);
    await writeFile(join(folder, `${id}.json`), JSON.stringify({ name: id.toUpperCase(), why: 'Weil.', ...json }));
  }

  return folder;
};

export const copyOf = (files, id) => ({
  files: Object.fromEntries(
    ['html', 'css', 'component.ts'].flatMap((ending) => {
      const text = files[`elements/${id}/${id}.${ending}`];

      return text ? [[ending, text]] : [];
    }),
  ),
});

export const roundIds = (id, alternatives, devices) =>
  alternatives.flatMap((alternative) => devices.map((device) => `section:${id}:r1:${alternative}:${device}`));

export const roundShown = ({ framesOf }, { id, alternatives, devices }) => {
  const ids = roundIds(id, alternatives, devices);

  return waitFor(
    async () => {
      const frames = (await framesOf()).filter((frame) => frame.id.startsWith(`section:${id}:`));

      return ids.every((wanted) => frames.some((frame) => frame.id === wanted && frame.ready && frame.box.height > 0));
    },
    `the round of ${id} paints on ${devices.join(' and ')}`,
  );
};

/** Resolves once `chip` can be clicked: a frame takes the height of its content once it is drawn, which moves every chip below it. */
export const chipSettled = ({ page, framesOf }, chip) => {
  let last = '';

  return waitFor(async () => {
    await page.waitForTimeout(500);
    const frames = await framesOf();
    const at = await page.locator(`[data-chip="${chip}"]`).boundingBox();
    const next = JSON.stringify([at, frames.map(({ id, box }) => [id, box])]);
    const isStill = next === last;
    last = next;

    return isStill && frames.some(({ id, ready }) => id === chip && ready);
  }, `the frames around ${chip} stand still`);
};

/** Studio's own marks on a frame: the round corners and the ring around the chosen section. */
export const STUDIO_CHROME_OFF =
  '[data-frame-box] { border-radius: 0 !important; } .outline-et-tone-brand-fill { outline: none !important; }';
const SPOT = { x: 40, y: 80 };

/** The pixels of the section `id` in `frameId` at scale 1, the page scrolled to its top and the section's top left on the same whole screen pixel for every frame. */
export const sectionPixels = async ({ page, canvas }, { frameId, id }) => {
  const section = canvas().locator(`[data-frame-box="${frameId}"] [studio-element-${id}]`);
  // Order: Studio fits a view nobody has moved, also late after a resize. zoomBy marks it as moved, which only holds once the page is fitted.
  const zoomedByHand = () => {
    const canvasView = window.ng.getComponent(document.querySelector('et-canvas'));
    if (canvasView.fittedKey() !== canvasView.fitKey()) return null;

    canvasView.zoomBy(1 / canvasView.scale());
    canvasView.scale.set(1);
    canvasView.scrollStore.set({});
    canvasView.tx.set(0);
    canvasView.ty.set(0);
    const { x, y } = canvasView.viewport().nativeElement.getBoundingClientRect();

    return { x, y };
  };
  const at = await waitFor(() => page.evaluate(zoomedByHand), 'the canvas has fitted the page');
  const target = { x: at.x + SPOT.x, y: at.y + SPOT.y };
  const placed = await waitFor(async () => {
    const box = await section.boundingBox();
    await page.evaluate(
      ({ x, y }) => {
        const canvasView = window.ng.getComponent(document.querySelector('et-canvas'));
        canvasView.tx.update((tx) => tx + x);
        canvasView.ty.update((ty) => ty + y);
      },
      { x: target.x - box.x, y: target.y - box.y },
    );
    await page.waitForTimeout(200);
    const moved = await section.boundingBox();

    return moved.x === target.x && moved.y === target.y ? moved : null;
  }, `${frameId} stands on a whole pixel at scale 1`);
  const png = await page.screenshot({ clip: placed });

  return { png, image: PNG.sync.read(png) };
};

export const differentPixels = (one, other) => {
  assert.deepEqual([one.width, one.height], [other.width, other.height]);
  let count = 0;
  for (let at = 0; at < one.data.length; at += 4) {
    if (one.data.readUInt32BE(at) !== other.data.readUInt32BE(at)) count += 1;
  }

  return count;
};
