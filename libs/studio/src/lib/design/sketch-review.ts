import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { DesignConfig } from './design-config';
import { reviewShotsOf } from './review-shots';
import { ResolvedProduct } from './system/resolve-product';
import {
  freshReviewOf,
  reviewContextOf,
  ReviewerCommand,
  REVIEWER_MODEL,
  variantShotAsksOf,
} from './system/sketch/fresh-review';
import { variantsAlikeRefusalOf } from './system/sketch/several-variants';
import { SketchFreshReview } from './system/sketch/fresh-review-record';
import { claudeReviewer } from './system/sketch/reviewer-command';
import { listSketches, Sketch, writeSketchFile } from './system/sketch/sketch';
import { WarmDraw } from './warm-draw';

/** The reviewer process and the shooter `sketch ready` uses; specs inject stubs so no spec starts `claude`. */
export type SketchReviewTools = { command?: ReviewerCommand; shoot?: typeof reviewShotsOf };

const refusalOf = ({ target, review, alike }: { target: string; review: SketchFreshReview; alike: string[] }) => {
  const others = review.refusals.filter((line) => !alike.includes(line));
  const lines = [
    others.length > 0
      ? `${others.join('\n')}\n${target} fails its fresh review (${others.length} ${others.length === 1 ? 'reason' : 'reasons'} above) - fix it before ready`
      : null,
    variantsAlikeRefusalOf(target, alike),
  ].filter((line) => line !== null);

  return lines.length > 0 ? lines.join('\n') : null;
};

/**
 * Shoots the sketch's live variants and the product's context screens, hands them to a fresh reviewer, records its
 * verdict in sketch.json and answers why ready refuses, or `null` when the sketch passed.
 */
export const sketchReviewOf = async (
  options: {
    target: string;
    config: DesignConfig;
    product: ResolvedProduct;
    sketch: Sketch;
    by: string | null;
    warm?: WarmDraw;
  } & SketchReviewTools,
): Promise<string | null> => {
  const { product, sketch, by, command = claudeReviewer, shoot = reviewShotsOf } = options;
  const openSketches = listSketches({ productDir: product.dir, product: product.name }).filter(
    (open): open is Sketch => typeof open !== 'string',
  );
  const { context, asks } = reviewContextOf({ product, sketch, openSketches });
  const dir = mkdtempSync(join(tmpdir(), 'et-design-review-'));

  try {
    const shots = await shoot({ ...options, dir, asks: [...variantShotAsksOf(sketch), ...asks] });
    const { review, alike } =
      typeof shots === 'string'
        ? {
            review: {
              by,
              reviewer: REVIEWER_MODEL,
              context,
              verdict: null,
              refusals: [`${sketch.target} was not reviewed: ${shots}`],
              at: new Date().toISOString(),
            },
            alike: [],
          }
        : await freshReviewOf({ product, sketch, by, context, dir, shots, command });

    writeSketchFile({ ...sketch, freshReview: review }, { base: sketch, sets: ['freshReview'] });
    review.warnings?.forEach((line) => console.log(`NOTE ${line} (the merged part has it already)`));

    return refusalOf({ target: sketch.target, review, alike });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};
