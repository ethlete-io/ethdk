import postcss from 'postcss';
import { colorCheckOf } from './css-longhands.mjs';
import { elementsOf, ROOT_FONT_PX, utilityReaderOf } from './tailwind-css.mjs';

const VARIABLE = /var\((--[\w-]+)(?:\s*,((?:[^()]|\((?:[^()]|\([^()]*\))*\))*))?\)/gu;
const NAMED_VARIABLE = /\((?:[a-z-]+:)?(--[\w-]+)\)/gu;
const THEME_VALUE = /^--(?!color-|animate-|default-)/u;

/** The custom properties of `css` that have one value everywhere, by name. */
const fixedTokensOf = (css) => {
  const values = new Map();
  postcss.parse(css).walkDecls(/^--/u, ({ prop, value }) => void values.set(prop, values.has(prop) ? null : value));

  return new Map([...values].filter(([, value]) => value !== null));
};

const resolvedOf = (value, tokens, depth = 0) =>
  depth > 8
    ? value
    : value.replaceAll(VARIABLE, (text, name) =>
        tokens.has(name) ? resolvedOf(tokens.get(name), tokens, depth + 1) : text,
      );

/** Css for a design system that knows what the tokens of a product (`tokens`, its css) stand for, so a value and the theme name for it compile to the same. */
export const themeValuesOf = (design, tokens) => {
  const fixed = fixedTokensOf(tokens);
  const lines = [...design.theme.entries()].flatMap(([name, { value }]) => {
    const resolved = THEME_VALUE.test(name) ? resolvedOf(value, fixed) : value;

    return resolved === value ? [] : [`${name}: ${resolved};`];
  });

  return lines.length ? `@theme inline { ${lines.join(' ')} }` : '';
};

const inCandidate = (value) =>
  value
    .trim()
    .replaceAll(/\s*,\s*/gu, ',')
    .replaceAll(/\s+/gu, '_');

/**
 * `html` with each utility in its class attributes written as Tailwind writes it, with the names of the theme, and without the ones
 * that say nothing more than another one there. `design` is the design system, `valuedFor` gives the one with `themeValuesOf` for the
 * names it is asked about; a name that `isKept` stays as it is.
 */
export const canonicalClassesOf = async (html, { design, valuedFor, tokens, css, isKept }) => {
  const elements = elementsOf(html).filter(({ classes, valueSpan }) => valueSpan && classes.size);
  const fixed = fixedTokensOf(tokens);
  const readerOf = utilityReaderOf(design, colorCheckOf(`${tokens}\n${css}`));
  const isUtility = (name) => !isKept(name) && design.candidatesToCss([name])[0] !== null;
  const variablesOf = (name) => [...name.matchAll(NAMED_VARIABLE)].map(([, variable]) => variable);
  const plainOf = (name) => {
    if (!variablesOf(name).some((variable) => fixed.has(variable))) return null;
    const spelled = name.replace(/-\((?:[a-z-]+:)?(--[\w-]+)\)/gu, (text, variable) =>
      fixed.has(variable) ? `-[var(${variable})]` : text,
    );

    return inCandidate(resolvedOf(spelled, fixed));
  };
  const written = [...new Set(elements.flatMap(({ classes }) => [...classes]))].filter(
    (name) => /[[(]/u.test(name) && isUtility(name),
  );
  const plains = new Map(written.map((name) => [name, plainOf(name)]));
  const valued = await valuedFor([...plains].flat().filter((name) => name !== null));
  const canonical = (name) => valued.canonicalizeCandidates([name], { rem: ROOT_FONT_PX })[0];
  const renamedOf = (name) => {
    const isGood = (next) => {
      const compiled = isKept(next) ? null : design.candidatesToCss([next])[0];

      return compiled && variablesOf(name).every((variable) => compiled.includes(variable));
    };
    const plain = plains.get(name);
    const ways = plain === null ? [] : [canonical(plain)].filter((way) => !way.includes('['));

    return [...ways, canonical(name)].find(isGood) ?? name;
  };
  const renamed = new Map(written.map((name) => [name, renamedOf(name)]));
  const sameBlock = (one, other) =>
    String(one.medias) === String(other.medias) &&
    one.isImportant === other.isImportant &&
    one.compounds.slice(1).length === other.compounds.slice(1).length;
  const isSaidBy = (block, name, other, otherName) =>
    !block.sets.size &&
    sameBlock(block, other) &&
    statesOf(name) === statesOf(otherName) &&
    [...block.longhands].every(([prop, value]) => other.longhands.get(prop) === value);
  const statesOf = (name) =>
    name
      .replaceAll(/\[[^\]]*\]|\([^)]*\)/gu, (text) => text.replaceAll(':', ''))
      .split(':')
      .slice(0, -1)
      .join(':');
  const withoutSaid = (names) => {
    const left = [...names];
    for (const name of names) {
      const blocks = readerOf(name);
      if (blocks?.length !== 1 || !blocks[0].longhands.size) continue;
      const [block] = blocks;
      const others = left.filter((one) => one !== name).map((one) => [one, readerOf(one) ?? []]);
      const isSaid = others.some(
        ([one, [other, ...more]]) => other && !more.length && isSaidBy(block, name, other, one),
      );
      const isContested = others.some(([, all]) =>
        all.some(({ longhands }) =>
          [...block.longhands].some(([prop, value]) => longhands.has(prop) && longhands.get(prop) !== value),
        ),
      );
      if (isSaid && !isContested) left.splice(left.indexOf(name), 1);
    }

    return left;
  };
  let out = html;
  for (const { classes, valueSpan } of elements.toReversed()) {
    const own = [...classes].filter((name) => !isUtility(name));
    const utilities = [...new Set([...classes].filter(isUtility).map((name) => renamed.get(name) ?? name))];
    const names = withoutSaid(utilities);
    const order = new Map(design.getClassOrder(names));
    names.sort((a, b) => Number((order.get(a) ?? 0n) - (order.get(b) ?? 0n)));
    const text = [...own, ...names].join(' ');
    if (text !== [...classes].join(' '))
      out = `${out.slice(0, valueSpan.start.offset)}${text}${out.slice(valueSpan.end.offset)}`;
  }

  return out;
};
