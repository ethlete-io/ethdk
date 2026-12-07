import { INTERACTIONS } from '../../force-interactions';
import { partKeyOf, ResolvedProduct } from '../resolve-product';
import { hasOwnedControls } from '../rules/state-inner';
import { overlaySketch } from './overlay';
import { ReadyFinding } from './ready-findings';
import { rejectionOf, runningRoundOf, Sketch } from './sketch';
import { restStatesOf, SketchPartLoader } from './unchanged-states';

export const INTERACTION_ROUND_RULE = 'INTERACTION-ROUND';

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

const PAIRED_INTERACTIONS = INTERACTIONS.filter((interaction) => interaction !== 'disabled');

/** The hover, focus-visible and active states of `definition` that no grid row sets beside a rest state. */
const unpairedInteractionStatesOf = (definition: unknown): string[] => {
  if (!isRecord(definition) || !isRecord(definition['states'])) return [];

  const states = Object.keys(definition['states']);
  const paired = restStatesOf(definition['grid'], new Set(states));

  return states.filter(
    (state) =>
      !paired.has(state) &&
      PAIRED_INTERACTIONS.some((interaction) => state === interaction || state.endsWith(`-${interaction}`)),
  );
};

export const drawnInteractionsOf = (definition: unknown): string[] => {
  if (!isRecord(definition)) return [];

  const declared = Array.isArray(definition['interactions']) ? definition['interactions'] : [];
  const grid = definition['grid'];
  const columns =
    isRecord(grid) && isRecord(grid['rows'])
      ? Object.values(grid['rows']).flatMap((cells) => (isRecord(cells) ? Object.keys(cells) : []))
      : [];
  const states = isRecord(definition['states']) ? Object.keys(definition['states']) : [];

  return INTERACTIONS.filter(
    (interaction) =>
      declared.includes(interaction) ||
      columns.includes(interaction) ||
      states.some((state) => state === interaction || state.endsWith(`-${interaction}`)),
  );
};

const statesDrawingInteractionsOf = (definition: unknown, interactions: string[]): string[] => {
  if (!isRecord(definition) || !isRecord(definition['states'])) return [];

  const states = Object.keys(definition['states']);
  const declared = definition['interactions'];

  if (Array.isArray(declared) && interactions.some((interaction) => declared.includes(interaction))) return states;

  const grid = definition['grid'];
  const rows = isRecord(grid) && isRecord(grid['rows']) ? Object.values(grid['rows']).filter(isRecord) : [];
  const cells = new Set(rows.flatMap((row) => interactions.map((interaction) => row[interaction])));

  return states.filter(
    (state) =>
      cells.has(state) ||
      interactions.some((interaction) => state === interaction || state.endsWith(`-${interaction}`)),
  );
};

/** The targets of a sketch that are new parts: their first round draws them only at rest. */
export const freshTargetsOf = (options: { product: ResolvedProduct; sketch: Pick<Sketch, 'targets'> }): string[] => {
  const known = new Set(options.product.parts.map(partKeyOf));

  return options.sketch.targets.filter((target) => !known.has(target));
};

const UNPAIRED_FIX =
  'build them with interactionRows(rows, { interactions, force }) from `@design-system` and spread its states and ' +
  'grid into definePart';

const loadedDefinitionOf = async (load: SketchPartLoader, options: Parameters<SketchPartLoader>[0]): Promise<unknown> =>
  ((await load(options).catch(() => null)) as { default?: unknown } | null)?.default;

export const interactionRoundFindingsOf = async (options: {
  product: ResolvedProduct;
  sketch: Sketch;
  load: SketchPartLoader;
}): Promise<ReadyFinding[]> => {
  const { product, sketch, load } = options;
  const fresh = new Set(freshTargetsOf({ product, sketch }));
  const round = runningRoundOf(sketch);
  const drops = round.drops ?? [];
  const first = sketch.rounds.length === 1;
  const findings: ReadyFinding[] = [];

  const live = sketch.variants.filter(
    (variant) => !rejectionOf(sketch, variant) && sketch.variantInfo[variant]?.round === round.key,
  );

  for (const variant of live) {
    const parts = overlaySketch({ product, sketch, variant }).parts;

    for (const target of sketch.targets) {
      const part = parts.find((entry) => partKeyOf(entry) === target);

      if (!part) continue;

      const definition = await loadedDefinitionOf(load, {
        file: part.file,
        product: product.name,
        sketch: { target: sketch.target, variant },
      });
      const prefix = `${INTERACTION_ROUND_RULE} ${sketch.target} ${variant} ${target}:`;
      const report = (message: string, states: string[] = []) =>
        findings.push({ line: `${prefix} ${message}`, scope: { part: target, variants: [variant], states } });

      if (!fresh.has(target)) {
        const unpaired = unpairedInteractionStatesOf(definition);

        if (unpaired.length > 0 && (await hasOwnedControls({ own: target, definition })))
          report(
            `the edit writes ${unpaired.join(', ')} beside no rest state in a grid row, so \`sketch ready\` ` +
              `cannot compare them with rest - ${UNPAIRED_FIX}`,
            unpaired,
          );

        continue;
      }

      const drawn = drawnInteractionsOf(definition);
      const missing = INTERACTIONS.filter(
        (interaction) => !drawn.includes(interaction) && !drops.includes(interaction),
      );
      const droppedButDrawn = first ? [] : drawn.filter((interaction) => drops.includes(interaction));
      const unpaired = first ? [] : unpairedInteractionStatesOf(definition);

      if (droppedButDrawn.length > 0) {
        const kept = drops.filter((interaction) => !droppedButDrawn.includes(interaction));

        report(
          `round ${round.key} drops ${droppedButDrawn.join(', ')}, but this variant draws ` +
            `${droppedButDrawn.length === 1 ? 'it' : 'them'} - a drop is for an interaction the part cannot have: ` +
            `remove the drop with \`sketch round ${sketch.target} ${round.key} --drops ` +
            `${kept.length > 0 ? kept.join(',') : "''"}\`, or remove the ${droppedButDrawn.join(', ')} states`,
          statesDrawingInteractionsOf(definition, droppedButDrawn),
        );
      }

      if ((first ? drawn.length === 0 : missing.length === 0) && unpaired.length === 0) continue;

      const own = await hasOwnedControls({ own: target, definition });

      if (own && unpaired.length > 0)
        report(
          `${unpaired.join(', ')} stand beside no rest state in a grid row, so \`sketch ready\` cannot ` +
            `compare them with rest - ${UNPAIRED_FIX}`,
          unpaired,
        );

      if (first ? drawn.length === 0 : missing.length === 0) continue;

      if (first)
        report(
          'the first round of a new part draws only rest, one state per content, but it draws ' +
            `${drawn.join(', ')} - remove them` +
            (own
              ? `; once the user picks a base variant, open a second round from it ` +
                `with \`sketch variant ${sketch.target} <key> --from <picked> --round <title> --note <why>\` and draw them there`
              : ''),
          statesDrawingInteractionsOf(definition, drawn),
        );
      else if (own)
        report(
          `round ${round.key} draws the interactions of the picked base, but it lacks ` +
            `${missing.join(', ')} - draw them (interactionRows or \`interactions\`, a disabled row), or drop ` +
            `the ones the part cannot have with \`sketch round ${sketch.target} ${round.key} --drops ` +
            `${missing.join(',')}\``,
        );
    }
  }

  return findings;
};
