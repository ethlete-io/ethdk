const PROPERTY = /(?:^|[{;])\s*([a-z-]+)\s*:[^;{}]*(?=[;}])/gu;
const PLAIN_MODIFIER = /^[\d.]+$/u;
const PROBES = ['none', 'auto', '1', '[1px]', '[1]', '[50%]', '[1deg]', '[#123456]', '[url(a)]', '[top_left]', '(--a)'];

/** The properties `css` of one class sets, as one key: two classes can only say the same when their keys are equal. */
const keyOf = (css) => {
  const own = css.replaceAll(/@property[^{]*\{[^}]*\}/gu, '');
  const names = [...new Set([...own.matchAll(PROPERTY)].map(([, name]) => name))].sort();
  const standard = names.filter((name) => !name.startsWith('--'));

  return (standard.length ? standard : names).join();
};

const keysByOwner = (design, names) => {
  const css = design.candidatesToCss(names.map(([, name]) => name));
  const keys = new Map();
  for (const [at, [owner]] of names.entries())
    if (css[at] !== null) keys.set(owner, (keys.get(owner) ?? new Set()).add(keyOf(css[at])));

  return keys;
};

const rootOf = (name, roots) => {
  for (let end = name.length; end > 0; end = name.lastIndexOf('-', end - 1))
    if (roots.has(name.slice(0, end))) return name.slice(0, end);

  return null;
};

/** Which utilities of `design` set which properties. That does not depend on the values of a theme, so one index serves them all. */
export const classIndexOf = (design) => {
  const functional = new Set(design.utilities.keys('functional'));
  const fixed = new Set(design.utilities.keys('static'));
  const classes = Map.groupBy(design.getClassList(), ([name]) => (fixed.has(name) ? null : rootOf(name, functional)));
  const rootKeys = keysByOwner(
    design,
    [...functional].flatMap((root) => PROBES.map((value) => [root, `${root}-${value}`])),
  );
  const known = new Map();
  const classKeysOf = (root) => {
    if (!known.has(root))
      known.set(
        root,
        keysByOwner(
          design,
          (classes.get(root) ?? []).flatMap(([name, { modifiers }]) => [
            [name, name],
            ...modifiers.filter((one) => !PLAIN_MODIFIER.test(one)).map((one) => [name, `${name}/${one}`]),
          ]),
        ),
      );

    return known.get(root);
  };
  const rootsFor = (wanted) => {
    const properties = new Set([...wanted].flatMap((key) => key.split(',')));

    return [...rootKeys].flatMap(([root, keys]) =>
      [...keys].some((key) => key.split(',').some((property) => properties.has(property))) ? [root] : [],
    );
  };

  const classesFor = (wanted) =>
    [null, ...rootsFor(wanted)].flatMap((root) => {
      const keys = classKeysOf(root);

      return (classes.get(root) ?? []).filter(([name]) => [...(keys.get(name) ?? [])].some((key) => wanted.has(key)));
    });

  return { rootsFor, classesFor };
};

/**
 * Makes `design` look for another spelling of a class with one of the keys `wanted` only among the utilities that set the same
 * properties by `index`, instead of compiling every class it knows.
 */
export const withClassIndex = (design, index, wanted) => {
  const classes = index.classesFor(wanted);
  const { canonicalizeCandidates } = design;
  const keys = design.utilities.keys.bind(design.utilities);
  let roots = null;
  design.getClassList = () => classes;
  design.utilities.keys = (kind) => (kind === 'functional' && roots ? roots : keys(kind));
  design.canonicalizeCandidates = (names, options) => {
    roots = index.rootsFor(new Set(names.flatMap((name) => keysOf(design, name))));
    try {
      return canonicalizeCandidates.call(design, names, options);
    } finally {
      roots = null;
    }
  };

  return design;
};

/** The keys of the class `name`, without its variants, with and without its modifier. */
export const keysOf = (design, name) =>
  design.parseCandidate(name).flatMap((candidate) => {
    const bare = { ...candidate, variants: [], important: false };
    const names = [bare, ...(bare.modifier ? [{ ...bare, modifier: null }] : [])].map((one) =>
      design.printCandidate(one),
    );

    return design.candidatesToCss(names).flatMap((css) => (css === null ? [] : [keyOf(css)]));
  });
