import {
  BindingType,
  DomElementSchemaRegistry,
  parseTemplate,
  TmplAstRecursiveVisitor,
  tmplAstVisitAll,
} from '@angular/compiler';
import { ALLOWED_ATTRIBUTES } from '../src/app/free-section.ts';
import { isAssetId } from '../src/app/studio-image.ts';
import { onceByContent } from './by-content.mjs';
import { isSdkHost, sdkClasses, sdkHostOf, sdkRowTemplateOf } from './sdk-hosts.mjs';
import { classOf, inputsOf, membersOf } from './section-contract.mjs';

const ANGULAR_TAGS = new Set(['ng-template', 'ng-container', 'ng-content']);

/** The `studio-*` elements Studio renders; any other `studio-*` tag is unknown. */
const HANDLED_STUDIO_TAGS = Object.keys(ALLOWED_ATTRIBUTES);

const BAUSTEIN_ATTRIBUTE = /^studio-(element|component)-([a-z0-9-]+)$/u;

/** @param {import('@angular/compiler').TmplAstElement} element @param {string} name */
const staticAttributeOf = (element, name) => element.attributes.find((attribute) => attribute.name === name);

/** @param {string} html @param {string} file */
const nodesOf = (html, file) => {
  const { nodes, errors } = parseTemplate(html, file, { preserveWhitespaces: false });

  return errors?.length ? null : nodes;
};

