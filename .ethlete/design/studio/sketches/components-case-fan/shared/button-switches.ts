import button from '@system/components/button';
import caseHead from '@system/components/case-head';
import { emptyState, emptyStateStyles } from '@ethlete/components/design/empty-state';
import { html } from '@design-system';
import { CASE_BUTTON_LABEL } from '@system/fixtures';
import { CASE_FAN_LABELS } from '../../../../../../apps/ethlete-studio/src/app/i18n/case-fan-labels';

export const LABELS = CASE_FAN_LABELS;

export const SWITCHES = {
  variant: ['filled', 'outline', 'tonal', 'transparent'],
  size: ['xs', 'sm', 'md', 'lg', 'xl'],
  pressed: [false, true],
  disabled: [false, true],
  loading: [false, true],
  color: ['default', 'error', 'success', 'warning', 'surface'],
  impossible: [{ when: { disabled: true, loading: true } }],
} as const;

export const FLAGS = ['pressed', 'disabled', 'loading'] as const;

type Flag = (typeof FLAGS)[number];

export type Axis = 'variant' | 'size' | 'color' | Flag;

type CaseSwitches = {
  variant: (typeof SWITCHES.variant)[number];
  size: (typeof SWITCHES.size)[number];
  color: (typeof SWITCHES.color)[number];
} & Record<Flag, boolean>;

export type CaseFan = CaseSwitches & { rows?: Axis; columns?: Axis; pick?: boolean };

const axisLabel = (axis: Axis) =>
  axis === 'variant' ? LABELS.shape : axis === 'size' ? LABELS.size : axis === 'color' ? LABELS.theme : axis;

const BASE: CaseFan = {
  variant: 'filled',
  size: 'md',
  pressed: false,
  disabled: false,
  loading: false,
  color: 'default',
};

export const STATES = {
  single: BASE,
  pick: { ...BASE, pick: true },
  rows: { ...BASE, rows: 'variant' },
  matrix: { ...BASE, rows: 'variant', columns: 'size' },
  impossible: { ...BASE, rows: 'disabled', columns: 'loading' },
} satisfies Record<string, CaseFan>;

export const DESCRIBE = {
  single: 'filled, md, nichts aufgefächert; prüfe die Knöpfe ⇅ und ⇆ in Ruhe und einen einzigen Render.',
  rows: 'Grundform als Zeilen; prüfe vier Zeilen mit dem Wert links und wo der gedrückte ⇅ sitzt.',
  matrix: 'Grundform als Zeilen, Größe als Spalten; prüfe die Köpfe beider Achsen und die 4 × 5 Renders.',
  impossible: 'disabled als Zeilen, loading als Spalten; prüfe „Kommt nicht vor“ in der Zelle disabled an, loading an.',
};

const valuesOf = (axis: Axis): readonly (string | boolean)[] => SWITCHES[axis];

const valueLabel = (value: string | boolean) =>
  value === true ? LABELS.on : value === false ? LABELS.off : String(value);

const isImpossible = (switches: CaseSwitches) =>
  SWITCHES.impossible.some(({ when }) =>
    Object.entries(when).every(([name, value]) => switches[name as keyof CaseSwitches] === value),
  );

const caseRender = async (switches: CaseSwitches) => {
  if (isImpossible(switches)) {
    return { body: emptyState({ heading: LABELS.impossible, icon: false }), styles: emptyStateStyles };
  }

  return button.render({
    label: CASE_BUTTON_LABEL,
    variant: switches.variant,
    size: switches.size,
    pressed: switches.pressed,
    disabled: switches.disabled,
    loading: switches.loading,
    ...(switches.color === 'surface' ? { color: 'surface' } : {}),
  });
};

export const axisTitle = async (axis: Axis) => (await caseHead.render({ text: axisLabel(axis), axis: true })).body;

const head = async (text: string) => (await caseHead.render({ text })).body;

/** The render area: one case, or the fanned rows and columns with their value heads. */
export const fanRender = async (props: CaseFan, title?: (axis: Axis) => Promise<string>) => {
  const rows = props.rows ? valuesOf(props.rows) : [undefined];
  const columns = props.columns ? valuesOf(props.columns) : [undefined];
  const styles = new Set<string>();
  const cell = async (row: string | boolean | undefined, column: string | boolean | undefined) => {
    const switches = {
      ...props,
      ...(props.rows ? { [props.rows]: row } : {}),
      ...(props.columns ? { [props.columns]: column } : {}),
    } as CaseSwitches;
    const rendered = await caseRender(switches);

    styles.add(rendered.styles);

    return html`<div class="flex items-center justify-center">${rendered.body}</div>`;
  };

  if (!props.rows && !props.columns) {
    const single = await cell(undefined, undefined);

    return {
      body: html`<div class="flex min-h-40 items-center justify-center p-space-6">${single}</div>`,
      styles: [...styles].join('\n'),
    };
  }

  const columnHeads = props.columns
    ? await Promise.all(columns.map((column) => head(valueLabel(column as string | boolean))))
    : [];
  const lines = await Promise.all(
    rows.map(async (row) => [
      await head(valueLabel(row as string | boolean)),
      ...(await Promise.all(columns.map((column) => cell(row, column)))),
    ]),
  );
  const template = `grid-template-columns: max-content repeat(${columns.length}, minmax(0, max-content))`;
  const corner = title && props.rows ? await title(props.rows) : '<span></span>';
  const columnTitle =
    title && props.columns
      ? html`<span></span>
          <div style="grid-column: span ${columns.length}">${await title(props.columns)}</div>`
      : '';
  const top = props.columns ? html`${corner}${columnHeads.join('')}` : title ? html`${corner}<span></span>` : '';

  return {
    body: html`<div class="grid items-center gap-x-space-6 gap-y-space-4 p-space-6" style="${template}">
      ${columnTitle} ${top} ${lines.flat().join('')}
    </div>`,
    styles: [...styles].join('\n'),
  };
};
