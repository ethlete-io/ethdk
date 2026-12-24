// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { ComponentPlace } from './canvas-messages';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { OpenComponent } from './component-tree';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { SectionSpan } from './canvas-reveal';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { SourcePlace } from '../canvas/source-mark';

/** The places of a list the canvas looks up on the page `file`: those of a component by their `paths`, or what the data set `set` draws; `key` names the click that asked. */
export type SoughtPlaces = { key: string; file: string; section: string; paths: SourcePlace[][]; set?: string };

type DrawnPlace = { components: ComponentPlace[]; span: SectionSpan; count: number };

/** What one device draws of them: the span from the first to the last drawn place, the components around all of them and how many there are; null when it draws none. */
export type FoundPlace = { key: string; place: DrawnPlace | null };

/** The component whose uses in a section are marked; `key` names the click that asked. */
export type MarkedUse = OpenComponent & { key: string; name: string };

/** The words for a marked use after its section: the components `around` it, its name and how often it is marked. */
export const markedUseLabelOf = (
  { kind, id, name, count }: MarkedUse & { count: number },
  around: { id: string; label: string } | null,
) => {
  const isAround = kind === 'product' && around?.id === id;
  const label = isAround ? around.label : [around?.label, name].filter(Boolean).join(' › ');

  return count > 1 ? `${label} (${count} Stellen)` : label;
};

const USED_PREFIX = 'verwendet:';

export const usedValueOf = (index: number) => `${USED_PREFIX}${index}`;

export const usedIndexOf = (value: unknown) =>
  typeof value === 'string' && value.startsWith(USED_PREFIX) ? Number(value.slice(USED_PREFIX.length)) : null;

type Device = 'desktop' | 'phone';

type FoundOn = Partial<Record<Device, { found?: FoundPlace }>>;

/** Where the click `key` leads: the shown device when it draws a place, else the other one; undefined while an answer is missing. */
export const usedTargetOf = (
  outlines: FoundOn | undefined,
  { key, shown }: { key: string; shown: Device },
): (DrawnPlace & { device: Device }) | null | undefined => {
  const other = shown === 'desktop' ? 'phone' : 'desktop';
  for (const device of [shown, other] as const) {
    const found = outlines?.[device]?.found;
    if (found?.key !== key) return undefined;
    if (found.place) return { device, ...found.place };
  }

  return null;
};
