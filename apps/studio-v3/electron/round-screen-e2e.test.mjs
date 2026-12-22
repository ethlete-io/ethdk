import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { freePort } from './fixtures/free-port.mjs';
import { startXvfb } from './xvfb-display.mjs';

const electronBin = fileURLToPath(new URL('../../../node_modules/.bin/electron', import.meta.url));
const script = fileURLToPath(new URL('./fixtures/round-screen-run.mjs', import.meta.url));
const fixture = fileURLToPath(new URL('./fixtures/b1979-ref-startseite/', import.meta.url));
const perBreakpoint = fileURLToPath(new URL('./fixtures/b1989-per-breakpoint/', import.meta.url));
const keepShots = process.env['STUDIO_V3_ROUND_SCREEN_SHOTS'];

const BAR = [255, 0, 128];
const paragraphs = Array.from(
  { length: 40 },
  (_, index) => `<p class="text">Absatz ${index + 1}: ein Satz, der eine Zeile füllt und weiterläuft.</p>`,
).join('');
const barCss = (extra = '') => `
  body { margin: 0; font: 16px/1.5 sans-serif; }
  main { padding: 16px; }
  .text { margin: 0 0 24px; }
  .bar { position: fixed; left: 0; right: 0; bottom: 0; height: 64px; background: rgb(${BAR.join(' ')}); }
  ${extra}`;
const VARIANTS = [
  {
    id: 'leiste-mit-abstand',
    html: `<main data-section="inhalt" style="padding-bottom: 120px">${paragraphs}</main><nav class="bar" data-section="leiste"><a href="#">Start</a></nav>`,
    css: barCss(),
  },
  {
    id: 'leiste-ohne-abstand',
    html: `<main data-section="inhalt">${paragraphs}</main><nav class="bar" data-section="leiste"><a href="#">Start</a></nav>`,
    css: barCss(),
  },
  {
    id: 'leiste-dahinter',
    html: `<main data-section="inhalt">${paragraphs}</main><nav class="bar" data-section="leiste"></nav>`,
    css: barCss('.bar { z-index: -1; } main { position: relative; }'),
  },
  {
    id: 'kopf-darueber',
    html: `<header class="kopf" data-section="kopf">Marke</header><main data-section="inhalt">${paragraphs}</main>`,
    css: barCss(
      '.kopf { position: fixed; top: 0; left: 0; right: 0; height: 56px; background: rgb(0 90 200); color: white; }',
    ),
  },
];

const near = (color, expected) => color.every((channel, index) => Math.abs(channel - expected[index]) <= 8);

const runOf = async (t, variants) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-round-screen-'));
  await cp(fixture, dir, { recursive: true });
  const shotDir = keepShots ?? join(dir, 'shots');
  const specFile = join(dir, 'spec.json');
  await writeFile(specFile, JSON.stringify({ variants }));
  const { display, server } = await startXvfb();
  const env = {
    ...process.env,
    DISPLAY: display,
    ELECTRON_OZONE_PLATFORM_HINT: 'x11',
    STUDIO_V3_PORT: String(await freePort()),
    XDG_CONFIG_HOME: join(dir, 'config'),
  };
  delete env.WAYLAND_DISPLAY;
  delete env.XAUTHORITY;
  const child = spawn(
    electronBin,
    [script, '--ozone-platform=x11', join(dir, '.ethlete', 'design', 'tomflix'), shotDir, specFile],
    { env, stdio: ['ignore', 'pipe', 'inherit'] },
  );
  t.after(async () => {
    child.kill('SIGKILL');
    server.kill('SIGTERM');
    await rm(dir, { recursive: true, force: true });
  });
  let output = '';
  child.stdout.on('data', (chunk) => (output += chunk));
  await new Promise((resolve) => child.once('exit', resolve));
  const line = output.split('\n').find((candidate) => candidate.startsWith('RESULT '));
  assert.ok(line, output);
  const result = JSON.parse(line.slice('RESULT '.length));
  assert.equal(result.error, undefined, result.error);

  return Object.fromEntries(result.map((variant) => [variant.id, variant]));
};

const kindsOf = (variant) => variant.findings.map(({ kind }) => kind).sort();

test(
  'a fixed bar pins to the phone screen at device height, and only text it really hides is a finding',
  { timeout: 240_000 },
  async (t) => {
    const results = await runOf(t, VARIANTS);
    console.log(JSON.stringify(results, null, 1));
    const padded = results['leiste-mit-abstand'];

    const screen = padded.shots.find(({ screen }) => screen);
    assert.ok(screen, `a phone screen shot beside the full frames: ${JSON.stringify(padded.shots)}`);
    assert.deepEqual([screen.device, screen.width, screen.height], ['phone', 390, 844]);
    assert.ok(near(screen.bottom, BAR), `the bar is at the bottom of the first screen: ${screen.bottom}`);
    const full = padded.shots.find(({ device, screen }) => device === 'phone' && !screen);
    assert.ok(full.height > 2000, `the full phone frame stays content-tall: ${full.height}`);
    assert.ok(near(full.bottom, BAR), `the bar ends the content-tall frame: ${full.bottom}`);
    assert.deepEqual(kindsOf(padded), [], 'padding at the end lets the last text scroll clear of the bar');

    assert.deepEqual(kindsOf(results['leiste-ohne-abstand']), ['end-covered'], 'the last text never clears the bar');
    const [end] = results['leiste-ohne-abstand'].findings;
    assert.ok(end.numbers.space >= 64, `the finding names the space the end needs: ${JSON.stringify(end.numbers)}`);
    assert.deepEqual(kindsOf(results['leiste-dahinter']), [], 'a bar painted behind the text hides nothing');
    assert.deepEqual(kindsOf(results['kopf-darueber']), ['covered'], 'a fixed header over the first text hides it');
  },
);

