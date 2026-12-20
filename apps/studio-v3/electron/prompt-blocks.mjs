const MARKER = /^<!-- block:([\w:-]+) -->$/gmu;

/**
 * `text` with every `<!-- block:<name> -->` line replaced by `blocks[name]()`. A marker without a block, or a
 * block without a marker, throws.
 */
export const filledPromptOf = (text, blocks) => {
  const used = new Set();
  const filled = text.replace(MARKER, (_, name) => {
    if (!Object.hasOwn(blocks, name)) throw new Error(`prompt marker block:${name} has no block`);
    used.add(name);

    return blocks[name]();
  });
  const unused = Object.keys(blocks).filter((name) => !used.has(name));
  if (unused.length) throw new Error(`prompt block without a marker: ${unused.join(', ')}`);

  return filled;
};
