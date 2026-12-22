import {
  BindingType,
  parseTemplate,
  TmplAstElement,
  TmplAstRecursiveVisitor,
  tmplAstVisitAll,
} from '@angular/compiler';
import { ALLOWED_ATTRIBUTES } from '../src/app/free-section.ts';
import { headlessOf, sdkPartRowOf } from '../src/app/sdk-parts.ts';
import { isAssetId } from '../src/app/studio-image.ts';
import { isSdkHost } from './sdk-hosts.mjs';
import { STUDIO_ELEMENT_HELPERS } from './studio-part-markup.mjs';

const PART_TAG = 'studio-part';
const ANGULAR_TAGS = new Set(['ng-template', 'ng-container', 'ng-content']);

/** The `studio-*` elements Studio renders; any other `studio-*` tag is unknown. */
const HANDLED_STUDIO_TAGS = Object.keys(ALLOWED_ATTRIBUTES);

const REPEAT_TAG = 'studio-repeat';
const FIELD_TAG = 'studio-field';
const FIELD_NAME = /^[A-Za-z][A-Za-z0-9]*$/u;

const BAUSTEIN_ATTRIBUTE = /^studio-(element|component)-([a-z0-9-]+)$/u;

const PENDING_STUDIO_TAGS = HANDLED_STUDIO_TAGS.filter(
  (tag) => tag !== PART_TAG && tag !== REPEAT_TAG && tag !== FIELD_TAG && !Object.hasOwn(STUDIO_ELEMENT_HELPERS, tag),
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

/** @param {unknown[]} nodes */
const pictureRefusalsOf = (nodes) => {
  const lines = new Set();
  walk(nodes, (element) => {
    if (element.name !== 'studio-media' || staticAttributeOf(element, 'kind')?.value.trim() === 'video') return;
    if (element.inputs.some(({ name }) => name === 'asset') || staticAttributeOf(element, 'field')) return;
    const asset = staticAttributeOf(element, 'asset')?.value.trim();
    if (!asset) lines.add('<studio-media>: ein Bild braucht "asset" (eine id) oder "[asset]"');
    else if (!isAssetId(asset)) lines.add(`<studio-media>: asset "${asset}" ist keine id (a-z, 0-9, -)`);
  });

  return [...lines];
};

/** @typedef {{ fields: Record<string, string>; images: string[] }} DataSetShape */

/** @param {unknown[]} nodes @param {Record<string, DataSetShape> | null} sets */
const repeatRefusalsOf = (nodes, sets) => {
  const lines = new Set();
  /** @param {TmplAstElement} element @param {string} field @param {{ set: string; shape?: DataSetShape } | null} repeat @param {boolean} image */
  const readField = (element, field, repeat, image) => {
    if (!repeat)
      return lines.add(`<${element.name} ${image ? 'field' : 'name'}="${field}"> steht nur in einem <${REPEAT_TAG}>`);
    if (!FIELD_NAME.test(field)) return lines.add(`<${element.name}>: "${field}" ist kein Feldname (a-z, A-Z, 0-9)`);
    if (!repeat.shape) return;
    if (!Object.hasOwn(repeat.shape.fields, field)) {
      lines.add(`<${REPEAT_TAG} set="${repeat.set}"> liest das Feld "${field}", data/${repeat.set}.json hat es nicht`);
    } else if (image && !repeat.shape.images.includes(field)) {
      lines.add(
        `<${REPEAT_TAG} set="${repeat.set}"> zeigt das Feld "${field}" als Bild, data/${repeat.set}.json führt es nicht unter "images"`,
      );
    }
  };
  /** @param {unknown[]} list @param {{ set: string; shape?: DataSetShape } | null} repeat */
  const visitAll = (list, repeat) =>
    tmplAstVisitAll(
      new (class extends TmplAstRecursiveVisitor {
        /** @override @param {TmplAstElement} element */
        visitElement(element) {
          if (element.name === REPEAT_TAG) {
            const set = staticAttributeOf(element, 'set')?.value.trim() ?? '';
            if (repeat) lines.add(`<${REPEAT_TAG}> darf nicht in einem <${REPEAT_TAG}> stehen`);
            else if (!isAssetId(set)) lines.add(`<${REPEAT_TAG}>: set "${set}" ist keine id (a-z, 0-9, -)`);
            else if (!element.endSourceSpan) lines.add(`<${REPEAT_TAG} set="${set}"> braucht ein schließendes Tag`);
            else if (sets && !Object.hasOwn(sets, set)) {
              lines.add(`<${REPEAT_TAG}> wiederholt den Datensatz "${set}", es fehlt data/${set}.json`);
            }
            const here = { set, shape: sets && Object.hasOwn(sets, set) ? sets[set] : undefined };
            for (const name of repeat ? [] : ['by', 'label']) {
              const field = staticAttributeOf(element, name)?.value.trim();
              if (field) readField(element, field, here, false);
            }
            visitAll(element.children, repeat ?? here);

            return;
          }
          if (element.name === FIELD_TAG) {
            const name = staticAttributeOf(element, 'name')?.value.trim() ?? '';
            if (element.children.length)
              lines.add(`<${FIELD_TAG} name="${name}"> bleibt leer: ${FIELD_TAG} zeigt den Wert der Zeile`);
            else readField(element, name, repeat, false);

            return;
          }
          const field = element.name === 'studio-media' ? staticAttributeOf(element, 'field')?.value.trim() : '';
          if (field) readField(element, field, repeat, true);
          super.visitElement(element);
        }
      })(),
      /** @type {any} */ (list),
    );
  visitAll(nodes, null);

  return [...lines];
};

/** @param {unknown[]} nodes @param {{ attribute: string; tag: string | null }[]} bausteine */
const bausteinRefusalsOf = (nodes, bausteine) => {
  const lines = new Set();
  walk(nodes, (element) => {
    for (const { name } of [...element.attributes, ...element.inputs]) {
      const [, kind, id] = BAUSTEIN_ATTRIBUTE.exec(name) ?? [];
      if (!kind) continue;
      const known = bausteine.find((candidate) => candidate.attribute === name);
      const folder = `${kind}s/${id}`;
      if (!known) lines.add(`<${element.name} ${name}>: es fehlt der Baustein ${folder}/${id}.html`);
      else if (known.tag && known.tag !== element.name) {
        lines.add(`<${element.name} ${name}>: der Baustein ${folder} steht nur auf <${known.tag}>`);
      }
    }
  });

  return [...lines];
};

/**
 * The refusals of a design template before it renders, each one line for the frame and the agent: custom tags no SDK
 * selector matches, `studio-*` tags Studio does not handle, and, with `kindOf` (see `partKindsOf`), `studio-part`s with
 * an unknown ref, a part `expanded` (the template after `expandStudioParts`) still holds because its row breaks, and,
 * with `free`, a part outside every `data-section`; a picture without an asset; a `studio-repeat` or `studio-field` Studio cannot expand and, with
 * `sets` (the product's data sets by id), a repeat over a missing set or a field its set lacks. With
 * `bausteine` (see `bausteineIn`), a Baustein attribute without a folder or on another tag. Empty when `html` does
 * not parse: the parse error is its own line.
 */
export function designRefusalsOf(
  html,
  file,
  { kindOf = null, expanded = html, free = false, sets = null, bausteine = null } = {},
) {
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
  if (bausteine) refusals.push(...bausteinRefusalsOf(rendered, bausteine));
  refusals.push(...pictureRefusalsOf(original));
  refusals.push(...repeatRefusalsOf(rendered, sets));

  return refusals;
}
