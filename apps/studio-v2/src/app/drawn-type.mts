const isComponent = (value: unknown) => typeof value === 'function' && 'ɵcmp' in value;

/**
 * The component a cell renders from an imported design module: the named `piece` when it is a component, else the
 * default export. Throws a remedy naming `entry` when that is no component, the case Angular reports as NG0919.
 */
export const drawnTypeOf = (module: Record<string, unknown>, entry: string, piece?: string | null): unknown => {
  const named = piece ? module[piece] : null;
  if (isComponent(named)) return named;

  const drawn = module['default'];
  if (isComponent(drawn)) return drawn;

  const file = entry.split('/').pop() ?? entry;
  const others = Object.entries(module)
    .filter(([name, value]) => name !== 'default' && isComponent(value))
    .map(([name]) => name);

  throw new Error(
    `${file} hat keinen export default einer Komponente: das Board des Teils ist der default export` +
      (others.length ? ` (exportierte Komponenten: ${others.join(', ')})` : '') +
      '. Schreibe export default class … oder export default <Klasse>;',
  );
};
