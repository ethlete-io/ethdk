import { definePart, drawing, html } from '@design-system';
import { button, buttonStyles, iconButton, iconButtonStyles } from '@ethlete/components/design/button';
import { slider, sliderStyles } from '@ethlete/components/design/slider';
import { textareaFieldStyles } from '@ethlete/components/design/textarea';
import { icon } from '@system/foundations/icons';
import {
  ERROR_TEXT,
  type Motion,
  MOTIONS,
  PRESETS,
  type RowShape,
  SPEEDS,
  keyframePicture,
  share,
} from '@shared/motion-data';
import { MOTION_LABELS } from '../../../../../../../../apps/ethlete-studio/src/app/i18n/motion-labels';
import styles from './motion-timeline.css?inline';

type Timeline = { at: number; driven: boolean; playing?: boolean };

type Props = { rows: RowShape[]; selected?: number; timeline?: Timeline };

const END = 150;

const TICKS = [0, 38, 75, 113, 150];

const header = () =>
  html`<header class="flex flex-wrap items-center gap-space-2">
    <span class="font-ui text-(length:--text-sm) font-semibold text-et-surface-text">${MOTION_LABELS.title}</span>
    <span class="flex-1"></span>
    ${PRESETS.map((name, index) =>
      button({ label: name, variant: 'outline', color: 'surface', size: 'sm', pressed: index === 1 }),
    ).join('')}
    ${button({ label: MOTION_LABELS.reduced, variant: 'outline', color: 'surface', size: 'sm', pressed: false })}
  </header>`;

const ruler = () =>
  html`<span></span>
    <span class="relative grid grid-cols-5 border-b border-et-surface-border pb-space-1">
      ${TICKS.map(
        (ms) =>
          html`<span class="text-center font-code text-(length:--text-xs) text-et-surface-text-muted"
            >${MOTION_LABELS.ms(ms)}</span
          >`,
      ).join('')}
    </span>`;

const name = (motion: Motion) =>
  html`<span class="flex min-w-0 flex-col py-space-1 text-(length:--text-sm)">
    <span class="truncate font-code text-et-surface-text">${motion.name}</span>
    <span class="truncate text-et-surface-text-muted">${motion.from} → ${motion.to}</span>
  </span>`;

const keyframes = (motion: Motion, index: number, selected: number | undefined) =>
  html`<span class="grid grid-cols-5">
    ${motion.keyframes
      .map(
        (keyframe) =>
          html`<span class="flex justify-center"
            >${button({
              label: html`<span class="st-mt-thumb block overflow-hidden rounded-control-sm"
                >${keyframePicture(motion, keyframe, `b${index}`)}</span
              >`,
              variant: 'transparent',
              color: 'surface',
              size: 'sm',
              pressed: index === 0 && selected === keyframe.ms,
              class: 'h-auto py-space-1',
            }).replace(
              /^<button /,
              `<button aria-label="${MOTION_LABELS.keyframeAlt(motion.name, keyframe.ms)}" `,
            )}</span
          >`,
      )
      .join('')}
  </span>`;

const rowBody = (motion: Motion, index: number, shape: RowShape, selected: number | undefined) =>
  shape === 'keyframes'
    ? keyframes(motion, index, selected)
    : shape === 'loading'
      ? html`<span class="self-center text-(length:--text-sm) text-et-surface-text-muted"
          >${MOTION_LABELS.drawing}</span
        >`
      : html`<p class="m-0 flex items-center gap-space-2 self-center text-(length:--text-sm) text-et-surface-text">
          ${icon('error', { size: 14, cls: 'flex-none text-et-tone-fill' })}${ERROR_TEXT}
        </p>`;

const playhead = (at: number) =>
  html`<span class="absolute -inset-y-space-1 w-px bg-et-surface-text" style="left: ${share(at, END)}%"></span>`;

