import { definePart, drawing, html } from '@design-system';
import { caseRender, type CaseSwitches, FLAGS, LABELS, STATES, SWITCHES } from '@shared/button-switches';
import { controlStyles, flagField, radioField, rule } from '@shared/case-controls';
import styles from './case-switches.css?inline';

const CARDS = { orientation: 'horizontal', size: 'sm', variant: 'card' } as const;

const tray = (props: CaseSwitches) =>
  html`<div class="flex flex-wrap items-end gap-x-space-5 gap-y-space-3 px-space-3 py-space-3">
    ${flagField('case-every', LABELS.every, FLAGS, (flag) => props[flag as (typeof FLAGS)[number]], {
      orientation: 'horizontal',
      size: 'sm',
    })}
    ${radioField('case-size', LABELS.size, SWITCHES.every.size, props.size, CARDS)}
    ${radioField('case-color', LABELS.theme, SWITCHES.theme.color, props.color, CARDS)}
  </div>`;

export default definePart({
  note: 'Jede Auswahl als Karten: die Grundform über dem Render, Größe und Theme darunter; An/Aus als Checkboxen.',
  states: STATES,
  describe: {
    default: 'filled, md, kein Schalter an, Theme default; prüfe die Grundform oben und die Karten unten.',
    'outline-pressed': 'outline, lg, pressed; prüfe die Karten outline und lg und die Checkbox pressed.',
    loading: 'tonal und loading; prüfe den Spinner im Render.',
    'theme-surface': 'transparent im Theme surface; prüfe die gewählte Karte surface.',
    impossible: 'disabled und loading zugleich; prüfe, dass statt des Buttons „Kommt nicht vor“ steht.',
  },
  controls: {
    radio: { kind: 'button', part: 'components/radio-group' },
    checkbox: { kind: 'button', part: 'components/checkbox' },
  },
  render: async (props: CaseSwitches) => {
    const rendered = await caseRender(props);

    return drawing({
      body: html`<div class="flex w-260 flex-col">
        <div class="flex justify-center px-space-3 pt-space-3">
          ${radioField('case-variant', LABELS.shape, SWITCHES.shape.variant, props.variant, CARDS)}
        </div>
        <div class="flex min-h-40 items-center justify-center p-space-6">${rendered.body}</div>
        ${rule('horizontal')} ${tray(props)}
      </div>`,
      styles: [styles, controlStyles, rendered.styles].join('\n'),
    });
  },
});
