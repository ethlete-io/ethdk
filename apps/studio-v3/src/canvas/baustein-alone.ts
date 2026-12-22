/* eslint-disable ethlete/no-dom-query -- a page's Bausteine are placed by the agent's own markup; no Angular query sees their host tags */
import { AngularRenderer } from '@ethlete/core';

const PATH_ATTRIBUTE = 'data-studio-alone-path';
const TARGET_ATTRIBUTE = 'data-studio-alone';
const IN_FLOW_ATTRIBUTE = 'data-studio-in-flow';

const isShownIn = (host: HTMLElement, element: HTMLElement) => {
  for (let current: HTMLElement | null = element; current && current !== host; current = current.parentElement) {
    if (getComputedStyle(current).display === 'none') return false;
  }

  return true;
};

const ancestorsIn = (host: HTMLElement, element: HTMLElement) => {
  const ancestors: HTMLElement[] = [];
  for (let current = element.parentElement; current && current !== host; current = current.parentElement) {
    ancestors.push(current);
  }

  return ancestors;
};

/** Shows of the page under `host` only the first shown Baustein that `attribute` places, inside its bare ancestors, so its inputs, projected content and context css stay the page's; false when the page shows none, then nothing of the page shows. */
export const showBausteinAlone = (
  host: HTMLElement,
  { attribute, renderer }: { attribute: string; renderer: AngularRenderer },
) => {
  for (const name of [PATH_ATTRIBUTE, TARGET_ATTRIBUTE, IN_FLOW_ATTRIBUTE]) {
    for (const element of [host, ...host.querySelectorAll<HTMLElement>(`[${name}]`)]) {
      renderer.removeAttribute(element, name);
    }
  }
  const target = [...host.querySelectorAll<HTMLElement>(`[${attribute}]`)].find((element) => isShownIn(host, element));
  const ancestors = target ? ancestorsIn(host, target) : [];
  const positions = target
    ? [target, ...ancestors, ...target.querySelectorAll<HTMLElement>('*')].map((element) => ({
        element,
        position: getComputedStyle(element).position,
        outer: element === target || ancestors.includes(element),
      }))
    : [];
  renderer.setAttribute(host, PATH_ATTRIBUTE, '');
  if (!target) return false;
  renderer.setAttribute(target, TARGET_ATTRIBUTE, '');
  for (const ancestor of ancestors) {
    renderer.setAttribute(ancestor, PATH_ATTRIBUTE, '');
    for (const node of ancestor.childNodes) {
      if (node instanceof Text && node.data.trim()) node.data = '';
    }
  }
  for (const { element, position, outer } of positions) {
    if (position === 'fixed' || (outer && position === 'absolute')) {
      renderer.setAttribute(element, IN_FLOW_ATTRIBUTE, position);
    }
  }

  return true;
};
