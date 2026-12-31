import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { access, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { logoColorsOf } from '../src/app/own-logo.ts';
import { adoptOption } from './adopt.mjs';
import { stepFactsOf } from './agent-session.mjs';
import { HOSTILE_SVG, KEPT_IN_HOSTILE_SVG, pngOf } from './fixtures/own-logo.mjs';
import { writeFiles } from './fixtures/section-pick.mjs';
import { OWN_LOGO_REQUEST, takeOwnLogo } from './own-logo-take.mjs';
import { startStateOf, stepOf } from './product-state.mjs';

const COLORS = { primary: '#8a5a2b', background: '#ffffff', text: '#1a1a1a' };
const GRADIENT_SVG =
  '<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg" width="120px" height="24"><style>.a{fill:url(#g)}</style><linearGradient id="g"><stop stop-color="red"/></linearGradient><path class="a" d="M0 0h90v24H0z"/></svg>';
const bytesOf = (text) => new TextEncoder().encode(text);

const productOf = async (t) => {
  const folder = await mkdtemp(join(tmpdir(), 'studio-own-logo-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  await writeFiles(folder, {
    'product.json': JSON.stringify({ name: 'Werkstatt' }),
    'start/questions.json': '{ "step": "logo", "questions": [] }',
  });

  return folder;
};

const upload = (folder, bytes) =>
  adoptOption(folder, { step: 'logo', round: 0, id: 'eigenes-logo', own: { name: 'x', bytes, colors: COLORS } });

test('an own SVG with styles and gradients is the logo without any round, and the first page comes next', async (t) => {
  const folder = await productOf(t);
  await upload(folder, bytesOf(GRADIENT_SVG));
  const state = await startStateOf(folder);
  assert.deepEqual(state.errors, []);
  assert.equal(state.logo.own, true);
  for (const part of ['viewBox="0 0 120 24"', '.a{fill:url("#g")}', '<linearGradient id="g">', 'd="M0 0h90v24H0z"'])
    assert.ok(state.logoSvgs.adopted.includes(part), part);
  assert.equal(await stepOf(folder), 'startseite');
});

test('an own PNG stands inside an SVG, the agent gets its file and never its bytes; an SVG after it removes the file', async (t) => {
  const folder = await productOf(t);
  const png = pngOf({ width: 60, height: 20 });
  await upload(folder, png);
  const state = await startStateOf(folder);
  assert.deepEqual(state.errors, []);
  assert.match(state.logoSvgs.adopted, /viewBox="0 0 60 20".*data:image\/png;base64,/u);
  const original = join(folder, 'assets/logo-original.png');
  assert.deepEqual(await readFile(original), Buffer.from(png));
  const facts = String(stepFactsOf(folder));
  assert.match(facts, /assets\/logo-original\.png/u);
  assert.doesNotMatch(facts, /base64/u);

  await upload(folder, bytesOf(GRADIENT_SVG));
  await assert.rejects(access(original));
});

test('a file Studio cannot take is refused with one plain sentence and changes nothing', async (t) => {
  const folder = await productOf(t);
  const png = pngOf({ width: 60, height: 20 });
  for (const [bytes, text] of [
    [png.subarray(0, png.length - 20), /beschädigt/u],
    [bytesOf('<svg viewBox="0 0 1 1"><path'), /beschädigt/u],
    [bytesOf('hallo'), /beschädigt/u],
    [bytesOf('<svg xmlns="http://www.w3.org/2000/svg"></svg>'), /keine Größe/u],
    [bytesOf('GIF89a'), /Nur SVG und PNG/u],
    [new Uint8Array(1_000_001), /zu groß, höchstens 1 MB/u],
    [pngOf({ width: 9000, height: 1 }), /höchstens 8000 Pixel/u],
  ])
    await assert.rejects(
      upload(folder, bytes),
      (error) => error.name === 'PickNotTakenError' && text.test(error.message),
    );
  assert.equal((await startStateOf(folder)).logo, null);
});

test('the colours come from the logo: its strongest one, and a dark ground for a light logo', () => {
  const pixels = (...groups) => groups.flatMap(([count, rgba]) => Array.from({ length: count }, () => rgba).flat());
  const clear = [0, 0, 0, 0];
  assert.deepEqual(logoColorsOf(pixels([50, clear], [30, [20, 20, 20, 255]], [10, [200, 40, 40, 255]])), {
    primary: '#c82828',
    background: '#ffffff',
    text: '#1a1a1a',
  });
  assert.equal(logoColorsOf(pixels([50, clear], [30, [255, 255, 255, 255]])).background, '#1a1a1a');
  assert.equal(logoColorsOf(pixels([50, clear])), null);
});

test('an own SVG keeps its drawing and loses scripts, event attributes and outside links, in the file and on the canvas', async (t) => {
  const folder = await productOf(t);
  await upload(folder, bytesOf(HOSTILE_SVG));
  const file = join(folder, 'assets/logo.svg');
  const isClean = (svg) => {
    assert.doesNotMatch(svg, /script|foreignObject|iframe|onload|onclick|onbegin|outside\.invalid|@import|<!|<\?/iu);
    for (const part of KEPT_IN_HOSTILE_SVG) assert.ok(svg.includes(part), part);
  };
  isClean(await readFile(file, 'utf8'));
  isClean((await startStateOf(folder)).logoSvgs.adopted);

  await writeFiles(folder, { 'assets/logo.svg': HOSTILE_SVG });
  const state = await startStateOf(folder);
  assert.deepEqual(state.errors, []);
  isClean(state.logoSvgs.adopted);
});

const BROWN = Array.from({ length: 64 }, () => [138, 90, 43, 255]).flat();
const pixelsOf = async (urls) => urls.map(() => BROWN);

for (const [name, file, bytes] of [
  ['tischlerei', 'assets/images/marke.png', pngOf({ width: 60, height: 20 })],
  ['lagerleitstand', 'start/files/marke.svg', bytesOf(HOSTILE_SVG)],
])
  test(`${name}: the file the agent names becomes the logo while the questions still run`, async (t) => {
    const folder = await productOf(t);
    await writeFiles(folder, {
      'start/questions.json': '{ "step": "fragen", "questions": [] }',
      [file]: bytes,
      [OWN_LOGO_REQUEST]: JSON.stringify({ file: `${name}/${file}` }),
    });
    const { written, fault } = await takeOwnLogo(folder, { pixelsOf });
    assert.equal(fault, undefined);
    assert.ok(written.includes('foundations/logo/logo.json'));
    const state = await startStateOf(folder);
    assert.deepEqual([state.errors, state.logo.own, state.logo.colors.primary], [[], true, '#8a5a2b']);
    assert.doesNotMatch(state.logoSvgs.adopted, /script|onload|outside\.invalid/u);
    await assert.rejects(access(join(folder, OWN_LOGO_REQUEST)));
    assert.deepEqual([await stepOf(folder), state.step], ['fragen', null]);

    await writeFiles(folder, { 'start/questions.json': '{ "step": "logo", "questions": [] }' });
    assert.equal(await stepOf(folder), 'startseite');
  });

test('a path Studio gave this chat for a file is taken where it lies, any other path of the disk is refused', async (t) => {
  const folder = await productOf(t);
  const held = await mkdtemp(join(tmpdir(), 'studio-own-logo-held-'));
  t.after(() => rm(held, { recursive: true, force: true }));
  const [given, foreign] = ['gegeben.png', 'fremd.png'].map((name) => join(held, name));
  const png = pngOf({ width: 60, height: 20 });
  await writeFiles(held, { 'gegeben.png': png, 'fremd.png': png });

  await writeFiles(folder, { [OWN_LOGO_REQUEST]: JSON.stringify({ file: foreign }) });
  assert.match((await takeOwnLogo(folder, { pixelsOf, given: [given] })).fault, /gibt es nicht/u);
  assert.equal((await startStateOf(folder)).logo, null);

  await writeFiles(folder, { [OWN_LOGO_REQUEST]: JSON.stringify({ file: given }) });
  assert.equal((await takeOwnLogo(folder, { pixelsOf, given: [given] })).fault, undefined);
  assert.equal((await startStateOf(folder)).logo.own, true);
});

test('a named file Studio cannot take leaves the logo alone and says why, once', async (t) => {
  const folder = await productOf(t);
  const file = 'assets/images/marke.png';
  const png = pngOf({ width: 60, height: 20 });
  for (const [bytes, pixels, named, text] of [
    [png.subarray(0, png.length - 20), pixelsOf, file, /beschädigt/u],
    [png, async () => null, file, /beschädigt/u],
    [Buffer.alloc(1_000_001), pixelsOf, file, /zu groß/u],
    [png, pixelsOf, '../../anderes/marke.png', /gibt es nicht/u],
    [png, pixelsOf, 'start/files/fehlt.svg', /gibt es nicht/u],
  ]) {
    await writeFiles(folder, { [file]: bytes, [OWN_LOGO_REQUEST]: JSON.stringify({ file: named }) });
    assert.match((await takeOwnLogo(folder, { pixelsOf: pixels })).fault, text);
    assert.deepEqual(await takeOwnLogo(folder, { pixelsOf: pixels }), {});
  }
  assert.equal((await startStateOf(folder)).logo, null);
});
