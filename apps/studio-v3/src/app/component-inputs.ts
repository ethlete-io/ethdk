export type InputValue = string | boolean | number | null;

export type InputDefinition = { key: string } & (
  | { kind: 'text' | 'flag' | 'picture' | 'list' | 'event' }
  | { kind: 'theme' }
  | { kind: 'state'; choices: readonly string[] }
  | { kind: 'value'; valueType?: 'number' }
);

export type InputAtUse = { value?: InputValue } | { reason: 'expression' | 'locked' };
/** The values a drawn component got from its page, by input; an input with a value no field can hold is missing. */
export type ShownInputs = Record<string, { value?: InputValue }>;
/** One place of a component on a page; `component` is null when a block before it makes its number unsure. */
export type InputUse = {
  sectionId: string | null;
  only?: string;
  component: { id: string; at: number } | null;
  values: Record<string, InputAtUse>;
};
type InputKind =
  | { kind: Exclude<InputDefinition['kind'], 'state' | 'value' | 'theme'> }
  | { kind: 'state'; choices: readonly { value: string; label: string }[] }
  | { kind: 'value'; valueType?: 'number' };

export type InputField = { key: string; label: string } & InputKind &
  (
    | { editable: true; startValue?: InputValue; value?: InputValue }
    | { editable: false; reason: 'list' | 'event' | 'expression' | 'locked' }
  );

export type InputTrial = { startUse: InputUse | null; fields: readonly InputField[] };

const labelOf = (name: string) => {
  const words = name
    .replace(/([\p{Lu}])([\p{Lu}][\p{Ll}])/gu, '$1 $2')
    .replace(/([\p{Ll}\d])(\p{Lu})/gu, '$1 $2')
    .replace(/(\p{L})(\d)/gu, '$1 $2')
    .replace(/[_-]+/gu, ' ')
    .trim();

  return words ? words.replace(/^./u, (first) => first.toLocaleUpperCase('de')) : name;
};

const accepts = (field: InputField, value: InputValue) => {
  switch (field.kind) {
    case 'text':
    case 'picture':
      return typeof value === 'string';
    case 'flag':
      return typeof value === 'boolean';
    case 'state':
      return field.choices.some((choice) => choice.value === value);
    case 'value':
      if (field.valueType === 'number') return typeof value === 'number' && Number.isFinite(value);

      return value === null || typeof value === 'string' || typeof value === 'boolean' || Number.isFinite(value);
    default:
      return false;
  }
};

const choicesOf = (values: readonly string[]) => values.map((value) => ({ value, label: labelOf(value) }));

const inputKindOf = (definition: InputDefinition, themes: readonly string[] = []): InputKind => {
  if (definition.kind === 'state') return { kind: 'state', choices: choicesOf(definition.choices) };

  return definition.kind === 'theme' ? { kind: 'state', choices: choicesOf(themes) } : definition;
};

const fieldOf = (
  definition: InputDefinition,
  { start = { reason: 'expression' }, shown }: { start?: InputAtUse; shown?: { value?: InputValue } },
): InputField => {
  const { key } = definition;
  const label = labelOf(key);
  const field = { ...inputKindOf(definition), key, label };
  if (definition.kind === 'list' || definition.kind === 'event')
    return { ...field, editable: false, reason: definition.kind };
  const isLocked = 'reason' in start && (start.reason === 'locked' || !shown);
  if (isLocked) return { ...field, editable: false, reason: start.reason };
  const drawn = shown?.value;
  const isDrawn = drawn !== undefined && accepts({ ...field, editable: true }, drawn);
  const value = 'reason' in start || isDrawn ? drawn : start.value;
  const editable: InputField = { ...field, editable: true, startValue: value, value };
  if ('reason' in start && value !== undefined && value !== null && !accepts(editable, value))
    return { ...field, editable: false, reason: start.reason };

  return editable;
};

