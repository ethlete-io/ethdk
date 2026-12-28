// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { MarginSide, RowSpace, SpaceMove } from '../app/canvas-messages';

/** An auto margin of the piece `piece`, by its index before the drag. */
export type SpaceHolder = { piece: number; isBefore: boolean };
type Row = { sides: readonly [MarginSide, MarginSide]; holders: SpaceHolder[] };

const MARGINS = {
  left: 'marginLeft',
  right: 'marginRight',
  top: 'marginTop',
  bottom: 'marginBottom',
} as const satisfies Record<MarginSide, string>;

const isAuto = (element: Element, side: MarginSide) =>
  element.computedStyleMap().get(`margin-${side}`)?.toString() === 'auto';

const axisOf = (parent: Element) => {
  const { display, flexDirection, writingMode } = getComputedStyle(parent);
  if (!display.endsWith('flex') || writingMode !== 'horizontal-tb') return null;

  return flexDirection.startsWith('column') ? (['top', 'bottom'] as const) : (['left', 'right'] as const);
};

const rowOf = (parent: Element, pieces: readonly Element[]): Row | null => {
  const axis = axisOf(parent);
  if (!axis) return null;
  const [near, far] = axis;
  const boxes = pieces.map((one) => one.getBoundingClientRect());
  const [first, last] = [boxes[0], boxes.at(-1)];
  if (!first || !last) return null;
  const isBackwards = last[near] + last[far] < first[near] + first[far];
  const seen = isBackwards ? [...boxes].reverse() : boxes;
  const [top, bottom] = near === 'left' ? (['top', 'bottom'] as const) : (['left', 'right'] as const);
  const isOneLine =
    getComputedStyle(parent).flexWrap === 'nowrap' ||
    seen.every((box, at) => {
      const before = seen[at - 1];

      return !before || (box[near] >= before[far] - 1 && box[top] < before[bottom] && before[top] < box[bottom]);
    });
  const isInOrder = seen.every((box, at) => {
    const before = seen[at - 1];

    return !before || box[near] + box[far] >= before[near] + before[far];
  });
  if (!isOneLine || !isInOrder) return null;
  const sides = isBackwards ? ([far, near] as const) : axis;
  const holders = pieces.flatMap((one, piece) =>
    [true, false].filter((isBefore) => isAuto(one, sides[isBefore ? 0 : 1])).map((isBefore) => ({ piece, isBefore })),
  );

  return holders.length ? { sides, holders } : null;
};

const slotIn = (order: readonly number[], { piece, isBefore }: SpaceHolder) =>
  order.indexOf(piece) + (isBefore ? 0 : 1);

/** Slot n is the space before the n-th piece. */
const keptSlotOf = (slot: number, { from, to, count }: { from: number; to: number; count: number }) => {
  const last = count - 1;
  if (from === 0 && to === last && slot === 1) return last;
  if (from === last && to === 0 && slot === last) return 1;
  const amongOthers = slot <= from ? slot : slot - 1;
  if (amongOthers === to) return slot < from ? to : to + 1;

  return amongOthers < to ? amongOthers : amongOthers + 1;
};

export const keptSpaceOf = (
  holders: readonly SpaceHolder[],
  { from, to, count }: { from: number; to: number; count: number },
) => {
  const before = Array.from({ length: count }, (_, index) => index);
  const isEven = [true, false].every((side) =>
    [0, count].includes(holders.filter(({ isBefore }) => isBefore === side).length),
  );
  const after = before.filter((index) => index !== from);
  after.splice(to, 0, from);
  const wanted = holders.map((holder) => ({
    holder,
    slot: isEven
      ? slotIn(after, holder)
      : from === to
        ? slotIn(before, holder)
        : keptSlotOf(slotIn(before, holder), { from, to, count }),
  }));
  const isKept = ({ holder, slot }: (typeof wanted)[number]) => slotIn(after, holder) === slot;
  const held = new Set(wanted.filter(isKept).map(({ slot }) => slot));
  const moves = wanted
    .filter((one) => !isKept(one))
    .map(({ holder, slot }) => {
      if (held.has(slot)) return { from: holder, to: null };
      held.add(slot);
      const beside = [
        { piece: after[slot], isBefore: true },
        { piece: after[slot - 1], isBefore: false },
      ].filter((one): one is SpaceHolder => one.piece !== undefined);
      const to =
        beside.find(({ piece }) => piece === holder.piece) ??
        beside.find(({ isBefore }) => isBefore === holder.isBefore) ??
        beside[0] ??
        null;

      return { from: holder, to };
    });

  return { open: [...held].sort((a, b) => a - b), moves };
};

