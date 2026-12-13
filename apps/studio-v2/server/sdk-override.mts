import { existsSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import postcss, { type ChildNode } from 'postcss';
import ts from 'typescript';
import { sdkUsageMarkupOf } from '../agent/part-lookup.mjs';
import { COLOURS_PART } from '../src/app/foundations.mts';
import { jsonText } from './http.mts';
import { mergedPartsOf } from './merged-parts.mts';
import { baseOfProduct } from './sdk-base.mts';
import { partSdkUsesOf, sdkClassesInMarkupOf, sdkUseOf } from './sdk-use.mts';
import {
  type ActionResult,
  directionSelectorOf,
  type NoteFile,
  notesDirOf,
  openPartNotesOf,
  type OwnWrite,
  sketchDirOf,
} from './sketch-actions.mts';

const SDK_MODULE = '@ethlete/components';

const COMPONENTS_LAYER = 'components';

export type SdkOverride = { className: string; reason: string; sdkVersion: string };

type InstalledSdk = { file: string; text: string; version: string };

const installedCache = new Map<string, { mtime: number; sdk: InstalledSdk }>();

const installedSdkOf = (projectRoot: string): InstalledSdk | null => {
  let manifest: string;
  try {
    manifest = createRequire(join(projectRoot, 'package.json')).resolve(`${SDK_MODULE}/package.json`);
  } catch {
    return null;
  }
  const file = join(dirname(manifest), 'fesm2022', 'ethlete-components.mjs');
  if (!existsSync(file)) return null;

  const mtime = statSync(file).mtimeMs;
  const cached = installedCache.get(file);
  if (cached?.mtime === mtime) return cached.sdk;

  const version = (JSON.parse(readFileSync(manifest, 'utf8')) as { version?: string }).version ?? '';
  const sdk = { file, text: readFileSync(file, 'utf8'), version };
  installedCache.set(file, { mtime, sdk });

  return sdk;
};

const sdkVarsCache = new WeakMap<InstalledSdk, ReadonlySet<string>>();

/**
 * The `--et-*` tokens the installed SDK defines: the ones it registers with `@property`, declares, or reads with its own
 * fallback value. Empty when the project has no installed SDK.
 */
export const installedSdkVarsOf = (projectRoot: string): ReadonlySet<string> => {
  const sdk = installedSdkOf(projectRoot);
  if (!sdk) return new Set();

  const cached = sdkVarsCache.get(sdk);
  if (cached) return cached;

  const vars = new Set([
    ...[...sdk.text.matchAll(/@property\s+(--et-[\w-]+)/gu)].map(([, name = '']) => name),
    ...[...sdk.text.matchAll(/[\s;{"`(](--et-[\w-]+)\s*:/gu)].map(([, name = '']) => name),
    ...[...sdk.text.matchAll(/var\(\s*(--et-[\w-]+)\s*,\s*[^\s)v]/gu)].map(([, name = '']) => name),
  ]);
  sdkVarsCache.set(sdk, vars);

  return vars;
};

const METADATA = 'ɵɵngDeclareClassMetadata(';

const metadataBlockOf = (bundle: string, className: string) => {
  for (let start = bundle.indexOf(METADATA); start >= 0;) {
    const next = bundle.indexOf(METADATA, start + METADATA.length);
    const block = bundle.slice(start, next < 0 ? bundle.length : next);
    if (/\btype:\s*(\w+)/u.exec(block)?.[1] === className && block.includes('decorators')) return block;
    start = next;
  }

  return null;
};

const STRING_LIST = /\bstyles:\s*\[((?:\s*"(?:[^"\\]|\\.)*"\s*,?)*)\s*\]/u;

const importedNamesOf = (bundle: string) => {
  const modules = new Map<string, { name: string; from: string }>();
  for (const [, clause = '', from = ''] of bundle.matchAll(/^import\s*\{([^}]*)\}\s*from\s*"([^"]+)";/gmu))
    for (const entry of clause.split(',')) {
      const [name = '', local = name] = entry.trim().split(/\s+as\s+/u);
      if (name) modules.set(local, { name, from });
    }

  return modules;
};

const exportedNamesOf = (bundle: string) => {
  const exported = new Map<string, string>();
  const list = /^export\s*\{([^}]*)\};?\s*$/mu.exec(bundle)?.[1] ?? '';
  for (const entry of list.split(',')) {
    const [local = '', name = local] = entry.trim().split(/\s+as\s+/u);
    if (local) exported.set(local, name);
  }

  return exported;
};

/**
 * The installed SDK's template, imports and styles of `className`, as its compiled class metadata holds them; null when
 * the class has no inline template or imports a class the package does not export.
 */
export const installedSdkComponentOf = (projectRoot: string, className: string) => {
  const sdk = installedSdkOf(projectRoot);
  const block = sdk && metadataBlockOf(sdk.text, className);
  if (!sdk || !block) return null;

  const template = /\btemplate:\s*`((?:[^`\\]|\\.)*)`/u.exec(block)?.[1];
  if (template === undefined) return null;

  const imported = importedNamesOf(sdk.text);
  const exported = exportedNamesOf(sdk.text);
  const byModule = new Map<string, string[]>();
  const names: string[] = [];

  for (const local of (/\bimports:\s*\[([^\]]*)\]/u.exec(block)?.[1] ?? '').split(',').map((entry) => entry.trim())) {
    if (!local) continue;

    const from = imported.get(local);
    const name = from?.name ?? exported.get(local);
    if (!name) return null;

    const module = from?.from ?? SDK_MODULE;
    byModule.set(module, [...(byModule.get(module) ?? []), name]);
    names.push(name);
  }

  const styles = STRING_LIST.exec(block)?.[1];

  return {
    template,
    names,
    importLines: [...byModule].map(([from, list]) => `import { ${list.join(', ')} } from '${from}';`),
    styles: styles ? (JSON.parse(`[${styles}]`) as string[]).join('\n') : '',
    version: sdk.version,
  };
};

type OverrideCopy = { template: string; styles: string };

const literalTextOf = (node: ts.Expression | undefined): string | null =>
  node && (ts.isNoSubstitutionTemplateLiteral(node) || ts.isStringLiteral(node)) ? node.text : null;

const overrideCopyOf = (source: string, className: string): OverrideCopy | null => {
  const file = ts.createSourceFile('override.ts', source, ts.ScriptTarget.Latest, true);

  for (const statement of file.statements) {
    if (!ts.isClassDeclaration(statement)) continue;
    const extendsSdk = statement.heritageClauses?.some((clause) =>
      clause.types.some(({ expression }) => ts.isIdentifier(expression) && expression.text === className),
    );
    const call = ts.getDecorators(statement)?.[0]?.expression;
    const config = call && ts.isCallExpression(call) ? call.arguments[0] : undefined;
    if (!extendsSdk || !config || !ts.isObjectLiteralExpression(config)) continue;

    const valueOf = (name: string) =>
      config.properties.find(
        (property): property is ts.PropertyAssignment =>
          ts.isPropertyAssignment(property) && ts.isIdentifier(property.name) && property.name.text === name,
      )?.initializer;
    const styles = valueOf('styles');
    const styleList =
      styles && ts.isArrayLiteralExpression(styles) ? [...styles.elements].map(literalTextOf) : [literalTextOf(styles)];

    const template = valueOf('template');

    return {
      template: template && ts.isNoSubstitutionTemplateLiteral(template) ? template.getText().slice(1, -1) : '',
      styles: styleList.filter(Boolean).join('\n'),
    };
  }

  return null;
};

const contextOf = (node: ChildNode) => {
  const chain: string[] = [];
  for (let parent = node.parent as postcss.Node | undefined; parent; parent = parent.parent as postcss.Node | undefined)
    if (parent.type === 'rule') chain.unshift((parent as postcss.Rule).selector);
    else if (parent.type === 'atrule')
      chain.unshift(`@${(parent as postcss.AtRule).name} ${(parent as postcss.AtRule).params}`);

  return chain;
};

const declarationsByPlaceOf = (styles: string) => {
  const declarations = new Map<string, { shown: string; prop: string; value: string }>();
  let root: postcss.Root;
  try {
    root = postcss.parse(styles);
  } catch {
    return declarations;
  }

  root.walkDecls((declaration) => {
    const chain = contextOf(declaration);
    const shown = chain.filter((step) => !step.startsWith('@layer ')).join(' ');
    declarations.set(`${chain.join(' | ')} | ${declaration.prop}`, {
      shown,
      prop: declaration.prop,
      value: declaration.value.replace(/\s+/gu, ' ').trim(),
    });
  });

  return declarations;
};

const shadowedDeclarationsOf = (styles: string) => {
  const shadowed: { shown: string; own: string; winner: string }[] = [];
  let root: postcss.Root;
  try {
    root = postcss.parse(styles);
  } catch {
    return shadowed;
  }

  root.walkRules((rule) => {
    const declarations = (rule.nodes ?? []).filter((node): node is postcss.Declaration => node.type === 'decl');
    declarations.forEach((declaration, at) => {
      const winner = declarations
        .slice(at + 1)
        .reverse()
        .find(({ prop }) => prop === declaration.prop);
      if (winner && winner.value.trim() !== declaration.value.trim())
        shadowed.push({
          shown: [...contextOf(declaration).filter((step) => !step.startsWith('@layer '))].join(' '),
          own: `${declaration.prop}: ${declaration.value.trim()}`,
          winner: `${winner.prop}: ${winner.value.trim()}`,
        });
    });
  });

  return shadowed;
};

/**
 * The declarations an override direction adds that a later declaration of the same property in the same rule
 * overrides, so they never apply; duplicates the installed SDK class already has do not count.
 */
export const shadowedOverrideDeclarationsOf = (projectRoot: string, className: string, source: string) => {
  const own = overrideCopyOf(source, className);
  if (!own) return [];

  const keyOf = ({ shown, own: declaration, winner }: { shown: string; own: string; winner: string }) =>
    `${shown} | ${declaration} | ${winner}`;
  const sdk = new Set(shadowedDeclarationsOf(installedSdkComponentOf(projectRoot, className)?.styles ?? '').map(keyOf));

  return shadowedDeclarationsOf(own.styles).filter((entry) => !sdk.has(keyOf(entry)));
};

/** `styles` with one declaration per line and one rule after another, so an edit can change a single declaration. */
export const readableStylesOf = (styles: string) => {
  let root: postcss.Root;
  try {
    root = postcss.parse(styles);
  } catch {
    return styles;
  }

  root.walk((node) => {
    let depth = 0;
    for (
      let parent = node.parent as postcss.Node | undefined;
      parent && parent.type !== 'root';
      parent = parent.parent as postcss.Node | undefined
    )
      depth += 1;
    const indent = '  '.repeat(depth);
    node.raws.before = node === root.first ? '' : `\n${node.type === 'decl' ? '' : depth === 0 ? '\n' : ''}${indent}`;
    if (node.type === 'decl') node.raws.between = ': ';
    if (node.type === 'rule' || node.type === 'atrule') {
      node.raws.between = ' ';
      node.raws.after = `\n${indent}`;
      node.raws.semicolon = true;
    }
  });

  return root.toString();
};

const lineOf = (sign: '-' | '+', { shown, prop, value }: { shown: string; prop: string; value: string }) =>
  `${sign} ${shown} { ${prop}: ${value} }`;

/**
 * The difference of a merged override to the installed SDK class it extends: `-`/`+` lines for each changed, removed
 * or added style declaration and template line. Null when the override or the SDK class cannot be read.
 */
export const sdkOverrideDiffOf = (projectRoot: string, className: string, source: string): string[] | null => {
  const sdk = installedSdkComponentOf(projectRoot, className);
  const own = overrideCopyOf(source, className);
  if (!sdk || !own) return null;

  const before = declarationsByPlaceOf(sdk.styles);
  const after = declarationsByPlaceOf(own.styles);
  const styleLines = [
    ...[...before].flatMap(([key, declaration]) => {
      const changed = after.get(key);
      if (changed?.value === declaration.value) return [];

      return changed ? [lineOf('-', declaration), lineOf('+', changed)] : [lineOf('-', declaration)];
    }),
    ...[...after].flatMap(([key, declaration]) => (before.has(key) ? [] : [lineOf('+', declaration)])),
  ];

  const linesOf = (template: string) =>
    template
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
  const sdkLines = linesOf(sdk.template);
  const ownLines = linesOf(own.template);
  const templateLines = [
    ...sdkLines.filter((line) => !ownLines.includes(line)).map((line) => `- ${line}`),
    ...ownLines.filter((line) => !sdkLines.includes(line)).map((line) => `+ ${line}`),
  ];

  return [...styleLines, ...templateLines];
};

/** The foundations an SDK component's styles read: theme colour tokens from colors, its own properties from tokens. */
export const sdkFoundationsOf = (styles: string, name: string) => {
  const read = new Set([...styles.matchAll(/var\((--et-[\w-]+)/gu)].map(([, token = '']) => token));
  const reads = (prefixes: string[]) => [...read].some((token) => prefixes.some((prefix) => token.startsWith(prefix)));

  return [
    ...(reads(['--et-theme-', '--et-surface-', '--et-tone-']) ? [COLOURS_PART] : []),
    ...(reads([`--et-${name}-`]) ? ['foundations/tokens'] : []),
  ];
};

/** The inherited SDK component `components/<name>` of the product: one a merged non-theme part uses, null otherwise. */
export const inheritedSdkComponentOf = (designRoot: string, product: string, part: string) => {
  const [layer, name, ...rest] = part.split('/');
  if (layer !== COMPONENTS_LAYER || !name || rest.length || baseOfProduct(designRoot, product) !== 'sdk') return null;
  if (mergedPartsOf(designRoot, product).some((merged) => merged.part === part)) return null;

  const found = [...sdkUseOf(designRoot, product)].find(
    ([, use]) => use.kind === 'component' && use.name === name && use.users.length,
  );

  return found ? { className: found[0], ...found[1] } : null;
};

const pieceNameOf = (name: string) =>
  `Sdk${name
    .split('-')
    .map((word) => (word[0] ?? '').toUpperCase() + word.slice(1))
    .join('')}`;

const templateLiteralOf = (text: string) => text.replace(/[`\\]/gu, '\\$&').replace(/\$\{/gu, '\\${');

const THEME_PINNING_INPUT = /\s(?:color|variant)="[^"]*"/gu;

