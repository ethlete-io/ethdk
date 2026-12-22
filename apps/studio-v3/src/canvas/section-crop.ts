/* eslint-disable ethlete/no-dom-query -- a page's sections are placed by the agent's own markup; no Angular query sees their host tags */
import { AngularRenderer } from '@ethlete/core';

const HIDDEN_ATTRIBUTE = 'data-studio-crop-hidden';

export type SectionCrop = { top: number; height: number };

/** The section `section` of the page under `host`; the page's other sections and fixed elements are hidden, they would show beside it or lie over it. */
export const croppedSectionOf = (
  host: HTMLElement,
  { section, renderer }: { section: string; renderer: AngularRenderer },
) => {
  for (const element of host.querySelectorAll<HTMLElement>(`[${HIDDEN_ATTRIBUTE}]`)) {
    renderer.removeAttribute(element, HIDDEN_ATTRIBUTE);
  }
  const named = [...host.querySelectorAll<HTMLElement>(`[data-section="${section}"]`)];
  const placed = named.length ? named : [...host.querySelectorAll<HTMLElement>(`[studio-element-${section}]`)];
  const target = placed.find((element) => element.getClientRects().length) ?? null;
  if (!target) return null;
  for (const element of host.querySelectorAll<HTMLElement>('*')) {
    if (element.contains(target) || target.contains(element)) continue;
    if (element.hasAttribute('data-section') || getComputedStyle(element).position === 'fixed') {
      renderer.setAttribute(element, HIDDEN_ATTRIBUTE, '');
    }
  }

  return target;
};

/** The rows of the page under `host` that `section` covers, snapped to whole pixels like the browser snaps its background; null while it has no box. */
export const cropOf = (host: HTMLElement, section: HTMLElement): SectionCrop | null => {
  const origin = host.getBoundingClientRect();
  const scale = host.offsetWidth ? origin.width / host.offsetWidth : 0;
  const rect = section.getBoundingClientRect();
  if (!scale || !rect.height) return null;
  const top = Math.round((rect.top - origin.top) / scale);

  return { top, height: Math.round((rect.bottom - origin.top) / scale) - top };
};
