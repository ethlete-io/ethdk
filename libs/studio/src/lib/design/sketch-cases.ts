import { existsSync, readFileSync, rmSync } from 'fs';
import { resolve } from 'path';
import { couldNotRenderText } from './failure-line';
import { DesignConfig } from './design-config';
import { partKeyOf, ResolvedProduct } from './system/resolve-product';
import { isEditSketch } from './system/sketch/merged-parts';
import { overlaySketch } from './system/sketch/overlay';
import { rejectionOf, Sketch, writeSketchFile } from './system/sketch/sketch';
import { SketchPartLoader } from './system/sketch/unchanged-states';
import { productModuleIdOf } from './system/system-modules';
import { loadingOn, WarmDraw } from './warm-draw';

const LEGACY_CASES_FILE = 'cases.json';

const CASE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;

type LoadedPart = { states?: unknown; interactions?: unknown; widths?: unknown; controls?: unknown };

const CASE_OF_INPUT: Record<string, string> = { pointer: 'hover', keyboard: 'focus' };

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

/** The cases of a `--cases` comma list, or why it is no list of state names. */
export const casesOf = (value: string): string[] | string => {
  const cases = [...new Set(value.split(',').map((entry) => entry.trim()))].filter((entry) => entry !== '');
  const wrong = cases.filter((entry) => !CASE.test(entry));

  if (cases.length === 0) return '--cases needs a comma list of state names, e.g. --cases mobile,hover,long-title';
  if (wrong.length > 0)
    return `--cases takes state names in kebab case (or a width in px): ${wrong.join(', ')} is none - name the state after the case, e.g. long-title`;

  return cases;
};

/** The cases of the source design the sketch must draw a state for, from `sketch.json` or a sketch's older `cases.json`. */
export const readCases = (sketch: Pick<Sketch, 'dir' | 'cases'>): string[] => {
  if (sketch.cases !== undefined) return sketch.cases;

  const file = resolve(sketch.dir, LEGACY_CASES_FILE);

  if (!existsSync(file)) return [];

  const parsed = JSON.parse(readFileSync(file, 'utf8')) as { cases?: unknown };

  return Array.isArray(parsed.cases) ? parsed.cases.filter((entry): entry is string => typeof entry === 'string') : [];
};

/** Adds `cases` to the recorded ones in `sketch.json` and returns the sketch; no command removes a recorded case. */
export const addCases = (sketch: Sketch, cases: string[]): Sketch => {
  const edited: Sketch = { ...sketch, cases: [...new Set([...readCases(sketch), ...cases])] };

  writeSketchFile(edited, { base: sketch });
  rmSync(resolve(sketch.dir, LEGACY_CASES_FILE), { force: true });

  return edited;
};

/**
 * Why `sketch check` and `sketch ready` refuse a sketch of a product drawn from a source design (config `source`)
 * that records no cases, or null; an edit sketch is exempt.
 */
export const unrecordedCasesLineOf = (options: { product: ResolvedProduct; sketch: Sketch }): string | null => {
  const { product, sketch } = options;
  const source = product.config.source;

  if (!source || isEditSketch(sketch) || readCases(sketch).length > 0) return null;

  return (
    `${sketch.target} records no cases of the source design ${source}: run ` +
    `sketch cases ${sketch.target} <state,state> --product ${product.name} --by <model id> with every case it shows ` +
    `of this part (phone and desktop width, hover, focus, the longest text, each badge) - ready refuses until they are recorded`
  );
};

const controlCasesOf = (part: LoadedPart) =>
  (isRecord(part.controls) ? Object.values(part.controls) : [])
    .flatMap((control) => (isRecord(control) && Array.isArray(control['input']) ? control['input'] : []))
    .flatMap((input) => (typeof input === 'string' && CASE_OF_INPUT[input] ? [CASE_OF_INPUT[input]] : []));

const coversCase = ({ part, presets }: { part: LoadedPart; presets: string[] | null }, entry: string) => {
  const states = isRecord(part.states) ? Object.keys(part.states) : [];

  return (
    states.some((state) => state === entry || state.startsWith(`${entry}-`) || state.endsWith(`-${entry}`)) ||
    (Array.isArray(part.interactions) && part.interactions.includes(entry)) ||
    (Array.isArray(part.widths) && part.widths.some((width) => String(width) === entry)) ||
    (presets ?? []).includes(entry)
  );
};

/**
 * One line per live variant that draws no state for a recorded case of the source design. A target covers a case
 * with a state named after it (alone, or as the first or last word, `hover` in `danger-hover`), an interaction, a
 * width or, on a page, a preset of that name. A control the part declares adds `hover` for pointer and `focus` for
 * keyboard input to the recorded cases. A variant whose target fails to load is left to the load check.
 */
export const missingCaseLinesOf = async (options: {
  product: ResolvedProduct;
  sketch: Sketch;
  load: SketchPartLoader;
}): Promise<string[]> => {
  const { product, sketch, load } = options;
  const cases = readCases(sketch);
  const lines: string[] = [];

  if (cases.length === 0) return [];

  for (const variant of sketch.variants.filter((entry) => !rejectionOf(sketch, entry))) {
    const parts: { part: LoadedPart; presets: string[] | null }[] = [];

    for (const target of sketch.targets) {
      const drawn = overlaySketch({ product, sketch, variant }).parts.find((part) => partKeyOf(part) === target);
      const loaded = drawn
        ? (
            (await load({
              file: drawn.file,
              product: product.name,
              sketch: { target: sketch.target, variant },
            }).catch(() => null)) as { default?: unknown } | null
          )?.default
        : undefined;

      if (isRecord(loaded))
        parts.push({ part: loaded, presets: drawn?.layer === 'pages' ? Object.keys(product.presets) : null });
    }

    if (parts.length === 0) continue;

    const required = [...new Set([...cases, ...parts.flatMap(({ part }) => controlCasesOf(part))])];
    const missing = required.filter((entry) => !parts.some((drawn) => coversCase(drawn, entry)));

    if (missing.length > 0)
      lines.push(
        `${sketch.target} ${variant}: no state draws ${missing.join(', ')}, which the source design shows - ` +
          `draw a state named after each case; a case never waits for a later round`,
      );
  }

  return lines;
};

/** Loads each target of each live variant on a render server when the sketch records cases; see `missingCaseLinesOf`. */
export const missingCaseLines = async (options: {
  target: string;
  config: DesignConfig;
  product: ResolvedProduct;
  sketch: Sketch;
  warm?: WarmDraw;
}): Promise<string[]> => {
  if (readCases(options.sketch).length === 0) return [];

  try {
    return await loadingOn(options, (server) =>
      missingCaseLinesOf({
        product: options.product,
        sketch: options.sketch,
        load: ({ file, product, sketch }) => server.ssrLoadModule(productModuleIdOf({ file, product, sketch })),
      }),
    );
  } catch (error) {
    return [couldNotRenderText(options.sketch.target, error instanceof Error ? error.message : String(error))];
  }
};
