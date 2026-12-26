export const CLASS_DECLARATION =
  /^[ \t]*(?:(?:@Component\s*\(.*|\}\s*)\)[ \t]*)?(?:export\s+(?:default\s+)?)?(?:abstract\s+)?class(?![\w$]|\s*:)(?:\s+(?!extends\b|implements\b)([\w$]+))?/gmu;
const COMPONENT_DECORATOR = /@Component\s*\(/u;

/**
 * The class of `source` that is its component: the one named `className`, else the decorated, else the first exported one.
 * @param {string} source
 * @param {RegExpExecArray[]} declarations the matches of `CLASS_DECLARATION` in `source`
 * @param {string | null} className
 */
export const componentClassOf = (source, declarations, className) => {
  const named = declarations.find((match) => match[1] === className);
  if (named) return named;
  const isDecorated = (/** @type {RegExpExecArray} */ match) => {
    const before = declarations[declarations.indexOf(match) - 1];

    return COMPONENT_DECORATOR.test(source.slice(before?.index ?? 0, match.index));
  };
  const exported = declarations.filter(([text]) => /^\s*export\b/u.test(text));

  return exported.find(isDecorated) ?? exported[0] ?? declarations.find(isDecorated) ?? declarations[0];
};

/**
 * Whether `source` is empty or holds a plain class, so Studio is about to write the head that makes it a component.
 * @param {string} source
 */
export const isHeadOpen = (source) => {
  if (source.trim() === '') return true;
  const declarations = [...source.matchAll(CLASS_DECLARATION)];
  const declared = componentClassOf(source, declarations, null);
  if (!declared) return false;
  const before = declarations[declarations.indexOf(declared) - 1]?.index ?? 0;

  return !COMPONENT_DECORATOR.test(source.slice(before, declared.index + declared[0].length));
};
