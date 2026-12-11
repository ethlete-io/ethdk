import { parseTemplate, TmplAstBoundText, TmplAstElement, type TmplAstNode, TmplAstText } from '@angular/compiler';
import { switchesOfSource } from './page-drawings.mts';
import { templatesOf } from './source-css.mts';
import { nestedOf } from './sub-sketch-candidates.mts';

export type DeadControl = {
  label: string;
  line: number | null;
  hasTarget: boolean;
  problem: string | null;
  missingAsyncStates: string[];
};

const CONTROL_ROLES = new Set([
  'button',
  'link',
  'tab',
  'switch',
  'checkbox',
  'radio',
  'option',
  'menuitem',
  'menuitemcheckbox',
  'menuitemradio',
  'treeitem',
]);
const BUTTON_INPUT_TYPES = new Set(['button', 'submit', 'reset', 'image']);
const BEHAVIOUR_DIRECTIVE =
  /^(?:et|cdk|mat)[A-Z]\w*(?:Trigger|TriggerFor|Toggle|Toggletip|Close|Dismiss|Remove|Reset|Submit|Next|Previous|Back|Action|Accept|Option|Item|Node|Cell|Checkbox|Switch|CopyButton)$/u;
const NATIVE_COMMANDS = new Set(['popovertarget', 'popoverTarget', 'commandfor', 'commandFor']);
const NO_EFFECT_HANDLER = /^\s*(?:\$event\s*\.\s*(?:preventDefault|stopPropagation)\s*\(\s*\)\s*;?\s*)*$/u;
const ASYNC_VERB =
  /(?:^|[^\p{L}])(?:laden|nachladen|hochladen|senden|absenden|abschicken|speichern|load|send|save|submit|upload)(?![\p{L}])/iu;