/** A user's SDK markup without the colour and variant it pins, so the cell's theme reaches the component. */
export const themeableMarkupOf = (markup: string) =>
  markup.replace(/^<[^>]*>/u, (opening) => opening.replace(THEME_PINNING_INPUT, ''));

const overrideSourceOf = (options: {
  designRoot: string;
  product: string;
  sketch: string;
  name: string;
  className: string;
  selector: string;
  users: string[];
}) => {
  const projectRoot = join(options.designRoot, '..', '..');
  const copied = installedSdkComponentOf(projectRoot, options.className);
  const piece = pieceNameOf(options.name);
  const user = options.users[0] ?? '';
  const file = mergedPartsOf(options.designRoot, options.product).find(({ part }) => part === user)?.file;
  const markup = (file && sdkUsageMarkupOf(readFileSync(file, 'utf8'), options.name)) ?? `<et-${options.name} />`;
  const { bundle, uses } = partSdkUsesOf(options.designRoot, options.product);
  const used = uses.get(user)?.classes ?? [];
  const userClasses = bundle ? sdkClassesInMarkupOf(markup, used, bundle) : used;
  const sdkNames = new Set([options.className, ...userClasses]);
  const otherLines: string[] = [];

  for (const line of copied?.importLines ?? []) {
    const names = /\{([^}]*)\}/u.exec(line)?.[1]?.split(',') ?? [];
    if (line.endsWith(`'${SDK_MODULE}';`)) for (const name of names) sdkNames.add(name.trim());
    else otherLines.push(line);
  }

  const shown = [piece, ...userClasses.filter((name) => name !== options.className)];

  return [
    "import { Component, ViewEncapsulation } from '@angular/core';",
    ...otherLines,
    `import { ${[...sdkNames].sort().join(', ')} } from '${SDK_MODULE}';`,
    '',
    '@Component({',
    `  selector: '${options.selector}',`,
    `  template: \`${copied?.template ?? '<ng-content />'}\`,`,
    `  imports: [${copied?.names.join(', ') ?? ''}],`,
    ...(copied?.styles ? [`  styles: \`${templateLiteralOf(readableStylesOf(copied.styles))}\`,`] : []),
    '  encapsulation: ViewEncapsulation.None,',
    '})',
    `export class ${piece} extends ${options.className} {}`,
    '',
    '@Component({',
    `  selector: '${directionSelectorOf(options.product, options.sketch, 'a')}',`,
    `  template: \`${templateLiteralOf(themeableMarkupOf(markup))}\`,`,
    `  imports: [${shown.join(', ')}],`,
    '  styles: `:host { display: block; }`,',
    '})',
    'export default class DirectionComponent {}',
    '',
  ].join('\n');
};

