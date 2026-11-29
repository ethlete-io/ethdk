import { control } from '@ethlete/components/design/control';
import { forceInteraction, interactionRows, svgAsset } from '@design-system';
import foundations from '@assets/icons/layer-foundations.svg?raw';
import elements from '@assets/icons/layer-elements.svg?raw';
import components from '@assets/icons/layer-components.svg?raw';
import pages from '@assets/icons/layer-pages.svg?raw';
import { icon } from '@system/foundations/icons';
import { TREE_ROW_LABELS } from '../../../../../../apps/ethlete-studio/src/app/i18n/system-labels';

type RowInteraction = 'hover' | 'focus-visible' | 'active';

export type Row = {
  label: string;
  depth: number;
  kind: 'group' | 'part' | 'leaf';
  expanded?: boolean;
  selected?: boolean;
  inert?: boolean;
  warning?: string[];
  status?: 'in-progress' | 'ready';
  comments?: number;
  layer?: string;
  layerKey?: string;
  interaction?: RowInteraction;
  action?: string;
};

export type Props = { rows: Row[] };

const chevron = (open: boolean) => icon(open ? 'chevron-down' : 'chevron-right');

const bubble = icon('comment', { size: 12 });

const WARNING_TEXT = TREE_ROW_LABELS.warnings['changed since ready'];
const warningIcon = icon('warning', { size: 12 });

const statusIcon = {
  'in-progress': icon('pencil', { size: 12 }),
  ready: icon('check', { size: 12 }),
};

const layerIcons: Record<string, string> = { foundations, elements, components, pages };

const layerIcon = (svg: string) => svgAsset(svg, { size: 12, attrs: { 'aria-hidden': 'true' } });

const layerMark = ({ layer, layerKey }: Row, accent: string) =>
  !layer
    ? ''
    : layerKey && layerIcons[layerKey]
      ? `<span class="flex flex-none ${accent}" role="img" aria-label="${layer}" title="${layer}">${layerIcon(layerIcons[layerKey])}</span>`
      : `<span class="flex-none text-ui-xs ${accent}">${layer}</span>`;

const dot = (inert?: boolean) =>
  `<span class="st-trow-dot box-border ${inert ? '' : 'bg-current'}"${inert ? ' data-inert' : ''}></span>`;

const lead = ({ kind, expanded, inert }: Row) => (kind === 'leaf' ? dot(inert) : chevron(expanded === true));

const statusClass = { 'in-progress': 'text-et-surface-text-muted', ready: 'text-et-tone-fill' };

const rowMarkup = (r: Row) => {
  const accent = r.selected ? 'text-et-tone-text' : 'text-et-surface-text-muted';
  const color = r.selected
    ? 'text-et-tone-text'
    : r.kind === 'group'
      ? 'text-et-surface-text-muted'
      : 'text-et-surface-text';

  return `<div
        class="st-trow relative flex items-center gap-space-1 text-ui-md rounded-control-sm ${r.selected ? 'bg-et-tone-fill/20 hover:bg-et-surface-tint/12' : 'hover:bg-et-surface-tint/9'} active:bg-et-surface-tint/25 ${color} whitespace-nowrap outline-none cursor-default"
        style="--depth: ${r.depth}"
        role="treeitem"
        aria-level="${r.depth + 1}"
        ${r.kind === 'leaf' ? '' : `aria-expanded="${r.expanded === true}"`}
        tabindex="0"
        data-et-action="${r.action ?? 'emit:rowPress'}"
        data-kind="${r.kind}"
        ${r.selected ? 'data-selected aria-current="true"' : ''}
      >
        <span class="st-trow-lead flex flex-none items-center justify-center ${accent}">${lead(r)}</span>
        <span class="flex-1 min-w-0 overflow-hidden text-ellipsis" title="${r.label}" data-et-skip="TRUNCATED">${r.label}</span>
        ${layerMark(r, accent)}
        ${r.warning ? `<span class="flex flex-none text-et-tone-fill" data-et-semantic-color="warning" title="${r.warning.join(' ')}">${warningIcon}</span>` : ''}
        ${r.status ? `<span class="flex flex-none ${statusClass[r.status]}">${statusIcon[r.status]}</span>` : ''}
        ${r.comments ? `<span class="flex flex-none items-center gap-0.5 ${accent} text-(length:--text-xs)">${bubble}</span>` : ''}
      </div>`;
};

