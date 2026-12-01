import { definePart, drawing, html, logoSheet, svgAsset } from '@design-system';
import mark from '@assets/studio-mark.svg?raw';
import markLine from '@assets/studio-mark-line.svg?raw';
import appIcon from '@assets/studio-app-icon.svg?raw';
import styles from './logo.css?inline';
import { studioBusyMark } from './busy';
import { studioSnowBusyMark, studioSnowMark } from './snow';
export { studioBusyMark } from './busy';
export { isStudioSnowSeason, studioFrozenSnowMark, studioSnowBusyMark, studioSnowMark } from './snow';

type View =
  | 'sizes'
  | 'sidebar'
  | 'app-icon'
  | 'anatomy'
  | 'clear-space'
  | 'minimum-size'
  | 'colour-variants'
  | 'misuse'
  | 'motion'
  | 'winter'
  | 'winter-busy'
  | 'winter-busy-cycle';

export const studioMark = (size: number) => svgAsset(mark, { size });

/** The mark as a single line in `currentColor`, without the tile, for the app rail. */
export const studioMarkLine = (size: number) => svgAsset(markLine, { size });

const sizes = logoSheet({
  marks: [
    { title: 'Mark at app-icon sizes', svg: mark, sizes: [16, 32, 512], onLight: [16, 32] },
    { title: 'Line mark in the rail', svg: markLine, sizes: [16, 24, 32] },
  ],
});

const appIconSheet = logoSheet({
  marks: [{ title: 'App icon', svg: appIcon, sizes: [16, 32, 64, 128, 256], onLight: [32, 64] }],
});

const sidebar = html`<div
  class="flex flex-col gap-space-4 p-space-6 bg-et-surface-background text-text font-ui text-ui-md"
>
  <aside class="flex flex-col w-60 h-80 border border-et-surface-border rounded-control-lg overflow-hidden">
    <header class="flex items-center gap-space-2 h-11 px-space-3 border-b border-et-surface-border">
      ${studioMark(20)}<span class="text-ui-lg font-ui-strong">Studio</span>
    </header>
    <nav class="flex flex-col gap-space-1 p-space-2">
      <span class="flex items-center h-row px-space-2 rounded-control-sm bg-et-tone-fill/20 text-text"
        >Foundations</span
      >
      <span class="flex items-center h-row px-space-2 rounded-control-sm text-text-muted">Components</span>
      <span class="flex items-center h-row px-space-2 rounded-control-sm text-text-muted">Sketches</span>
    </nav>
  </aside>
</div>`;

const tileVars =
  'style="--st-tile: var(--accent, var(--et-tone-fill)); --st-on-tile: var(--on-accent, var(--surface-bg))"';

const legend = (rows: [string, string][]) =>
  html`<div class="lg-legend">
    ${rows
      .map(
        ([name, text]) =>
          html`<div class="lg-legend-row">
            <span class="lg-legend-name">${name}</span><span class="lg-caption">${text}</span>
          </div>`,
      )
      .join('')}
  </div>`;

const anatomy = html`<div class="lg-section">
  <div class="lg-row">
    ${studioMark(192)}
    ${legend([
      ['Tile', 'Rounded square, corner radius one quarter of the width, in the accent colour.'],
      ['Silhouette', 'A slanted quill and cursor in one shape, cut from the tile colour in the on-accent colour.'],
      ['Eyes', 'Two slanted cut-outs that give the tool its character; they stay open at every size.'],
    ])}
  </div>
</div>`;

const clearSpace = html`<div class="lg-section">
  <div class="lg-row">
    <div class="lg-clear"><span class="lg-clear-label">x</span>${studioMark(96)}</div>
    <span class="lg-caption"
      >x is one quarter of the tile width. Keep that space free of text, edges and other marks on every side.</span
    >
  </div>
</div>`;

