import {
  parseTemplate,
  TmplAstBoundText,
  TmplAstElement,
  TmplAstForLoopBlock,
  type TmplAstNode,
  TmplAstText,
} from '@angular/compiler';
import { templatesOf } from './source-css.mts';
import { classOf, nestedOf } from './sub-sketch-candidates.mts';

type ControlKind = 'select' | 'input' | 'textarea' | 'choice' | 'checkbox' | 'radio' | 'switch';

export type ControlPart = { kind: ControlKind; label: string; tags: string; importLine: string };

type SdkExportName = { className: string | null };

const CONTROL_SPECS: { kind: ControlKind; label: string; tags: string; classes: string[] }[] = [
  {
    kind: 'select',
    label: 'select / dropdown menu',
    tags: '<et-select> with <et-select-option>, inside <et-form-field>',
    classes: ['FormFieldComponent', 'SelectComponent', 'SelectOptionComponent'],
  },
  {
    kind: 'input',
    label: 'text and search input',
    tags: '<et-input> inside <et-form-field>',
    classes: ['FormFieldComponent', 'InputComponent'],
  },
  {
    kind: 'textarea',
    label: 'multi-line input',
    tags: '<et-textarea> inside <et-form-field>',
    classes: ['FormFieldComponent', 'TextareaComponent'],
  },
  {
    kind: 'choice',
    label: 'choice among a few options (segmented or chip filter)',
    tags: '<et-segmented-button-group> with <et-segmented-button>, or <et-chip>',
    classes: ['SegmentedButtonGroupComponent', 'SegmentedButtonComponent', 'ChipComponent'],
  },
  { kind: 'checkbox', label: 'checkbox', tags: '<et-checkbox>', classes: ['CheckboxComponent'] },
  {
    kind: 'radio',
    label: 'radio group',
    tags: '<et-radio-group> with <et-radio>',
    classes: ['RadioGroupComponent', 'RadioComponent'],
  },
  { kind: 'switch', label: 'switch', tags: '<et-switch>', classes: ['SwitchComponent'] },
];

const IMPORT_FROM = '@ethlete/components';

/** The control parts the installed `@ethlete/components` exports, each with the tags to draw and the import. */
export const controlPartsOf = (exported: readonly SdkExportName[]): ControlPart[] => {
  const names = new Set(exported.map(({ className }) => className));

  return CONTROL_SPECS.filter(({ classes }) => classes.every((name) => names.has(name))).map(
    ({ kind, label, tags, classes }) => ({
      kind,
      label,
      tags,
      importLine: `import { ${classes.join(', ')} } from '${IMPORT_FROM}'`,
    }),
  );
};

/** One line per control part: what it is for, the tags to draw and the import. */
export const controlPartLinesOf = (parts: readonly ControlPart[]): string[] =>
  parts.length
    ? [
        `Controls of the base (${IMPORT_FROM}): draw a select, input, choice group, checkbox, radio or switch with these ` +
          'parts, never a native <select>/<input> or a group of buttons you style yourself:',
        ...parts.map(({ label, tags, importLine }) => `  ${label}: ${tags}; ${importLine}`),
      ]
    : [];

const TEXT_INPUT_TYPES = new Set(['', 'text', 'search', 'email', 'tel', 'url', 'number']);
const PRESSED_ATTRIBUTES = new Set(['aria-pressed', 'aria-selected', 'aria-checked']);
const TEXT_TRIANGLE = /[▼▾▿⌄▴▲]/u;

const isSdkDirectiveOwner = (element: TmplAstElement) =>
  [...element.attributes, ...element.inputs].some(({ name }) => /^et[A-Z-]/u.test(name));

const typeOf = (element: TmplAstElement) =>
  element.attributes
    .find(({ name }) => name === 'type')
    ?.value.trim()
    .toLowerCase() ?? '';

const holdsTextTriangle = (element: TmplAstElement) =>
  element.children.some(
    (child) =>
      (child instanceof TmplAstText && TEXT_TRIANGLE.test(child.value)) ||
      (child instanceof TmplAstBoundText && TEXT_TRIANGLE.test(JSON.stringify(child.value))),
  );

const isPressable = (element: TmplAstElement) =>
  [...element.attributes, ...element.inputs].some(({ name }) => PRESSED_ATTRIBUTES.has(name));

type Visited = { element: TmplAstElement; inLoop: boolean };

const elementsOf = (source: string): Visited[] => {
  const found: Visited[] = [];
  const visit = (nodes: TmplAstNode[], inLoop: boolean) => {
    for (const node of nodes) {
      if (node instanceof TmplAstElement) found.push({ element: node, inLoop });

      visit(nestedOf(node), inLoop || node instanceof TmplAstForLoopBlock);
    }
  };

  for (const template of templatesOf(source)) {
    const { nodes, errors } = parseTemplate(template, 'direction.component.ts');

    if (!errors?.length) visit(nodes, false);
  }

  return found;
};

const NATIVE_SELECT_ALIKE = new Set(['button', 'span', 'div', 'a']);

/** The control kinds a template draws by hand while the base has a part for them, each with what was found. */
export const handBuiltControlsOf = (source: string): Map<ControlKind, string[]> => {
  const found = new Map<ControlKind, string[]>();
  const note = (kind: ControlKind, what: string) => found.set(kind, [...new Set([...(found.get(kind) ?? []), what])]);
  const elements = elementsOf(source).filter(({ element }) => !isSdkDirectiveOwner(element));
  const pressedByClass = new Map<string, number>();

  for (const { element, inLoop } of elements) {
    const type = typeOf(element);

    if (element.name === 'select') note('select', '<select>');
    else if (element.name === 'textarea') note('textarea', '<textarea>');
    else if (element.name === 'input' && TEXT_INPUT_TYPES.has(type))
      note('input', `<input${type ? ` type="${type}"` : ''}>`);
    else if (element.name === 'input' && type === 'checkbox') note('checkbox', '<input type="checkbox">');
    else if (element.name === 'input' && type === 'radio') note('radio', '<input type="radio">');
    else if (NATIVE_SELECT_ALIKE.has(element.name) && holdsTextTriangle(element))
      note('select', `<${element.name}> with a text triangle`);

    const name = classOf(element);

    if (NATIVE_SELECT_ALIKE.has(element.name) && isPressable(element) && name) {
      pressedByClass.set(name, (pressedByClass.get(name) ?? 0) + (inLoop ? 2 : 1));
    }
  }

  for (const [name, count] of pressedByClass) if (count >= 2) note('choice', `.${name} buttons`);

  return found;
};

/** One German hint per control kind a direction hand-builds although the base has the part. */
export const controlMessagesOf = (key: string, source: string, parts: readonly ControlPart[]): string[] => {
  const found = handBuiltControlsOf(source);

  return parts.flatMap(({ kind, tags, importLine }) => {
    const what = found.get(kind);

    return what
      ? [
          `Richtung ${key}: ${what.join(', ')} ist ein nachgebautes Bedienelement - die Basis hat dafür ${tags} ` +
            `(${importLine}).`,
        ]
      : [];
  });
};
