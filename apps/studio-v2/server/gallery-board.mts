import { templatesOf } from './source-css.mts';

export type GalleryBoard = { tag: string; count: number; inputs: string[] };

const componentsOf = (source: string) =>
  source.split(/(?=@Component\()/u).filter((chunk) => chunk.startsWith('@Component('));

const selectorOf = (component: string) => /\bselector\s*:\s*['"`]([\w-]+)['"`]/u.exec(component)?.[1];

const boundInputsOf = (tag: string) =>
  [...tag.matchAll(/\s\[?([\w-]+)\]?\s*=\s*"([^"]*)"/gu)].map(([, name = '', value = '']) => ({ name, value }));

/**
 * Pieces the board draws more than once with a switch input fixed per copy, as a row of all states: the board's
 * template holds the piece's tag twice or more, or inside an `@for`, and a copy sets a switch input to anything but
 * that switch's own value.
 */
export const galleryBoardsOf = (source: string, switchKeys: readonly string[]): GalleryBoard[] => {
  const components = componentsOf(source);
  const board = components.find((chunk) => /\bexport\s+default\s+class\b/u.test(chunk));
  const tags = components.filter((chunk) => chunk !== board).flatMap((chunk) => selectorOf(chunk) ?? []);

  if (!board || !switchKeys.length) return [];

  const template = templatesOf(board).join('\n');
  const loopItems = [...template.matchAll(/@for\s*\(\s*(\w+)\s+of\b/gu)].map(([, item]) => item);
  const isLoopItem = (value: string) => loopItems.some((item) => new RegExp(`^${item}\\b`, 'u').test(value.trim()));

  return tags.flatMap((tag) => {
    const copies = [...template.matchAll(new RegExp(`<${tag}\\b(?:[^>"']|"[^"]*"|'[^']*')*>`, 'gu'))].map(
      ([copy]) => copy,
    );
    const fixed = copies.flatMap((copy) =>
      boundInputsOf(copy).filter(
        ({ name, value }) => switchKeys.includes(name) && value.replace(/\s/gu, '') !== `${name}()`,
      ),
    );
    const inputs = [...new Set(fixed.map(({ name }) => name))];

    return (copies.length >= 2 && fixed.length) || fixed.some(({ value }) => isLoopItem(value))
      ? [{ tag, count: copies.length, inputs }]
      : [];
  });
};
