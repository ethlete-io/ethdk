import {
  BindingType,
  parseTemplate,
  TmplAstElement,
  TmplAstRecursiveVisitor,
  tmplAstVisitAll,
} from '@angular/compiler';
import { ALLOWED_ATTRIBUTES } from '../src/app/free-section.ts';
import { headlessOf, sdkPartRowOf } from '../src/app/sdk-parts.ts';
import { isSdkHost } from './sdk-hosts.mjs';
import { STUDIO_ELEMENT_HELPERS } from './studio-part-markup.mjs';

const PART_TAG = 'studio-part';
const ANGULAR_TAGS = new Set(['ng-template', 'ng-container', 'ng-content']);

/** The `studio-*` elements Studio renders on some path today (the free page site, the composed page); any other `studio-*` tag is unknown. */
export const HANDLED_STUDIO_TAGS = [...Object.keys(ALLOWED_ATTRIBUTES), 'studio-use', 'studio-prop'];

const PENDING_STUDIO_TAGS = HANDLED_STUDIO_TAGS.filter(
  (tag) => tag !== PART_TAG && !Object.hasOwn(STUDIO_ELEMENT_HELPERS, tag),
);

/** @param {TmplAstElement} element @param {string} name */
const staticAttributeOf = (element, name) => element.attributes.find((attribute) => attribute.name === name);

/** @param {unknown} node @returns {unknown[]} */
const childrenOf = (node) =>
  node && typeof node === 'object' && 'children' in node && Array.isArray(node.children) ? node.children : [];

/** @param {unknown[]} nodes @param {(element: TmplAstElement) => boolean} test @returns {boolean} */
const holds = (nodes, test) =>
  nodes.some((node) => (node instanceof TmplAstElement && test(node)) || holds(childrenOf(node), test));

/** @param {TmplAstElement} part */
const partErrorOf = (part, kindOf) => {
  const ref = staticAttributeOf(part, 'ref')?.value.trim();
  if (!ref) return '<studio-part> braucht ref="<Teil-ID>" als festen Text';
  const known = kindOf(ref);
  if (!known) return `parts.json braucht einen Eintrag für das Teil "${ref}"`;
  if (holds(part.children, (element) => PENDING_STUDIO_TAGS.includes(element.name))) return null;
  const row = sdkPartRowOf(known.kind);
  const headless = row ? headlessOf(known.kind, known.tier) : undefined;
  if (headless) {
    const roles = Object.entries(headless.roles).map(
      ([name, role]) =>
        `${name} (${[role.place === 'host' ? 'direkt im Teil' : 'irgendwo im Teil', role.required ? 'genau einmal' : ''].filter(Boolean).join(', ')})`,
    );

    return `Teil "${ref}": die studio-role-Elemente passen nicht zu ${known.kind} mit "tier": "headless"; Rollen: ${roles.join(', ')}; jedes Rollen-Element braucht ein schließendes Tag`;
  }
  if (row?.shape === 'trigger') {
    return `Teil "${ref}": ${known.kind} öffnet seine Links, braucht also mindestens einen Link <a href="…"> als Kind und kein studio-Element und keine studio-role darin`;
  }

  return `Teil "${ref}": studio-role gibt es nur in einem Teil mit "tier": "headless"`;
};

/** @param {string} html @param {string} file */
const nodesOf = (html, file) => {
  const { nodes, errors } = parseTemplate(html, file, { preserveWhitespaces: false });

  return errors?.length ? null : nodes;
};

/** @param {unknown[]} nodes @param {(element: TmplAstElement, inSection: boolean) => void} visit */
const walk = (nodes, visit, inSection = false) => {
  tmplAstVisitAll(
    new (class extends TmplAstRecursiveVisitor {
      /** @override @param {TmplAstElement} element */
      visitElement(element) {
        const here =
          inSection ||
          Boolean(staticAttributeOf(element, 'data-section')) ||
          element.inputs.some((input) => input.name === 'data-section' && input.type === BindingType.Attribute);
        visit(element, here);
        walk(element.children, visit, here);
      }
    })(),
    /** @type {any} */ (nodes),
  );
};

/**
 * The refusals of a design template before it renders, each one line for the frame and the agent: custom tags no SDK
 * selector matches, `studio-*` tags Studio does not handle, and, with `kindOf` (see `partKindsOf`), `studio-part`s with
 * an unknown ref, a part `expanded` (the template after `expandStudioParts`) still holds because its row breaks, and,
 * with `free`, a part outside every `data-section`. Empty when `html` does not parse: the parse error is its own line.
 */
export function designRefusalsOf(html, file, { kindOf = null, expanded = html, free = false } = {}) {
  const original = nodesOf(html, file);
  const rendered = expanded === html ? original : nodesOf(expanded, file);
  if (!original || !rendered) return [];
  const refusals = [];
  const unknown = new Set();
  walk(rendered, (element) => {
    const name = element.name;
    if (name.startsWith(':') || ANGULAR_TAGS.has(name) || !name.includes('-')) return;
    if (name.startsWith('studio-') ? HANDLED_STUDIO_TAGS.includes(name) : isSdkHost(element)) return;
    unknown.add(name);
  });
  for (const name of [...unknown].sort()) {
    refusals.push(
      name.startsWith('studio-')
        ? `<${name}> ist kein Studio-Element: nimm eines von ${HANDLED_STUDIO_TAGS.join(', ')}`
        : `<${name}> ist kein SDK-Element: nimm einen Selektor aus @ethlete/components oder normales HTML`,
    );
  }
  if (kindOf) {
    const refs = new Set();
    walk(original, (element, inSection) => {
      if (element.name !== PART_TAG) return;
      const ref = staticAttributeOf(element, 'ref')?.value.trim();
      if (ref && !kindOf(ref)) refs.add(`parts.json braucht einen Eintrag für das Teil "${ref}"`);
      if (free && !inSection)
        refs.add(
          `<studio-part ref="${ref ?? ''}"> steht außerhalb jedes data-section-Abschnitts der Seite: setz es in einen Abschnitt mit data-section`,
        );
    });
    walk(rendered, (element) => {
      if (element.name !== PART_TAG) return;
      const error = partErrorOf(element, kindOf);
      if (error) refs.add(error);
    });
    refusals.push(...refs);
  }

  return refusals;
}
