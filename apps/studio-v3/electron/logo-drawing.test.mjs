import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { logoDrawingFor } from '../src/app/logo-drawing.ts';

globalThis.DOMParser = new JSDOM('').window.DOMParser;

const svgOf = (shapes) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-6 2 386 120">${shapes}</svg>`;
const glowingOf = ({ glow, ring, ink }) =>
  svgOf(
    `<circle cx="78" cy="70" r="46" fill="${glow[0]}"/><circle cx="78" cy="70" r="38" fill="${glow[1]}"/><g fill="none" stroke="${ink}" stroke-width="14"><path d="M17 18V78Q17 93 32 93H40M2 47H40"/></g><circle cx="78" cy="70" r="23" fill="none" stroke="${ring}" stroke-width="14"/><circle cx="294" cy="20" r="9" fill="${ink}"/>`,
  );
const ON_DARK = {
  main: glowingOf({ glow: ['#c94f1a2e', '#c94f1a4d'], ring: '#c94f1a', ink: '#f6f3f0' }),
  inverse: glowingOf({ glow: ['#ffffff1f', '#ffffff2e'], ring: '#ffffff', ink: '#ffffff' }),
};
const twoLinesOf = (first, second) =>
  svgOf(`<g fill="${first}"><path d="M8 8h58v22h-58z"/></g><g fill="${second}"><path d="M8 60h58v22h-58z"/></g>`);
const ON_LIGHT = { main: twoLinesOf('#211c19', '#b5301a'), inverse: twoLinesOf('#f7f3ec', '#f7f3ec') };

const drawnOn = (logo, grounds) => (logoDrawingFor(logo)(grounds) === logo.main ? 'main' : 'inverse');

test('a logo that reads on every dark page looks the same on each, with or without a picture behind it', () => {
  const measured = {
    'start, phone': [
      [55, 54, 54],
      [9, 8, 8],
      [255, 255, 255],
      [0, 0, 0],
    ],
    'start, desktop': [[19, 17, 16]],
    'other page, phone': [[11, 10, 10]],
  };
  for (const [place, grounds] of Object.entries(measured)) assert.equal(drawnOn(ON_DARK, grounds), 'main', place);
});

test('a logo whose ring is lost in the ground still gives way to its inverse drawing', () => {
  assert.equal(drawnOn(ON_DARK, [[201, 79, 26]]), 'inverse');
});

test('a dark logo stays on a light ground, and gives way where one of its inks is lost', () => {
  assert.equal(drawnOn(ON_LIGHT, [[247, 243, 236]]), 'main');
  assert.equal(drawnOn(ON_LIGHT, [[33, 28, 25]]), 'inverse');
  assert.equal(drawnOn(ON_LIGHT, [[181, 48, 26]]), 'inverse');
});
