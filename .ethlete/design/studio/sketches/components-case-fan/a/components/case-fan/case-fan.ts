import { definePart, drawing, html } from '@design-system';
import { type Axis, type CaseFan, DESCRIBE, FLAGS, fanRender, LABELS, STATES, SWITCHES } from '@shared/button-switches';
import { controlStyles, fanButton, flagCheck, groupField, rule, selectField, withTip } from '@shared/case-controls';
import styles from './case-fan.css?inline';

const pair = async (props: CaseFan, axis: Axis) => {
  const rows = props.rows === axis;
  const columns = props.columns === axis;
  const rowsFan = await fanButton('rows', rows ? LABELS.fold : LABELS.rows, rows);
  const tipped = props.pick && axis === 'variant';

  return html`<div class="flex items-center">
    ${tipped ? withTip(rowsFan, LABELS.rows) : rowsFan}
    ${await fanButton('columns', columns ? LABELS.fold : LABELS.columns, columns)}
  </div>`;
};

const field = async (props: CaseFan, axis: 'variant' | 'size' | 'color', label: string, width: string) =>
  html`<div class="flex items-end gap-space-1">
    <div class="${width} shrink-0">${selectField(`case-${axis}`, label, SWITCHES[axis], props[axis])}</div>
    ${await pair(props, axis)}
  </div>`;

const bar = async (props: CaseFan) => {
  const flags = await Promise.all(
    FLAGS.map(
      async (flag) =>
        html`<div class="flex items-center">
          ${flagCheck(`case-${flag}`, flag, props[flag])} ${await pair(props, flag)}
        </div>`,
    ),
  );

  return html`<div class="flex items-end gap-space-4 px-space-3 py-space-2">
    ${await field(props, 'variant', LABELS.shape, 'w-40')} ${rule('vertical')}
    ${groupField('case-state', LABELS.state, html`<div class="flex items-center gap-space-3">${flags.join('')}</div>`)}
    ${await field(props, 'size', LABELS.size, 'w-24')} ${rule('vertical')}
    ${await field(props, 'color', LABELS.theme, 'w-44')}
  </div>`;
};

export default definePart({
  note: 'Jeder Schalter trägt seine zwei Knöpfe: ⇅ fächert ihn als Zeilen auf, ⇆ als Spalten; gedrückt heißt aufgefächert.',
  states: STATES,
  describe: {
    ...DESCRIBE,
    pick: 'Zeiger auf ⇅ an Grundform; prüfe den Tooltip „Als Zeilen auffächern“ unter dem Knopf.',
  },
  controls: {
    select: { kind: 'field', part: 'components/select' },
    checkbox: { kind: 'button', part: 'components/checkbox' },
  },
  render: async (props: CaseFan) => {
    const rendered = await fanRender(props);

    return drawing({
      body: html`<div class="flex w-max flex-col">${await bar(props)} ${rule('horizontal')} ${rendered.body}</div>`,
      styles: [styles, controlStyles, rendered.styles].join('\n'),
    });
  },
});
