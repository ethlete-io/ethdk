import menu from '@system/components/menu';
import { definePart, drawing, html } from '@design-system';
import {
  type Axis,
  axisTitle,
  type CaseFan,
  DESCRIBE,
  FLAGS,
  fanRender,
  LABELS,
  STATES,
  SWITCHES,
} from '@shared/button-switches';
import { controlStyles, fanButton, flagField, rule, selectField } from '@shared/case-controls';
import styles from './case-fan.css?inline';

const AXES: { axis: Axis; label: string }[] = [
  { axis: 'variant', label: LABELS.shape },
  ...FLAGS.map((flag) => ({ axis: flag, label: flag })),
  { axis: 'size', label: LABELS.size },
  { axis: 'color', label: LABELS.theme },
];

const axisMenu = (props: CaseFan) =>
  menu.render({
    rows: [
      {
        kind: 'radio-group',
        label: LABELS.rows,
        items: AXES.map(({ axis, label }) => ({ kind: 'radio', label, checked: props.rows === axis })),
      },
    ],
  });

const fans = async (props: CaseFan) => {
  const rows = await fanButton('rows', props.rows ? LABELS.fold : LABELS.rows, !!props.rows);
  const columns = await fanButton('columns', props.columns ? LABELS.fold : LABELS.columns, !!props.columns);
  const open = props.pick ? await axisMenu(props) : undefined;

  return {
    body: html`<div class="flex items-center self-end">
      <div class="relative flex">
        ${rows} ${open ? html`<div class="absolute top-full right-0 z-10 mt-space-2 w-64">${open.body}</div>` : ''}
      </div>
      ${columns}
    </div>`,
    styles: open?.styles ?? '',
  };
};

const bar = (props: CaseFan, fanControls: string) =>
  html`<div class="flex items-end gap-space-4 px-space-3 py-space-2">
    <div class="w-44 shrink-0">${selectField('case-variant', LABELS.shape, SWITCHES.variant, props.variant)}</div>
    ${rule('vertical')}
    ${flagField('case-state', LABELS.state, FLAGS, (flag) => props[flag as (typeof FLAGS)[number]], {
      orientation: 'horizontal',
      size: 'sm',
    })}
    <div class="w-28 shrink-0">${selectField('case-size', LABELS.size, SWITCHES.size, props.size)}</div>
    ${rule('vertical')}
    <div class="w-48 shrink-0">${selectField('case-color', LABELS.theme, SWITCHES.color, props.color)}</div>
    ${rule('vertical')} ${fanControls}
  </div>`;

export default definePart({
  note: 'Die Leiste bleibt wie gewählt; am Ende sitzen ⇅ und ⇆, jeder öffnet die Liste der Schalter. Die Achsen stehen über den Köpfen.',
  states: STATES,
  describe: {
    ...DESCRIBE,
    pick: '⇅ ist offen; prüfe die Liste der Schalter unter dem Knopf, nichts gewählt.',
  },
  controls: {
    select: { kind: 'field', part: 'components/select' },
    checkbox: { kind: 'button', part: 'components/checkbox' },
  },
  render: async (props: CaseFan) => {
    const controls = await fans(props);
    const rendered = await fanRender(props, async (axis) => axisTitle(axis));

    return drawing({
      body: html`<div class="flex w-max flex-col ${props.pick ? 'min-h-140' : ''}">
        ${bar(props, controls.body)} ${rule('horizontal')} ${rendered.body}
      </div>`,
      styles: [styles, controlStyles, controls.styles, rendered.styles].join('\n'),
    });
  },
});
