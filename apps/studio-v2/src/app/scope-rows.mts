import type { SketchScope } from './sketch.types.ts';

export type ScopeRow = {
  key: string;
  label: string;
  inputs: Record<string, unknown>;
  interaction: string | null;
  theme: SketchScope['theme'];
};

const INTERACTION_TOUCH = 'interaction:';

export const valueTextOf = (value: unknown, long = '…') => {
  const text = typeof value === 'object' && value !== null ? JSON.stringify(value) : String(value);

  return text.length > 40 || text.includes('\n') ? long : text;
};

/** The interaction state a scope's note touches, null when it touches none. */
export const scopeInteractionOf = ({ touches }: SketchScope) =>
  touches.find((touch) => touch.startsWith(INTERACTION_TOUCH))?.slice(INTERACTION_TOUCH.length) ?? null;

/** One row per base form of a scoped round, at the interaction the scope touches, in the theme of the form's case. */
export const scopeRowsOf = (scope: SketchScope): ScopeRow[] => {
  const interaction = scopeInteractionOf(scope);

  return scope.forms.map(({ inputs, theme }, index) => {
    const entries = Object.entries(inputs);

    return {
      key: String(index),
      label: entries.length
        ? entries.map(([key, value]) => `${key}=${valueTextOf(value)}`).join(', ')
        : 'ohne Eingaben',
      inputs,
      interaction,
      theme,
    };
  });
};
