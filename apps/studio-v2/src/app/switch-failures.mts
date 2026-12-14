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

const LOAD_FAILURE = 'zeigt statt des Teils einen Fehler: ';

/** The failure a cell reports when it shows `error` instead of the part. */
export const loadFailureOf = (error: string) => `${LOAD_FAILURE}${error}`;

export const isLoadFailure = (failure: string) => failure.startsWith(LOAD_FAILURE);

const DOCS_LINK = /\s*Find more at https?:\/\/\S+/gu;

/** A render error in German: the part, the input, the remedy. Angular's English text and docs link never show. */
export const germanRenderErrorOf = (
  error: unknown,
  part: string,
  host?: { label: string; part: string; ownsInput: (input: string) => boolean } | null,
) => {
  const text = (error instanceof Error ? error.message : String(error)).replace(/^Error:\s*/u, '');
  const required = /NG0950.*?Input "([^"]+)" is required/su.exec(text);

  if (required) {
    const owner = host && !host.ownsInput(required[1] ?? '') ? host : null;

    return (
      `${owner?.label ?? part}: Der Input ${required[1]} ist Pflicht, aber kein Fall liefert einen Wert. ` +
      `Verdrahte Beispieldaten (sample --part ${owner?.part ?? part} --input ${required[1]}) oder gib ihm einen Standardwert.`
    );
  }

  const unknown = /NG0303.*?set value of the '([^']+)' input/su.exec(text);

  if (unknown)
    return (
      `${part}: Der Input ${unknown[1]} wird gesetzt, ist aber kein input() der Komponente. Deklariere ihn mit ` +
      `input() oder entferne die Verdrahtung (sample --part ${part} --input ${unknown[1]} --remove).`
    );

  return `${part}: Die Komponente wirft beim Rendern: ${text.replace(DOCS_LINK, '').trim()}`;
};

/** `pages-continue-watching` -> `pages/continue-watching`; a key without a layer stays as it is. */
export const partOfSketch = (sketch: string) => sketch.replace(/^(foundations|components|elements|pages)-/u, '$1/');

const MAX_SENTENCE = 220;

/** The first line of a failure, without Angular's docs link and the `Error:` prefix, cut to one sentence-sized text. */
export const oneSentenceOf = (failure: string) => {
  const first =
    failure
      .replace(DOCS_LINK, '')
      .replace(/^Error:\s*/u, '')
      .split('\n')[0]
      ?.trim() ?? '';

  return first.length > MAX_SENTENCE ? `${first.slice(0, MAX_SENTENCE - 1).trimEnd()}…` : first;
};

/** What a failed cell says: the error in one sentence after the state of the drawing, else the state alone. */
export const failureLineOf = ({ error, renderedRoot }: { error: string | null; renderedRoot: boolean }) => {
  const state = renderedRoot ? 'Zeigt den letzten guten Stand' : 'Noch kein guter Stand';
  const sentence = error ? oneSentenceOf(error) : '';

  return sentence ? `${state}: ${sentence}` : `${state}, den Fehler bekommt der Designer.`;
};

/** The part and direction a host entry path belongs to: `.../sketches/pages-home/b/direction.component.ts` -> pages/home, b. */
export const hostPartOf = (entry: string) => {
  const sketch = /\/sketches\/([^/]+)\/([^/]+)\/[^/]+$/u.exec(entry);

  if (sketch) return { part: partOfSketch(sketch[1] ?? ''), direction: sketch[2] ?? null };

  const merged = /\/((?:foundations|components|elements|pages)\/[^/]+)\/[^/]+$/u.exec(entry);

  return merged ? { part: merged[1] ?? '', direction: null } : null;
};
