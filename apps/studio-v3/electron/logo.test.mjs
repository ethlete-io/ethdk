import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  adoptedLogoJsonOf,
  adoptedLogoOf,
  LOGO_MAX_BYTES,
  logoFileOf,
  logoRoundNumberOf,
  logoRoundOf,
  logoSvgOf,
} from './logo.mjs';
import { laterStepOf } from './questions.mjs';

const read = (name) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
const round = read('logo-round-1.json');
const svg = read('logo-round-1-a.svg');

test('a logo round keeps its logos and one recommendation', () => {
  const parsed = logoRoundOf(round, 1);

  assert.deepEqual(
    parsed.logos.map((logo) => logo.id),
    JSON.parse(round).logos.map((logo) => logo.id),
  );
  assert.equal(parsed.logos.filter((logo) => logo.recommended).length, 1);
});

test('a logo round without exactly one recommendation or with a bad id is refused', () => {
  const logos = JSON.parse(round).logos;
  const withLogos = (list) => JSON.stringify({ logos: list });

  assert.throws(() => logoRoundOf(withLogos(logos.map((logo) => ({ ...logo, recommended: false }))), 1));
  assert.throws(() => logoRoundOf(withLogos(logos.map((logo) => ({ ...logo, recommended: true }))), 1));
  assert.throws(() => logoRoundOf(withLogos([{ ...logos[0], id: '../x' }, logos[1]]), 1));
});

test('one change of the picked logo is a round of one logo, the first round keeps its choice', () => {
  const shop = { ...JSON.parse(round).logos[0], recommended: undefined };
  const tool = { ...shop, id: 'fetter', name: 'Fetter', why: 'Der Schriftzug steht fetter.' };
  const textOf = (...logos) => JSON.stringify({ ...JSON.parse(round), logos });

  for (const logo of [shop, tool, { ...tool, recommended: true }]) {
    assert.deepEqual(
      logoRoundOf(textOf(logo), 2).logos.map(({ id }) => id),
      [logo.id],
    );
    assert.throws(() => logoRoundOf(textOf(logo), 1), /zwei bis vier/);
  }
  assert.throws(() => logoRoundOf(textOf(), 2), /ein bis vier/);
  assert.throws(() => logoRoundOf(textOf(shop, tool), 2), /Genau ein Logo/);
});