const minimumSize = html`<div class="lg-section">
  <div class="lg-row">
    ${[12, 16, 20, 24, 32]
      .map((size) => html`<div class="lg-cell">${studioMark(size)}<span class="lg-caption">${size} px</span></div>`)
      .join('')}
  </div>
  <span class="lg-caption"
    >The tiled mark is never smaller than 16 px; below that the eyes close up. At 12 px it is shown only to mark the
    limit.</span
  >
</div>`;

const colourVariants = html`<div class="lg-section">
  <div class="lg-row">
    <div class="lg-cell">
      <div class="lg-plate">${studioMark(64)}</div>
      <span class="lg-caption">Tile on dark</span>
    </div>
    <div class="lg-cell">
      <div class="lg-plate lg-plate--light">${studioMark(64)}</div>
      <span class="lg-caption">Tile on light</span>
    </div>
    <div class="lg-cell">
      <div class="lg-plate">${studioMarkLine(64)}</div>
      <span class="lg-caption">Line on dark</span>
    </div>
    <div class="lg-cell">
      <div class="lg-plate lg-plate--light">${studioMarkLine(64)}</div>
      <span class="lg-caption">Line on light</span>
    </div>
  </div>
  <span class="lg-caption"
    >The tile keeps the accent colour on both surfaces. The line mark takes the text colour and has no tile.</span
  >
</div>`;

const misuse = html`<div class="lg-section">
  <div class="lg-row">
    <div class="lg-cell">
      <span class="lg-misuse" style="transform: rotate(15deg)">${studioMark(64)}</span
      ><span class="lg-caption">Do not rotate</span>
    </div>
    <div class="lg-cell">
      <span class="lg-misuse" style="transform: scaleX(1.5)">${studioMark(64)}</span
      ><span class="lg-caption">Do not stretch</span>
    </div>
    <div class="lg-cell">
      <span class="lg-misuse" style="filter: hue-rotate(120deg)">${studioMark(64)}</span
      ><span class="lg-caption">Do not recolour</span>
    </div>
    <div class="lg-cell">
      <span class="lg-misuse" style="opacity: 0.35">${studioMark(64)}</span><span class="lg-caption">Do not fade</span>
    </div>
  </div>
</div>`;

const stripOf = (frames: number[]) =>
  `<div class="lg-plate lg-busy-strip" ${tileVars}>${frames.map((at) => studioBusyMark(88, at)).join('')}</div>`;

const motion = html`<div class="lg-section">
  <div class="lg-row">
    <div class="lg-cell">
      <div class="lg-plate" ${tileVars}>${studioBusyMark(160)}</div>
      <span class="lg-caption">Busy</span>
    </div>
    <div class="lg-strips">
      <div class="lg-strip-row">
        <span class="lg-caption lg-strip-label">Start</span>${stripOf([0, 0.09, 0.12, 0.2, 0.24])}
      </div>
      <div class="lg-strip-row">
        <span class="lg-caption lg-strip-label">Schleife</span>${stripOf([0.3, 0.4, 0.5, 0.6, 0.7])}
      </div>
      <div class="lg-strip-row">
        <span class="lg-caption lg-strip-label">Ende</span>${stripOf([0.76, 0.8, 0.84, 0.92, 1])}
      </div>
    </div>
  </div>
</div>`;

const winter = html`<div class="lg-section">
  <div class="lg-row">
    <div class="lg-cell">
      <div class="lg-plate lg-snow-live" ${tileVars} data-et-frozen-at style="--lg-snow-live-frozen-at: 0.3">
        ${studioSnowMark(160)}
      </div>
      <span class="lg-caption">Winter</span>
    </div>
    <div class="lg-cell">
      <div class="lg-plate" ${tileVars}>${studioSnowMark(40, 0.3)}</div>
      <span class="lg-caption">40 px</span>
    </div>
    <div class="lg-cell">
      <div class="lg-plate lg-plate--light" ${tileVars}>${studioSnowMark(64, 0.3)}</div>
      <span class="lg-caption">Hell</span>
    </div>
    <div class="lg-cell">
      <div class="lg-plate" ${tileVars}>${studioSnowMark(64, 0.5)}</div>
      <span class="lg-caption">Reduzierte Bewegung</span>
    </div>
  </div>
  <div class="lg-strip-row">
    <span class="lg-caption lg-strip-label">Fall</span>
    <div class="lg-plate lg-busy-strip" ${tileVars}>
      ${[0, 0.2, 0.4, 0.6, 0.8].map((at) => studioSnowMark(88, at)).join('')}
    </div>
  </div>
</div>`;