export const row = (r: Row) => {
  const markup = control(rowMarkup(r), 'row');

  return r.interaction ? forceInteraction(markup, r.interaction) : markup;
};

const tree: Row[] = [
  { label: 'Foundations', depth: 0, kind: 'group', expanded: false },
  { label: 'Components', depth: 0, kind: 'group', expanded: true },
  { label: 'button', depth: 1, kind: 'leaf', selected: true },
  { label: 'form-field', depth: 1, kind: 'part', expanded: true },
  { label: 'empty', depth: 2, kind: 'leaf', interaction: 'hover' },
  { label: 'filled', depth: 2, kind: 'leaf', inert: true },
  { label: 'select', depth: 1, kind: 'part', expanded: false, warning: [WARNING_TEXT] },
  { label: 'tree-row', depth: 1, kind: 'leaf', status: 'in-progress' },
  { label: 'Elements', depth: 0, kind: 'group', expanded: true },
  { label: 'part-tree', depth: 1, kind: 'leaf', status: 'ready', comments: 3 },
  { label: 'Pages', depth: 0, kind: 'group', expanded: false },
];

const one = (r: Row): Props => ({ rows: [r] });

const button: Row = { label: 'button', depth: 1, kind: 'leaf' };

const others = interactionRows(
  {
    'group-closed': one({ label: 'Foundations', depth: 0, kind: 'group', expanded: false }),
    'group-open': one({ label: 'Components', depth: 0, kind: 'group', expanded: true }),
    'part-closed': one({ label: 'select', depth: 1, kind: 'part', expanded: false }),
    'part-open': one({ label: 'form-field', depth: 1, kind: 'part', expanded: true }),
    'leaf-flat': one({ label: 'Review a sketch', depth: 0, kind: 'leaf' }),
    'mark-in-progress': one({ ...button, label: 'tree-row', status: 'in-progress' }),
    'mark-ready': one({ ...button, label: 'part-tree', status: 'ready' }),
    'mark-warning': one({ label: 'select', depth: 1, kind: 'part', warning: [WARNING_TEXT] }),
    'mark-comments': one({ ...button, label: 'part-tree', comments: 3 }),
    'selected-marks': one({ ...button, label: 'part-tree', selected: true, status: 'ready', comments: 3 }),
    inert: one({ label: 'filled', depth: 2, kind: 'leaf', inert: true }),
  } satisfies Record<string, Props>,
  {
    interactions: ['hover', 'active', 'focus-visible'],
    force: ({ rows }, interaction) => ({ rows: rows.map((r) => ({ ...r, interaction })) }),
    restOnly: ['mark-in-progress', 'mark-ready', 'mark-comments'],
  },
);

export const othersGrid = others.grid;

export const states = {
  tree: { rows: tree },
  leaf: one(button),
  hover: one({ ...button, interaction: 'hover' }),
  active: one({ ...button, interaction: 'active' }),
  'focus-visible': one({ ...button, interaction: 'focus-visible' }),
  selected: one({ ...button, selected: true }),
  'selected-hover': one({ ...button, selected: true, interaction: 'hover' }),
  'selected-active': one({ ...button, selected: true, interaction: 'active' }),
  'selected-focus-visible': one({ ...button, selected: true, interaction: 'focus-visible' }),
  'long-name': one({
    label: 'components/sketch-status-badge-with-a-long-name',
    depth: 1,
    kind: 'leaf',
    status: 'ready',
  }),
  'mark-layer': one({ label: 'hold-trigger', depth: 2, kind: 'leaf', layer: 'Components', layerKey: 'components' }),
  'selected-layer': one({
    label: 'hold-trigger',
    depth: 2,
    kind: 'leaf',
    layer: 'Components',
    layerKey: 'components',
    selected: true,
  }),
  ...others.states,
};
