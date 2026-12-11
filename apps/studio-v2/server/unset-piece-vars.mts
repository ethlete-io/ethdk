import { namedPieceExportsOf } from './merged-parts.mts';
import { declaredVarsOf } from './product-theme.mts';
import { cssOf, withoutComments } from './source-css.mts';

export type UnsetPieceVars = { piece: string; vars: string[] };

const PRODUCT_TOKEN = '--et-';
const VAR_WITHOUT_FALLBACK = /var\(\s*(--[\w-]+)\s*\)/gu;
const BOUND_VAR = /(?:style\.|setProperty\(\s*['"`])(--[\w-]+)/gu;

const ownDecoratorOf = (componentSource: string) => {
  const at = componentSource.lastIndexOf('@Component(');

  return at === -1 ? componentSource : componentSource.slice(at);
};

/**
 * The custom properties each exported piece reads without a fallback but neither declares in its own styles nor binds
 * itself, product tokens (`--et-*`) aside: rendered alone, as the board and every importer render it, they are unset.
 */
export const unsetPieceVarsOf = (source: string): UnsetPieceVars[] =>
  namedPieceExportsOf(source).flatMap(({ name, componentSource }) => {
    const own = ownDecoratorOf(componentSource);
    const css = cssOf(own).map(withoutComments).join('\n');
    const defined = new Set([...declaredVarsOf(css), ...[...own.matchAll(BOUND_VAR)].map(([, bound]) => bound)]);
    const vars = [
      ...new Set(
        [...own.matchAll(VAR_WITHOUT_FALLBACK)]
          .map(([, used = '']) => used)
          .filter((used) => !used.startsWith(PRODUCT_TOKEN) && !defined.has(used)),
      ),
    ];

    return vars.length ? [{ piece: name, vars }] : [];
  });

export const unsetPieceVarMessagesOf = (key: string, source: string) =>
  unsetPieceVarsOf(source).map(
    ({ piece, vars }) =>
      `Richtung ${key}: ${piece} nutzt ${vars.join(', ')}, setzt sie aber nicht selbst - allein gerendert (Tafel, ` +
      'jede Seite, die es importiert) sind sie leer, Farben fallen auf den Standard (SVG-Füllung: Schwarz). ' +
      `Deklariere sie auf dem :host von ${piece}: das Aussehen eines Teils gehört in den Teil.`,
  );