/** The inputs of a component with the values of one place: the first that every device draws, else the first. `shown` holds what the drawn place really got; it wins, since another place stands in when that one is not to be seen. */
export const componentInputsOf = (
  component: { inputFields?: readonly InputDefinition[]; inputUses?: readonly InputUse[] } | null | undefined,
  shown: ShownInputs = {},
): InputTrial => {
  const uses = component?.inputUses ?? [];
  const startUse = uses.find(({ only, component: place }) => !only && place) ?? uses[0] ?? null;

  return {
    startUse,
    fields: (component?.inputFields ?? []).map((field) =>
      fieldOf(field, { start: startUse?.values[field.key], shown: shown[field.key] }),
    ),
  };
};

/** The inputs of an SDK component as the frames in `shown` draw it: one that no frame reports is left out, one whose value differs between them starts empty. `themes` are the names of the colours the app registered. */
export const sdkInputsOf = (
  definitions: readonly InputDefinition[],
  { shown, themes }: { shown: readonly ShownInputs[]; themes: readonly string[] },
): InputTrial => ({
  startUse: null,
  fields: definitions.flatMap((definition): InputField[] => {
    const { key } = definition;
    const drawn = shown.flatMap((inputs) => inputs[key] ?? []);
    const kind = inputKindOf(definition, themes);
    if (!drawn.length || (kind.kind === 'state' && !kind.choices.length)) return [];
    const field: InputField = { ...kind, key, label: labelOf(key), editable: true };
    const value = drawn[0]?.value;
    const isShared = value !== undefined && drawn.every((one) => one.value === value) && accepts(field, value);

    return [isShared ? { ...field, startValue: value, value } : field];
  }),
});

export const setInputValue = (trial: InputTrial, { key, value }: { key: string; value: InputValue }): InputTrial => {
  const field = trial.fields.find((one) => one.key === key);
  if (!field?.editable || !accepts(field, value) || field.value === value) return trial;

  return { ...trial, fields: trial.fields.map((one) => (one === field ? { ...field, value } : one)) };
};

const isChanged = (field: InputField) => field.editable && field.value !== field.startValue;

export const inputValuesChanged = (trial: InputTrial) => trial.fields.some(isChanged);

/** The errors the agent may hear of: none while a tried value may be their cause, all once the page's own values are back. */
export const errorsBesideTrial = <T>(errors: readonly T[], trial: InputTrial | null): T[] =>
  trial && inputValuesChanged(trial) ? [] : [...errors];

/** The values that differ from the start, by input: all else stays as the page sets it. */
export const changedInputValues = (trial: InputTrial): Record<string, InputValue> =>
  Object.fromEntries(
    trial.fields.flatMap((field) =>
      field.editable && isChanged(field) && field.value !== undefined ? [[field.key, field.value]] : [],
    ),
  );

/** The fields a person can try out. */
export const triedFieldsOf = (trial: InputTrial | null) => (trial?.fields ?? []).filter((field) => field.editable);

/** The trial with `values` set, as far as its inputs still take them. */
export const triedWith = (trial: InputTrial, values: Readonly<Record<string, InputValue>>) =>
  Object.entries(values).reduce((next, [key, value]) => setInputValue(next, { key, value }), trial);

/** The product's pictures as values of an input that names one, written the way `start` writes its own; empty when `start` names none. */
export const pictureChoicesOf = (
  start: InputValue | undefined,
  images: readonly { id: string; label: string; file: string | null }[],
) => {
  if (typeof start !== 'string') return [];
  const nameOf = (file: string | null) => file?.split('/').at(-1) ?? null;
  const filed = images.find(({ file }) => nameOf(file) && start.endsWith(nameOf(file) ?? ''));
  if (filed) {
    const lead = start.slice(0, -(nameOf(filed.file) ?? '').length);

    return images.flatMap(({ id, file, label }) => (file ? [{ value: lead + nameOf(file), label: label || id }] : []));
  }

  return images.some(({ id }) => id === start)
    ? images.map(({ id, label }) => ({ value: id, label: label || id }))
    : [];
};
