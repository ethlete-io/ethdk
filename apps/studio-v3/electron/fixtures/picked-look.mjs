import { splitOf } from '../split-start-page.mjs';
import { writeFiles } from './section-pick.mjs';

const sectionOf = (id, inner) => `<section data-section="${id}" data-name="${id}" class="${id}">${inner}</section>`;
const SOURCE = 'export class Seite {}';

/**
 * Two unlike products, each with one component on two sections. `oldOf` writes a place out in the look it
 * has, `template` one in the look that is picked, or its template when it is given `inputs`.
 */
export const LOOKS = [
  {
    name: 'werkstatt',
    piece: 'posten',
    sections: {
      annahme: [
        ['Bremse', 'Heute'],
        ['Kette', 'Morgen'],
      ],
      ausgabe: [['Licht', 'Freitag']],
    },
    later: [
      ['Sattel', 'Montag'],
      ['Reifen', 'Dienstag'],
    ],
    tag: 'article',
    oldOf: ([title, day]) =>
      `<article class="posten"><h3 class="posten-titel">${title}</h3><p class="posten-tag">${day}</p></article>`,
    oldCss: '.posten { padding: 12px; }\n.posten-titel { color: rgb(20 90 160); }\n.posten-tag { margin: 0; }',
    template: ([title, day]) =>
      `<div class="kopf"><small class="frist">bis ${day}</small><b class="was">${title}</b></div><hr class="linie">`,
    inputs: ['{{ titel() }}', '{{ tag() }}'],
    classText: "titel = input<unknown>('');\n  public readonly tag = input<unknown>('');",
    css: '.kopf { display: flex; gap: 8px; }\n.frist { color: rgb(160 40 20); }\n.kopf:hover .was { letter-spacing: 1px; }\n.linie { margin: 4px 0; }',
  },
  {
    name: 'chor',
    piece: 'gruppe',
    sections: {
      proben: [['Sopran', ['Ada', 'Bo', 'Cleo']]],
      reise: [
        ['Alt', ['Dani', 'Eli']],
        ['Bass', ['Flo', 'Gio', 'Hedi', 'Ino']],
      ],
    },
    later: [
      ['Tenor', ['Jo', 'Kai']],
      ['Orgel', ['Lou', 'Mika', 'Noa']],
    ],
    tag: 'div',
    oldOf: ([title, names]) =>
      `<div class="gruppe"><h4 class="gruppe-stimme">${title}</h4><ul class="gruppe-liste">${names.map((one) => `<li class="gruppe-person">${one}</li>`).join('')}</ul></div>`,
    oldCss:
      '.gruppe { border: 1px solid rgb(20 90 160); }\n.gruppe-stimme { margin: 0; }\n.gruppe-liste { padding: 0; }\n.gruppe-person { color: rgb(20 90 160); }',
    template: ([title, names]) =>
      `<p class="zeile"><strong class="stimme">${title}</strong></p><ol class="reihe">${Array.isArray(names) ? names.map((one) => `<li class="platz"><i class="punkt"></i><span class="wer">${one}</span></li>`).join('') : names}</ol>`,
    inputs: [
      '{{ stimme() }}',
      '@for (eintrag of eintraege(); track $index) {<li class="platz"><i class="punkt"></i><span class="wer">{{ eintrag.person }}</span></li>}',
    ],
    classText: "stimme = input<unknown>('');\n  public readonly eintraege = input<Record<string, unknown>[]>([]);",
    css: '.zeile { margin: 0; }\n.reihe { display: grid; gap: 4px; }\n.platz:nth-child(odd) .wer { color: rgb(160 40 20); }\n.punkt { width: 6px; }',
  },
];

const roundOf = (dir, id, { html, css, source, section }) => ({
  [`${dir}/${id}.json`]: JSON.stringify({ name: id, why: 'Weil.', recommended: true, ...(section ? { section } : {}) }),
  [`${dir}/${id}.html`]: html,
  [`${dir}/${id}.css`]: css,
  [`${dir}/${id}.component.ts`]: source,
});

/** The `later` places written out in the picked look. */
export const newLookOf = (look) => ({
  html: look.later.map((one) => `<${look.tag} class="${look.piece}">${look.template(one)}</${look.tag}>`).join(''),
  css: `${look.css}\n.${look.piece} { background: rgb(240 240 240); }`,
});
/** The `later` places written out in the look the component had before the pick. */
export const oldLookOf = ({ later, oldOf, oldCss }) => ({ html: later.map(oldOf).join(''), css: oldCss });

/** Writes the product of `look` split, with an open round of its component: `neu` is the picked look, `farbe` the old markup with other css. */
export const writeLook = async (product, look) => {
  const { piece, sections, oldOf, oldCss, template, inputs, css, classText } = look;
  const html = Object.entries(sections)
    .map(([id, places]) => sectionOf(id, places.map(oldOf).join('')))
    .join('\n');
  const { files } = splitOf({ html, css: oldCss, source: SOURCE });
  const dir = `components/${piece}`;
  const source = `export class Neu {\n  public readonly ${classText}\n}\n`;
  await writeFiles(product, {
    ...files,
    'pages/start/changes.json': '{}',
    [`${dir}/changes.json`]: JSON.stringify({ asked: [piece] }),
    ...roundOf(`${dir}/${piece}-round-1`, 'neu', {
      html: template(inputs),
      css: `:host(.${piece}) { background: rgb(240 240 240); }\n${css}`,
      source,
    }),
    ...roundOf(`${dir}/${piece}-round-1`, 'farbe', {
      html: files[`${dir}/${piece}.html`],
      css: files[`${dir}/${piece}.css`].replaceAll('rgb(20 90 160)', 'rgb(160 40 20)'),
      source,
    }),
  });
};

/** Opens a round for a new section `dazu` after `after`, with the markup and css of `drawn`. */
export const writeLater = (product, after, drawn) =>
  writeFiles(product, {
    'pages/start/changes.json': JSON.stringify({ asked: [after] }),
    ...roundOf(`pages/start/new-after-${after}-round-1`, 'a', {
      ...drawn,
      source: SOURCE,
      section: { id: 'dazu', name: 'Dazu' },
    }),
  });