const ASYNC_HANDLER = /\b(?:load|fetch|send|save|submit|upload)\w*\s*\(/iu;
const ASYNC_STATES = [
  { name: 'lädt', pattern: /^(?:loading|lädt|laden|pending|busy|sending|saving|uploading)$/iu },
  { name: 'geladen', pattern: /^(?:loaded|geladen|success|succeeded|done|sent|saved|gesendet|gespeichert|result)$/iu },
  { name: 'Fehler', pattern: /^(?:error|errored|failed|failure|fehler)$/iu },
] as const;

const CONSUMER_ACTION = /export\s+const\s+consumerAction\s*=\s*(['"`])\s*\S[\s\S]*?\1/u;

const attributeOf = (element: TmplAstElement, name: string) =>
  element.attributes.find((attribute) => attribute.name === name)?.value;

const hasBinding = (element: TmplAstElement, name: string) =>
  [...element.attributes, ...element.inputs].some((binding) => binding.name === name);

const isControl = (element: TmplAstElement) => {
  if (element.name.includes('-') || element.name.startsWith(':')) return false;

  const role = attributeOf(element, 'role');
  if (role !== undefined) return CONTROL_ROLES.has(role);
  if (element.name === 'button') return true;
  if (element.name === 'a') return true;
  if (element.name === 'input') return BUTTON_INPUT_TYPES.has(attributeOf(element, 'type') ?? '');

  return false;
};

const isDisabled = (element: TmplAstElement) =>
  hasBinding(element, 'disabled') || attributeOf(element, 'aria-disabled') === 'true';

const linkOf = (element: TmplAstElement) => {
  if (hasBinding(element, 'routerLink')) return true;

  const href = attributeOf(element, 'href');
  if (href !== undefined) return href.trim() !== '' && href.trim() !== '#';

  return element.inputs.some((input) => input.name === 'href');
};

const handlersOf = (element: TmplAstElement) =>
  element.outputs
    .map((output) => (output.handler as { source?: string | null }).source ?? '')
    .filter((handler) => !NO_EFFECT_HANDLER.test(handler));

const textOf = (element: TmplAstElement): string => {
  const parts: string[] = [];
  const visit = (node: TmplAstNode) => {
    if (node instanceof TmplAstText) parts.push(node.value);
    else if (node instanceof TmplAstBoundText) parts.push((node.value as { source?: string | null }).source ?? '');
    else for (const child of nestedOf(node)) visit(child);
  };

  for (const child of element.children) visit(child);

  const text = parts.join(' ').replace(/\s+/gu, ' ').trim();
  const name = attributeOf(element, 'aria-label') ?? attributeOf(element, 'title') ?? attributeOf(element, 'value');

  return text || name || '';
};

const unreadSignalsOf = (handlers: string[], source: string) =>
  handlers.flatMap((handler) =>
    [...handler.matchAll(/\b([\w$]+)\s*\.\s*(?:set|update)\s*\(/gu)]
      .map(([, name = '']) => name)
      .filter((name) => !new RegExp(`(?<![\\w$])${name.replace(/\$/gu, '\\$')}\\s*\\(\\s*\\)`, 'u').test(source)),
  );

const switchWordsOf = (source: string) => {
  try {
    const switches = switchesOfSource(source) ?? {};

    return Object.entries(switches).flatMap(([key, values]) => [key, ...values.map(String)]);
  } catch {
    return [];
  }
};

const actionMarkerProblemOf = (marker: string, source: string) => {
  const [kind, name] = marker.includes(':') ? marker.split(':', 2) : ['state', marker];

  if (!name?.trim()) return `data-et-action="${marker}" nennt kein Ziel`;
  if (kind === 'opens' || kind === 'emit') return null;
  if (kind !== 'state') return `data-et-action="${marker}" kennt nur <zustand>, emit:<ausgang> oder opens:<teil>`;

  return switchWordsOf(source).includes(name)
    ? null
    : `data-et-action="${marker}" nennt den Zustand ${name}, den kein Schalter (export const switches) hat`;
};

type Visited = { element: TmplAstElement; form: TmplAstElement | null; offset: number | null };

const controlsIn = (source: string): Visited[] => {
  const found: Visited[] = [];
  const visit = (nodes: TmplAstNode[], form: TmplAstElement | null, offset: number | null) => {
    for (const node of nodes) {
      if (node instanceof TmplAstElement && isControl(node)) found.push({ element: node, form, offset });

      const inForm = node instanceof TmplAstElement && node.name === 'form' ? node : form;
      visit(nestedOf(node), inForm, offset);
    }
  };

  for (const template of templatesOf(source)) {
    const { nodes, errors } = parseTemplate(template, 'direction.component.ts');
    const at = source.indexOf(template);

    if (!errors?.length) visit(nodes, null, at < 0 ? null : source.slice(0, at).split('\n').length - 1);
  }

  return found;
};

const formSubmitsOf = (form: TmplAstElement | null) =>
  !!form &&
  (form.outputs.some(({ name }) => name === 'ngSubmit' || name === 'submit') ||
    hasBinding(form, 'action') ||
    hasBinding(form, 'formGroup'));

const isAsync = (element: TmplAstElement, label: string, handlers: string[]) =>
  element.name !== 'a' && (ASYNC_VERB.test(label) || handlers.some((handler) => ASYNC_HANDLER.test(handler)));

/**
 * The controls a part draws without a target: a button, link or control role with no link, no effect-bearing
 * handler, no SDK behaviour directive and no `data-et-action`, and a control that starts async work without the
 * loading, loaded and error states. Empty when the part exports a non-empty `consumerAction`.
 */
export const deadControlsOf = (source: string): DeadControl[] => {
  if (CONSUMER_ACTION.test(source)) return [];

  const states = switchWordsOf(source);

  return controlsIn(source).flatMap(({ element, form, offset }): DeadControl[] => {
    if (isDisabled(element)) return [];

    const label = textOf(element);
    const handlers = handlersOf(element);
    const marker = attributeOf(element, 'data-et-action');
    const type = attributeOf(element, 'type');
    const submits = (type === 'submit' || type === 'reset' || (element.name === 'button' && !type)) && !!form;
    const hasTarget =
      linkOf(element) ||
      handlers.length > 0 ||
      marker !== undefined ||
      (submits && formSubmitsOf(form)) ||
      [...element.attributes, ...element.inputs].some(
        ({ name }) => BEHAVIOUR_DIRECTIVE.test(name) || NATIVE_COMMANDS.has(name),
      );
    const unread = unreadSignalsOf(handlers, source);
    const problem =
      marker !== undefined
        ? actionMarkerProblemOf(marker, source)
        : handlers.length && unread.length === handlers.length
          ? `setzt ${unread.join(', ')}, liest es aber nirgends`
          : null;
    const missingAsyncStates = isAsync(element, label, handlers)
      ? ASYNC_STATES.filter(({ pattern }) => !states.some((word) => pattern.test(word))).map(({ name }) => name)
      : [];

    if (hasTarget && !problem && !missingAsyncStates.length) return [];

    return [
      {
        label: label || element.name,
        line: offset === null ? null : offset + element.sourceSpan.start.line + 1,
        hasTarget,
        problem,
        missingAsyncStates,
      },
    ];
  });
};

const controlNameOf = ({ label, line }: DeadControl) => `„${label}“${line === null ? '' : ` (Z. ${line})`}`;

/** The ready message for one dead control of direction `key`. */
export const deadControlMessageOf = (key: string, control: DeadControl) => {
  const parts = [
    ...(control.hasTarget
      ? []
      : [
          'hat kein Ziel - gib ihm einen Link (href, routerLink), einen Zustand ((click) setzt ein Signal, das die ' +
            'Vorlage liest), ein Ereignis nach außen ((click)="x.emit()") oder data-et-action="opens:<teil>"',
        ]),
    ...(control.problem ? [control.problem] : []),
    ...(control.missingAsyncStates.length
      ? [
          `startet etwas Asynchrones und braucht die Zustände ${control.missingAsyncStates.join(', ')} - zeichne sie ` +
            "als Werte eines Schalters, z. B. export const switches = { load: ['idle', 'loading', 'loaded', 'error'] } as const",
        ]
      : []),
  ];

  return (
    `Richtung ${key}: ${controlNameOf(control)} ${parts.join('; ')}. ` +
    "Verdrahtet erst die App den Klick: export const consumerAction = '<Grund>'."
  );
};
