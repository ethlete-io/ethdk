import { COMPONENT_MARK } from './split-known.mjs';

const READ = /\[data-component(?![\w-])(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([\w-]+))\s*\])?/gu;
const READ_IN_CLASS = /(\[data-|data-\[)component(?![\w-])/gu;

const freeNameOf = (text) => {
  const isTaken = (name) => new RegExp(`data-(?:\\[)?${name}(?![\\w-])`, 'u').test(text);
  let name = 'look';
  for (let at = 2; isTaken(name); at++) name = `look-${at}`;

  return name;
};

/**
 * `page` (`{ html, css }`) with an attribute of its own on each element whose look hangs on the agent's component mark: a split
 * takes the marks away, so a rule that selects by one reads that attribute instead.
 */
export const withReadMarksOf = (page) => {
  const { html, css } = page;
  const reads = [...css.matchAll(READ)].map(([, ...values]) => values.find((value) => value !== undefined));
  const isReadInClass = html.search(READ_IN_CLASS) >= 0;
  if (!reads.length && !isReadInClass) return page;
  const name = freeNameOf(`${html}\n${css}`);
  const isRead = (value) => isReadInClass || reads.includes(undefined) || reads.includes(value);

  return {
    ...page,
    html: html
      .replace(READ_IN_CLASS, (_, start) => `${start}${name}`)
      .replace(COMPONENT_MARK, (mark, ...values) =>
        isRead(values.slice(0, 3).find((value) => value !== undefined) ?? '')
          ? `${mark}${mark.replace('data-component', `data-${name}`)}`
          : mark,
      ),
    css: css.replace(READ, (read) => read.replace('data-component', `data-${name}`)),
  };
};