const panel = (motion: Motion, { at, driven, playing }: Timeline) =>
  html`<div
    class="col-span-2 grid grid-cols-subgrid gap-y-space-2 rounded-control-md border border-et-surface-border py-space-2"
    data-motion-timeline
  >
    <div class="col-span-2 flex flex-wrap items-center gap-space-2 px-space-2">
      ${button({ label: playing ? MOTION_LABELS.pause : MOTION_LABELS.play, variant: 'filled', size: 'sm' }).replace(/^<button /, '<button data-et-control="play" ')}
      <span class="font-code text-(length:--text-sm) text-et-surface-text"
        >${MOTION_LABELS.timeOf(at, motion.end)}</span
      >
      <span class="text-(length:--text-sm) text-et-surface-text-muted">${MOTION_LABELS.modes.full}</span>
      ${driven ? html`<span class="text-(length:--text-sm) text-et-tone-text">${MOTION_LABELS.driven}</span>` : ''}
      <span class="flex-1"></span>
      ${SPEEDS.map((speed) =>
        button({ label: `${speed}×`, variant: 'outline', color: 'surface', size: 'sm', pressed: speed === 1 }),
      ).join('')}
      ${iconButton({
        icon: icon('close', { cls: 'et-icon' }),
        ariaLabel: MOTION_LABELS.close,
        variant: 'transparent',
        color: 'surface',
        size: 'sm',
      }).replace(/^<button /, '<button data-et-control="close" ')}
    </div>
    <span class="ps-space-2 self-center text-(length:--text-sm) text-et-surface-text-muted">${MOTION_LABELS.time}</span>
    <span class="st-mt-span">${slider({ value: at, min: 0, max: motion.end, step: 1, id: 'b-time' })}</span>
    ${motion.tracks
      .map(
        (track) =>
          html`<span class="flex min-w-0 flex-col ps-space-2 text-(length:--text-sm)">
              <span class="truncate font-code text-et-surface-text">${track.element}</span>
              <span class="truncate text-et-surface-text-muted"
                >${track.label}, <span class="font-code">${track.duration}</span>, ${track.easing}</span
              >
            </span>
            <span class="st-mt-span flex items-center">
              <span class="relative h-space-3 w-full rounded-control-sm bg-et-surface-border">
                <span
                  class="absolute inset-y-0 rounded-control-sm bg-et-tone-fill"
                  style="left: ${share(track.start, motion.end)}%; width: ${share(track.end - track.start, motion.end)}%"
                ></span>
                ${playhead(at)}
              </span>
            </span>`,
      )
      .join('')}
  </div>`;

const strip = ({ rows, selected, timeline }: Props) =>
  html`<section
    class="flex flex-col gap-space-3 border-t border-et-surface-border bg-et-surface-background p-space-3"
    data-motions
  >
    ${header()}
    <div class="grid grid-cols-[22rem_minmax(0,1fr)] items-start gap-x-space-3 gap-y-space-2">
      ${ruler()}
      ${MOTIONS.map((motion, index) => {
        const line = name(motion) + rowBody(motion, index, rows[index] ?? 'keyframes', selected);
        return index === 0 && timeline ? line + panel(motion, timeline) : line;
      }).join('')}
    </div>
  </section>`;

const BUTTON = { kind: 'button' as const, input: ['pointer' as const, 'keyboard' as const] };

const ALL: RowShape[] = ['keyframes', 'keyframes', 'keyframes'];

export default definePart({
  implements: 'apps/ethlete-studio/src/app/system-view/motion-timeline.component.ts',
  note: 'Eine Zeitachse: alle Keyframes stehen auf einer gemeinsamen ms-Skala, die Zeitleiste öffnet direkt unter ihrer Bewegung, Regler und Spuren auf derselben Achse. Kein großes Bild, der gewählte Keyframe ist das Bild. Kosten: mittel, motion-strip und motion-timeline werden ein Raster mit gemeinsamer Achse; Bewegungen mit verschiedener Länge brauchen eine Achse je Zeile.',
  widths: [960],
  controls: { play: BUTTON, close: BUTTON },
  motions: {
    loading: { from: 'loading', to: 'loading' },
    'rows-loading': { from: 'rows', to: 'loading' },
    'rows-selected': { from: 'rows', to: 'selected' },
    'loading-rows': { from: 'loading', to: 'rows' },
    'loading-selected': { from: 'loading', to: 'selected' },
    'selected-rows': { from: 'selected', to: 'rows' },
    'selected-loading': { from: 'selected', to: 'loading' },
  },
  states: {
    rows: { rows: ALL },
    loading: { rows: ['keyframes', 'loading', 'loading'] },
    error: { rows: ['keyframes', 'keyframes', 'error'] },
    selected: { rows: ALL, selected: 75, timeline: { at: 75, driven: false } },
    'timeline-start': { rows: ALL, selected: 0, timeline: { at: 0, driven: true } },
    'timeline-mid': { rows: ALL, selected: 75, timeline: { at: 75, driven: true, playing: true } },
  },
  describe: {
    rows: 'Drei Bewegungen der SDK-Textarea auf einer ms-Skala; prüfe, dass jedes Keyframe-Bild mittig unter seiner ms-Marke steht.',
    loading: 'hover-out und disable zeichnen noch; prüfe, dass der Text links in der Achse steht.',
    error: 'disable antwortet mit einem Fehler; prüfe Symbol und Text in der Achse neben dem Namen.',
    selected:
      'Der Keyframe 75 ms von hover-in ist gewählt; prüfe die gedrückte Fläche und dass der Regler unter der 75-ms-Marke steht.',
    'timeline-start':
      'Die Zeitleiste treibt den Live-Frame bei 0 ms; prüfe Regler und Abspielköpfe unter der 0-ms-Marke.',
    'timeline-mid':
      'Die Zeitleiste spielt bei 75 ms; prüfe, dass Regler, Abspielköpfe und der 75-ms-Keyframe auf einer Linie stehen.',
  },
  render: (props: Props) =>
    drawing({
      body: strip(props),
      styles: [buttonStyles, iconButtonStyles, sliderStyles, textareaFieldStyles, styles].join('\n'),
    }),
});
