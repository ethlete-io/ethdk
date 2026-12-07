import { DesignThemes } from '../design-config';
import { SwitchCase, switchCombinationsOf, SwitchValue } from './switch-combinations';

export const SWITCH_CASES_CAPPED = 'SWITCH-CASES-CAPPED';

/** The most switch case renders the checker draws of one part; the rest are reported as not checked. */
export const SWITCH_CASE_CAP = 512;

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

/**
 * The renders the checker draws of a part beyond its states: every possible case of its `switches` under every
 * registered theme, merged over the props of `state`. Studio draws the states only.
 */
export const switchCaseRendersOf = (options: {
  state: string;
  definition: { switches?: unknown; impossible?: unknown };
  themes?: DesignThemes | null;
  cap?: number;
}): { renders: SwitchCaseRender[]; total: number } => {
  const { cases } = switchCombinationsOf(switchedOf(options.definition));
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

  return { renders: all.slice(0, options.cap ?? SWITCH_CASE_CAP), total: all.length };
};
