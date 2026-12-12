type SampleLabelOf = (value: unknown) => string | undefined;

/** A case value named for the designer: its sample label, else a short text; never the stringified object. */
export const caseValueLabelOf = (value: unknown, sampleLabelOf: SampleLabelOf) => {
  const sample = sampleLabelOf(value);

  if (sample !== undefined) return sample;
  if (typeof value === 'object' && value !== null) return Array.isArray(value) ? `${value.length} Einträge` : '…';

  return String(value);
};

export const switchLabelOf = (values: Record<string, unknown>, sampleLabelOf: SampleLabelOf) =>
  Object.entries(values)
    .map(([key, value]) => `${key}=${caseValueLabelOf(value, sampleLabelOf)}`)
    .join(', ');

const DOCS_LINK = /\s*Find more at https?:\/\/\S+/gu;

/** A render error in German: the part, the input, the remedy. Angular's English text and docs link never show. */
export const germanRenderErrorOf = (error: unknown, part: string) => {
  const text = (error instanceof Error ? error.message : String(error)).replace(/^Error:\s*/u, '');
  const required = /NG0950.*?Input "([^"]+)" is required/su.exec(text);

  if (required)
    return (
      `${part}: Der Input ${required[1]} ist Pflicht, aber kein Fall liefert einen Wert. ` +
      `Verdrahte Beispieldaten (sample --part ${part} --input ${required[1]}) oder gib ihm einen Standardwert.`
    );

  const unknown = /NG0303.*?set value of the '([^']+)' input/su.exec(text);

  if (unknown)
    return `${part}: Der Input ${unknown[1]} wird gesetzt, ist aber kein input() der Komponente. Deklariere ihn mit input() oder entferne die Verdrahtung.`;

  return `${part}: Die Komponente wirft beim Rendern: ${text.replace(DOCS_LINK, '').trim()}`;
};

/** `pages-continue-watching` -> `pages/continue-watching`; a key without a layer stays as it is. */
export const partOfSketch = (sketch: string) => sketch.replace(/^(foundations|components|elements|pages)-/u, '$1/');
