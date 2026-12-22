/* eslint-disable ethlete/no-dom-query -- a page's Bausteine are placed by the agent's own markup; no Angular query sees their host tags */
import { AngularRenderer } from '@ethlete/core';

const PATH_ATTRIBUTE = 'data-studio-alone-path';
const TARGET_ATTRIBUTE = 'data-studio-alone';
const IN_FLOW_ATTRIBUTE = 'data-studio-in-flow';
const WIDTH_ATTRIBUTE = 'data-studio-page-width';
const WIDTH_PROPERTY = '--studio-page-width';
const FITTED_ATTRIBUTE = 'data-studio-alone-fitted';
const HEIGHT_ATTRIBUTE = 'data-studio-page-height';
const HEIGHT_PROPERTY = '--studio-page-height';
const COMPONENT_PREFIX = 'studio-component-';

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

const SCROLLS = /auto|scroll/u;

/** The used width and height of `element` in px, by its own `box-sizing`; NaN for an inline box or one without a box. */
const sizeOf = (element: HTMLElement) => {
  const style = getComputedStyle(element);
  const width = Number.parseFloat(style.width);
  const height = Number.parseFloat(style.height);
  if (style.boxSizing === 'border-box' || !SCROLLS.test(style.overflow)) return { width, height };
  const bordersX = Number.parseFloat(style.borderLeftWidth) + Number.parseFloat(style.borderRightWidth);
  const bordersY = Number.parseFloat(style.borderTopWidth) + Number.parseFloat(style.borderBottomWidth);

  // The used size leaves out a scrollbar, the css properties take it in.
  return {
    width: width + Math.max(0, Math.round(element.offsetWidth - element.clientWidth - bordersX)),
    height: height + Math.max(0, Math.round(element.offsetHeight - element.clientHeight - bordersY)),
  };
};

/** Shows of the page under `host` only the first shown Baustein that `attribute` places, inside its bare ancestors, so its inputs, projected content, context css and size stay the page's; a component's ancestors end with it, a section's keep their height; false when the page shows none, then nothing of the page shows. */
export const showBausteinAlone = (
  host: HTMLElement,
  { attribute, renderer }: { attribute: string; renderer: AngularRenderer },
) => {
  for (const name of [
    PATH_ATTRIBUTE,
    TARGET_ATTRIBUTE,
    IN_FLOW_ATTRIBUTE,
    WIDTH_ATTRIBUTE,
    FITTED_ATTRIBUTE,
    HEIGHT_ATTRIBUTE,
  ]) {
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
  const pageWidth = sizeOf(host).width;
  // An ancestor wider than the page scrolls there; held that wide, it would make the frame scroll.
  const widths = [...[...ancestors].reverse(), ...(target ? [target] : [])]
    .map((element) => ({ element, width: sizeOf(element).width }))
    .filter(({ element, width }) => element === target || width <= pageWidth);
  const isComponent = attribute.startsWith(COMPONENT_PREFIX);
  const pageHeight = target && isComponent ? sizeOf(target).height : Number.NaN;
  renderer.setAttribute(host, PATH_ATTRIBUTE, '');
  if (!target) return false;
  renderer.setAttribute(target, TARGET_ATTRIBUTE, '');
  for (const ancestor of ancestors) {
    renderer.setAttribute(ancestor, PATH_ATTRIBUTE, '');
    if (isComponent) renderer.setAttribute(ancestor, FITTED_ATTRIBUTE, '');
    for (const node of ancestor.childNodes) {
      if (node instanceof Text && node.data.trim()) node.data = '';
    }
  }
  for (const { element, position, outer } of positions) {
    if (position === 'fixed' || (outer && position === 'absolute')) {
      renderer.setAttribute(element, IN_FLOW_ATTRIBUTE, position);
    }
  }
  // Outermost first: a held ancestor gives the boxes in it their width back.
  for (const { element, width } of widths) {
    if (!(Math.abs(sizeOf(element).width - width) > 0.5)) continue;
    renderer.setCssProperty(element, WIDTH_PROPERTY, `${width}px`);
    renderer.setAttribute(element, WIDTH_ATTRIBUTE, '');
  }
  // After the widths: they decide where the text wraps.
  const ownHeight = sizeOf(target).height;
  if (Math.abs(ownHeight - pageHeight) > 0.5) {
    renderer.setCssProperty(target, HEIGHT_PROPERTY, `${pageHeight}px`);
    renderer.setAttribute(target, HEIGHT_ATTRIBUTE, ownHeight < pageHeight ? 'stretched' : 'limited');
  }

  return true;
};