const autoRulesIn = (rules: CSSRuleList, side: MarginSide): CSSStyleDeclaration[] =>
  [...rules].flatMap((rule) => {
    const { style, cssRules } = rule as Partial<CSSStyleRule>;
    const own = style?.getPropertyValue(`margin-${side}`) === 'auto' ? [style] : [];

    return cssRules ? [...own, ...autoRulesIn(cssRules, side)] : own;
  });

const rulesOf = (sheet: CSSStyleSheet) => {
  try {
    return [sheet.cssRules];
  } catch {
    return [];
  }
};

/** Keep it synchronous: the css of the page is changed and put back before anything is painted. */
const marginsWithoutAuto = (document: Document) => {
  const rules = new Map<MarginSide, CSSStyleDeclaration[]>();
  const rulesAt = (side: MarginSide) => {
    const known = rules.get(side);
    if (known) return known;
    const found = [...document.styleSheets, ...document.adoptedStyleSheets]
      .flatMap(rulesOf)
      .flatMap((list) => autoRulesIn(list, side));
    rules.set(side, found);

    return found;
  };

  return (element: Element, side: MarginSide) => {
    const taken = rulesAt(side).map((style) => ({ style, text: style.cssText }));
    try {
      for (const { style } of taken) style.removeProperty(`margin-${side}`);
      const left = element.computedStyleMap().get(`margin-${side}`)?.toString();

      return !left || left === 'auto' ? '0px' : left;
    } finally {
      for (const { style, text } of taken) style.cssText = text;
    }
  };
};

/** Call it before the first move. */
export const rowSpaceOf = (parent: Element, { pieces, from }: { pieces: readonly HTMLElement[]; from: number }) => {
  const row = rowOf(parent, pieces);
  const marginOf = marginsWithoutAuto(parent.ownerDocument);
  const ownMargins = new Map<string, string>();
  let held: Animation[] = [];
  const spaceAt = (to: number): RowSpace | null => {
    if (!row) return null;
    const { open, moves } = keptSpaceOf(row.holders, { from, to, count: pieces.length });
    const placeOf = ({ piece, isBefore }: SpaceHolder) => ({ piece, side: row.sides[isBefore ? 0 : 1] });

    return {
      open,
      held: row.holders.map(placeOf),
      moves: moves.map((move) => ({ from: placeOf(move.from), to: move.to && placeOf(move.to) })),
    };
  };
  const ownMarginOf = ({ piece, side }: SpaceMove['from'], to: number) => {
    const key = `${to} ${piece} ${side}`;
    const element = pieces[piece];
    const margin = ownMargins.get(key) ?? (element ? marginOf(element, side) : '0px');
    ownMargins.set(key, margin);

    return margin;
  };
  /** Call it once the piece stands at `to`: a margin can hang on the place of its piece. */
  const show = (to: number) => {
    for (const animation of held) animation.cancel();
    held = [];
    const frames = new Map<number, Keyframe>();
    const set = ({ piece, side }: SpaceMove['from'], value: string) =>
      frames.set(piece, { ...frames.get(piece), [MARGINS[side]]: value });
    const moves = spaceAt(to)?.moves ?? [];
    for (const move of moves) set(move.from, ownMarginOf(move.from, to));
    for (const move of moves) if (move.to) set(move.to, 'auto');
    for (const [piece, frame] of frames) {
      const animation = pieces[piece]?.animate([frame, frame], { duration: 1, fill: 'both' });
      if (!animation) continue;
      animation.pause();
      held.push(animation);
    }
  };

  return { spaceAt, show };
};

export const isOtherSpaceIn = (drawn: Element, side: MarginSide) => {
  const axis: readonly MarginSide[] | null = drawn.parentElement && axisOf(drawn.parentElement);

  return isAuto(drawn, side) && !axis?.includes(side);
};
