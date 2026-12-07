import { definePart, drawing, html } from '@design-system';
import { caseRender, type CaseSwitches, FLAGS, LABELS, STATES, SWITCHES } from '@shared/button-switches';
import { controlStyles, flagField, radioField, rule } from '@shared/case-controls';
import styles from './case-switches.css?inline';

const panel = (props: CaseSwitches) =>
  html`<div class="flex shrink-0 gap-space-4 p-space-3">
    <div class="flex w-44 flex-col gap-space-4">
      ${radioField('case-variant', LABELS.shape, SWITCHES.shape.variant, props.variant, { orientation: 'vertical', size: 'md' })}
      ${rule('horizontal')}
      ${radioField('case-color', LABELS.theme, SWITCHES.theme.color, props.color, { orientation: 'vertical', size: 'md' })}
    </div>
    <div class="flex w-44 flex-col gap-space-4">
      ${flagField('case-every', LABELS.every, FLAGS, (flag) => props[flag as (typeof FLAGS)[number]], { orientation: 'vertical', size: 'md' })}
      ${radioField('case-size', LABELS.size, SWITCHES.every.size, props.size, { orientation: 'vertical', size: 'md' })}
    </div>
  </div>`;

export default definePart({
  note: 'Ein Feld rechts neben dem Render: jeder Wert sichtbar als Radio oder Checkbox.',
  states: STATES,
  describe: {
    default: 'filled, md, kein Schalter an, Theme default; prüfe die drei Gruppen rechts und den Render links.',
    'outline-pressed': 'outline, lg, pressed; prüfe die gewählten Radios und die Checkbox pressed.',
    loading: 'tonal und loading; prüfe den Spinner im Render.',
    'theme-surface': 'transparent im Theme surface; prüfe das gewählte Radio surface.',
    impossible: 'disabled und loading zugleich; prüfe, dass statt des Buttons „Kommt nicht vor“ steht.',
  },
  controls: {
    radio: { kind: 'button', part: 'components/radio-group' },
    checkbox: { kind: 'button', part: 'components/checkbox' },
  },
  render: async (props: CaseSwitches) => {
    const rendered = await caseRender(props);

    return drawing({
      body: html`<div class="flex w-260">
        <div class="flex flex-1 items-center justify-center p-space-6">${rendered.body}</div>
        ${rule('vertical')} ${panel(props)}
      </div>`,
      styles: [styles, controlStyles, rendered.styles].join('\n'),
    });
  },
});
