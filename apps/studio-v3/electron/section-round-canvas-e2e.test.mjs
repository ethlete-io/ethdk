import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { PNG } from 'pngjs';
import { markAsked } from './adopt.mjs';
import { canvasProductOf, launchCanvasApp, waitFor } from './fixtures/canvas-app.mjs';
import { writeSplitPage } from './fixtures/split-page.mjs';

const shotDir = process.env['STUDIO_SHOT_DIR'];

const baustein = (dir, id, { html, css, source, ...meta }) => ({
  [`${dir}/${id}/${id}.json`]: JSON.stringify(meta),
  [`${dir}/${id}/${id}.html`]: html,
  [`${dir}/${id}/${id}.css`]: css,
  ...(source ? { [`${dir}/${id}/${id}.component.ts`]: source } : {}),
});
const element = (id, meta) => baustein('elements', id, { page: 'start', ...meta });

const SHOP = {
  'pages/start/page.html': `<header studio-element-kopf data-section="kopf" data-name="Kopf" [laden]="laden"></header>
<main class="spalten"><aside studio-element-filter data-section="filter" data-name="Filter" [sorten]="sorten"></aside>
<section studio-element-regal data-section="regal" data-name="Regal" [titel]="titel" [sorten]="sorten" (gewaehlt)="merke($event)"></section></main>
<footer studio-element-fuss data-section="fuss" data-name="Fuss"></footer>`,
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

const CLUB = {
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

const BOTH = ['desktop', 'phone'];
const squeezed = (text) => text.replace(/\s+/gu, ' ').trim();

const openProduct = async (t, files) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-section-round-'));
  const { project } = await canvasProductOf(dir);
  const product = join(project, '.ethlete', 'design', 'produkt-a');
  const sections = Object.keys(files).flatMap((path) => path.match(/^elements\/([^/]+)\/[^/]+\.html$/u)?.[1] ?? []);
  await writeSplitPage(product, { ...files, 'pages/start/changes.json': JSON.stringify({ asked: sections }) });
  await Promise.all(
    ['elements/liste', 'components/karte'].map((unused) => rm(join(product, unused), { recursive: true })),
  );
  const { page } = await launchCanvasApp(t, { dir, project });
  t.after(() => rm(dir, { recursive: true, force: true }));
  await page.locator('et-select').first().click({ timeout: 90_000 });
  await page
    .locator('et-select-option')
    .filter({ hasText: /Produkt A/u })
    .first()
    .click();
  await page.getByText('Startseite', { exact: true }).first().click({ timeout: 30_000 });
  const tree = page.locator('et-tree').filter({ hasText: 'Startseite' });
  const start = tree.locator('[role="treeitem"]').first();
  await waitFor(async () => (await start.getAttribute('aria-expanded')) !== null, 'the page row can open');
  if ((await start.getAttribute('aria-expanded')) === 'false') await start.locator('et-tree-marker').click();
  const canvas = () => page.frames().find((frame) => frame.url().includes('canvas.html'));
  const pick = (row) =>
    tree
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

  return { page, product, canvas, pick, framesOf, shot };
};

/** Writes files the way an agent does: the whole round at once, the alternative's json last. */
const writeRound = async (product, dir, alternatives) => {
  const folder = join(product, 'pages', 'start', dir);
  await mkdir(folder, { recursive: true });
  for (const [id, { files, ...json }] of Object.entries(alternatives)) {
    for (const [ending, text] of Object.entries(files)) await writeFile(join(folder, `${id}.${ending}`), text);
    await writeFile(join(folder, `${id}.json`), JSON.stringify({ name: id.toUpperCase(), why: 'Weil.', ...json }));
  }

  return folder;
};

const copyOf = (files, id) => ({
  files: Object.fromEntries(
    ['html', 'css', 'component.ts'].flatMap((ending) => {
      const text = files[`elements/${id}/${id}.${ending}`];

      return text ? [[ending, text]] : [];
    }),
  ),
});

const CHECKED = [
  ['shop', SHOP, { regal: BOTH, filter: BOTH, kopf: BOTH }],
  ['club', CLUB, { spieltag: BOTH, leiste: ['phone'] }],
];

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

      return [frame.dataset.frameBox.slice('page:'.length), { bottom: boxOf(frame).bottom, real: boxOf(real) }];
    });
    const frames = [...body.querySelectorAll('[data-frame-box^="section:"]')].map((frame) => [
      frame.dataset.frameBox,
      { box: boxOf(frame), shown: shownIn(frame), text: frame.innerText },
    ]);

    return { pages: Object.fromEntries(pages), frames: Object.fromEntries(frames) };
  }, id);

