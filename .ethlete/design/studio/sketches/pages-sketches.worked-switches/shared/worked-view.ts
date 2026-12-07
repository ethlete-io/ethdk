import { html } from '@design-system';
import menu from '@system/components/menu';
import { canvasFrame, canvasFrameStyles } from '@system/elements/canvas-frames';
import { iconButtonStyles } from '@ethlete/components/design/button';
import { checkboxGroup, checkboxGroupStyles } from '@ethlete/components/design/checkbox';
import { control } from '@ethlete/components/design/control';
import { divider, dividerStyles } from '@ethlete/components/design/divider';
import { emptyState, emptyStateStyles } from '@ethlete/components/design/empty-state';
import { formField, formFieldStyles } from '@ethlete/components/design/form-field';
import { iconMarkup } from '@ethlete/components/design/icon';
import { SDK_ICONS } from '@ethlete/components/design/icon-set';
import { select, selectStyles } from '@ethlete/components/design/select';
import { tooltip, tooltipStyles } from '@ethlete/components/design/tooltip';
import button from '../../../../sdk/components/button/button';
import { WORKED_SWITCHES_LABELS as LABELS } from '../../../../../../apps/ethlete-studio/src/app/i18n/worked-switches-labels';

type ButtonProps = Parameters<typeof button.render>[0];

const fail = (message: string): never => {
  throw new Error(message);
};

const SWITCHES = button.switches ?? fail('components/button@switches declares no switches');
const IMPOSSIBLE = button.impossible ?? [];

const valuesOf = <TKey extends keyof typeof SWITCHES>(key: TKey) =>
  SWITCHES[key] ?? fail(`components/button@switches has no switch ${String(key)}`);

const VARIANTS = valuesOf('variant');
const SIZES = valuesOf('size');
const COLORS = valuesOf('color');
const FLAGS = ['pressed', 'disabled', 'loading'] as const;

type Flag = (typeof FLAGS)[number];

type Axis = 'variant' | 'size' | 'color' | Flag;

type Value = string | boolean;

type Worked = {
  variant: string;
  size: string;
  color: string;
  rows?: Axis;
  columns?: Axis;
  menu?: 'rows' | 'columns';
} & Record<Flag, boolean>;

const BASE: Worked = {
  variant: 'filled',
  size: 'md',
  color: 'default',
  pressed: false,
  disabled: false,
  loading: false,
};

export const WORKED_STATES = {
  'worked-single': BASE,
  'worked-rows': { ...BASE, rows: 'variant' },
  'worked-matrix': { ...BASE, rows: 'variant', columns: 'size' },
  'worked-menu': { ...BASE, rows: 'variant', menu: 'columns' },
  'worked-impossible': { ...BASE, rows: 'disabled', columns: 'loading' },
} satisfies Record<string, Worked>;

export type WorkedState = keyof typeof WORKED_STATES;

const AXES: { axis: Axis; label: string }[] = [
  { axis: 'variant', label: LABELS.shape },
  ...FLAGS.map((flag) => ({ axis: flag, label: flag })),
  { axis: 'size', label: LABELS.size },
  { axis: 'color', label: LABELS.theme },
];

const axisValues = (axis: Axis): readonly Value[] =>
  axis === 'variant' ? VARIANTS : axis === 'size' ? SIZES : axis === 'color' ? COLORS : [false, true];

const valueText = (axis: Axis, value: Value) =>
  typeof value === 'boolean' ? `${axis} ${value ? LABELS.on : LABELS.off}` : value;

export const workedStyles = [
  canvasFrameStyles,
  checkboxGroupStyles,
  dividerStyles,
  emptyStateStyles,
  formFieldStyles,
  iconButtonStyles,
  selectStyles,
  tooltipStyles,
].join('\n');

export const rule = (orientation: 'vertical' | 'horizontal') => divider({ orientation, decorative: true });

const selectField = (id: string, label: string, values: readonly string[], value: string) =>
  control(
    formField({
      id,
      label,
      size: 'sm',
      control: select({ options: values.map((each) => ({ value: each, label: each })), value, clearable: false }),
    }),
    'select',
  );

