import type { Locator } from 'playwright';

/** An RGBA colour, each channel 0-255, as a canvas pixel reads a computed `background-color`. */
export type Rgba = readonly [number, number, number, number];

/** What a cell paints on one `etAutoSurface` element and around it, read in the browser. */
export type AutoSurfaceSample = {
  name: string;
  own: Rgba;
  parent: Rgba | null;
  scope: Rgba;
};

const OPAQUE = 255;

const same = (a: Rgba, b: Rgba) => a.every((channel, index) => Math.abs(channel - (b[index] ?? -2)) <= 1);

const cssOf = ([red, green, blue]: Rgba) => `rgb(${red} ${green} ${blue})`;

/**
 * One message per `etAutoSurface` element that paints an opaque background equal to its parent surface while its own
 * surface scope resolves another colour: the paint reads a surface token aliased above the elevation.
 */
export const flatAutoSurfaceProblemsOf = (samples: AutoSurfaceSample[]): string[] =>
  samples.flatMap(({ name, own, parent, scope }) => {
    if (own[3] !== OPAQUE || !parent || parent[3] !== OPAQUE) return [];
    if (!same(own, parent) || same(own, scope)) return [];

    return [
      `<${name}> hat etAutoSurface, malt aber den Hintergrund der Eltern-Fläche (${cssOf(own)}) statt der eigenen ` +
        `Ebene (${cssOf(scope)}): --et-surface-* am erhöhten Element lesen, nicht über einen :host-Alias`,
    ];
  });

const autoSurfaceSamplesOf = (frame: Locator): Promise<AutoSurfaceSample[]> =>
  frame.evaluate((element) => {
    const root = element.querySelector('[data-direction-root]');
    const view = element.ownerDocument.defaultView;
    if (!root || !view) return [];
    const canvas = element.ownerDocument.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    const pen = canvas.getContext('2d', { willReadFrequently: true });
    if (!pen) return [];
    const rgbaOf = (colour: string) => {
      pen.clearRect(0, 0, 1, 1);
      pen.fillStyle = 'rgba(0, 0, 0, 0)';
      pen.fillStyle = colour;
      pen.fillRect(0, 0, 1, 1);
      const [red = 0, green = 0, blue = 0, alpha = 0] = pen.getImageData(0, 0, 1, 1).data;
      return [red, green, blue, alpha] as const;
    };
    const backgroundOf = (node: Element) => rgbaOf(view.getComputedStyle(node).backgroundColor);

    return [...root.querySelectorAll('[etautosurface]')].map((surface) => {
      let parent: AutoSurfaceSample['parent'] = null;
      for (let node = surface.parentElement; node && !parent; node = node.parentElement) {
        const paint = backgroundOf(node);
        if (paint[3] === 255) parent = paint;
      }
      const probe = element.ownerDocument.createElement('span');
      probe.style.setProperty('background-color', 'var(--et-surface-background)');
      surface.append(probe);
      const scope = backgroundOf(probe);
      probe.remove();
      const name = [surface.localName, ...[...surface.classList].slice(0, 2)].join('.');

      return { name, own: backgroundOf(surface), parent, scope };
    });
  });

/** The `flatAutoSurfaceProblemsOf` messages for the drawing a Studio cell frame renders. */
export const flatAutoSurfaceProblemsIn = async (frame: Locator) =>
  flatAutoSurfaceProblemsOf(await autoSurfaceSamplesOf(frame));
