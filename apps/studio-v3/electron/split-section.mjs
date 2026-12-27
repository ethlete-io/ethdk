import { splitComponentFilesOf } from './split-components.mjs';
import { knownFilesOf } from './split-known.mjs';

const PAGE = 'pages/start/page';
export const HOST_ATTRIBUTE = 'data-studio-host';
const HOST = `[${HOST_ATTRIBUTE}]`;

export const asPageCss = (css) =>
  css.replace(/:host\(([^()]*)\)/gu, `${HOST}:is($1)`).replace(/:host(?![\w(-])/gu, HOST);
export const asOwnCss = (css) =>
  css
    .replace(/\[data-studio-host\]((?::is\([^()]*\))?):not\(:where\([^()]*\)\)/gu, `${HOST}$1`)
    .replace(/\[data-studio-host\]:is\(([^()]*)\)/gu, ':host($1)')
    .replaceAll(HOST, ':host');

/**
 * The template of one section (`{ id, tag, attributes, html, css, source }`: `attributes` is the text of the static ones on
 * its tag, `source` its class) with its pieces as components: those of `known` it can take, widened where it needs more, and
 * new ones. `files` are those of the components, relative to the product; the class of the section stays as it is. `taken` are the
 * offsets in `html` of the places that a known one takes, `changes` how much each of these changes that component (0: it stays as it is). Null when there is no component in it. Throws when the section cannot be split alone. `options` are those of `splitComponentFilesOf`.
 */
export function splitSectionOf(
  { id, tag, attributes = '', html, css, source, names, isUtility, utilityCssOf },
  options,
) {
  if (/:host-context|::ng-deep/u.test(css)) throw new Error('its css reaches outside the section');
  // The reference keeps the tag as markup, so only the components are cut and the class stays in one piece.
  const start = `<${tag} data-section="${id}" data-studio-host${attributes} #studioHost>`;
  const end = `</${tag}>`;
  const page = { html: `${start}${html}${end}`, css: asPageCss(css), source, names, isUtility, utilityCssOf };
  const split = splitComponentFilesOf(page, options);
  const { components, widened, reused, refused } = split;
  if (Object.keys(split.files).some((path) => path.startsWith('elements/')))
    throw new Error('it holds a section of its own');
  if (![components, widened, reused].some((list) => list.length)) return { refused };
  const files = Object.fromEntries(Object.entries(split.files).filter(([path]) => path.startsWith('components/')));
  if (Object.values(files).some((text) => text.includes('data-studio-host')))
    throw new Error('a component would read the tag of the section');
  const cut = split.files[`${PAGE}.html`];
  if (!cut.startsWith(start) || !cut.endsWith(end)) throw new Error('its tag did not stay');

  return {
    html: cut.slice(start.length, -end.length),
    css: asOwnCss(split.files[`${PAGE}.css`]),
    files: { ...files, ...knownFilesOf([...components, ...widened]) },
    components: components.map(({ id: own, tag: ownTag }) => ({ id: own, tag: ownTag })),
    taken: split.taken.map((at) => at - start.length),
    changes: split.changes,
    refused,
  };
}