const winterBusy = html`<div class="lg-section">
  <div class="lg-row">
    <div class="lg-cell">
      <div class="lg-plate" ${tileVars}>${studioSnowBusyMark(160)}</div>
      <span class="lg-caption">Winter, busy</span>
    </div>
    <div class="lg-cell">
      <div class="lg-plate" ${tileVars}>${studioSnowBusyMark(40, 0.5)}</div>
      <span class="lg-caption">40 px</span>
    </div>
    <div class="lg-cell">
      <div class="lg-plate lg-plate--light" ${tileVars}>${studioSnowBusyMark(64, 0.5)}</div>
      <span class="lg-caption">Hell</span>
    </div>
  </div>
  <div class="lg-strip-row">
    <span class="lg-caption lg-strip-label">Start</span>
    <div class="lg-plate lg-busy-strip" ${tileVars}>
      ${[0, 0.06, 0.12, 0.18, 0.24].map((at) => studioSnowBusyMark(88, at)).join('')}
    </div>
  </div>
  <div class="lg-strip-row">
    <span class="lg-caption lg-strip-label">Schleife</span>
    <div class="lg-plate lg-busy-strip" ${tileVars}>
      ${[0.3, 0.4, 0.5, 0.6, 0.7].map((at) => studioSnowBusyMark(88, at)).join('')}
    </div>
  </div>
  <div class="lg-strip-row">
    <span class="lg-caption lg-strip-label">Ende</span>
    <div class="lg-plate lg-busy-strip" ${tileVars}>
      ${[0.78, 0.84, 0.9, 0.95, 1].map((at) => studioSnowBusyMark(88, at)).join('')}
    </div>
  </div>
</div>`;

const winterBusyCycle = html`<div class="lg-section">
  <div class="lg-row">
    <div class="lg-cell">
      <div class="lg-plate" ${tileVars}>${studioSnowBusyMark(160, undefined, true)}</div>
      <span class="lg-caption">Winter, ganzer Ablauf</span>
    </div>
    <div class="lg-cell">
      <div class="lg-plate" ${tileVars}>${studioSnowBusyMark(40, 0.5)}</div>
      <span class="lg-caption">40 px</span>
    </div>
    <div class="lg-cell">
      <div class="lg-plate lg-plate--light" ${tileVars}>${studioSnowBusyMark(64, 0.5)}</div>
      <span class="lg-caption">Hell</span>
    </div>
  </div>
  <div class="lg-strip-row">
    <span class="lg-caption lg-strip-label">Start</span>
    <div class="lg-plate lg-busy-strip" ${tileVars}>
      ${[0, 0.06, 0.12, 0.18, 0.24].map((at) => studioSnowBusyMark(88, at)).join('')}
    </div>
  </div>
  <div class="lg-strip-row">
    <span class="lg-caption lg-strip-label">Schleife</span>
    <div class="lg-plate lg-busy-strip" ${tileVars}>
      ${[0.3, 0.4, 0.5, 0.6, 0.7].map((at) => studioSnowBusyMark(88, at)).join('')}
    </div>
  </div>
  <div class="lg-strip-row">
    <span class="lg-caption lg-strip-label">Ende</span>
    <div class="lg-plate lg-busy-strip" ${tileVars}>
      ${[0.78, 0.84, 0.9, 0.95, 1].map((at) => studioSnowBusyMark(88, at)).join('')}
    </div>
  </div>
</div>`;

