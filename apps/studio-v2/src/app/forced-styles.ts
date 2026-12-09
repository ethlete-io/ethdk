import { RendererFactory2 } from '@angular/core';
import { forceComponentStyles, forceInteractions, StyledRendererFactory } from '@ethlete/studio/force-interactions';

const forcedFactories = new WeakSet<RendererFactory2>();

/** Lets `data-et-force` force the interactions of every component the factory renders for the first time from now on. */
export const forceRenderedStyles = (factory: RendererFactory2) => {
  if (forcedFactories.has(factory)) return;

  forcedFactories.add(factory);
  forceComponentStyles(factory as unknown as StyledRendererFactory);
};

/** Lets `data-et-force` force the interactions of every `<style>` element a direction drew into `element`. */
export const forceStyleElements = (element: Element) => {
  if (element.tagName === 'STYLE') {
    const css = element.textContent ?? '';
    const forced = forceInteractions(css);

    if (forced !== css) element.textContent = forced;
  }

  for (const child of element.children) forceStyleElements(child);
};
