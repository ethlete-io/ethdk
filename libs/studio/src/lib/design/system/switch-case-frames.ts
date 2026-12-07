import { DesignThemes } from '../design-config';
import { THEME_TYPES } from './rules/switches';
import { SwitchCase, switchCombinationsOf, SwitchValue } from './switch-combinations';

export const SWITCH_CASES_CAPPED = 'SWITCH-CASES-CAPPED';

/** The most switch case renders the checker draws of one part; the rest are reported as not checked. */
export const SWITCH_CASE_CAP = 512;

export const SWITCH_COLOR_UNCHECKED = 'SWITCH-COLOR-UNCHECKED';

export const COLOR_SWITCHES = ['color', 'colour', 'theme'];

const SELF_DEFINED_TYPES = ['default', 'surface'];

export type CaseTheme = { surface?: string; color?: string };

export type SwitchCaseRender = { case: SwitchCase; theme: CaseTheme; label: string };

const switchedOf = (definition: { switches?: unknown; impossible?: unknown }) => ({
  switches:
    definition.switches && typeof definition.switches === 'object'
      ? Object.fromEntries(
          Object.entries(definition.switches).flatMap(([name, values]) =>
            Array.isArray(values) ? [[name, values as SwitchValue[]]] : [],
          ),
        )
      : {},
  impossible: Array.isArray(definition.impossible)
    ? (definition.impossible as { when: Record<string, unknown>; reason: string }[])
    : [],
});

const pairKeyOf = (a: [string, SwitchValue], b: [string, SwitchValue]) => JSON.stringify([a, b]);

/** A subset of `cases` in which every value pair of any two switches occurs at least once. */
export const pairwiseCasesOf = (cases: SwitchCase[]): SwitchCase[] => {
  const pairsOf = (combination: SwitchCase) => {
    const entries = Object.entries(combination);

    return entries.flatMap((a, index) => entries.slice(index + 1).map((b) => pairKeyOf(a, b)));
  };
  const covered = new Set<string>();

  return cases.filter((combination) => {
    const pairs = pairsOf(combination);

    if (pairs.every((pair) => covered.has(pair))) return false;

    for (const pair of pairs) covered.add(pair);

    return true;
  });
};

/**
 * The renders the checker draws of a part beyond its states: every possible case of its `switches` under every
 * registered theme, merged over the props of `state`. Studio draws the states only.
 */
export const switchCaseRendersOf = (options: {
  state: string;
  definition: { switches?: unknown; impossible?: unknown };
  themes?: DesignThemes | null;
  cap?: number;
}): { renders: SwitchCaseRender[]; total: number; uncheckedTypes: string[] } => {
  const { cases: declared } = switchCombinationsOf(switchedOf(options.definition));
  const themeOfType = (type: string) =>
    Object.entries(options.themes?.colorTypes ?? {}).find(
      ([name, themeType]) => themeType === type && options.themes?.color?.includes(name),
    )?.[0];
  const uncheckedTypes = new Set<string>();
  const cases = declared.flatMap((combination) => {
    const resolved: SwitchCase = {};

    for (const [name, value] of Object.entries(combination)) {
      const type = String(value);

      if (!COLOR_SWITCHES.includes(name) || !(THEME_TYPES as readonly string[]).includes(type)) {
        resolved[name] = value;
        continue;
      }

      const theme = themeOfType(type);

      if (theme) resolved[name] = theme;
      else if (SELF_DEFINED_TYPES.includes(type)) resolved[name] = value;
      else {
        uncheckedTypes.add(type);

        return [];
      }
    }

    return [resolved];
  });
  const registered: CaseTheme[] = [
    ...(options.themes?.surface ?? []).map((surface) => ({ surface })),
    ...(options.themes?.color ?? []).map((color) => ({ color })),
  ];
  const themes = registered.length ? registered : [{}];
  const all = cases
    .flatMap((combination) => themes.map((theme) => ({ case: combination, theme })))
    .filter((render) => Object.keys(render.case).length > 0 || Object.keys(render.theme).length > 0)
    .map((render) => ({
      ...render,
      label: `${options.state}[${[...Object.entries(render.case), ...Object.entries(render.theme)]
        .map(([name, value]) => `${name}=${String(value)}`)
        .join(',')}]`,
    }));

  const cap = options.cap ?? SWITCH_CASE_CAP;

  if (all.length <= cap) return { renders: all, total: all.length, uncheckedTypes: [...uncheckedTypes] };

  const kept = new Set(pairwiseCasesOf(cases).map((combination) => JSON.stringify(combination)));
  const pairwise = all.filter((render) => kept.has(JSON.stringify(render.case)));

  return { renders: pairwise.slice(0, cap), total: all.length, uncheckedTypes: [...uncheckedTypes] };
};