/**
 * Starts the override of an inherited SDK component: a change sketch `components-<name>` whose direction a extends the
 * SDK class with its installed template. The user starts it with a note on that component, the agent only from the
 * user's open note on it; the note's text is the reason.
 */
export const overrideSdkComponent = (options: {
  designRoot: string;
  product: string;
  part: string;
  reason: string;
  by: 'user' | 'agent';
  note?: { id: string; note: NoteFile };
  write: OwnWrite;
}): ActionResult & { sketch?: string } => {
  const reason = options.reason.trim();
  if (!reason) return { ok: false, reason: 'Der Grund fehlt: der Text der Notiz ist der Grund fürs Überschreiben.' };

  const found = inheritedSdkComponentOf(options.designRoot, options.product, options.part);
  if (!found) return { ok: false, reason: `${options.part} ist keine geerbte SDK-Komponente.` };

  const note =
    options.note ??
    (options.by === 'agent'
      ? openPartNotesOf(options.designRoot, options.product, options.part).find(({ note }) => note.text === reason)
      : undefined);
  if (options.by === 'agent' && !note)
    return { ok: false, reason: `Ohne offene Notiz des Nutzers zu ${options.part} mit diesem Text kein Override.` };

  const sketch = options.part.replace('/', '-');
  const sketchDir = sketchDirOf(options.designRoot, options.product, sketch);
  if (existsSync(sketchDir)) return { ok: false, reason: `Erst den offenen Sketch ${sketch} abschließen.` };

  const projectRoot = join(options.designRoot, '..', '..');
  const at = new Date().toISOString();

  options.write(join(sketchDir, 'a', 'direction.component.ts'), overrideSourceOf({ ...options, sketch, ...found }));
  options.write(
    join(sketchDir, 'sketch.json'),
    jsonText({
      target: options.part,
      status: 'in progress',
      mode: 'work-out',
      wayOpen: true,
      createdAt: at,
      rounds: [{ key: 'r1', title: 'Runde 1', note: '' }],
      variantInfo: { a: { round: 'r1', note: '' } },
      change: {
        part: options.part,
        notes: note ? [note.id] : [],
        override: {
          className: found.className,
          reason,
          sdkVersion: installedSdkOf(projectRoot)?.version ?? '',
        } satisfies SdkOverride,
      },
    }),
  );
  if (note)
    options.write(
      join(notesDirOf(options.designRoot, options.product), `${note.id}.json`),
      jsonText({ ...note.note, addressed: { by: options.by, reason: 'override', addressedAt: at } }),
    );

  return { ok: true, sketch };
};
