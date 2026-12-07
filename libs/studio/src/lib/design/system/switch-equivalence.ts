import { DesignConfig, DesignThemes } from '../design-config';
import { couldNotRenderText } from '../failure-line';
import { shooterOf } from '../ready-shots';
import { PartAddress } from '../shot';
import { drawingOn, WarmDraw } from '../warm-draw';
import { decodePng } from './part-compare';
import { partKeyOf, ResolvedProduct } from './resolve-product';
import { overlaySketch } from './sketch/overlay';
import { rejectionOf, Sketch } from './sketch/sketch';
import { SketchPartLoader } from './sketch/unchanged-states';
import { COLOR_SWITCHES } from './switch-case-frames';
import { SwitchCase, SwitchValue } from './switch-combinations';
import { productModuleIdOf, SketchVariant } from './system-modules';

export type SwitchEquivalence =
  | { state: string; verdict: 'equal'; inputs: SwitchCase }
  | { state: string; verdict: 'different'; inputs: SwitchCase; pixels: number; detail: string }
  | { state: string; verdict: 'unmatched'; reason: string };

type Shot = (options: PartAddress & { params: URLSearchParams; priority?: 'low' }) => Promise<{ png: Buffer }>;

type Impossible = { when: Record<string, unknown>; reason: string };

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

const switchesOf = (definition: unknown): Record<string, SwitchValue[]> =>
  isRecord(definition) && isRecord(definition['switches'])
    ? Object.fromEntries(
        Object.entries(definition['switches']).flatMap(([name, values]) =>
          Array.isArray(values) ? [[name, values as SwitchValue[]]] : [],
        ),
      )
    : {};

const impossibleOf = (definition: unknown): Impossible[] =>
  isRecord(definition) && Array.isArray(definition['impossible']) ? (definition['impossible'] as Impossible[]) : [];

const statesOf = (definition: unknown): Record<string, unknown> =>
  isRecord(definition) && isRecord(definition['states']) ? definition['states'] : {};

const differingPixelsOf = (old: Buffer, drawn: Buffer) => {
  const one = decodePng(old);
  const two = decodePng(drawn);

  if (one.width !== two.width || one.height !== two.height)
    return {
      pixels: Math.max(one.width * one.height, two.width * two.height),
      detail: `size ${one.width}x${one.height} against ${two.width}x${two.height}`,
    };

  let pixels = 0;

  for (let at = 0; at < one.data.length; at += 4)
    if (
      one.data[at] !== two.data[at] ||
      one.data[at + 1] !== two.data[at + 1] ||
      one.data[at + 2] !== two.data[at + 2] ||
      one.data[at + 3] !== two.data[at + 3]
    )
      pixels++;

  return { pixels, detail: `${one.width}x${one.height}` };
};

/**
 * Proves a part's switch conversion: every state of the old drawing (`old`) against a switch case of the converted
 * drawing (`converted`) that has the state's inputs. A switch the state leaves out starts at the value that draws like
 * the part without it on the first state that leaves it out, then moves to the value that draws this state closest to
 * the old one. A colour switch never moves: a state without a colour is drawn with no colour input at all (the unset
 * colour is a state of its own), and a state whose colour is no declared value takes the value named by the theme
 * type of that colour in `themes.colorTypes` (danger is `error`); a colour that is no registered theme draws no tint,
 * so it is drawn as the unset colour and the pixel compare decides. The case is drawn
 * over the state's own props, so its content (label, icon) and any forced interaction carry over; only the switch
 * inputs are written out. A state whose input is no declared switch value, whose case is impossible or whose left-out
 * switch has no default value is `unmatched`; a state no case draws the same is `different` with the pixels of its
 * closest case.
 */
