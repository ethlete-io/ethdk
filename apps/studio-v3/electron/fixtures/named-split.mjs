import { isUnnamed } from '../split-components.mjs';
import { bausteineOf } from '../split-rename.mjs';
import { finishedSplitOf, isNumbered } from '../split-start-page.mjs';

const letterOf = (at) => String.fromCodePoint(65 + at);

/** `split` of `splitOf` with a name on every component and input that has none: Studio asks for the missing ones when it opens a product, and then writes and draws the page again. `chosen` holds names by key that win over the ones made here. */
export const namedSplitOf = (split, chosen = {}) => {
  const components = bausteineOf(split.files).filter(({ kind }) => kind === 'component');
  const unnamed = components.filter(({ name }) => isUnnamed(name));
  const names = Object.fromEntries([
    ...unnamed.map(({ key }, at) => [key, `Teil ${letterOf(at)}`]),
    ...components.flatMap(({ key, inputs }) =>
      inputs.filter(isNumbered).map((input, at) => [`${key}.${input}`, `weiteres${letterOf(at)}`]),
    ),
    ...Object.entries(chosen),
  ]);

  return finishedSplitOf(split, { names });
};
