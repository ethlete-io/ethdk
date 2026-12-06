import { DesignConfig } from '../../design-config';
import { PartModuleLoader, withPartLoader } from '../action-lost';
import { Problem } from '../problem';
import { partKeyOf, ResolvedPart, ResolvedProduct } from '../resolve-product';

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

const TAG = /<(\/?)([a-zA-Z][\w-]*)((?:"[^"]*"|'[^']*'|[^'">])*?)(\/?)>|([^<]+)/gu;
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'wbr']);
const attributeOf = (attributes: string, name: string) => {
  const match = attributes.match(new RegExp(`(?:^|\\s)${name}(?:\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+)))?`, 'u'));

  return match ? (match[1] ?? match[2] ?? match[3] ?? '') : null;
};

type Node = { tag: string; view: number | null };

/** Walks the elements of `markup` with the `data-et-view` region each one sits in. */
const walk = (markup: string, visit: (event: { attributes: string; view: number | null }) => void) => {
  const stack: Node[] = [];
  let views = 0;

  for (const match of markup.matchAll(TAG)) {
    const top = stack[stack.length - 1];
    const [, closing, tag, attributes = '', selfClosing, text] = match;

    if (text !== undefined) continue;

    const name = (tag as string).toLowerCase();

    if (closing) {
      const at = stack.map((node) => node.tag).lastIndexOf(name);

      if (at >= 0) stack.length = at;
      continue;
    }

    const node: Node = {
      tag: name,
      view: attributeOf(attributes, 'data-et-view') === null ? (top?.view ?? null) : ++views,
    };

    visit({ attributes, view: node.view });
    if (!selfClosing && !VOID.has(name) && name !== 'script' && name !== 'style') stack.push(node);
  }
};

/** Each status a state's markup marks with `data-et-status` more than once inside one `data-et-view` region. */
export const statusesTwiceOf = (markup: string): string[] => {
  const seen = new Map<string, number>();

  walk(markup, ({ attributes, view }) => {
    const status = attributeOf(attributes, 'data-et-status');

    if (status) seen.set(`${view ?? 0}\u0000${status}`, (seen.get(`${view ?? 0}\u0000${status}`) ?? 0) + 1);
  });

  return [
    ...new Set([...seen].filter(([, count]) => count > 1).map(([key]) => key.split('\u0000')[1] as string)),
  ].sort();
};

/** The `STATUS-TWICE` warnings of one part, from the markup each state draws (`drawn`, keyed by state). */
export const coverageGapsOf = (options: { file: string; part: string; drawn: Record<string, string> }): Problem[] => {
  const { file, part } = options;

  return Object.entries(options.drawn).flatMap(([state, markup]) => {
    const statuses = statusesTwiceOf(markup);

    return statuses.length
      ? [
          {
            rule: 'STATUS-TWICE',
            file,
            part,
            at: `state ${state}`,
            message: `state ${state}: shows the status ${statuses.map((status) => `"${status}"`).join(', ')} twice in one view`,
          },
        ]
      : [];
  });
};

const STATUS_SOURCE = /data-et-status/u;

const drawnStatesOf = async (definition: Record<string, unknown>) => {
  const render = definition['render'] as (props: unknown) => unknown;
  const drawn: Record<string, string> = {};

  for (const [state, props] of Object.entries(definition['states'] as Record<string, unknown>)) {
    const result = await Promise.resolve()
      .then(() => render(props))
      .catch(() => null);

    if (isRecord(result) && typeof result['body'] === 'string') drawn[state] = result['body'];
  }

  return drawn;
};

const gapsOfPart = async (options: { load: PartModuleLoader; product: ResolvedProduct; part: ResolvedPart }) => {
  const module = await options.load({ file: options.part.file, product: options.product.name }).catch(() => null);
  const definition = isRecord(module) ? module['default'] : null;

  if (!isRecord(definition) || typeof definition['render'] !== 'function' || !isRecord(definition['states'])) return [];

  return coverageGapsOf({
    file: options.part.file,
    part: partKeyOf(options.part),
    drawn: await drawnStatesOf(definition),
  });
};

/** The `STATUS-TWICE` warnings of a product's own parts that mark a status; only those parts are loaded. */
export const designCoverageOf = async (options: {
  target: string;
  config: DesignConfig;
  product: ResolvedProduct;
  part?: string;
  load?: PartModuleLoader;
}): Promise<Problem[]> => {
  const parts = options.product.parts.filter(
    (part) =>
      part.origin !== 'base' && (!options.part || partKeyOf(part) === options.part) && STATUS_SOURCE.test(part.source),
  );

  if (parts.length === 0) return [];

  const read = async (load: PartModuleLoader) => {
    const found: Problem[] = [];

    for (const part of parts) found.push(...(await gapsOfPart({ load, product: options.product, part })));

    return found;
  };

  return options.load ? read(options.load) : withPartLoader(options, read);
};
