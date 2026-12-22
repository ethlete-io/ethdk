import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { PNG } from 'pngjs';
import { markAsked } from './adopt.mjs';
import { canvasProductOf, launchCanvasApp, waitFor } from './fixtures/canvas-app.mjs';
import { writeSplitPage } from './fixtures/split-page.mjs';

const shotDir = process.env['STUDIO_SHOT_DIR'];
const LINKS = `protected readonly ziele = [{ seite: 'start', name: 'Start' }, { seite: 'spiele', name: 'Spiele' }, { seite: 'team', name: 'Team' }];`;

const element = (id, { tag, html, css, source }) => ({
  [`elements/${id}/${id}.json`]: JSON.stringify({ name: id[0].toUpperCase() + id.slice(1), page: 'start', tag }),
  [`elements/${id}/${id}.html`]: html,
  [`elements/${id}/${id}.css`]: css,
  ...(source ? { [`elements/${id}/${id}.component.ts`]: source } : {}),
});

const SHOP = {
  'pages/start/page.html': `<header studio-element-kopf data-section="kopf" data-name="Kopf" [laden]="laden"></header>
<main class="spalte"><section studio-element-regal data-section="regal" data-name="Regal" [titel]="titel"></section></main>
<footer studio-element-fuss data-section="fuss" data-name="Fuss"></footer>`,
  'pages/start/page.css':
    'body { font-family: Georgia, serif; background: rgb(250, 244, 232); color: rgb(38, 30, 24); padding-top: 72px; } .spalte { max-width: 960px; margin: 0 auto; }',
  'pages/start/page.component.ts':
    "export class Seite { protected readonly laden = 'Rösterei Nord'; protected readonly titel = 'Frisch geröstet'; }",
  ...element('kopf', {
    tag: 'header',
    html: '<strong>{{ laden() }}</strong><nav><a class="aktiv" data-page="start">Kaffee</a><a data-page="team">Team</a></nav>',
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

const CLUB = {
  'pages/start/page.html': `<header studio-element-kopf data-section="kopf" data-name="Kopf"></header>
<section studio-element-spieltag data-section="spieltag" data-name="Spieltag"></section>
<footer studio-element-fuss data-section="fuss" data-name="Fuss"></footer>
<nav studio-element-leiste data-section="leiste" data-name="Leiste" data-only="phone"></nav>`,
  'pages/start/page.css':
    'body { font-family: Arial, sans-serif; background: rgb(255, 255, 255); color: rgb(20, 40, 90); padding-bottom: 80px; }',
  'pages/start/page.component.ts': 'export class Seite {}',
  ...element('kopf', {
    tag: 'header',
    html: '<b data-page="start">SV Hafen</b><nav>@for (ziel of ziele; track ziel.seite) {<a [attr.data-page]="ziel.seite" [class.aktiv]="ziel.seite === \'start\'">{{ ziel.name }}</a>}</nav>',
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
    html: '@for (ziel of ziele; track ziel.seite; let i = $index) {<a [attr.data-page]="ziel.seite" [class.aktiv]="i === aktiv()">{{ ziel.name }}</a>}',
    css: ':host { display: none; } .aktiv { color: rgb(255, 210, 60); } @media (max-width: 600px) { :host { display: flex; justify-content: space-around; position: fixed; inset: auto 0 0; padding: 18px 0; background: rgb(20, 40, 90); color: white; font-size: 18px; } }',
    source: `export class Leiste { protected readonly aktiv = signal(0); ${LINKS} }`,
  }),
  'pages/team/page.json': '{ "free": true, "split": true, "name": "Team" }',
  'pages/team/content.html':
    '<section class="kader" data-section="kader" data-name="Kader"><h1>Der Kader</h1><p>Tor: Mika</p><p>Sturm: Jule</p></section>',
  'pages/team/content.css':
    '.kader { padding: 32px; background: rgb(255, 246, 214); } .kader h1 { font-size: 40px; margin: 0 0 16px; } .kader p { font-size: 22px; margin: 0 0 8px; }',
};

const WIDTHS = { desktop: 1280, phone: 390 };
const BOTH = Object.keys(WIDTHS);

const openProduct = async (t, files) => {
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

/** The pages whose links are marked, per navigation of the page on `device`. */
const marksOn = ({ frameOf }, device) =>
  frameOf(device).evaluate((frame) =>
    [...frame.querySelectorAll('nav')]
      .filter((nav) => nav.querySelector('[data-page]'))
      .map((nav) =>
        [...nav.querySelectorAll('[data-page]')]
          .filter((link) => link.classList.contains('aktiv') || link.getAttribute('aria-current') === 'page')
          .map((link) => link.dataset.page)
          .join(' '),
      ),
  );

const SAME_LOOK =
  '[data-frame-box] { border-radius: 0 !important; } .outline-et-tone-brand-fill { outline: none !important; } a.aktiv { color: inherit !important; }';

/** The section `id` as painted on `device` at scale 1 on whole pixels, the link mark painted like any other link. */
const paintedOf = async ({ page, canvas, frameOf }, { device, id }) => {
  const style = await canvas().addStyleTag({ content: SAME_LOOK });
  const section = frameOf(device).locator(`[studio-element-${id}], [data-section="${id}"]`);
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

const differentPixels = (one, other) => {
  assert.deepEqual([one.width, one.height], [other.width, other.height]);
  let count = 0;
  for (let at = 0; at < one.data.length; at += 4)
    if (one.data.readUInt32BE(at) !== other.data.readUInt32BE(at)) count += 1;

  return count;
};

const CASES = [
  {
    name: 'shop',
    files: SHOP,
    frame: { kopf: BOTH, fuss: BOTH },
    texts: { start: 'Frisch geröstet', team: 'Wir rösten' },
    rows: ['Kopf', 'Leute', 'Fuss'],
    own: 'Leute',
    navs: 2,
  },
  {
    name: 'club',
    files: CLUB,
    frame: { kopf: BOTH, fuss: BOTH, leiste: ['phone'] },
    texts: { start: 'Gegen Nord', team: 'Der Kader' },
    rows: ['Kopf', 'Kader', 'Fuss', 'Leiste'],
    own: 'Kader',
    navs: 2,
    lateBinding: true,
  },
];

for (const { name, files, frame, texts, rows, own, navs, lateBinding = false } of CASES) {
  test(
    `a further page shows the frame of the start page with its own link marked (${name})`,
    { timeout: 420_000 },
    async (t) => {
      const app = await openProduct(t, files);
      await app.shows(texts.start);
      const areMarked = async (pageId) => {
        for (const device of BOTH) {
          const marks = await marksOn(app, device);
          assert.deepEqual([device, marks], [device, Array(navs).fill(pageId)]);
        }
      };
      const rowsUnderTeam = async () => {
        const titles = await app.page
          .locator('et-tree')
          .filter({ hasText: 'Startseite' })
          .locator('.et-tree-node-label [title]')
          .evaluateAll((labels) => labels.map((label) => label.getAttribute('title')));

        return titles.slice(titles.indexOf('Team') + 1);
      };
      const paintedFrame = async () => {
        const painted = {};
        const seen = await app.page.evaluate(() => {
          const { scale, tx, ty } = window.ng.getComponent(document.querySelector('et-canvas'));

          return { scale: scale(), tx: tx(), ty: ty() };
        });
        for (const [id, devices] of Object.entries(frame))
          for (const device of devices) painted[`${id} ${device}`] = await paintedOf(app, { device, id });
        await app.page.evaluate((view) => {
          const canvas = window.ng.getComponent(document.querySelector('et-canvas'));
          for (const [name, value] of Object.entries(view)) canvas[name].set(value);
        }, seen);

        return painted;
      };
      const activate = async (index, pageId) => {
        for (const device of BOTH)
          await app.frameOf(device).evaluate((element, next) => {
            const bar = element.querySelector('[studio-element-leiste]');
            window.ng.getComponent(bar).aktiv.set(next);
            window.ng.applyChanges(bar);
          }, index);
        await app.page.waitForTimeout(500);
        await areMarked(pageId);
      };

      await areMarked('start');
      await app.shot(`${name}-start`);
      const onStart = await paintedFrame();
      if (lateBinding) for (const index of [1, 2, 0]) await activate(index, 'start');

      await app.open('Team', texts.team);
      await areMarked('team');
      await waitFor(
        async () => (await rowsUnderTeam()).join() === ['Bausteine', ...rows].join(),
        `the tree lists ${rows.join(', ')} under Team`,
        10_000,
      );
      await app.shot(`${name}-team`);
      const onTeam = await paintedFrame();
      for (const device of BOTH)
        assert.equal(await app.frameOf(device).evaluate((element) => element.clientWidth), WIDTHS[device]);
      const counts = Object.fromEntries(
        Object.keys(onStart).map((key) => [key, differentPixels(onStart[key], onTeam[key])]),
      );
      assert.deepEqual(counts, Object.fromEntries(Object.keys(counts).map((key) => [key, 0])));
      if (lateBinding) for (const index of [1, 2, 0]) await activate(index, 'team');
      await app.page
        .locator('.et-tree-node-label')
        .filter({ has: app.page.locator(`[title="${own}"]`) })
        .click();
      await app.page.getByText(`Team › ${own}`).waitFor({ timeout: 10_000 });

      const file = join(app.product, 'pages/start/page.html');
      const html = await readFile(file, 'utf8');
      await writeFile(
        file,
        html.replace(
          '</footer>',
          '</footer>\n<footer data-section="hinweis" data-name="Hinweis">Neu im Rahmen</footer>',
        ),
      );
      await app.shows('Neu im Rahmen');
      await app.shows(texts.team);
      await areMarked('team');
      await app.shot(`${name}-team-new-frame`);
      await app.open('Startseite', texts.start);
      await app.shows('Neu im Rahmen');
      await areMarked('start');
      await app.shot(`${name}-start-new-frame`);

      await app.open('Team', texts.team);
      const round = join(app.product, 'pages/start/kopf-round-1');
      await markAsked(app.product, 'team', ['kopf']);
      await mkdir(round, { recursive: true });
      for (const id of ['a', 'b']) {
        const { html, css, source } = Object.fromEntries(
          ['html', 'css', 'component.ts'].map((ending) => [
            ending === 'component.ts' ? 'source' : ending,
            files[`elements/kopf/kopf.${ending}`],
          ]),
        );
        await writeFile(join(round, `${id}.html`), `<em>Kopf ${id}</em>${html}`);
        await writeFile(join(round, `${id}.css`), css);
        await writeFile(join(round, `${id}.component.ts`), source);
        await writeFile(
          join(round, `${id}.json`),
          JSON.stringify({ name: id.toUpperCase(), why: 'Weil.', recommended: id === 'a' }),
        );
      }
      await app.page
        .locator('.et-tree-node-label')
        .filter({ has: app.page.locator('[title="Kopf"]') })
        .nth(1)
        .click();
      const drawn = app.canvas().locator('[data-frame-box="section:kopf:r1:b:desktop"]');
      await waitFor(async () => (await drawn.innerText()).includes('Kopf b'), 'the header round on the further page');
      const isMarked = async () =>
        (
          await drawn
            .locator('[studio-element-kopf] nav .aktiv, [data-section="kopf"] nav .aktiv')
            .evaluateAll((links) => links.map((link) => link.dataset.page))
        ).join() === 'team';
      await waitFor(isMarked, 'the round marks the link of the further page', 10_000);
      await app.shot(`${name}-team-round`);
      await app.page.evaluate(() => {
        const view = window.ng.getComponent(document.querySelector('et-canvas'));
        view.scale.set(0.35);
        view.tx.set(60);
        view.ty.set(80);
      });
      await app.page.locator('[data-chip="section:kopf:r1:b:desktop"] [role="button"]').click();
      await app.page.getByRole('button', { name: 'Übernehmen' }).click();
      await app.shows('Kopf b');
      await app.shows(texts.team);
      await areMarked('team');
      await app.shot(`${name}-team-picked`);
      await app.open('Startseite', texts.start);
      await app.shows('Kopf b');
      await areMarked('start');
    },
  );
}

const TWO_SECTIONS = [
  {
    name: 'shop',
    files: {
      ...SHOP,
      'pages/start/page.html': SHOP['pages/start/page.html'].replace('studio-element-regal', 'class="karte" $&'),
      'pages/start/page.css': `${SHOP['pages/start/page.css']} .karte { border-top: 14px dashed rgb(200, 60, 30); padding: 12px 60px; letter-spacing: 1px; }`,
      ...element('anfahrt', {
        tag: 'section',
        html: '<h2>So findest du uns</h2><p>Hafenstraße 12</p>',
        css: ':host { display: block; padding: 40px 32px; background: rgb(236, 222, 200); } h2 { font-size: 36px; margin: 0 0 12px; } p { font-size: 22px; margin: 0; }',
      }),
      'pages/team/content.html': `${SHOP['pages/team/content.html'].replace('class="leute"', 'class="leute karte"')}\n<section class="karte" studio-element-anfahrt data-section="anfahrt" data-name="Anfahrt"></section>\n`,
    },
    texts: { start: 'Frisch geröstet', team: 'So findest du uns' },
    onStart: ['kopf', 'regal', 'fuss'],
    frame: { kopf: BOTH, fuss: BOTH },
    own: ['leute', 'anfahrt'],
    element: 'anfahrt',
  },
  {
    name: 'club',
    files: {
      ...CLUB,
      'pages/start/page.html': CLUB['pages/start/page.html'].replace('studio-element-spieltag', 'class="kasten" $&'),
      'pages/start/page.css': `${CLUB['pages/start/page.css']} .kasten { border-top: 10px double rgb(20, 40, 90); text-align: center; } @media (max-width: 600px) { .kasten { padding-top: 70px; } }`,
      'pages/team/content.html': `${CLUB['pages/team/content.html'].replace('class="kader"', 'class="kader kasten"')}\n<section class="trainer kasten" data-section="trainer" data-name="Trainer"><h2>Das Trainerteam</h2><p>Kim und Alex</p></section>\n`,
      'pages/team/content.css': `${CLUB['pages/team/content.css']} .trainer { padding: 32px; background: rgb(214, 236, 255); } .trainer h2 { font-size: 36px; margin: 0 0 12px; } .trainer p { font-size: 22px; margin: 0; }`,
    },
    texts: { start: 'Gegen Nord', team: 'Das Trainerteam' },
    onStart: ['kopf', 'spieltag', 'fuss'],
    frame: { kopf: BOTH, fuss: BOTH, leiste: ['phone'] },
    own: ['kader', 'trainer'],
  },
];

for (const { name, files, texts, onStart, frame, own, element: placed } of TWO_SECTIONS) {
  test(
    `a further page moves and drops its own sections, the frame and the start page stay (${name})`,
    { timeout: 420_000 },
    async (t) => {
      const app = await openProduct(t, files);
      const [first, last] = own;
      const button = (label) => app.page.getByRole('button', { name: label, exact: true });
      const paint = async (sections) => {
        const painted = {};
        for (const [id, devices] of Object.entries(sections))
          for (const device of devices) painted[`${id} ${device}`] = await paintedOf(app, { device, id });

        return painted;
      };
      const assertSame = async (before, sections, what) => {
        const after = await paint(sections);
        for (const key of Object.keys(before))
          assert.equal(differentPixels(before[key], after[key]), 0, `${what}: ${key}`);
      };
      const shoot = async (state) => {
        await app.page.evaluate(() => {
          const canvas = window.ng.getComponent(document.querySelector('et-canvas'));
          canvas.scale.set(0.5);
          canvas.tx.set(60);
          canvas.ty.set(80);
        });
        await app.page.waitForTimeout(500);
        await app.shot(`own-${name}-${state}`);
      };
      const pickUnderTeam = (id) =>
        app.page
          .locator('.et-tree-node-label')
          .filter({ has: app.page.locator(`[title="${id[0].toUpperCase()}${id.slice(1)}"]`) })
          .last()
          .click();
      const ownOrderIs = async (wanted) => {
        for (const device of BOTH)
          await waitFor(
            async () =>
              (
                await app
                  .frameOf(device)
                  .evaluate((box) => [...box.querySelectorAll('[data-section]')].map((one) => one.dataset.section))
              )
                .filter((id) => own.includes(id))
                .join() === wanted.join(),
            `${device} shows ${wanted.join(', ')}`,
          );
      };
      const startSections = Object.fromEntries(onStart.map((id) => [id, BOTH]));
      const startFile = () => readFile(join(app.product, 'pages/start/page.html'), 'utf8');

      await app.shows(texts.start);
      const startHtml = await startFile();
      const startBefore = await paint(startSections);
      await app.open('Team', texts.team);
      const frameBefore = await paint(frame);

      await pickUnderTeam('kopf');
      await app.page.getByText('Team › Kopf').waitFor({ timeout: 10_000 });
      await app.page.waitForTimeout(500);
      for (const label of ['Nach oben', 'Nach unten', 'Weglassen']) assert.equal(await button(label).count(), 0, label);
      await shoot('header');

      await pickUnderTeam(first);
      await button('Nach unten').waitFor({ timeout: 10_000 });
      assert.deepEqual([await button('Nach oben').isEnabled(), await button('Nach unten').isEnabled()], [false, true]);
      await pickUnderTeam(last);
      await waitFor(() => button('Nach oben').isEnabled(), 'the last section can move up');
      assert.equal(await button('Nach unten').isEnabled(), false);
      await shoot('before');
      await button('Nach oben').click();
      await ownOrderIs([last, first]);
      await shoot('moved');
      await assertSame(frameBefore, frame, 'the frame after the move');

      await pickUnderTeam(last);
      await waitFor(() => button('Weglassen').isEnabled(), 'the section can be dropped');
      await button('Weglassen').click();
      await ownOrderIs([first]);
      await pickUnderTeam(first);
      await button('Weglassen').waitFor({ timeout: 10_000 });
      assert.equal(await button('Weglassen').isEnabled(), false);
      await shoot('dropped');
      await assertSame(frameBefore, frame, 'the frame after the drop');
      if (placed) assert.equal(existsSync(join(app.product, 'elements', placed)), false);

      assert.equal(await startFile(), startHtml);
      await app.open('Startseite', texts.start);
      await assertSame(startBefore, startSections, 'the start page');
      await shoot('start');
    },
  );
}

const roundOf = (dir, css, alternatives) =>
  Object.fromEntries(
    Object.entries(alternatives).flatMap(([id, { html, ...more }]) => [
      [`${dir}/${id}.html`, html],
      [`${dir}/${id}.css`, css],
      [
        `${dir}/${id}.json`,
        JSON.stringify({ name: `Alternative ${id}`, why: 'Weil.', recommended: id === 'a', ...more }),
      ],
    ]),
  );

for (const { name, files, texts, onStart, frame, own } of TWO_SECTIONS) {
  test(
    `a further page takes a replaced and a new section of its own, the frame and the start page stay (${name})`,
    { timeout: 600_000 },
    async (t) => {
      const app = await openProduct(t, files);
      const [first, last] = own;
      const paint = async (sections, view = app) => {
        const painted = {};
        for (const [id, devices] of Object.entries(sections))
          for (const device of devices) painted[`${id} ${device}`] = await paintedOf(view, { device, id });

        return painted;
      };
      const assertSame = (before, after, what) => {
        for (const key of Object.keys(before))
          assert.equal(differentPixels(before[key], after[key]), 0, `${what}: ${key}`);
      };
      const overview = async (state) => {
        await app.page.evaluate(() => {
          const canvas = window.ng.getComponent(document.querySelector('et-canvas'));
          canvas.scale.set(0.35);
          canvas.tx.set(60);
          canvas.ty.set(80);
        });
        await app.page.waitForTimeout(500);
        await app.shot(`round-${name}-${state}`);
      };
      const read = (path) => readFile(join(app.product, path), 'utf8');
      const pickUnderTeam = (id) =>
        app.page
          .locator('.et-tree-node-label')
          .filter({ has: app.page.locator(`[title="${id[0].toUpperCase()}${id.slice(1)}"]`) })
          .last()
          .click();
      const roundBoxes = () =>
        app
          .canvas()
          .locator('[data-frame-box*=":r1:"]')
          .evaluateAll((boxes) =>
            boxes.filter((box) => box.querySelector('[data-ready]')).map((box) => box.dataset.frameBox),
          );
      const writeAsked = async (section, round) => {
        await markAsked(app.product, 'team', [section]);
        for (const [path, text] of Object.entries(round)) {
          await mkdir(dirname(join(app.product, path)), { recursive: true });
          await writeFile(join(app.product, path), text);
        }
        await pickUnderTeam(section);
      };
      const assertDrawn = async (view, id, background) => {
        for (const device of BOTH) {
          const shown = await view
            .frameOf(device)
            .locator(`[studio-element-${id}]`)
            .evaluate((section) => {
              const { backgroundColor, borderTopWidth, paddingLeft, letterSpacing, textAlign } =
                getComputedStyle(section);

              return { backgroundColor, borderTopWidth, paddingLeft, letterSpacing, textAlign };
            });
          assert.deepEqual(
            shown,
            {
              backgroundColor: background,
              borderTopWidth: '0px',
              paddingLeft: '32px',
              letterSpacing: 'normal',
              textAlign: 'start',
            },
            `${id} on ${device} has the look it was drawn with`,
          );
        }
      };
      const pickRound = async (state, id, { alternatives, background }) => {
        const boxes = await waitFor(async () => {
          const drawn = await roundBoxes();

          return drawn.length === alternatives * 2 ? drawn : null;
        }, `the round ${state} paints`);
        const prefix = boxes.find((box) => box.endsWith(':b:desktop')).replace(/:desktop$/u, '');
        const frameOf = (device) => app.canvas().locator(`[data-frame-box="${prefix}:${device}"]`);
        const drawn = await paint({ [id]: BOTH }, { ...app, frameOf });
        await overview(`${state}-shown`);
        await assertDrawn({ frameOf }, id, background);
        await app.page.locator(`[data-chip="${prefix}:desktop"] [role="button"]`).click();
        await app.page.getByRole('button', { name: 'Übernehmen' }).click();
        await waitFor(async () => !(await roundBoxes()).length, `the round ${state} is closed`, 60_000);
        for (const device of BOTH) await app.frameOf(device).locator(`[studio-element-${id}]`).waitFor();
        await overview(`${state}-picked`);
        await assertDrawn(app, id, background);
        assertSame(drawn, await paint({ [id]: BOTH }), `the picked ${state} looks like its alternative`);
      };
      const startSections = Object.fromEntries(onStart.map((id) => [id, BOTH]));

      await app.shows(texts.start);
      const startHtml = await read('pages/start/page.html');
      const startBefore = await paint(startSections);
      await app.open('Team', texts.team);
      const frameBefore = await paint(frame);
      const neighbourBefore = await paint({ [last]: BOTH });

      const css =
        ':host { display: block; padding: 48px 32px; background: rgb(190, 225, 200); } h2 { font-size: 40px; margin: 0; } p { font-size: 22px; margin: 0; }';
      await writeAsked(
        first,
        roundOf(`pages/team/${first}-round-1`, css, {
          a: { html: '<h2>Wer hier arbeitet</h2>', replace: true },
          b: { html: '<h2>Lern uns kennen</h2><p>Jeden Samstag um zehn</p>', replace: true },
          c: { html: '<h2>Komm vorbei</h2><p>Wir zeigen dir alles</p>', replace: true },
        }),
      );
      await pickRound('replace', first, { alternatives: 3, background: 'rgb(190, 225, 200)' });
      assertSame(frameBefore, await paint(frame), 'the frame after the replace');
      assertSame(neighbourBefore, await paint({ [last]: BOTH }), 'the section beside the replaced one');
      assert.match(await read('pages/team/content.html'), new RegExp(` studio-element-${first} `, 'u'));

      const section = { id: 'dazu', name: 'Dazu' };
      await writeAsked(
        last,
        roundOf(`pages/team/new-after-${last}-round-1`, css.replace('190, 225, 200', '250, 215, 120'), {
          a: { html: '<h2>Dazu schmal</h2>', section },
          b: { html: '<h2>Schreib uns</h2><p>Wir antworten am selben Tag</p>', section },
        }),
      );
      await pickRound('new', 'dazu', { alternatives: 2, background: 'rgb(250, 215, 120)' });
      assertSame(frameBefore, await paint(frame), 'the frame after the new section');
      const ids = [...(await read('pages/team/content.html')).matchAll(/data-section="([^"]+)"/gu)].map(([, id]) => id);
      assert.deepEqual(ids, [first, last, 'dazu']);

      const flat =
        ':host { display: block; padding: 4px 32px; background: rgb(190, 225, 200); } h2 { font: 20px/24px serif; margin: 0; } p { font: 14px/20px serif; margin: 0; }';
      const bottom = 'leiste' in frame ? 'leiste' : 'fuss';
      for (const [at, id, color] of [
        ['kopf', 'davor', '225, 200, 240'],
        [bottom, 'danach', '200, 220, 245'],
      ]) {
        const its = { section: { id, name: id[0].toUpperCase() + id.slice(1) } };
        await writeAsked(
          at,
          roundOf(`pages/team/new-after-${at}-round-1`, flat.replace('190, 225, 200', color), {
            a: { html: '<h2>Schmal</h2>', ...its },
            b: { html: `<h2>Neu nach ${at}</h2><p>Nur auf dieser Seite</p>`, ...its },
          }),
        );
        await pickRound(`new-${at}`, id, { alternatives: 2, background: `rgb(${color})` });
        assertSame(frameBefore, await paint(frame), `the frame after the new section at ${at}`);
      }
      const placed = [...(await read('pages/team/content.html')).matchAll(/data-section="([^"]+)"/gu)];
      assert.deepEqual(
        placed.map(([, id]) => id),
        ['davor', first, last, 'dazu', 'danach'],
      );

      assert.equal(await read('pages/start/page.html'), startHtml);
      await app.open('Startseite', texts.start);
      assertSame(startBefore, await paint(startSections), 'the start page');
      await overview('start');
    },
  );
}
