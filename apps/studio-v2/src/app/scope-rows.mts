import type { SketchScope } from './sketch.types.ts';

export type ScopeRow = {
  key: string;
  label: string;
  inputs: Record<string, unknown>;
  interaction: string | null;
  theme: SketchScope['theme'];
};

const INTERACTION_TOUCH = 'interaction:';

const valueTextOf = (value: unknown) => {
  const text = typeof value === 'object' && value !== null ? JSON.stringify(value) : String(value);

  return text.length > 40 || text.includes('\n') ? '…' : text;
};

/** One row per base form of a scoped round, at the interaction the scope touches, in the theme of the form's case. */
export const scopeRowsOf = ({ forms, touches }: SketchScope): ScopeRow[] => {
  const interaction =
    touches.find((touch) => touch.startsWith(INTERACTION_TOUCH))?.slice(INTERACTION_TOUCH.length) ?? null;

  return forms.map(({ inputs, theme }, index) => {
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
