import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { access, copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { PNG } from 'pngjs';
import { waitFor } from './fixtures/canvas-app.mjs';
import { alternativeOf, CASES, studioOf } from './fixtures/further-studio.mjs';

const shotDir = process.env['STUDIO_SHOT_DIR'];
const LOOK = 'So sieht deine Variante gerendert aus';
const UNSEEN = 'Das fiel beim Zeichnen auf';
const WISH = 'Zeig mir hier mehr.';
const PREPARE = 'Und wenn etwas fehlt?';
const SCREEN = { desktop: 800, phone: 844 };
const WORKING = 'et-chat-panel span.whitespace-pre-line';
const NAMED = 'neuer-name';
const [lager, tischlerei] = CASES;
const inhalt = '<p class="inhalt" style="margin: 0; padding: 24px; background: rgb(255, 0, 200)">Alles Weitere</p>';
const PRODUCTS = [
  {
    one: lager,
    section: 'kennzahlen',
    component: 'kennzahl',
    opener: `<div etOverlay mode="modal" role="dialog"><button id="oeffner" et-button type="button" etOverlayTrigger>Los</button><ng-template etOverlaySurface>${inhalt}</ng-template></div>`,
  },
  {
    one: tischlerei,
    section: 'fragen',
    component: 'frage',
    opener: `<button id="oeffner" type="button" (click)="mehr.hidden = false">Los</button><div #mehr hidden>${inhalt}</div>`,
  },
  {
    one: tischlerei,
    section: 'fragen',
    component: 'frage',
    over: true,
    opener: `<button id="oeffner" type="button" (click)="mehr.hidden = false">Los</button><div #mehr hidden><div style="position: fixed; inset: 0; background: rgb(0 0 0 / 0.4)"></div><div style="position: fixed; inset: 40% 10% auto">${inhalt}</div></div>`,
  },
];

/**
 * Runs in the window that draws for the agent: the files of variant a change again while its page is prepared (phone)
 * and between its measure and its picture (desktop), each time until what the press opened is gone or 3 s have passed.
 */
const changeWhileDrawn = () => {
  const { render } = window.studioRoundRender;
  const isOpen = () => !!document.querySelector('.inhalt')?.checkVisibility();
  const changed = async () => {
    const wasOpen = isOpen();
    await window.changeVariant();
    const end = Date.now() + 3_000;
    while (isOpen() && Date.now() < end) await new Promise((resolve) => requestAnimationFrame(resolve));

    return { wasOpen, stayed: isOpen() };
  };
  window.studioRoundRender.render = async (input) => {
    if (!input.variantId?.endsWith('-1-a')) return render(input);
    if (input.device === 'phone') {
      const { fonts } = document;
      Object.defineProperty(fonts, 'ready', {
        configurable: true,
        get: () => {
          if (!isOpen()) return Promise.resolve(fonts);
          delete fonts.ready;

          return changed().then((seen) => {
            window.changedBefore = seen;

            return fonts;
          });
        },
      });

      return render(input);
    }
    const result = await render(input);
    if (input.device === 'desktop') window.changedAfter = await changed();

    return result;
  };
};

const openedIn = async (path) => {
  const { data, height } = PNG.sync.read(await readFile(path));
  let count = 0;
  for (let at = 0; at < data.length; at += 4)
    if (data[at] > 240 && data[at + 1] < 15 && Math.abs(data[at + 2] - 200) < 15) count++;

  return { count, height };
};

for (const { one, section, component, opener, over = false } of PRODUCTS)
  test(
    `${one.id}${over ? ', over the page' : ''}: the agent sees what its variant opens, and which press was not found`,
    { timeout: 600_000 },
    async (t) => {
      const dir = await mkdtemp(join(tmpdir(), 'studio-v3-press-look-'));
      const log = join(dir, 'turns.log');
      process.env.FAKE_AGENT_TURN_LOG = log;
      process.env.FAKE_AGENT_NAMES = JSON.stringify({ names: { [`components/${component}`]: 'Neuer Name' }, same: [] });
      const studio = await studioOf(t, one).finally(() =>
        t.after(async () => {
          delete process.env.FAKE_AGENT_TURN_LOG;
          delete process.env.FAKE_AGENT_NAMES;
          await rm(dir, { recursive: true, force: true });
        }),
      );
      await studio.script([]);
      await studio.take('r1:seite');
      await studio.shows('page:phone', '');
      const own = (ending) => studio.read(`elements/${section}/${section}.${ending}`).catch(() => undefined);
      const isReplacing = () =>
        access(join(studio.product, 'start/replacing.json')).then(
          () => true,
          () => false,
        );
      // The names after the pick land in this section too; what the agent writes from it before that names a component that is gone.
      await waitFor(
        async () => (await own('html'))?.includes(`studio-component-${NAMED}`) && !(await isReplacing()),
        'the names after the pick',
        60_000,
      );
      const [html, css, source] = [await own('html'), (await own('css')) ?? '', await own('component.ts')];
      assert.ok(html, 'the section stands as its own files');
      const round = `pages/start/${section}-round-1`;
      const prepared = `pages/start/${section}-round-2`;
      const ownDrawings = `elements/${section}/${section}.drawings.html`;
      const placed = `<section studio-element-${section}></section>`;
      await studio.script([
        { when: [LOOK], say: 'Gut.', files: {} },
        { when: [UNSEEN], say: 'Gut.', files: {} },
        {
          when: WISH,
          say: 'Drei Wege gezeichnet.',
          files: {
            ...alternativeOf(round, 'a', { html: `${html}${opener}`, css, source }),
            [`${round}/a.drawings.html`]: '<page data-drawing="Offen" data-press="oeffner"></page>',
            ...alternativeOf(round, 'b', { html, css, source }),
            [`${round}/b.drawings.html`]: '<page data-drawing="Offen" data-press="fort"></page>',
            ...alternativeOf(round, 'c', { html, css, source }),
          },
        },
        {
          when: PREPARE,
          say: 'Am Teil gezeichnet.',
          starts: [ownDrawings],
          files: {
            [ownDrawings]: `<div data-drawing="Geladen">${placed}</div>\n<div data-drawing="Leer">${placed}</div>`,
            ...alternativeOf(prepared, 'd', { html, css, source }),
          },
        },
      ]);
      const drawing = await waitFor(
        async () =>
          studio.page
            .context()
            .browser()
            .contexts()
            .flatMap((context) => context.pages())
            .find((page) => page.url().endsWith('/canvas.html')),
        'the window that draws for the agent',
      );
      let changes = 0;
      await drawing.exposeFunction('changeVariant', () =>
        writeFile(join(studio.product, round, 'a.html'), `${html}${opener}<!-- ${++changes} -->`),
      );
      await drawing.waitForFunction(() => !!window.studioRoundRender);
      await drawing.evaluate(changeWhileDrawn);
      await studio.say(WISH);
      const looks = async () =>
        (await readFile(log, 'utf8'))
          .split('\n')
          .filter(Boolean)
          .map((line) => JSON.parse(line))
          .filter((text) => text.includes('Variante „Weg a“:'));
      await waitFor(async () => (await looks()).length, 'the look reaches the agent', 120_000);
      const [text] = await looks();
      const partOf = (id) =>
        text.split(/(?=Variante „Weg )/u).find((part) => part.startsWith(`Variante „Weg ${id}“`)) ?? '';

      const shots = [...partOf('a').matchAll(/px\): (.+\.png)$/gmu)].map(([, path]) => path);
      if (shotDir) {
        await mkdir(shotDir, { recursive: true });
        for (const path of shots)
          await copyFile(path, join(shotDir, `${one.id}${over ? '-over' : ''}-${path.split('/').at(-1)}`));
      }
      for (const device of ['desktop', 'phone']) {
        const seen = await Promise.all(shots.filter((path) => path.includes(`-a-${device}`)).map(openedIn));
        assert.equal(seen.length, 1);
        assert.ok(seen[0].count > 3000, `${device} shows the opened content: ${seen[0].count}`);
        assert.equal(seen[0].height, SCREEN[device], `${device} is one screen high`);
      }
      assert.deepEqual(await drawing.evaluate(() => window.changedAfter), { wasOpen: true, stayed: true });
      assert.equal((await drawing.evaluate(() => window.changedBefore)).wasOpen, true);
      assert.doesNotMatch(partOf('a'), /data-press/u);
      assert.match(partOf('b'), /Desktop, .*data-press.*nicht zu sehen.*„fort“/u);
      assert.match(partOf('b'), /Mobil, .*data-press.*nicht zu sehen.*„fort“/u);
      assert.match(partOf('b'), /b\.drawings\.html/u);
      assert.match(partOf('c'), /sieht damit aus wie vorher.*`c\.drawings\.html`/u);
      assert.equal((await looks()).length, 1);

      await studio.say(PREPARE);
      await studio.shows(`section:${section}:r2:d:phone`, '');
      await waitFor(async () => (await studio.page.locator(WORKING).count()) === 0, 'the agent is free', 120_000);
      await studio.page.waitForTimeout(3_000);
      assert.doesNotMatch(await readFile(log, 'utf8'), /`d\.drawings\.html`/u, 'the part shows its cases itself');
    },
  );
