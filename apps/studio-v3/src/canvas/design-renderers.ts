import { inject, Provider, RendererFactory2, RendererType2 } from '@angular/core';
import { ɵDomRendererFactory2 as DomRendererFactory2 } from '@angular/platform-browser';

type CachingRendererFactory = RendererFactory2 & { componentReplaced: (componentId: string) => void };

/**
 * Draws every component class with its own styles.
 *
 * Workaround: Angular caches a renderer with its styles by component id, and that id leaves the styles out
 * (`getComponentId`). A design file imported again gives a new class with the id of the old one. A hot update puts the new
 * styles into the same definition object and clears the cache only for a component on the page. Both would keep the old styles.
 */
export const provideDesignRenderers = (): Provider => ({
  provide: RendererFactory2,
  useFactory: () => {
    const factory = inject(DomRendererFactory2) as unknown as CachingRendererFactory;
    const drawn = new Map<string, RendererType2['styles']>();
    const createRenderer = factory.createRenderer.bind(factory);
    factory.createRenderer = (element: unknown, type: RendererType2 | null) => {
      if (type) {
        const last = drawn.get(type.id);
        if (last && last !== type.styles) factory.componentReplaced(type.id);
        drawn.set(type.id, type.styles);
      }

      return createRenderer(element, type);
    };

    return factory;
  },
});
