const CLASS_ATTRIBUTE = /(?<![\w-])class\s*=\s*(?:"([^"]*)"|'([^']*)')/gu;
const VARIANT = /^(?:[a-z@*][\w-]*(?:[[(][^\s]*[\])])?(?:\/\w+)?|\[[^\s]+\]):\S/u;
const ARBITRARY = /^-?[a-z][a-z-]*-(?:\[[^\s]+\]|\(--[^\s]+\))/u;
const SCALE =
  /^-?(?:[mp][trblxyse]?|gap(?:-[xy])?|space-[xy]|[wh]|size|(?:min|max)-[wh]|inset(?:-[xy])?|top|right|bottom|left|basis)-(?:\d+(?:\.\d+)?|\d+\/\d+|px|full|auto|screen)$/u;

const classesOf = (html: string) =>
  [...html.replace(/<!--[\s\S]*?-->/gu, '').matchAll(CLASS_ATTRIBUTE)].flatMap((match) =>
    (match[1] ?? match[2] ?? '').split(/\s+/u).filter(Boolean),
  );

const declares = (css: string, name: string) =>
  new RegExp(`\\.${name.replace(/[$()*+./?[\]^{|}]/gu, '\\$&')}(?![\\w-])`, 'u').test(css.replaceAll('\\', ''));

/** Whether a free page is drawn with Tailwind: it has a class only Tailwind could mean (a variant, an arbitrary value, a spacing or size step) that its own css does not declare. A plain word like `flex` or `hidden` alone may be the page's own name. */
export const usesTailwind = ({ html, css }: { html: string; css: string }) =>
  classesOf(html).some(
    (name) => (VARIANT.test(name) || ARBITRARY.test(name) || SCALE.test(name)) && !declares(css, name),
  );
