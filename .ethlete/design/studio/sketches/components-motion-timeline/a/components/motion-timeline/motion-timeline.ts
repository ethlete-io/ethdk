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

const header = () =>
  html`<header class="flex flex-wrap items-center gap-space-2">
    <span class="font-ui text-(length:--text-sm) font-semibold text-et-surface-text">${MOTION_LABELS.title}</span>
    <span class="flex-1"></span>
    ${PRESETS.map((name, index) =>
      button({ label: name, variant: 'outline', color: 'surface', size: 'sm', pressed: index === 1 }),
    ).join('')}
    ${button({ label: MOTION_LABELS.reduced, variant: 'outline', color: 'surface', size: 'sm', pressed: false })}
  </header>`;

const keyframeTile = (motion: Motion, index: number, selected: number | undefined) =>
  motion.keyframes
    .map((keyframe) =>
      button({
        label: html`<span class="flex flex-col items-center gap-space-1"
          ><span class="st-mt-thumb block overflow-hidden rounded-control-sm"
            >${keyframePicture(motion, keyframe, `a${index}`)}</span
          ><span class="font-code text-(length:--text-xs)">${MOTION_LABELS.ms(keyframe.ms)}</span></span
        >`,
        variant: 'transparent',
        color: 'surface',
        size: 'sm',
        pressed: index === 0 && selected === keyframe.ms,
        class: 'h-auto py-space-1',
      }),
    )
    .join('');

const row = (motion: Motion, index: number, shape: RowShape, selected: number | undefined) => {
  const body =
    shape === 'keyframes'
      ? html`<div class="flex min-w-0 gap-space-1 overflow-x-auto">${keyframeTile(motion, index, selected)}</div>`
      : shape === 'loading'
        ? html`<span class="text-(length:--text-sm) text-et-surface-text-muted">${MOTION_LABELS.drawing}</span>`
        : html`<p class="m-0 flex items-center gap-space-2 text-(length:--text-sm) text-et-surface-text">
            ${icon('error', { size: 14, cls: 'flex-none text-et-tone-fill' })}${ERROR_TEXT}
          </p>`;

  return html`<div class="flex items-start gap-space-3" data-motion="${motion.name}">
    <span class="flex w-35 shrink-0 flex-col py-space-1 text-(length:--text-sm)">
      <span class="truncate font-code text-et-surface-text">${motion.name}</span>
      <span class="truncate text-et-surface-text-muted">${motion.from} → ${motion.to}</span>
    </span>
    ${body}
  </div>`;
};

const tracks = (motion: Motion, at: number) =>
  html`<ul class="m-0 flex list-none flex-col gap-space-2 p-0">
    ${motion.tracks
      .map(
        (track) =>
          html`<li
            class="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] items-center gap-space-3 text-(length:--text-sm)"
          >
            <span class="flex min-w-0 flex-col">
              <span class="truncate font-code text-et-surface-text">${track.element}</span>
              <span class="truncate text-et-surface-text-muted"
                >${track.label}, <span class="font-code">${track.duration}</span>, ${track.easing}</span
              >
            </span>
            <span class="relative h-space-3 rounded-control-sm bg-et-surface-tint">
              <span
                class="absolute inset-y-0 rounded-control-sm bg-et-tone-fill"
                style="left: ${share(track.start, motion.end)}%; width: ${share(track.end - track.start, motion.end)}%"
              ></span>
              <span
                class="absolute -inset-y-space-1 w-px bg-et-surface-text"
                style="left: ${share(at, motion.end)}%"
              ></span>
            </span>
          </li>`,
      )
      .join('')}
  </ul>`;

const timeline = (motion: Motion, { at, driven, playing }: Timeline) => {
  const keyframe = motion.keyframes.find((frame) => frame.ms === at) ?? { ms: at, progress: 0 };

  return html`<section
    class="flex flex-col gap-space-3 rounded-control-md border border-et-surface-border bg-et-surface-background p-space-3"
    data-motion-timeline
  >
    <header class="flex flex-wrap items-center gap-space-2">
      <span class="font-code text-(length:--text-sm) text-et-surface-text">${motion.name}</span>
      <span class="text-(length:--text-sm) text-et-surface-text-muted"
        >${motion.from} → ${motion.to}, ${MOTION_LABELS.modes.full}</span
      >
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
    </header>
    ${
      driven
        ? ''
        : html`<span class="st-mt-picture self-start rounded-control-sm border border-et-surface-border"
            >${keyframePicture(motion, keyframe, 'a-picture')}</span
          >`
    }
    <div class="flex items-center gap-space-3">
      ${button({ label: playing ? MOTION_LABELS.pause : MOTION_LABELS.play, variant: 'filled', size: 'sm' }).replace(/^<button /, '<button data-et-control="play" ')}
      <span class="min-w-0 flex-1">${slider({ value: at, min: 0, max: motion.end, step: 1, id: 'a-time' })}</span>
      <span class="w-24 text-right font-code text-(length:--text-sm) text-et-surface-text-muted"
        >${MOTION_LABELS.timeOf(at, motion.end)}</span
      >
    </div>
    ${tracks(motion, at)}
  </section>`;
};

const strip = ({ rows, selected, timeline: open }: Props) =>
  html`<section
    class="flex flex-col gap-space-3 border-t border-et-surface-border bg-et-surface-background p-space-3"
    data-motions
  >
    ${header()} ${MOTIONS.map((motion, index) => row(motion, index, rows[index] ?? 'keyframes', selected)).join('')}
    ${open && MOTIONS[0] ? timeline(MOTIONS[0], open) : ''}
  </section>`;

const BUTTON = { kind: 'button' as const, input: ['pointer' as const, 'keyboard' as const] };

const ALL: RowShape[] = ['keyframes', 'keyframes', 'keyframes'];

export default definePart({
  implements: 'apps/ethlete-studio/src/app/system-view/motion-timeline.component.ts',
  note: 'Gestapelt: jede Bewegung eine Zeile mit ihren Keyframes, die Zeitleiste öffnet als Karte darunter. Kosten: gering, das Layout von motion-strip und motion-timeline bleibt, nur Look und Tokens wechseln.',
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
    rows: 'Drei Bewegungen der SDK-Textarea mit je fünf Keyframes; prüfe, dass die Bilder einer Zeile gleich groß sind und die ms-Zeilen bündig stehen.',
    loading: 'hover-out und disable zeichnen noch; prüfe, dass der Text dort steht, wo sonst die Keyframes beginnen.',
    error: 'disable antwortet mit einem Fehler; prüfe Symbol und Text in der Höhe der Namensspalte.',
    selected:
      'Der Keyframe 75 ms von hover-in ist gewählt; prüfe die gedrückte Fläche am Keyframe und das große Bild in der Zeitleiste.',
    'timeline-start':
      'Die Zeitleiste treibt den Live-Frame bei 0 ms; prüfe Regler und Abspielkopf ganz links und den Hinweis im Live-Frame.',
    'timeline-mid':
      'Die Zeitleiste spielt bei 75 ms; prüfe Regler und Abspielkopf in der Mitte jeder Spur und den Pause-Knopf.',
  },
  render: (props: Props) =>
    drawing({
      body: strip(props),
      styles: [buttonStyles, iconButtonStyles, sliderStyles, textareaFieldStyles, styles].join('\n'),
    }),
});