const flagField = (props: Worked, orientation: 'horizontal' | 'vertical') =>
  control(
    checkboxGroup({
      id: 'worked-state',
      label: LABELS.state,
      orientation,
      size: 'sm',
      options: FLAGS.map((flag) => ({ label: flag, checked: props[flag] })),
    }),
    'checkbox',
  );

/** The four switch fields of the button, in a row or stacked. */
export const switchFields = (props: Worked, orientation: 'horizontal' | 'vertical') => {
  const wide = orientation === 'vertical' ? 'w-full' : '';
  const fields = [
    html`<div class="${wide || 'w-36'} shrink-0">
      ${selectField('worked-variant', LABELS.shape, VARIANTS, props.variant)}
    </div>`,
    flagField(props, orientation),
    html`<div class="${wide || 'w-24'} shrink-0">${selectField('worked-size', LABELS.size, SIZES, props.size)}</div>`,
    html`<div class="${wide || 'w-36'} shrink-0">
      ${selectField('worked-color', LABELS.theme, COLORS, props.color)}
    </div>`,
  ];

  return orientation === 'vertical'
    ? html`<div class="flex flex-col gap-space-4">${fields.join('')}</div>`
    : html`<div class="flex items-end gap-space-4">${fields.join(rule('vertical'))}</div>`;
};

const optionGroup = async (
  label: string,
  values: readonly string[],
  isPressed: (value: string) => boolean,
  size: 'sm' | 'md',
) => {
  const drawn = await Promise.all(
    values.map((each) =>
      button.render({
        label: each,
        size,
        variant: 'outline',
        pressed: isPressed(each),
      } as ButtonProps),
    ),
  );

  return {
    body: html`<div class="flex flex-col gap-space-2">
      <span class="text-ui-xs text-et-surface-text-muted">${label}</span>
      <div class="flex flex-wrap gap-space-1" role="group" aria-label="${label}">
        ${drawn.map((each) => each.body).join('')}
      </div>
    </div>`,
    styles: drawn.map((each) => each.styles).join('\n'),
  };
};

/** The switches as button groups with the current value pressed, each flag a toggle; two columns or stacked. */
export const switchOptions = async (props: Worked, orientation: 'horizontal' | 'vertical') => {
  const size = orientation === 'horizontal' ? 'md' : 'sm';
  const groups = await Promise.all([
    optionGroup(LABELS.shape, VARIANTS, (value) => value === props.variant, size),
    optionGroup(LABELS.size, SIZES, (value) => value === props.size, size),
    optionGroup(LABELS.theme, COLORS, (value) => value === props.color, size),
    optionGroup(LABELS.state, FLAGS, (value) => props[value as Flag], size),
  ]);
  const layout =
    orientation === 'horizontal'
      ? 'grid grid-cols-[max-content_max-content] gap-x-space-6 gap-y-space-4'
      : 'flex flex-col gap-space-4';

  return {
    body: html`<div class="${layout}">${groups.map((group) => group.body).join('')}</div>`,
    styles: groups.map((group) => group.styles).join('\n'),
  };
};

const ARROWS = SDK_ICONS.find(({ name }) => name === 'et-arrows-left-right');

const fanButton = async (direction: 'rows' | 'columns', props: Worked, labelled: boolean) => {
  const fanned = direction === 'rows' ? props.rows : props.columns;
  const label = fanned ? LABELS.fold : direction === 'rows' ? LABELS.rows : LABELS.columns;
  const icon = ARROWS ? iconMarkup(ARROWS, direction === 'rows' ? 'rotate-90' : undefined) : '';
  const drawn = await button.render(
    (labelled
      ? { label, icon, size: 'sm', variant: 'tonal', pressed: !!fanned }
      : {
          iconOnly: true,
          icon,
          ariaLabel: label,
          size: 'sm',
          variant: 'transparent',
          color: 'surface',
          pressed: !!fanned,
        }) as ButtonProps,
  );

  return { body: drawn.body, styles: drawn.styles, label };
};

