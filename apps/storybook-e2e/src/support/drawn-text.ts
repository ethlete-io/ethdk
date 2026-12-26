import { Locator } from '@playwright/test';

/** The visible characters of an element from left to right, as the browser draws them. */
export const drawnText = (locator: Locator) =>
  locator.evaluate((element) => {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    const drawn: { left: number; char: string }[] = [];

    while (walker.nextNode()) {
      const node = walker.currentNode as Text;
      if (node.parentElement?.closest('.et-visually-hidden')) continue;

      [...node.data].forEach((char, index) => {
        const range = document.createRange();
        range.setStart(node, index);
        range.setEnd(node, index + 1);
        const { left, width } = range.getBoundingClientRect();
        if (width) drawn.push({ left, char });
      });
    }

    return drawn
      .sort((a, b) => a.left - b.left)
      .map(({ char }) => char)
      .join('')
      .trim();
  });
