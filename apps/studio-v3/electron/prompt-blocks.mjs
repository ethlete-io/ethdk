const MARKER = /<!-- block:([\w:-]+) -->/gu;

/**
 * `text` with every `<!-- block:<name> -->` marker replaced by `blocks[name](sdkBase)`. A marker without a block, or a
 * block without a marker, throws.
 */
export const filledPromptOf = (text, blocks, sdkBase = false) => {
  const used = new Set();
  const filled = text.replace(MARKER, (_, name) => {
    if (!Object.hasOwn(blocks, name)) throw new Error(`prompt marker block:${name} has no block`);
    used.add(name);

    return blocks[name](sdkBase);
  });
  const unused = Object.keys(blocks).filter((name) => !used.has(name));
  if (unused.length) throw new Error(`prompt block without a marker: ${unused.join(', ')}`);

  return filled;
};
