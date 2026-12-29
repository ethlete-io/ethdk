import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { freePort } from './fixtures/free-port.mjs';
import { startHeadlessElectron } from './headless-electron.mjs';

const script = fileURLToPath(new URL('./fixtures/round-screen-run.mjs', import.meta.url));
const fixture = fileURLToPath(new URL('./fixtures/b1979-ref-startseite/', import.meta.url));
const perBreakpoint = fileURLToPath(new URL('./fixtures/b1989-per-breakpoint/', import.meta.url));
const clip = fileURLToPath(new URL('./fixtures/clip.mp4', import.meta.url));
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

const runOf = async (t, variants, { prepare = async () => undefined, ...options } = {}) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-round-screen-'));
  await cp(fixture, dir, { recursive: true });
  const product = join(dir, '.ethlete', 'design', 'tomflix');
  await prepare(product);
  const shotDir = keepShots ?? join(dir, 'shots');
  const specFile = join(dir, 'spec.json');
  await writeFile(specFile, JSON.stringify({ variants, ...options }));
  const { child, server } = await startHeadlessElectron([script, product, shotDir, specFile], {
    env: { STUDIO_V3_PORT: String(await freePort()), XDG_CONFIG_HOME: join(dir, 'config') },
  });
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

const SPACED = [
  {
    id: 'filme',
    html: `<header data-section="kopf" data-shared style="padding: 24px">Marke</header>
<section data-section="neu" style="padding: 0 40px 40px; background: rgb(255 255 255)"><h2>Neu</h2><div class="reihe" style="padding-bottom: 56px"><i>Film</i></div></section>
<section data-section="gemerkt" style="padding: 40px"><h2>Vorgemerkt</h2><p>Film</p></section>
<section data-section="licht" style="position: relative; padding: 72px 40px"><div style="position: absolute; inset: 0; background: rgb(0 0 80)"></div><h2>Lust</h2><p>Film</p></section>`,
    expected: 'neu: 0 px oben, 96 px unten; gemerkt: 40 px oben, 40 px unten',
  },
  {
    id: 'gleicher-grund',
    html: `<section data-section="neu" style="background: rgb(20 20 30); padding-bottom: 40px"><h2>Neu</h2></section>
<section data-section="gemerkt" style="background: rgb(20 20 30); padding: 40px 0"><h2>Vorgemerkt</h2></section>`,
    expected: 'neu: 0 px oben, 40 px unten; gemerkt: 40 px oben, 40 px unten',
  },
  {
    id: 'werkstatt',
    html: `<section data-section="arbeiten"><div style="padding: 32px 0"><h2>Arbeiten</h2><p>Tisch</p></div></section>
<section data-section="anfrage" style="padding: 48px; background: rgb(230 220 200)"><h2>Anfrage</h2><p>Text</p></section>`,
    expected: 'arbeiten: 32 px oben, 32 px unten',
  },
  {
    id: 'lager',
    html: `<div style="display: flex"><section data-section="regale" style="padding: 24px; flex: 1"><p>A1</p></section><section data-section="detail" style="padding: 24px; flex: 1"><p>B2</p></section></div>
<section data-section="stand" style="padding-top: 20px"><p>Stand</p></section>`,
    expected: 'stand: 20 px oben, 0 px unten',
  },
  {
    id: 'an-der-seite',
    html: `<section data-section="neu"><h2>Neu</h2><div style="padding-bottom: 56px; margin-bottom: -56px"><i>Film</i></div></section>
<section data-section="gemerkt"><h2>Vorgemerkt</h2><p>Film</p></section>`,
    css: '[data-section] + [data-section] { margin-top: 72px; }',
    expected: null,
  },
].map(({ css = '', ...variant }) => ({
  ...variant,
  css: `body { background: rgb(255 255 255); } h2, p { margin: 0; } ${css}`,
}));

test('the look names the space sections carry for their neighbours', { timeout: 240_000 }, async (t) => {
  const results = await runOf(
    t,
    SPACED.map(({ id, html, css }) => ({ id, html, css })),
  );
  for (const { id, expected } of SPACED) {
    const spaces = results[id].findings.filter(({ kind }) => kind === 'section-space');
    assert.deepEqual(
      spaces.map(({ text }) => text),
      expected ? [expected] : [],
      id,
    );
  }
});

const exactly = (color, expected) => color.every((channel, index) => Math.abs(channel - expected[index]) <= 2);

test(
  'a page whose phone structure differs from desktop renders both devices with no finding but its section spaces and its bar on the first screen',
  { timeout: 240_000 },
  async (t) => {
    const [html, css] = await Promise.all(
      ['page.html', 'page.css'].map((name) => readFile(join(perBreakpoint, name), 'utf8')),
    );
    const { 'pro-geraet': page } = await runOf(t, [{ id: 'pro-geraet', html, css }]);

    assert.deepEqual(kindsOf(page), ['section-space'], JSON.stringify(page.findings));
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

const STILL = [255, 0, 128];

test('a video stands on its still in a picture of a stopped frame', { timeout: 240_000 }, async (t) => {
  const { film } = await runOf(
    t,
    [
      {
        id: 'film',
        html: '<main data-section="inhalt"><studio-media kind="video" asset="clip" aspect="4:3" label="Ablauf"></studio-media></main>',
        css: 'body { margin: 0; } studio-media { display: block; width: 100%; }',
      },
    ],
    {
      prepare: async (product) => {
        const assets = join(product, 'assets');
        await cp(clip, join(assets, 'images', 'clip.mp4'));
        await writeFile(join(assets, 'images.json'), JSON.stringify({ images: { clip: { file: 'images/clip.mp4' } } }));
      },
      still: { path: 'assets/stills/clip-1.jpg', color: STILL },
      stoppedOn: 'phone',
    },
  );

  assert.equal(film.stopped.length, 2);
  for (const middle of film.stopped) assert.ok(near(middle, STILL), `the still, not a moving picture: ${middle}`);
});

test('the pictures of a page show its open popover on both devices', { timeout: 240_000 }, async (t) => {
  const css =
    barCss(`.tafel { position: fixed; inset: 0 auto auto 0; margin: 0; padding: 0; border: 0; width: 200px; height: 200px; }
    [popover=auto] { background: rgb(${BAR.join(' ')}); }`);
  const html = `<main data-section="inhalt">${paragraphs}</main><div #tafel class="tafel" popover="auto">Offen</div>`;
  const component = `export class Seite {
  private tafel = viewChild.required<ElementRef<HTMLElement>>('tafel');
  public constructor() {
    afterNextRender(() => this.tafel().nativeElement.showPopover());
  }
}`;
  const { offen } = await runOf(t, [{ id: 'offen', html, css, component }]);
  const shownOn = {};
  for (const { device, screen, path } of offen.shots) {
    const { data, info } = await sharp(path).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    let count = 0;
    for (let at = 0; at < data.length; at += info.channels) if (near([...data.subarray(at, at + 3)], BAR)) count++;
    shownOn[`${device}${screen ? ' screen' : ''}`] = count > 30_000;
  }

  assert.deepEqual(shownOn, { desktop: true, phone: true, 'phone screen': true });
});
