// Invariant: Playwright calls only a real function and sends its source text, so `use` has to stand inside that text.
const inOneCall = (use) =>
  new Function(`return async (body, { selector, arg, isFirst }) => {
    const all = body.querySelectorAll(selector);
    if (all.length > 1 && !isFirst) throw new Error(selector + ' matches ' + all.length + ' elements');
    return all.length ? { value: await (${use})(all[0], arg) } : null;
  }`)();

const read = async (root, selector, use, arg, isFirst) => {
  for (;;) {
    const element = root.locator(selector);
    await (isFirst ? element.first() : element).waitFor({ state: 'attached' });
    // Ordering: Studio may draw a frame anew at any time. An element found in one call and read in the next can be
    // removed in between, and a removed one has no size and no style.
    const found = await root.locator('body').evaluate(inOneCall(use), { selector, arg, isFirst });
    if (found) return found.value;
  }
};

/**
 * Finds the one element of the canvas `root` that matches the CSS `selector` and returns `use(element, arg)`, both in
 * one call. `use` runs in the canvas, as in `locator.evaluate`.
 */
export const readInFrame = (root, selector, use, arg) => read(root, selector, use, arg, false);

/** Like `readInFrame`, for the first of several matches. */
export const readFirstInFrame = (root, selector, use, arg) => read(root, selector, use, arg, true);