const roundIds = (id, alternatives, devices) =>
  alternatives.flatMap((alternative) => devices.map((device) => `section:${id}:r1:${alternative}:${device}`));

const roundShown = ({ framesOf }, { id, alternatives, devices }) => {
  const ids = roundIds(id, alternatives, devices);

  return waitFor(
    async () => {
      const frames = (await framesOf()).filter((frame) => frame.id.startsWith(`section:${id}:`));

      return ids.every((wanted) => frames.some((frame) => frame.id === wanted && frame.ready && frame.box.height > 0));
    },
    `the round of ${id} paints on ${devices.join(' and ')}`,
  );
};

const near = (actual, expected, what) =>
  assert.ok(Math.abs(actual - expected) <= 1, `${what}: ${actual} instead of ${expected}`);

for (const [name, files, sections] of CHECKED) {
  test(
    `the alternatives of a split page's section stand below the page, cropped to the section (${name})`,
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
        await app.pick(id[0].toUpperCase() + id.slice(1));
        await roundShown(app, { id, alternatives: ['a', 'b', 'c'], devices });
        const seen = await waitFor(async () => {
          const read = await seenIn(app.canvas(), id);
          const settled = devices.every(
            (device) =>
              Math.abs(read.frames[`section:${id}:r1:a:${device}`].box.height - read.pages[device].real.height) <= 1,
          );

          return settled ? read : null;
        }, `the copy of ${id} is as tall as the section on the page`);
        await app.shot(`${name}-${id}`);

        assert.deepEqual(Object.keys(seen.frames).sort(), roundIds(id, ['a', 'b', 'c'], devices).sort());
        const lowestPage = Math.max(...Object.values(seen.pages).map(({ bottom }) => bottom));
        for (const [frameId, { box }] of Object.entries(seen.frames)) {
          assert.ok(box.top >= lowestPage, `${frameId} stands below the page`);
        }
        for (const device of devices) {
          const [a, b, c] = ['a', 'b', 'c'].map((option) => seen.frames[`section:${id}:r1:${option}:${device}`]);
          near(a.box.height, seen.pages[device].real.height, `height of ${id} on ${device}`);
          assert.deepEqual(a.shown, [id], `only ${id} shows on ${device}`);
          assert.deepEqual(b.shown, [id]);
          assert.match(b.text, /Andere Fassung/u);
          assert.doesNotMatch(a.text, /Andere Fassung/u);
          assert.match(squeezed(c.text), /c\.html: "fehlt" gibt es weder in der Klasse noch in der Vorlage/u);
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

/** Studio's own marks on a frame: the round corners and the ring around the chosen section. */
const STUDIO_CHROME_OFF =
  '[data-frame-box] { border-radius: 0 !important; } .outline-et-tone-brand-fill { outline: none !important; }';
const SPOT = { x: 40, y: 80 };

/** The pixels of the section `id` in `frameId` at scale 1, the page scrolled to its top and the section's top left on the same whole screen pixel for every frame. */
const sectionPixels = async ({ page, canvas }, { frameId, id }) => {
  const section = canvas().locator(`[data-frame-box="${frameId}"] [studio-element-${id}]`);
  const at = await page.evaluate(() => {
    const canvasView = window.ng.getComponent(document.querySelector('et-canvas'));
    canvasView.scale.set(1);
    canvasView.scrollStore.set({});
    canvasView.tx.set(0);
    canvasView.ty.set(0);
    const { x, y } = canvasView.viewport().nativeElement.getBoundingClientRect();

    return { x, y };
  });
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

const differentPixels = (one, other) => {
  assert.deepEqual([one.width, one.height], [other.width, other.height]);
  let count = 0;
  for (let at = 0; at < one.data.length; at += 4) {
    if (one.data.readUInt32BE(at) !== other.data.readUInt32BE(at)) count += 1;
  }

  return count;
};

for (const [name, files, sections] of CHECKED) {
  test(
    `an unchanged copy of a section looks the same as the section on the page (${name})`,
    { timeout: 300_000 },
    async (t) => {
      const app = await openProduct(t, files);
      await app.page.setViewportSize({ width: 2400, height: 1200 });
      const counts = {};
      for (const [id, devices] of Object.entries(sections)) {
        const copy = copyOf(files, id);
        await writeRound(app.product, `${id}-round-1`, {
          a: { ...copy, recommended: true },
          b: { files: { ...copy.files, html: `<h3>Andere Fassung</h3>${copy.files.html}` } },
        });
        await app.pick(id[0].toUpperCase() + id.slice(1));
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
      const section = { id: 'dazu', name: 'Dazu' };
      await writeRound(app.product, `new-after-${id}-round-1`, {
        a: { section, recommended: true, files: { html: '<h2>Dazu schmal</h2>', css } },
        b: { section, files: { html: '<h2>Dazu breit</h2><p>Mit Text</p>', css: css.replace('24px', '64px') } },
        c: { section: { id, name: 'Doppelt' }, files: { html: '<h2>Doppelt</h2>', css } },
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
        assert.equal(squeezed(a.text), 'Dazu schmal');
        assert.equal(squeezed(b.text), 'Dazu breit Mit Text');
        assert.ok(b.box.height > a.box.height * 1.5, `b has its own css on ${device}`);
        assert.equal(squeezed(c.text), `c.json ist ungültig: Abschnitt "${id}" gibt es auf der Seite schon`);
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
      const frameHeight = async () =>
        (await app.framesOf()).find((frame) => frame.id === `section:${id}:r1:a:desktop`).box.height;
      await arrives(textOf, 'Zuerst', 'the note paints');

      await writeFile(join(folder, 'a.component.ts'), first['component.ts'].replace('Zuerst', 'Danach'));
      await arrives(textOf, 'Danach', 'the edit of a.component.ts arrives');
      await writeFile(join(folder, 'a.html'), first.html.replace('{{ hinweis }}', '{{ hinweis }} neu'));
      await arrives(textOf, 'Danach neu', 'the edit of a.html arrives');
      const before = await frameHeight();
      await writeFile(
        join(folder, 'a.css'),
        first.css.replace('line-height: 40px;', 'line-height: 240px; background: rgb(1, 2, 3);'),
      );
      await arrives(colorOf, 'rgb(1, 2, 3)', 'the edit of a.css arrives');
      await waitFor(async () => (await frameHeight()) > before * 1.2, 'the frame grows with its section', 30_000);
      await app.shot(`edit-${name}-${id}`);

      await writeRound(app.product, `new-after-${id}-round-1`, {
        a: {
          section: { id: 'dazu', name: 'Dazu' },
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
        const settled =
          read.length === 2 && read.every(({ section, height }) => section && Math.abs(section - height) <= 1);

        return settled ? read : null;
      }, 'the new section is drawn on desktop and phone, its frames as tall as it');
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

for (const [name, files, id, others] of [
  ['shop', SHOP, 'regal', ['kopf', 'filter', 'fuss']],
  ['club', CLUB, 'spieltag', ['verein']],
]) {
  test(
    `a picked alternative and a picked new section stand on the page, every other section stays (${name})`,
    { timeout: 300_000 },
    async (t) => {
      const app = await openProduct(t, files);
      await app.page.setViewportSize({ width: 2400, height: 1200 });
      const copy = copyOf(files, id);
      const label = id[0].toUpperCase() + id.slice(1);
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
        await app.page.locator(`[data-chip="${prefix}:desktop"] [role="button"]`).click();
        await app.shot(`pick-${name}-${row}-before`);
        await app.page.getByRole('button', { name: 'Übernehmen' }).click();
        await waitFor(
          async () => (await app.framesOf()).every((frame) => frame.id.startsWith('page:') && frame.ready),
          `the round of ${row} is closed`,
          60_000,
        );
      };
      const orderOf = () =>
        app
          .canvas()
          .locator('[data-frame-box="page:desktop"]')
          .evaluate((frame) => [...frame.querySelectorAll('[data-section]')].map((one) => one.dataset.section));

      const order = await waitFor(async () => {
        const read = await orderOf().catch(() => []);

        return read.length ? read : null;
      }, 'the page paints');
      const before = await pixelsOf(pageFrame, others);
      await writeRound(app.product, `${id}-round-1`, {
        a: { ...copy, recommended: true },
        b: {
          files: {
            ...copy.files,
            html: copy.files.html.replace(...OTHER_COPY[id]),
            css: `${copy.files.css} :host { background: rgb(190, 225, 200); }`,
          },
        },
      });
      await app.pick(label);
      await roundShown(app, { id, alternatives: ['a', 'b'], devices: BOTH });
      const alternative = await pixelsOf((device) => `section:${id}:r1:b:${device}`, [id]);
      await take(`section:${id}:r1:b`, id);
      const picked = await waitFor(async () => {
        const text = await app.canvas().locator(`[data-frame-box="page:phone"] [studio-element-${id}]`).innerText();

        return text.includes(OTHER_COPY[id][1]);
      }, 'the page holds the picked alternative');
      assert.ok(picked);
      same(alternative, await pixelsOf(pageFrame, [id]), 'the picked section looks like the alternative');
      same(before, await pixelsOf(pageFrame, others), 'the other sections stay');
      assert.deepEqual(await orderOf(), order);
      await overview();
      await app.shot(`pick-${name}-${id}-after`);

      await markAsked(app.product, 'start', [id]);
      const section = { id: 'dazu', name: 'Dazu' };
      const css = ':host { display: block; padding: 24px; background: rgb(250, 215, 120); } h2 { margin: 0; }';
      await writeRound(app.product, `new-after-${id}-round-1`, {
        a: { section, recommended: true, files: { html: '<h2>Dazu schmal</h2>', css } },
        b: { section, files: { html: '<h2>Dazu breit</h2><p>Mit Text</p>', css: css.replace('24px', '64px') } },
      });
      await app.pick(label);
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
        const rows = await app
          .canvas()
          .locator(`[data-frame-box="page:${device}"]`)
          .evaluate((frame, target) => {
            const { top, height } = frame.querySelector(`[studio-element-${target}]`).getBoundingClientRect();
            const bar = frame.querySelector('[studio-element-leiste]')?.getBoundingClientRect();
            const end = Math.min(frame.getBoundingClientRect().bottom, bar?.height ? bar.top : Infinity);

            return Math.round(Math.min(height, end - top));
          }, one);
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

for (const [name, files, { id, there, back, others }] of [
  ['shop', SHOP, { id: 'regal', there: 'Nach oben', back: 'Nach unten', others: ['kopf', 'fuss'] }],
  ['club', CLUB, { id: 'spieltag', there: 'Nach unten', back: 'Nach oben', others: ['verein'] }],
]) {
  test(`a moved section trades places with its neighbour and comes back (${name})`, { timeout: 300_000 }, async (t) => {
    const app = await openProduct(t, files);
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
          const rows = await app
            .canvas()
            .locator(`[data-frame-box="page:${device}"]`)
            .evaluate((frame, target) => {
              const { top, height } = frame.querySelector(`[studio-element-${target}]`).getBoundingClientRect();
              const bar = frame.querySelector('[studio-element-leiste]')?.getBoundingClientRect();
              const end = Math.min(frame.getBoundingClientRect().bottom, bar?.height ? bar.top : Infinity);

              return Math.floor((Math.min(height, end - top) / height) * 1000) / 1000;
            }, one);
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
    const to = there === 'Nach oben' ? at - 1 : at + 1;
    const moved = order.with(at, order[to]).with(to, id);
    await app.page.getByRole('button', { name: there }).click({ timeout: 30_000 });
    await waitFor(async () => (await orderOf()).join() === moved.join(), 'the section stands in its new place');
    same(before, { ...before, ...(await pixelsOf(others)) }, 'the other sections stay');
    await shoot('after');
    await app.page.getByRole('button', { name: back }).click({ timeout: 30_000 });
    await waitFor(async () => (await orderOf()).join() === order.join(), 'the section is back');
    assert.equal(await pageHtml(), html);
    same(before, await pixelsOf(all), 'every section is as before');
  });
}