test('a drawn logo turns its text into outlines and keeps no text or font reference', async () => {
  const out = await logoSvgOf(svg);

  assert.match(out, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="[^"]+"/);
  assert.doesNotMatch(out, /<text|font-family/);
  assert.match(out, /<path fill="#1f2a22" d="M[\d.]+/);
});

test('scripts, broken colours, links, fonts outside Studio, a missing viewBox and oversize files are refused', async () => {
  const refused = [
    svg.replace('<path', '<script>alert(1)</script><path'),
    svg.replace('<path', '<path onload="x()"'),
    svg.replace('<path', '<image href="https://example.com/a.png"/><path'),
    svg.replace('fill="#4f7a5c"', 'fill="url(https://example.com/#a)"'),
    svg.replace('fill="#4f7a5c"', 'fill="rot"'),
    svg.replace('font-family="Fraunces"', 'font-family="Arial"'),
    svg.replace(/ viewBox="[^"]+"/, ''),
    svg.replace('<svg', '<!DOCTYPE svg [<!ENTITY x "y">]><svg'),
    svg.replace('</svg>', `<title>${'x'.repeat(LOGO_MAX_BYTES)}</title></svg>`),
  ];
  for (const source of refused) await assert.rejects(logoSvgOf(source));
});

test('logo files are named by round and id, and an adopted logo reads back', () => {
  assert.equal(logoRoundNumberOf('logo-round-3.json'), 3);
  assert.equal(logoRoundNumberOf('logo-round-1-a.svg'), null);
  assert.equal(logoRoundNumberOf('icons-round-1.json'), null);
  assert.equal(logoFileOf(2, 'b'), 'logo-round-2-b.svg');
  const parsed = logoRoundOf(round, 1);
  const adopted = adoptedLogoOf(JSON.stringify(adoptedLogoJsonOf(parsed, parsed.logos[0])));
  assert.equal(adopted.file, 'logo.svg');
  assert.equal(adopted.round, 1);
});

test('an adopted logo names its small and inverse drawing, and one without them still reads', () => {
  const parsed = logoRoundOf(round, 1);
  const json = (drawings) => JSON.stringify(adoptedLogoJsonOf(parsed, parsed.logos[0], drawings));
  const both = adoptedLogoOf(json(['small', 'inverse']));

  assert.equal(logoFileOf(2, 'b', 'small'), 'logo-round-2-b-small.svg');
  assert.equal(logoFileOf(2, 'b', 'inverse'), 'logo-round-2-b-inverse.svg');
  assert.equal(both.small, 'logo-small.svg');
  assert.equal(both.inverse, 'logo-inverse.svg');
  assert.ok(!('inverse' in adoptedLogoOf(json(['small']))));
  assert.ok(!('small' in adoptedLogoOf(json())));
  assert.throws(() => adoptedLogoOf(JSON.stringify({ ...both, small: '../x.svg' })));
});

test('the logo step comes right after the questions, before Farben', () => {
  assert.equal(laterStepOf('fragen', 'logo'), 'logo');
  assert.equal(laterStepOf('logo', 'farben'), 'farben');
});

test('a logo in a colour outside the palette and another Studio font still draws', async () => {
  const out = await logoSvgOf(
    svg.replace('fill="#4f7a5c"', 'fill="#000000"').replace('font-family="Fraunces"', 'font-family="Jost"'),
  );

  assert.match(out, /fill="#000000"/);
  assert.doesNotMatch(out, /<text|font-family/);
});

test('alpha hex colours draw and text-anchor takes only start, middle or end', async () => {
  const out = await logoSvgOf(
    svg.replace('fill="#4f7a5c"', 'fill="#4f7a5c80"').replace('fill="#1f2a22"', 'fill="#1f2a" text-anchor="middle"'),
  );

  assert.match(out, /fill="#4f7a5c80"/);
  assert.match(out, /fill="#1f2a"/);
  await assert.rejects(logoSvgOf(svg.replace('font-size="44"', 'font-size="44" text-anchor="0.5"')));
});

const wrapped = (inner) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 100">${inner}</svg>`;

test('see-through, dashed and similar paint draws, on shapes and on the outlines of text', async () => {
  for (const [brand, color] of [
    ['Frischling', '#4f7a5c'],
    ['Halle 9', '#1d4ed8'],
  ]) {
    const out = await logoSvgOf(
      wrapped(
        `<rect x="4" y="6" width="116" height="88" fill="${color}" fill-opacity="0.45"/><path d="M0 0H9" stroke="${color}" stroke-dasharray="4 2" stroke-opacity="0.5"/><text x="138" y="70" font-family="Figtree" font-size="48" fill="${color}" fill-opacity="0.9" stroke="${color}" stroke-width="1">${brand}</text>`,
      ),
    );

    assert.match(out, /<rect[^>]* fill-opacity="0\.45"/);
    assert.match(out, /stroke-dasharray="4 2" stroke-opacity="0\.5"/);
    assert.match(out, /<path fill="#[0-9a-f]{6}" fill-opacity="0\.9" stroke="#[0-9a-f]{6}" stroke-width="1" d="M/);
  }
});

test('attributes that run, refer, restyle or would be lost in outlines stay refused', async () => {
  for (const inner of [
    '<rect onload="x()"/>',
    '<rect onClick="x()"/>',
    '<rect href="#a"/>',
    '<rect xlink:href="#a"/>',
    '<rect style="fill:red"/>',
    '<rect filter="url(#a)"/>',
    '<rect filter="u\\72l(https://x.test/a)"/>',
    '<rect fill-opacity="1" fill-opacity="0"/>',
    '<g font-size="40"><text font-family="Figtree">a</text></g>',
    '<text font-family="Figtree" dx="4">a</text>',
    '<text font-family="Figtree" font-style="italic">a</text>',
  ]) {
    await assert.rejects(logoSvgOf(wrapped(inner)), undefined, inner);
  }
});