/** @param {unknown[]} nodes @param {(element: TmplAstElement, inSection: boolean) => void} visit */
const walk = (nodes, visit, inSection = false) => {
  tmplAstVisitAll(
    new (class extends TmplAstRecursiveVisitor {
      /** @override @param {import('@angular/compiler').TmplAstElement} element */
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

const DOM = new DomElementSchemaRegistry();
/** Inputs of the directives `@angular/common` and `@angular/forms` export, which a page may import itself. */
const ANGULAR_INPUT = /^(?:ng[A-Z]|form[A-Z])/u;
const SDK_ATTRIBUTE = /^et(?:-|[A-Z])/u;
const STUDIO_SDK_LIKE = new Set(['etSheetTrigger']);

/** @param {string} a @param {string} b */
const distanceOf = (a, b) => {
  let row = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (const [i, char] of [...a].entries()) {
    const next = [i + 1];
    for (const [j, other] of [...b].entries()) {
      next.push(Math.min((next[j] ?? 0) + 1, (row[j + 1] ?? 0) + 1, (row[j] ?? 0) + (char === other ? 0 : 1)));
    }
    row = next;
  }

  return row.at(-1) ?? 0;
};

/** The one of `names` a mistyped `name` most likely means. @param {string} name @param {string[]} names */
const nearestOf = (name, names) => {
  const [best] = names
    .map((candidate) => ({ candidate, distance: distanceOf(name.toLowerCase(), candidate.toLowerCase()) }))
    .sort((a, b) => a.distance - b.distance);

  return best && best.distance <= (name.length < 6 ? 1 : 2) ? best.candidate : null;
};

const sdkTagsOf = () => sdkClasses().flatMap(({ selector }) => selector.match(/(?<![[\w-])et-[\w-]+/gu) ?? []);

const sdkAttributesOf = () => [
  ...sdkClasses().flatMap(({ selector }) => [...selector.matchAll(/\[([\w-]+)/gu)].map((match) => match[1] ?? '')),
  ...sdkClasses().flatMap(({ inputs }) => Object.keys(inputs)),
  ...STUDIO_SDK_LIKE,
];

/** SDK directives and inputs a template writes that the generated list does not hold. @param {unknown[]} nodes */
const sdkNameRefusalsOf = (nodes) => {
  const lines = new Set();
  const attributes = sdkAttributesOf();
  const known = new Set(attributes);
  /** @param {any} node @param {string} tag */
  const check = (node, tag) => {
    const host = sdkHostOf(node);
    const isBaustein = [...node.attributes, ...node.inputs].some(({ name }) => BAUSTEIN_ATTRIBUTE.test(name));
    const bound = node.inputs.filter(({ type }) => type === BindingType.Property || type === BindingType.TwoWay);
    for (const { name } of [...node.attributes, ...bound]) {
      if (SDK_ATTRIBUTE.test(name) && !known.has(name)) {
        const near = nearestOf(name, attributes);
        lines.add(`<${tag} ${name}>: "${name}" gibt es im SDK nicht${near ? `, meinst du "${near}"?` : ''}`);
      }
    }
    if (!host || isBaustein) return;
    const rows = sdkRowTemplateOf(node)?.input;
    if (rows && node.attributes.some((/** @type {{ name: string }} */ { name }) => name === rows)) {
      lines.add(
        `<${tag} ${rows}>: das Template bekommt die ganze Liste und steht in keinem @for: <${tag} [${rows}]="liste()" let-one>`,
      );
    }
    for (const { name, value } of [
      ...node.attributes,
      ...bound.map((/** @type {any} */ { name, value }) => ({ name, value: value.ast?.value })),
    ]) {
      const allowed = host.values.get(name);
      if (!allowed || typeof value !== 'string' || !value || allowed.includes(value)) continue;
      lines.add(
        `<${tag} ${name}="${value}">: "${value}" gibt es für "${name}" nicht, erlaubt sind ${allowed.join(', ')}`,
      );
    }
    const isKnown = (/** @type {string} */ name) =>
      host.inputs.includes(name) ||
      (known.has(name) && SDK_ATTRIBUTE.test(name)) ||
      (tag !== 'ng-template' && DOM.hasProperty(tag, DOM.getMappedPropName(name), []));
    for (const { name } of bound) {
      if (isKnown(name) || ANGULAR_INPUT.test(name) || SDK_ATTRIBUTE.test(name)) continue;
      const near = nearestOf(name, host.inputs);
      const hint = near ? `, meinst du "${near}"?` : host.inputs.length ? `; es gibt ${host.inputs.join(', ')}` : '';
      lines.add(`<${tag} [${name}]>: ${host.name} hat die Eingabe "${name}" nicht${hint}`);
    }
    for (const { name } of node.attributes) {
      const near =
        isKnown(name) || SDK_ATTRIBUTE.test(name) || name.includes('-') ? null : nearestOf(name, host.inputs);
      if (near) lines.add(`<${tag} ${name}>: ${host.name} hat die Eingabe "${name}" nicht, meinst du "${near}"?`);
    }
  };
  tmplAstVisitAll(
    new (class extends TmplAstRecursiveVisitor {
      /** @override @param {import('@angular/compiler').TmplAstElement} element */
      visitElement(element) {
        check(element, element.name);
        super.visitElement(element);
      }
      /** @override @param {import('@angular/compiler').TmplAstTemplate} template */
      visitTemplate(template) {
        if (template.tagName === 'ng-template') check(template, template.tagName);
        super.visitTemplate(template);
      }
    })(),
    /** @type {any} */ (nodes),
  );

  return [...lines];
};

/** @param {unknown[]} nodes */
const pictureRefusalsOf = (nodes) => {
  const lines = new Set();
  walk(nodes, (element) => {
    if (element.name !== 'studio-media') return;
    if (element.inputs.some(({ name }) => name === 'asset')) return;
    const asset = staticAttributeOf(element, 'asset')?.value.trim();
    if (!asset) lines.add('<studio-media>: ein Bild oder Video braucht "asset" (eine id) oder "[asset]"');
    else if (!isAssetId(asset)) lines.add(`<studio-media>: asset "${asset}" ist keine id (a-z, 0-9, -)`);
  });

  return [...lines];
};

const FOREIGN_ADDRESS = /(?:^|[\s,('"])(?:https?:)?\/\/[^\s/]/iu;
const PICTURE_ATTRIBUTES = new Set(['src', 'srcset', 'poster', 'style']);

/** @param {unknown[]} nodes */
const foreignPictureRefusalsOf = (nodes) => {
  const lines = new Set();
  walk(nodes, (element) => {
    const isSvgImage = element.name === ':svg:image';
    for (const { name, value } of element.attributes) {
      const isPicture = PICTURE_ATTRIBUTES.has(name) || (isSvgImage && /^(?:xlink:|:xlink:)?href$/u.test(name));
      if (!isPicture || !FOREIGN_ADDRESS.test(value)) continue;
      lines.add(
        `<${element.name.replace(':svg:', '')} ${name}>: ein Bild aus dem Netz kommt nicht ins Produkt, nimm einen Pfad aus assets/images.json oder <studio-media>`,
      );
    }
  });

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

/** A line for each Baustein the template `html` places that is not one of `bausteine`. @param {string} html @param {string} file @param {{ attribute: string; tag: string | null }[]} bausteine */
export const missingBausteineIn = (html, file, bausteine) => bausteinRefusalsOf(nodesOf(html, file) ?? [], bausteine);

/** Whether the template `html` loads a picture from the web. @param {string} html @param {string} file */
export const loadsForeignPicture = (html, file) => foreignPictureRefusalsOf(nodesOf(html, file) ?? []).length > 0;

const ANIMATION_UTILITY = /(?:^|:)!?(?:animate-\[|\[animation(?:-name)?:)(.+)\]!?$/u;
const ANIMATION_WORDS = new Set(
  `none normal reverse alternate alternate-reverse infinite forwards backwards both running paused linear ease ease-in
  ease-out ease-in-out step-start step-end initial inherit unset revert revert-layer auto spin ping pulse bounce`.split(
    /\s+/u,
  ),
);

/** @param {string} value */
const keyframesNamedIn = (value) =>
  value
    .replaceAll(/[\w-]+\([^()]*(?:\([^()]*\)[^()]*)*\)/gu, ' ')
    .split(/[\s,]+/u)
    .filter((word) => /^-{0,2}[a-z_][\w-]*$/iu.test(word) && !ANIMATION_WORDS.has(word));

/** Angular renames the keyframes of a component's css, so only an `animation` in that css finds them. @param {unknown[]} nodes */
const animationRefusalsOf = (nodes) => {
  const lines = new Set();
  walk(nodes, (element) => {
    const classes = staticAttributeOf(element, 'class')?.value ?? '';
    const bound = element.inputs.filter(({ type }) => type === BindingType.Class).map(({ name }) => name);
    const style = staticAttributeOf(element, 'style')?.value ?? '';
    const named = [
      ...[...classes.split(/\s+/u), ...bound].flatMap((name) =>
        keyframesNamedIn((ANIMATION_UTILITY.exec(name)?.[1] ?? '').replaceAll('_', ' ')),
      ),
      ...[...style.matchAll(/(?:^|;)\s*animation(?:-name)?\s*:([^;]*)/giu)].flatMap(([, value]) =>
        keyframesNamedIn(value ?? ''),
      ),
    ];
    for (const name of named)
      lines.add(
        `<${element.name}>: die Animation "${name}" läuft nur, wenn auch ihr "animation" in der css-Datei steht`,
      );
  });

  return [...lines];
};

const refusalsIn = onceByContent((html, file, bausteine) => {
  const nodes = nodesOf(html, file);
  if (!nodes) return [];
  const refusals = [];
  const unknown = new Set();
  walk(nodes, (element) => {
    const name = element.name;
    if (name.startsWith(':') || ANGULAR_TAGS.has(name) || !name.includes('-')) return;
    if (name.startsWith('studio-') ? HANDLED_STUDIO_TAGS.includes(name) : isSdkHost(element)) return;
    unknown.add(name);
  });
  for (const name of [...unknown].sort()) {
    const near = nearestOf(name, sdkTagsOf());
    refusals.push(
      name.startsWith('studio-')
        ? `<${name}> ist kein Studio-Element: nimm eines von ${HANDLED_STUDIO_TAGS.join(', ')}`
        : `<${name}> ist kein SDK-Element: ${near ? `meinst du <${near}>?` : 'nimm einen Selektor aus @ethlete/components oder normales HTML'}`,
    );
  }
  refusals.push(...sdkNameRefusalsOf(nodes));
  if (bausteine) refusals.push(...bausteinRefusalsOf(nodes, bausteine));
  refusals.push(...pictureRefusalsOf(nodes), ...foreignPictureRefusalsOf(nodes), ...animationRefusalsOf(nodes));

  return refusals;
});

/**
 * The refusals of a design template before it renders, each one line for the frame and the agent: custom tags no SDK
 * selector matches, SDK directives and inputs the generated list does not hold, `studio-*` tags Studio does not handle; a picture without an asset or with an address on the web, an animation of its own the html names. With
 * `bausteine` (see `bausteineIn`), a Baustein attribute without a folder or on another tag. Empty when `html` does
 * not parse: the parse error is its own line.
 */
export function designRefusalsOf(html, file, { bausteine = null } = {}) {
  return refusalsIn(html, file, bausteine && bausteine.map(({ attribute, tag }) => ({ attribute, tag })));
}

/** Properties of an element in lower case that are no attribute: written on a component they are its input. */
const NO_ATTRIBUTE = new Set(['text', 'hash', 'host', 'hostname', 'pathname', 'port', 'protocol', 'search']);
/** Attributes the property list of `@angular/compiler` lacks. */
const MORE_ATTRIBUTES = new Set(
  'role for is form list popovertarget playsinline itemid itemprop itemref itemscope itemtype exportparts xmlns i18n'.split(
    ' ',
  ),
);
const ROUTER_INPUT = /^(?:router[A-Z]|(?:queryParams|fragment|state|relativeTo)$)/u;

/** @param {string} tag @param {string} name */
const isNativeName = (tag, name) =>
  !NO_ATTRIBUTE.has(name.toLowerCase()) &&
  (MORE_ATTRIBUTES.has(name.toLowerCase()) ||
    DOM.hasProperty(tag, DOM.getMappedPropName(name), []) ||
    DOM.allKnownAttributesOfElement(tag).some((known) => known.toLowerCase() === name.toLowerCase()));

const sdkSelectorAttributesOf = () =>
  new Set(
    sdkClasses().flatMap(({ selector }) => [...selector.matchAll(/\[([\w-]+)/gu)].map((match) => match[1] ?? '')),
  );

/** The inputs of a component's class, null when its file does not show all of them. @param {string} source @param {string} className */
const ownInputsOf = (source, className) => {
  if (!source.trim()) return new Map();
  const declaration = classOf(source, className);
  if (!declaration || declaration.heritageClauses?.length || source.includes('@Input(')) return null;

  return inputsOf(membersOf(declaration));
};

const passedInputRefusalsIn = onceByContent((html, file, bausteine) => {
  const nodes = nodesOf(html, file);
  if (!nodes) return [];
  const lines = new Set();
  const selectorAttributes = sdkSelectorAttributesOf();
  walk(nodes, (element) => {
    const baustein = bausteine.find(({ attribute }) => staticAttributeOf(element, attribute));
    const host = sdkHostOf(element);
    const own = baustein ? ownInputsOf(baustein.source, baustein.className) : null;
    if (baustein ? !own : !host) return;
    const inputs = [...(own?.keys() ?? []), ...(host?.inputs ?? [])];
    const bound = element.inputs.filter(({ type }) => type === BindingType.Property || type === BindingType.TwoWay);
    // `designRefusalsOf` names a bound input an SDK component does not have.
    const passed = [...element.attributes, ...(baustein ? bound : [])].map(({ name }) => name);
    const others = passed.filter(
      (name) =>
        !inputs.includes(name) &&
        !name.includes('-') &&
        !name.includes(':') &&
        !SDK_ATTRIBUTE.test(name) &&
        !ANGULAR_INPUT.test(name) &&
        !ROUTER_INPUT.test(name) &&
        !selectorAttributes.has(name),
    );
    const title = baustein ? `der Baustein ${baustein.path}` : host?.name;
    const known = inputs.length ? `; es gibt ${inputs.join(', ')}` : '; es gibt keine';
    const unknown = others.filter((name) => !isNativeName(element.name, name));
    for (const name of unknown) {
      if (!baustein && nearestOf(name, inputs)) continue;
      lines.add(`${file}: ${title} hat die Eingabe "${name}" nicht${known}`);
    }
    if (unknown.length) return;
    const missing = [...(own ?? [])].flatMap(([name, { required }]) =>
      required && !element.attributes.some((one) => one.name === name) && !bound.some((one) => one.name === name)
        ? [name]
        : [],
    );
    const natives = others.filter((name) => !['class', 'style', 'id'].includes(name));
    for (const name of missing) {
      lines.add(
        `${file}: ${title} braucht die Eingabe "${name}"${natives.length ? `; hier steht ${natives.join(', ')}` : ''}`,
      );
    }
  });

  return [...lines];
});

/** The inputs `html`, the template of a variant, passes to a component of the product (`bausteine`, each `{ attribute, path, className, source }`) or of the SDK that does not have them, and those a component of the product needs and does not get: one line each. */
export const passedInputRefusalsOf = (html, file, bausteine) =>
  passedInputRefusalsIn(
    html,
    file,
    bausteine.map(({ attribute, path, className, source }) => ({ attribute, path, className, source })),
  );
