const ACTION_ATTRIBUTE = /\sdata-et-action\s*=\s*(?:"([^"]*)"|'([^']*)')/gu;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

/** The sorted, distinct `data-et-action` values of a markup string. */
export const actionKeysOfMarkup = (markup: string) =>
  [
    ...new Set(
      [...markup.matchAll(ACTION_ATTRIBUTE)].map((match) => (match[1] ?? match[2] ?? '').trim()).filter(Boolean),
    ),
  ].sort((a, b) => a.localeCompare(b));

export const declaredActionsOf = async (definition: unknown): Promise<string[]> => {
  if (!isRecord(definition) || typeof definition['render'] !== 'function' || !isRecord(definition['states'])) return [];

  const render = definition['render'] as (props: unknown) => unknown;
  const keys = new Set<string>();

  for (const props of Object.values(definition['states'])) {
    const drawn = await render(props);

    if (isRecord(drawn) && typeof drawn['body'] === 'string')
      for (const key of actionKeysOfMarkup(drawn['body'])) keys.add(key);
  }

  return [...keys].sort((a, b) => a.localeCompare(b));
};