export const switchEquivalenceOf = async (options: {
  product: string;
  part: string;
  old: unknown;
  converted: unknown;
  convertedOn: SketchVariant;
  pictureOf: Shot;
  themes?: DesignThemes | null;
}): Promise<SwitchEquivalence[]> => {
  const { product, part, old, converted, convertedOn, pictureOf, themes } = options;
  const switches = switchesOf(converted);
  const impossible = impossibleOf(converted);
  const states = Object.entries(statesOf(old));
  const shoot = ({ state, on, compose }: { state: string; on: SketchVariant | null; compose?: SwitchCase }) =>
    pictureOf({
      product,
      part,
      state,
      preset: null,
      width: null,
      sketch: on,
      interaction: null,
      params: new URLSearchParams(),
      priority: 'low',
      ...(compose && { compose: { [part]: compose } }),
    }).then((picture) => picture.png);
  const defaults = new Map<string, Promise<SwitchValue | undefined>>();
  const defaultOf = (name: string) => {
    const known = defaults.get(name);

    if (known) return known;

    const probe = states.find(([, props]) => !isRecord(props) || !(name in props))?.[0];
    const found = (async () => {
      if (probe === undefined) return undefined;

      const bare = await shoot({ state: probe, on: convertedOn });

      for (const value of switches[name] ?? [])
        if (
          differingPixelsOf(bare, await shoot({ state: probe, on: convertedOn, compose: { [name]: value } })).pixels ===
          0
        )
          return value;

      return undefined;
    })();

    defaults.set(name, found);

    return found;
  };

  return Promise.all(
    states.map(async ([state, props]): Promise<SwitchEquivalence> => {
      if (!isRecord(props)) return { state, verdict: 'unmatched', reason: 'the state is not a props object' };

      const inputs: SwitchCase = {};
      const left: string[] = [];

      for (const [name, values] of Object.entries(switches)) {
        const isColor = COLOR_SWITCHES.includes(name);

        if (isColor && !(name in props)) continue;

        if (name in props) {
          const given = props[name] as SwitchValue;
          const typed = isColor && !values.includes(given) ? themes?.colorTypes?.[String(given)] : undefined;
          const value = typed !== undefined && values.includes(typed) ? typed : given;

          if (isColor && !values.includes(value) && !(themes?.color ?? []).includes(String(given))) continue;

          if (!values.includes(value))
            return {
              state,
              verdict: 'unmatched',
              reason: `${name}=${JSON.stringify(value)} is no declared value of the ${name} switch (${values.map((entry) => JSON.stringify(entry)).join(', ')})`,
            };

          inputs[name] = value;
          continue;
        }

        const value = await defaultOf(name);

        if (value === undefined)
          return {
            state,
            verdict: 'unmatched',
            reason: `no declared value of the ${name} switch draws like the part without it`,
          };

        inputs[name] = value;
        left.push(name);
      }

      const blockedBy = (given: SwitchCase) =>
        impossible.find(({ when }) => Object.entries(when).every(([name, value]) => given[name] === value));
      const blocked = blockedBy(inputs);

      if (blocked) return { state, verdict: 'unmatched', reason: `the case is impossible: ${blocked.reason}` };

      const before = await shoot({ state, on: null });
      const drawn = async (compose: SwitchCase) => {
        const picture = await shoot({ state, on: convertedOn, compose });

        return { compose, ...differingPixelsOf(before, picture) };
      };
      let best = await drawn(inputs);

      for (const name of left.filter((entry) => !COLOR_SWITCHES.includes(entry))) {
        for (const value of switches[name] ?? []) {
          if (best.pixels === 0 || value === best.compose[name]) continue;

          const next = { ...best.compose, [name]: value };

          if (blockedBy(next)) continue;

          const tried = await drawn(next);

          if (tried.pixels < best.pixels) best = tried;
        }
      }

      return best.pixels === 0
        ? { state, verdict: 'equal', inputs: best.compose }
        : { state, verdict: 'different', inputs: best.compose, pixels: best.pixels, detail: best.detail };
    }),
  );
};

const inputsText = (inputs: SwitchCase) =>
  Object.entries(inputs)
    .map(([name, value]) => `${name}=${String(value)}`)
    .join(' ');

/** One line per state, `equal`, `different <n> px` or `unmatched <why>`, then a summary line. */
export const switchEquivalenceLinesOf = (results: SwitchEquivalence[]): string[] => {
  const count = (verdict: SwitchEquivalence['verdict']) => results.filter((entry) => entry.verdict === verdict).length;

  return [
    ...results.map((entry) =>
      entry.verdict === 'equal'
        ? `equal      ${entry.state}  [${inputsText(entry.inputs)}]`
        : entry.verdict === 'different'
          ? `different  ${entry.state}  [${inputsText(entry.inputs)}]  ${entry.pixels} px differ (${entry.detail})`
          : `unmatched  ${entry.state}  ${entry.reason}`,
    ),
    `${results.length} states: ${count('equal')} equal, ${count('different')} different, ${count('unmatched')} unmatched`,
  ];
};

/**
 * Shoots every state of the base part `part` and the switch case of each live variant of `sketch` on a render
 * server; one entry per variant with the verdict of each state, or why nothing could be drawn.
 */
export const switchEquivalenceRun = async (options: {
  target: string;
  config: DesignConfig;
  product: ResolvedProduct;
  sketch: Sketch;
  part: string;
  warm?: WarmDraw;
}): Promise<{ variant: string; results: SwitchEquivalence[] }[] | string> => {
  const { product, sketch, part } = options;
  const oldPart = product.parts.find((entry) => partKeyOf(entry) === part);

  if (!oldPart) return `${product.name} has no part ${part}`;

  try {
    return await drawingOn(options, async (drawing) => {
      const load: SketchPartLoader = ({ file, product: name, sketch: on }) =>
        drawing.server.ssrLoadModule(productModuleIdOf({ file, product: name, sketch: on }));
      const old = ((await load({ file: oldPart.file, product: product.name, sketch: null })) as { default?: unknown })
        .default;
      const runs: { variant: string; results: SwitchEquivalence[] }[] = [];

      for (const variant of sketch.variants.filter((entry) => !rejectionOf(sketch, entry))) {
        const on = { target: sketch.target, variant };
        const drawn = overlaySketch({ product, sketch, variant }).parts.find((entry) => partKeyOf(entry) === part);

        if (!drawn) continue;

        const converted = (
          (await load({ file: drawn.file, product: product.name, sketch: on })) as { default?: unknown }
        ).default;

        runs.push({
          variant,
          results: await switchEquivalenceOf({
            product: product.name,
            part,
            old,
            converted,
            convertedOn: on,
            pictureOf: shooterOf(options, drawing).pictureOf,
            themes: product.config.themes,
          }),
        });
      }

      return runs;
    });
  } catch (error) {
    return couldNotRenderText(sketch.target, error instanceof Error ? error.message : String(error));
  }
};
