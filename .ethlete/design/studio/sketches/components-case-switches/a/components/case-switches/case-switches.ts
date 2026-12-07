import { definePart, drawing, html } from '@design-system';
import { caseRender, type CaseSwitches, FLAGS, LABELS, STATES, SWITCHES } from '@shared/button-switches';
import { controlStyles, flagField, rule, selectField } from '@shared/case-controls';
import styles from './case-switches.css?inline';

const bar = (props: CaseSwitches) =>
  html`<div class="flex items-end gap-space-4 px-space-3 py-space-2">
    <div class="w-44 shrink-0">${selectField('case-variant', LABELS.shape, SWITCHES.shape.variant, props.variant)}</div>
    ${rule('vertical')}
    ${flagField('case-every', LABELS.every, FLAGS, (flag) => props[flag as (typeof FLAGS)[number]], {
      orientation: 'horizontal',
      size: 'sm',
    })}
    <div class="w-28 shrink-0">${selectField('case-size', LABELS.size, SWITCHES.every.size, props.size)}</div>
    ${rule('vertical')}
    <div class="w-48 shrink-0">${selectField('case-color', LABELS.theme, SWITCHES.theme.color, props.color)}</div>
  </div>`;

export default definePart({
  note: 'Eine Leiste über dem Render: je Gruppe ein beschriftetes Feld, An/Aus als Checkboxen.',
  states: STATES,
  describe: {
    default: 'filled, md, kein Schalter an, Theme default; prüfe die drei Gruppen in einer Zeile über dem Render.',
    'outline-pressed': 'outline, lg, pressed; prüfe die Werte in den Feldern und die Checkbox pressed.',
    loading: 'tonal und loading; prüfe den Spinner im Render.',
    'theme-surface': 'transparent im Theme surface; prüfe den Wert im Theme-Feld.',
    impossible: 'disabled und loading zugleich; prüfe, dass statt des Buttons „Kommt nicht vor“ steht.',
  },
  controls: {
    select: { kind: 'field', part: 'components/select' },
    checkbox: { kind: 'button', part: 'components/checkbox' },
  },
  render: async (props: CaseSwitches) => {
    const rendered = await caseRender(props);

    return drawing({
      body: html`<div class="flex w-260 flex-col">
        ${bar(props)} ${rule('horizontal')}
        <div class="flex min-h-40 items-center justify-center p-space-6">${rendered.body}</div>
      </div>`,
      styles: [styles, controlStyles, rendered.styles].join('\n'),
    });
  },
});
