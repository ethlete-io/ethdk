import { element } from './split-canvas.mjs';

const PICTURE =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='40' height='40'%3E%3Crect width='40' height='40' fill='%23345'/%3E%3Ccircle cx='20' cy='20' r='14' fill='%23c84'/%3E%3C/svg%3E\")";

const page = (html, css) => ({
  'pages/start/page.html': html,
  'pages/start/page.css': css,
  'pages/start/page.component.ts': 'export class Seite {}',
});

const HEAD = {
  html: '<strong>Hafenhaus</strong><nav>Zimmer Anreise</nav>',
  css: ':host { position: absolute; inset: 0 0 auto; z-index: 2; box-sizing: border-box; display: flex; justify-content: space-between; padding: 24px 32px; color: white; font-size: 22px; }',
};

/** A header without a ground of its own over a picture; its alternative adds a bar fixed to the screen's bottom. */
export const OVER_PICTURE = {
  name: 'picture',
  files: {
    ...page(
      `<header studio-element-kopf data-section="kopf" data-name="Kopf"></header>
<section studio-element-bild data-section="bild" data-name="Bild"></section>
<section studio-element-angebot data-section="angebot" data-name="Angebot"></section>`,
      'body { position: relative; font-family: Georgia, serif; background: rgb(250, 246, 238); color: rgb(30, 40, 50); }',
    ),
    ...element('kopf', { name: 'Kopf', tag: 'header', ...HEAD }),
    ...element('bild', {
      name: 'Bild',
      tag: 'section',
      html: '<h1>Am Wasser schlafen</h1>',
      css: `:host { display: flex; align-items: end; min-height: 560px; box-sizing: border-box; padding: 32px; color: white; background: ${PICTURE}; } h1 { margin: 0; font-size: 56px; }`,
    }),
    ...element('angebot', {
      name: 'Angebot',
      tag: 'section',
      html: '<h2>Zwei Nächte, ein Frühstück</h2>',
      css: ':host { display: block; min-height: 700px; padding: 40px 32px; } h2 { margin: 0; font-size: 34px; }',
    }),
  },
  section: 'kopf',
  neighbours: ['bild', 'angebot'],
  fixed: '.unten',
  alternative: {
    html: `${HEAD.html}<div class="unten">Jetzt anfragen</div>`,
    css: `${HEAD.css} .unten { position: fixed; inset: auto 0 0; padding: 20px 32px; background: rgb(200, 90, 40); color: white; }`,
  },
};

const ROWS = Array.from({ length: 14 }, (unused, at) => `<tr><td>A-${at + 101}</td><td>Halle ${at % 3}</td></tr>`);
const TABLE = {
  html: `<table><tr><th>Auftrag</th><th>Ort</th></tr>${ROWS.join('')}</table>`,
  css: ':host { display: block; padding: 24px; } table { width: 100%; border-collapse: collapse; } th, td { text-align: left; padding: 10px; border-bottom: 1px solid rgb(200, 205, 212); }',
};

/** An internal tool: a fixed row of actions and a table between two plain sections. */
export const TOOL = {
  name: 'tool',
  files: {
    ...page(
      `<div studio-element-aktionen data-section="aktionen" data-name="Aktionen"></div>
<section studio-element-auftraege data-section="auftraege" data-name="Auftraege"></section>
<section studio-element-protokoll data-section="protokoll" data-name="Protokoll"></section>`,
      'body { font-family: Arial, sans-serif; font-size: 15px; background: rgb(232, 235, 240); color: rgb(20, 24, 30); padding-top: 56px; }',
    ),
    ...element('aktionen', {
      name: 'Aktionen',
      tag: 'div',
      html: '<button>Neuer Auftrag</button>',
      css: ':host { position: fixed; inset: 0 0 auto; height: 56px; box-sizing: border-box; padding: 12px 24px; background: rgb(20, 24, 30); }',
    }),
    ...element('auftraege', { name: 'Auftraege', tag: 'section', ...TABLE }),
    ...element('protokoll', {
      name: 'Protokoll',
      tag: 'section',
      html: '<p>08:14 Schicht begonnen</p>',
      css: ':host { display: block; min-height: 300px; padding: 24px; background: white; }',
    }),
  },
  section: 'auftraege',
  neighbours: ['aktionen', 'protokoll'],
  fixed: '[studio-element-aktionen]',
  alternative: { html: TABLE.html, css: `${TABLE.css} tr:nth-child(even) { background: rgb(214, 222, 236); }` },
};
