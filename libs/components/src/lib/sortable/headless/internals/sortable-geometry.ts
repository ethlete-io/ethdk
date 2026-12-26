import { moveItem } from '../move-item';

export type SortableSlot = { start: number; size: number };

const FLIP_HYSTERESIS_PX = 12;

/** The index whose slot the dragged item would rest closest to, with a dead zone around the current one. */
export const resolveLanding = (options: {
  slots: readonly SortableSlot[];
  from: number;
  to: number;
  start: number;
}) => {
  const { slots, from, to, start } = options;
  const size = slots[from]?.size ?? 0;
  const landings = slots.map((slot, index) => (index > from ? slot.start + slot.size - size : slot.start));
  const distanceTo = (landing: number) => Math.abs(start - landing);
  const distances = landings.map(distanceTo);
  const nearest = Math.max(distances.indexOf(Math.min(...distances)), 0);
  const current = landings[to];
  const next = landings[nearest];

  if (current === undefined || next === undefined) return nearest;

  const slack = Math.min(FLIP_HYSTERESIS_PX, Math.abs(next - current) / 4);

  return distanceTo(next) + slack < distanceTo(current) ? nearest : to;
};

/** Where the item at `from` starts when it rests on the place of `to`. */
export const landingStart = (options: { slots: readonly SortableSlot[]; from: number; to: number }) => {
  const { slots, from, to } = options;
  const slot = slots[to] ?? { start: 0, size: 0 };

  return to > from ? slot.start + slot.size - (slots[from]?.size ?? 0) : slot.start;
};

/**
 * How far each slot, and the space after each slot, moves when `from` lands on `to`. The space between two
 * slots keeps its place in the order, so a divider after the second item stays after the second item.
 */
export const landingShifts = (options: { slots: readonly SortableSlot[]; from: number; to: number }) => {
  const { slots, from, to } = options;
  const slotShifts = slots.map(() => 0);
  const gapShifts: number[] = [];
  let next = slots[0]?.start ?? 0;

  moveItem([...slots.entries()], { previousIndex: from, currentIndex: to }).forEach(([index, slot], position) => {
    const resting = slots[position] ?? slot;
    const restingEnd = resting.start + resting.size;
    const end = next + slot.size;

    slotShifts[index] = next - slot.start;
    gapShifts.push(end - restingEnd);
    next = end + (slots[position + 1]?.start ?? restingEnd) - restingEnd;
  });

  return { slotShifts, gapShifts };
};

const childOf = (ancestor: Element, element: Element) => {
  let current = element;

  while (current.parentElement && current.parentElement !== ancestor) current = current.parentElement;

  return current;
};

const isHtmlElement = (element: Element): element is HTMLElement => 'offsetHeight' in element;

/** The elements between two items: rows of the list that are not items themselves. */
export const elementsBetween = (options: { before: HTMLElement; after: HTMLElement }): HTMLElement[] => {
  const { before, after } = options;
  let ancestor = before.parentElement;

  while (ancestor && !ancestor.contains(after)) ancestor = ancestor.parentElement;

  if (!ancestor) return [];

  const last = childOf(ancestor, after);
  const between: Element[] = [];

  for (let node = childOf(ancestor, before).nextElementSibling; node && node !== last; node = node.nextElementSibling) {
    between.push(node);
  }

  return between.filter(isHtmlElement);
};