const exactly = (color, expected) => color.every((channel, index) => Math.abs(channel - expected[index]) <= 2);

test(
  'a page whose phone structure differs from desktop renders both devices with no finding and its bar on the first screen',
  { timeout: 240_000 },
  async (t) => {
    const [html, css] = await Promise.all(
      ['page.html', 'page.css'].map((name) => readFile(join(perBreakpoint, name), 'utf8')),
    );
    const { 'pro-geraet': page } = await runOf(t, [{ id: 'pro-geraet', html, css }]);

    assert.deepEqual(kindsOf(page), [], JSON.stringify(page.findings));
    assert.deepEqual(
      page.shots.map(({ device, screen, open }) => [device, screen, open]),
      [
        ['desktop', false, false],
        ['phone', false, false],
        ['phone', true, false],
      ],
      'a page without a menu or sheet gets no open shot',
    );
    const screen = page.shots.find(({ screen }) => screen);
    assert.deepEqual([screen.width, screen.height], [390, 844]);
    assert.ok(exactly(screen.bottom, [24, 24, 24]), `the phone-only bar ends the first screen: ${screen.bottom}`);
    const desktop = page.shots.find(({ device }) => device === 'desktop');
    assert.ok(exactly(desktop.bottom, [17, 17, 17]), `the phone-only bar stays off the desktop: ${desktop.bottom}`);
  },
);

const LINKS = [
  ['/start', 'Start'],
  ['/kader', 'Kader'],
  ['/tickets', 'Tickets'],
];
const linksOf = (attributes) => LINKS.map(([href, word]) => `<a ${attributes}href="${href}">${word}</a>`).join('');
const SHEET = `<button [etSheetTrigger]="blatt" et-button type="button">Menü</button><ng-template #blatt><et-overlay-main><et-overlay-body><nav class="flex flex-col items-stretch gap-1 p-4">${linksOf('et-button variant="transparent" ')}</nav></et-overlay-body></et-overlay-main></ng-template>`;
const MENU = `<div etMenu><button etMenuTrigger et-button type="button">Menü</button><ng-template etMenuSurface><et-menu>${linksOf('et-menu-item ')}</et-menu></ng-template></div>`;

const sheetPage = (trigger) => ({
  html: `<header class="kopf" data-section="kopf"><strong>Marke</strong>
<nav class="haupt" data-only="desktop">${linksOf('')}</nav>
<div class="mobil" data-only="phone">${trigger}</div>
</header><main data-section="inhalt">${paragraphs}</main>`,
  css: barCss(`.kopf { display: flex; align-items: center; justify-content: space-between; padding: 12px 16px; }
  @media (max-width: 720px) { .haupt { display: none; } }
  @media (min-width: 721px) { [data-only="phone"] { display: none; } }`),
});

test(
  'a phone menu or navigation sheet is shot a second time on the first screen, opened',
  { timeout: 240_000 },
  async (t) => {
    const results = await runOf(t, [
      { id: 'blatt', ...sheetPage(SHEET) },
      { id: 'menue', ...sheetPage(MENU) },
    ]);
    for (const id of ['blatt', 'menue']) {
      const { shots } = results[id];
      assert.deepEqual(kindsOf(results[id]), [], `${id}: ${JSON.stringify(results[id].findings)}`);
      const closed = shots.find(({ screen, open }) => screen && !open);
      const opened = shots.find(({ open }) => open);
      assert.ok(opened, `${id}: an open shot beside the closed one: ${JSON.stringify(shots)}`);
      assert.deepEqual(
        [opened.device, opened.screen, opened.width, opened.height],
        ['phone', true, closed.width, closed.height],
      );
      assert.match(opened.path, /-phone-screen-open\.png$/u);
      assert.ok(opened.changed > 0.01, `${id}: the open shot shows more than the closed one (${opened.changed})`);
    }
    const sheet = results['blatt'].shots.find(({ open }) => open);
    assert.ok(sheet.lowerChanged > sheet.upperChanged, `the sheet rises from the bottom: ${JSON.stringify(sheet)}`);
  },
);

const UNDRAWN = [
  {
    id: 'wirft-beim-start',
    html: '<main data-section="inhalt"><p>Film</p></main>',
    css: '',
    component: `export class Seite {\n  protected readonly boom = (() => {\n    throw new Error('Beim Start kaputt');\n  })();\n}\n`,
  },
  {
    id: 'typescript-kaputt',
    html: '<main data-section="inhalt"><p>Film</p></main>',
    css: '',
    component: `export class Seite {\n  protected readonly zahl = ;\n}\n`,
  },
  {
    id: 'vorlage-kaputt',
    html: '<main data-section="inhalt"><p>{{ fehlt.name.laenge }}</p></main>',
    css: '',
  },
  {
    id: 'nie-fertig',
    html: '<main data-section="inhalt"><p>Film</p></main>',
    css: '',
    component: `export class Seite {}\n\nawait new Promise(() => undefined);\n`,
  },
];

test(
  'a page that is not drawn is one finding per variant that carries the error its frame shows',
  { timeout: 240_000 },
  async (t) => {
    const results = await runOf(t, UNDRAWN);
    console.log(JSON.stringify(results, null, 1));

    for (const { id } of UNDRAWN) assert.deepEqual(kindsOf(results[id]), ['not-drawn'], id);
    assert.match(results['wirft-beim-start'].findings[0].text, /Beim Start kaputt/u);
    assert.match(results['typescript-kaputt'].findings[0].text, /\S/u);
    assert.match(results['vorlage-kaputt'].findings[0].text, /\S/u);
    assert.equal(results['nie-fertig'].findings[0].text, null);
  },
);
