const NOT_DRAWN = new Set(['STYLE', 'SCRIPT', 'TEMPLATE', 'LINK']);

const drawsContent = (node: Node) => {
  if (node.nodeType === Node.TEXT_NODE) return !!node.textContent?.trim();
  if (node.nodeType !== Node.ELEMENT_NODE) return false;

  return !NOT_DRAWN.has((node as Element).nodeName);
};

/** True when a direction rendered into `scope` neither holds content nor takes up any area, e.g. an empty template. */
export const drawsNothing = (scope: HTMLElement): boolean =>
  [...scope.children]
    .filter((host) => !NOT_DRAWN.has(host.nodeName))
    .every((host) => {
      const { width, height } = host.getBoundingClientRect();

      return ![...host.childNodes].some(drawsContent) && (width === 0 || height === 0);
    });