const axisMenu = (props: Worked, direction: 'rows' | 'columns') => {
  const taken = direction === 'rows' ? props.columns : props.rows;
  const chosen = direction === 'rows' ? props.rows : props.columns;

  return menu.render({
    rows: [
      {
        kind: 'radio-group',
        label: direction === 'rows' ? LABELS.rows : LABELS.columns,
        items: AXES.map(({ axis, label }) => ({
          kind: 'radio',
          label,
          checked: chosen === axis,
          disabled: taken === axis,
        })),
      },
    ],
  });
};

/** ⇅ and ⇆: buttons whose menu lists the switches; icon-only unless `labelled`; `tip` shows the tooltip of ⇅ while nothing is open. */
export const fanControls = async (
  props: Worked,
  { tip = false, labelled = false, menuSide = 'below' as 'below' | 'above', menuAlign = 'end' as 'start' | 'end' } = {},
) => {
  const styles: string[] = [];
  const one = async (direction: 'rows' | 'columns') => {
    const fan = await fanButton(direction, props, labelled);
    const open = props.menu === direction ? await axisMenu(props, direction) : undefined;
    const tipped = tip && direction === 'rows' && !props.menu;
    styles.push(fan.styles, open?.styles ?? '');
    const place = menuSide === 'below' ? 'top-full mt-space-2' : 'bottom-full mb-space-2';

    return html`<span class="relative flex ${labelled ? 'flex-col' : ''}" data-worked-fan="${direction}"
      >${fan.body}${
        tipped
          ? html`<span class="absolute top-full left-1/2 z-10 mt-space-2 w-max -translate-x-1/2"
              >${tooltip({ text: fan.label, placement: 'bottom', anchor: '[data-worked-fan] > button' })}</span
            >`
          : ''
      }${open ? html`<div class="absolute ${menuAlign === 'end' ? 'right-0' : 'left-0'} z-10 w-64 ${place}">${open.body}</div>` : ''}</span
    >`;
  };
  const rows = await one('rows');
  const columns = await one('columns');

  return {
    body: labelled
      ? html`<div class="flex flex-col gap-space-2">${rows}${columns}</div>`
      : html`<span class="flex items-center gap-space-1">${rows}${columns}</span>`,
    styles: styles.join('\n'),
  };
};

const isImpossible = (props: Worked) =>
  IMPOSSIBLE.some(({ when }) => Object.entries(when).every(([name, value]) => props[name as keyof Worked] === value));

const caseBody = async (props: Worked) => {
  if (isImpossible(props)) {
    return { body: emptyState({ heading: LABELS.impossible, icon: false }), styles: '' };
  }

  return button.render({
    label: LABELS.sample,
    variant: props.variant,
    size: props.size,
    pressed: props.pressed,
    disabled: props.disabled,
    loading: props.loading,
    ...(props.color === 'surface' ? { color: 'surface' } : {}),
  } as ButtonProps);
};

const frame = async (props: Worked, head: string) => {
  const drawn = await caseBody(props);

  return {
    body: canvasFrame(head, html`<div class="grid min-h-24 min-w-40 place-items-center p-space-5">${drawn.body}</div>`),
    styles: drawn.styles,
  };
};

/** The canvas world: one case, or the fanned axes as frames, each frame head naming its case. */
export const workedWorld = async (props: Worked) => {
  const rows = props.rows ? axisValues(props.rows) : [undefined];
  const columns = props.columns ? axisValues(props.columns) : [undefined];
  const cells = await Promise.all(
    rows.flatMap((row) =>
      columns.map((column) => {
        const values = {
          ...(props.rows ? { [props.rows]: row } : {}),
          ...(props.columns ? { [props.columns]: column } : {}),
        };
        const heads = [
          props.rows && row !== undefined ? valueText(props.rows, row) : '',
          props.columns && column !== undefined ? valueText(props.columns, column) : '',
        ].filter(Boolean);
        const head = heads.length ? heads.join(' · ') : `${props.variant} · ${props.size}`;

        return frame({ ...props, ...values } as Worked, head);
      }),
    ),
  );

  return {
    body: html`<div
      class="grid w-max gap-x-space-5 gap-y-space-6 pt-space-6"
      style="grid-template-columns: repeat(${columns.length}, max-content)"
      data-worked-world
    >
      ${cells.map((cell) => cell.body).join('')}
    </div>`,
    styles: cells.map((cell) => cell.styles).join('\n'),
  };
};
