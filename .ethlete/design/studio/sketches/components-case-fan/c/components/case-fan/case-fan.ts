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
import { controlStyles, fanButton, flagCheck, groupField, rule, selectField, withTip } from '@shared/case-controls';
import styles from './case-fan.css?inline';

const fanned = (props: CaseFan, axis: Axis) => props.rows === axis || props.columns === axis;

const nextFan = async (props: CaseFan, axis: Axis) => {
  const toRows = !props.rows;
  const fan = await fanButton(
    toRows ? 'rows' : 'columns',
    toRows ? LABELS.rows : LABELS.columns,
    false,
    !!props.rows && !!props.columns,
  );

  return props.pick && axis === 'size' ? withTip(fan, LABELS.columns) : fan;
};

const field = async (props: CaseFan, axis: 'variant' | 'size' | 'color', label: string, width: string) =>
  fanned(props, axis)
    ? ''
    : html`<div class="flex items-end gap-space-1">
        <div class="${width} shrink-0">${selectField(`case-${axis}`, label, SWITCHES[axis], props[axis])}</div>
        ${await nextFan(props, axis)}
      </div>`;

const bar = async (props: CaseFan) => {
  const flags = await Promise.all(
    FLAGS.filter((flag) => !fanned(props, flag)).map(
      async (flag) =>
        html`<div class="flex items-center">
          ${flagCheck(`case-${flag}`, flag, props[flag])} ${await nextFan(props, flag)}
        </div>`,
    ),
  );

  return html`<div class="flex items-end gap-space-4 px-space-3 py-space-2">
    ${await field(props, 'variant', LABELS.shape, 'w-40')} ${fanned(props, 'variant') ? '' : rule('vertical')}
    ${groupField('case-state', LABELS.state, html`<div class="flex items-center gap-space-3">${flags.join('')}</div>`)}
    ${await field(props, 'size', LABELS.size, 'w-24')} ${rule('vertical')}
    ${await field(props, 'color', LABELS.theme, 'w-44')}
  </div>`;
};

const foldable = async (props: CaseFan, axis: Axis) =>
  html`<div class="flex items-center gap-space-1">
    ${await axisTitle(axis)} ${await fanButton(props.rows === axis ? 'rows' : 'columns', LABELS.fold, true)}
  </div>`;

export default definePart({
  note: 'Ein Knopf je Schalter: der erste fächert als Zeilen auf, der nächste als Spalten. Der Schalter wandert aus der Leiste an den Kopf des Renders; dort klappt ihn sein gedrückter Knopf zurück.',
  states: STATES,
  describe: {
    ...DESCRIBE,
    pick: 'Grundform ist Zeilen, Zeiger auf ⇆ an Größe; prüfe den Tooltip „Als Spalten auffächern“ unter dem Knopf.',
  },
  controls: {
    select: { kind: 'field', part: 'components/select' },
    checkbox: { kind: 'button', part: 'components/checkbox' },
  },
  render: async (state: CaseFan) => {
    const props: CaseFan = state.pick ? { ...state, rows: 'variant' } : state;
    const rendered = await fanRender(props, (axis) => foldable(props, axis));

    return drawing({
      body: html`<div class="flex w-max flex-col">${await bar(props)} ${rule('horizontal')} ${rendered.body}</div>`,
      styles: [styles, controlStyles, rendered.styles].join('\n'),
    });
  },
});
