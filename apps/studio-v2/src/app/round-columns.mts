import type { GridColumn } from './round-grid.component.ts';
import type { DirectionSummary, SketchSummary } from './sketch.types.ts';

export const ALONE_COLUMN: GridColumn = { key: 'allein', label: 'allein', width: null };
export const FREE_COLUMN: GridColumn = { key: 'frei', label: 'frei', width: null };

export const widthColumnsOf = (widths: SketchSummary['widths']): GridColumn[] =>
  widths.map(({ name, width, height }) => ({ key: name, label: `${name} ${width} x ${height}`, width, height }));

const NARROWEST_WIDTH = 320;

export const narrowCheckColumnsOf = (widths: SketchSummary['widths']): GridColumn[] => {
  const narrowest = [...widths].sort((a, b) => a.width - b.width)[0];

  if (!narrowest || narrowest.width <= NARROWEST_WIDTH) return [];

  return [
    {
      key: `w${NARROWEST_WIDTH}`,
      label: `${NARROWEST_WIDTH} x ${narrowest.height} · schmalste Breite, nur Prüfung`,
      width: NARROWEST_WIDTH,
      height: narrowest.height,
      check: true,
    },
  ];
};

const unknownWidthColumnsOf = (part: string, pageWidthsOf: (part: string) => SketchSummary['widths']): GridColumn[] => {
  const widths = pageWidthsOf(part);

  return widths.length
    ? widthColumnsOf(widths).map((column) => ({
        ...column,
        key: `${part} ${column.key}`,
        label: `${part} ${column.label}`,
        host: part,
      }))
    : [{ key: part, label: part.startsWith('foundations/') ? part : `${part} unbekannt`, width: null, host: part }];
};

/**
 * One column per container width, users of equal width sharing it; a user without a known width gets its own column,
 * drawn at `pageWidthsOf(user)` when it is a page.
 */
export const containerColumnsOf = (
  users: NonNullable<DirectionSummary['users']>,
  {
    containers,
    pageWidthsOf,
  }: {
    containers: SketchSummary['containers'];
    pageWidthsOf: (part: string) => SketchSummary['widths'];
  },
): GridColumn[] => {
  const byWidth = new Map<number, string[]>();
  const unknown: string[] = [];

  for (const { part } of users) {
    const widths = containers.flatMap(({ user, width }) => (user === part && width !== null ? [width] : []));
    if (!widths.length) unknown.push(part);
    for (const width of new Set(widths)) byWidth.set(width, [...(byWidth.get(width) ?? []), part]);
  }

  return [
    ...[...byWidth]
      .sort(([a], [b]) => a - b)
      .map(([width, parts]) => ({ key: `${width}px`, label: `${parts.join(', ')} ${width} px`, width })),
    ...unknown.flatMap((part) => unknownWidthColumnsOf(part, pageWidthsOf)),
  ];
};

const userColumnsOf = (
  users: NonNullable<DirectionSummary['users']>,
  {
    containers,
    pageWidthsOf,
  }: {
    containers: SketchSummary['containers'];
    pageWidthsOf: (part: string) => SketchSummary['widths'];
  },
): GridColumn[] =>
  users.flatMap(({ part }) => {
    const widths = [
      ...new Set(containers.flatMap(({ user, width }) => (user === part && width !== null ? [width] : []))),
    ].sort((a, b) => a - b);

    if (!widths.length) return unknownWidthColumnsOf(part, pageWidthsOf);

    const pageWidths = pageWidthsOf(part);

    return widths.map((width) => ({
      key: `${part} ${width}px`,
      label: `${part} ${width} px`,
      width,
      height: pageWidths.find((page) => page.width === width)?.height ?? null,
      host: part,
    }));
  });

/**
 * The columns of a change round whose part has users. A foundation has no container width: its own board comes first,
 * then the user previews. Any other part shows the user previews, then itself alone in a work-out.
 */
export const userRoundColumnsOf = (
  sketch: Pick<SketchSummary, 'mode' | 'target' | 'containers'>,
  users: NonNullable<DirectionSummary['users']>,
  pageWidthsOf: (part: string) => SketchSummary['widths'],
): GridColumn[] => {
  const target = sketch.target ?? '';

  if (target.startsWith('foundations/'))
    return [
      { key: target, label: target, width: null, own: true },
      ...userColumnsOf(users, { containers: sketch.containers, pageWidthsOf }),
    ];

  const previews = containerColumnsOf(users, { containers: sketch.containers, pageWidthsOf });

  return [...previews, ...(sketch.mode === 'work-out' ? [ALONE_COLUMN] : [])];
};
