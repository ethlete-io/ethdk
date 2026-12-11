import { parseTemplate, TmplAstElement, type TmplAstNode } from '@angular/compiler';
import { sdkTypesOf } from '../agent/part-lookup.mjs';
import { templatesOf } from './source-css.mts';
import { nestedOf } from './sub-sketch-candidates.mts';

export type SdkHosts = ReadonlyMap<string, string>;

export type UnhostedSdkElement = { tag: string; host: string };

const FORM_FIELD = 'et-form-field';
const FORM_FIELD_FRAMED_BASE = 'TextShellControlDirective';

const CLASS_DECLARATION =
  /(?:^\/\*\*((?:[^*]|\*(?!\/))*)\*\/\s*)?^(?:export )?declare (?:abstract )?class (\w+)\b([^\n]*)$/gmu;
const COMPONENT_DECLARATION = /static ɵcmp: i0\.ɵɵComponentDeclaration<(\w+), "(et-[\w-]+)"/gu;
const HOST_DIRECTIVE = /directive: typeof (?:[\w$]+\.)?(\w+);/gu;
const HOST_IN_JSDOC = /\binside `<?(et-[\w-]+)>?`/u;

const sentencesOf = (jsdoc: string) =>
  jsdoc
    .replace(/^[ \t]*\* ?/gmu, '')
    .replace(/\s+/gu, ' ')
    .split(/(?<=\.)\s+/u);

const jsdocHostOf = (jsdoc: string, selector: string) =>
  sentencesOf(jsdoc)
    .filter(
      (sentence) =>
        /\b(?:Place|Use)\b/u.test(sentence) &&
        (sentence.includes(`\`<${selector}>\``) || /\bPlace it\b/u.test(sentence)),
    )
    .map((sentence) => HOST_IN_JSDOC.exec(sentence)?.[1])
    .find((host) => host && host !== selector);

/** The host element each SDK component's selector belongs in, read from the installed `@ethlete/components` types. */
export const sdkHostsOfTypes = (dts: string): SdkHosts => {
  const classes = new Map(
    [...dts.matchAll(CLASS_DECLARATION)].map(([, jsdoc = '', name = '', header = '']) => [
      name,
      { jsdoc, parent: /.*\bextends (\w+)/u.exec(header)?.[1] },
    ]),
  );
  const isFramedByFormField = (name: string | undefined, depth = 0): boolean =>
    !!name &&
    depth < 10 &&
    (name === FORM_FIELD_FRAMED_BASE || isFramedByFormField(classes.get(name)?.parent, depth + 1));

  const hosts = new Map<string, string>();
  for (const match of dts.matchAll(COMPONENT_DECLARATION)) {
    const [, className = '', selector = ''] = match;
    const declaration = dts.slice(match.index, dts.indexOf('\n}', match.index));
    const hostDirectives = [...declaration.matchAll(HOST_DIRECTIVE)].map(([, name]) => name);
    const host =
      jsdocHostOf(classes.get(className)?.jsdoc ?? '', selector) ??
      ([className, ...hostDirectives].some((name) => isFramedByFormField(name)) ? FORM_FIELD : undefined);

    if (host) hosts.set(selector, host);
  }

  return hosts;
};

export const sdkHostsOf = (designRoot: string): SdkHosts => sdkHostsOfTypes(sdkTypesOf(designRoot));

const camelOf = (selector: string) => selector.replace(/-(\w)/gu, (_, letter: string) => letter.toUpperCase());

const isHost = (element: TmplAstElement, host: string) =>
  element.name === host || element.attributes.some(({ name }) => name === host || name === camelOf(host));

/** The SDK elements of the template that sit outside the host element the SDK draws them in. */
export const unhostedSdkElementsOf = (source: string, hosts: SdkHosts): UnhostedSdkElement[] => {
  const found = new Map<string, UnhostedSdkElement>();
  const visit = (nodes: TmplAstNode[], ancestors: TmplAstElement[]) => {
    for (const node of nodes) {
      const host = node instanceof TmplAstElement ? hosts.get(node.name) : undefined;

      if (node instanceof TmplAstElement && host && !ancestors.some((ancestor) => isHost(ancestor, host))) {
        found.set(node.name, { tag: node.name, host });
      }

      visit(nestedOf(node), node instanceof TmplAstElement ? [...ancestors, node] : ancestors);
    }
  };

  if (!hosts.size) return [];

  for (const template of templatesOf(source)) {
    const { nodes, errors } = parseTemplate(template, 'direction.component.ts');

    if (!errors?.length) visit(nodes, []);
  }

  return [...found.values()];
};
