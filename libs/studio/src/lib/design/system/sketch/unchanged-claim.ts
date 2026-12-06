import { Sketch } from './sketch';
import { VariantChange } from './viewed-shots';

const UNCHANGED_CLAIM =
  /\b(unverändert|unchanged|wie heute|as today|heutige[nrs]?|today's|alte[nrs]? Look|old look)\b|^\s*(heute|today)\b/iu;

/** The words of a variant note that claim the variant draws the part as it is now, `null` when it claims nothing such. */
export const unchangedClaimOf = (note: string | undefined): string | null =>
  note ? (UNCHANGED_CLAIM.exec(note)?.[0]?.trim() ?? null) : null;

/**
 * One `UNCHANGED-CLAIM` line per live variant whose note claims it keeps the part as it is now while its shots differ
 * from the merged part at the same scale. A variant whose change was not counted, or a part the product lacks, has
 * nothing to compare with and passes.
 */
export const unchangedClaimLinesOf = (options: { sketch: Sketch; changes: VariantChange[] }): string[] =>
  options.changes.flatMap(({ variant, changed, change }) => {
    const claim = unchangedClaimOf(options.sketch.variantInfo[variant]?.note);

    if (claim === null || changed === null || changed === 0) return [];

    return [
      `UNCHANGED-CLAIM variant ${variant} of ${options.sketch.targets.join(', ')} says "${claim}" in its note, but its ` +
        `shots differ from the merged part at the same scale (${change}) - draw it exactly like the merged part, or ` +
        `say in the note what it changes`,
    ];
  });