const sections = {
  anatomy,
  'clear-space': clearSpace,
  'minimum-size': minimumSize,
  'colour-variants': colourVariants,
  misuse,
  motion,
  winter,
  'winter-busy': winterBusy,
  'winter-busy-cycle': winterBusyCycle,
};

export default definePart<{ view: View }>({
  note: 'Pilot — ein eigenständiger Agentencharakter aus einer schrägen Feder- und Cursor-Silhouette. Zwei ausgesparte Augen geben dem Gestaltungswerkzeug Persönlichkeit; bewusst spielerischer.',
  madeBy: ['claude-opus-5-5', 'claude-sonnet-5-5', 'gpt-6'],
  styles,
  states: {
    sizes: { view: 'sizes' },
    sidebar: { view: 'sidebar' },
    'app-icon': { view: 'app-icon' },
    anatomy: { view: 'anatomy' },
    'clear-space': { view: 'clear-space' },
    'minimum-size': { view: 'minimum-size' },
    'colour-variants': { view: 'colour-variants' },
    misuse: { view: 'misuse' },
    motion: { view: 'motion' },
    winter: { view: 'winter' },
    'winter-busy': { view: 'winter-busy' },
    'winter-busy-cycle': { view: 'winter-busy-cycle' },
  },
  describe: {
    sizes:
      'The tiled mark at 16, 32 and 512 px and the line mark at 16 to 32 px; check that the eyes stay open at 16 px on dark and light.',
    sidebar:
      'The mark at 20 px beside Studio in a sidebar header; check that it sits level with the word and the header keeps its height.',
    'app-icon':
      'The app icon from 16 to 256 px on dark and light; check that the silhouette stays readable at 16 px and the tile corners stay even.',
    anatomy: 'The mark at 192 px with its three parts named; check that tile, silhouette and eyes each have one line.',
    'clear-space':
      'The mark inside a dashed clear-space box of one quarter of its width; check the box sits evenly on all four sides.',
    'minimum-size': 'The tiled mark from 12 to 32 px; check that 16 px is the smallest size the text calls readable.',
    'colour-variants':
      'The tile and the line mark on dark and light; check that the tile keeps its accent and the line follows the text colour.',
    misuse:
      'Four wrong uses of the mark (rotated, stretched, recoloured, faded), each outlined; check the outline reads as a warning.',
    motion:
      'Der Spinner-Morph der Marke: die Marke wird zum Spinner, dreht und wird wieder zur Marke; jeder Übergang schwingt über und federt zurück; mitten in der Schleife blinzeln die Augen einmal',
    'winter-busy':
      'Die Wintermarke im Busy-Zustand: die Marke dreht zum Spinner, die Flocken fallen weiter, jede in eigenem Tempo; die Schneehaube wird weggeschüttelt und baut sich am Ende aus fallendem Schnee Schicht für Schicht neu auf; prüfe, dass nichts springt.',
    'winter-busy-cycle':
      'Der ganze Ablauf der Wintermarke in einer Endlosschleife: 1,5 s Ruhe, Busy-Morph, zwei Drehungen, zurück zur Marke, dann fällt Schnee auf den Kopf und baut Schicht für Schicht die Haube neu auf; prüfe, dass die Haube wächst statt rückwärts zu laufen und der Neustart nicht springt.',
    winter:
      'Die Wintermarke von Dezember bis Februar: eine Schneehaube auf der Feder, durch eine Fuge in der Kachelfarbe abgesetzt, und fünf Flocken, die über die Kachel treiben; prüfe, dass die Augen frei bleiben und die Haube auch bei 40 px als Schnee lesbar ist.',
  },
  render: ({ view }) =>
    view === 'sizes'
      ? sizes
      : view === 'app-icon'
        ? appIconSheet
        : view === 'sidebar'
          ? drawing({ body: sidebar })
          : drawing({ body: sections[view] }),
});
