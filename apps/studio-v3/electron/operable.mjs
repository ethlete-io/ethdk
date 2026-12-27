import { createCssSelectorFromNode } from '@angular/compiler';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { elementsIn } from './bausteine.mjs';
import { sdkClassFileOf, sdkMatcher } from './sdk-hosts.mjs';

const CONTROLS = ['button', 'select', 'textarea', 'summary', 'iframe'];
const USER_EVENT =
  /^(?:click|dblclick|auxclick|contextmenu|wheel|(?:key|pointer|mouse|touch|focus|drag)[a-z]*|blur|drop|input|change|submit)(?:\.|$)/u;
const HOST_EVENT = /@HostListener\(\s*['"]([\w.]+)['"]|['"]\(([\w.]+)\)['"]\s*:/gu;
/** What the SDK puts on each of its parts that answers a pointer or a key. */
const SDK_REACTS = /\b(?:FocusRingDirective|ColorInteractiveDirective)\b/u;

/** Whether the class of a component listens to a person on its own tag. */
export const isOperableClass = (source) =>
  [...source.matchAll(HOST_EVENT)].some(([, listened, bound]) => USER_EVENT.test(listened ?? bound));

const isNativeControl = ({ name: tag, attributes, inputs, outputs }) => {
  const given = (name) => attributes.find((attribute) => attribute.name.toLowerCase() === name)?.value;
  const has = (name) => given(name) !== undefined || inputs.some((input) => input.name.toLowerCase() === name);

  return (
    CONTROLS.includes(tag) ||
    (tag === 'a' && has('href')) ||
    (tag === 'input' && given('type') !== 'hidden') ||
    (['audio', 'video'].includes(tag) && has('controls')) ||
    has('data-page') ||
    (has('tabindex') && !given('tabindex')?.trim().startsWith('-')) ||
    (has('contenteditable') && given('contenteditable') !== 'false') ||
    outputs.some(({ name }) => USER_EVENT.test(name))
  );
};

const sdkOperable = new Map();

const hostDirectivesOf = (source) => {
  const [, list = ''] = /\bhostDirectives:\s*\[([\s\S]*?)\n? {0,2}\],\n/u.exec(source) ?? [];

  return list.match(/\b\w+Directive\b/gu) ?? [];
};

const templateOf = (file, source) => {
  const [, url] = /templateUrl:\s*'([^']+)'/u.exec(source) ?? [];
  if (!url) return /\btemplate:\s*(['"`])([\s\S]*?)\1/u.exec(source)?.[2] ?? '';
  const path = join(dirname(file), url);

  return existsSync(path) ? readFileSync(path, 'utf8') : '';
};

/** Whether the SDK's own source of the class `name` says a person can operate it, or something it always or sometimes shows. */
export const isSdkOperable = (name) => {
  if (sdkOperable.has(name)) return sdkOperable.get(name);
  sdkOperable.set(name, false);
  const file = sdkClassFileOf(name);
  const source = file ? readFileSync(file, 'utf8') : '';
  const found =
    SDK_REACTS.test(source) ||
    isOperableClass(source) ||
    hostDirectivesOf(source).some(isSdkOperable) ||
    elementsIn(templateOf(file, source)).some(isOperableElement);
  sdkOperable.set(name, found);

  return found;
};

const sdkClassesOn = (element) => {
  const names = [];
  sdkMatcher().match(createCssSelectorFromNode(element), (_, { name }) => names.push(name));

  return names;
};

/** Whether a person can operate `element` of a template itself, by its tag, its attributes and what it listens to. */
export const isOperableElement = (element) => isNativeControl(element) || sdkClassesOn(element).some(isSdkOperable);
