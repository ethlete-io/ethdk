import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { CLUB, SHOP } from './split-canvas.mjs';

const PICTURES = 30;
const SIDE = 200;

/** Noise, which no codec shrinks: a photo weighs as much. */
const noisePngOf = (seed) => {
  const png = new PNG({ width: SIDE, height: SIDE });
  let state = seed + 1;
  for (let at = 0; at < png.data.length; at += 1) {
    state = (state * 48271) % 2147483647;
    png.data[at] = at % 4 === 3 ? 255 : state % 256;
  }

  return PNG.sync.write(png);
};

const LOOKS = {
  shop: {
    files: SHOP,
    count: 240,
    css: '.wand { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 2vw; padding: 100px 3vw; } .wand img { display: block; width: 100%; height: auto; } .wand p { font-size: 16px; }',
  },
  club: {
    files: CLUB,
    count: 160,
    css: '.wand { columns: 4 220px; column-gap: 24px; padding: 60px 5%; } .wand figure { break-inside: avoid; } .wand img { display: block; width: 100%; aspect-ratio: 4 / 3; object-fit: cover; } .wand p { font-size: clamp(14px, 1.4vw, 22px); }',
  },
};

/** The start page of the shop or the club with a long wall of pictures, a playing video and a field. */
export const bigPageOf = async (name) => {
  const { files, count, css } = LOOKS[name];
  const wall = Array.from(
    { length: count },
    (_, at) =>
      `<figure><img src="assets/images/bild-${at % PICTURES}.png" alt=""><p>Stück ${at + 1} steht hier mit einer Zeile, die umbricht</p></figure>`,
  ).join('');

  return {
    ...files,
    ...Object.fromEntries(
      Array.from({ length: PICTURES }, (_, at) => [`assets/images/bild-${at}.png`, noisePngOf(at)]),
    ),
    'assets/clip.webm': await readFile(join(import.meta.dirname, 'clip.webm')),
    'pages/start/page.html': `${files['pages/start/page.html']}<div class="probe"><input class="feld" type="text"><video class="film" src="assets/clip.webm" muted loop autoplay playsinline></video></div><div class="wand">${wall}</div>`,
    'pages/start/page.css': `${files['pages/start/page.css']} ${css} .probe { padding: 90px 24px 0; } .film { width: 120px; } @media (min-width: 768px) { .probe { border-top: 7px solid black; } }`,
  };
};
