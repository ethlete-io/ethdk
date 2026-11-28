import { dirname } from 'path';
import { pngSizeOf } from '../../contact-sheet';
import { FRAME_FIT_PADDING } from '../../frame-fit-padding';
import { PictureOf } from '../../merge-compare';
import { NotKeptError } from '../../shot';
import { readPictures, StateSizes } from '../accepted-pictures';
import { partOwnerOf } from '../inventory-approval';
import { partKeyOf, ResolvedProduct } from '../resolve-product';
import { partHashOf } from './baseline';
import { Sketch } from './sketch';

/** The size of the picture of one state of a target part, as the product draws it (`variant: null`) or one variant. */
export type ShotFrame = {
  part: string;
  variant: string | null;
  state: string;
  preset: string | null;
  width: number | null;
  frame: { width: number; height: number };
};

/** A shot the listing left out: `heldMs` is how long it waited for a draw of it that still ran, null when none was asked. */
export type LeftOutShot = Omit<ShotFrame, 'frame'> & { heldMs: number | null };

type Drawn = { variant: string | null; states: readonly string[]; widths?: readonly number[] };

const SCHEMES = ['light', 'dark'];

const isProductFit = (shot: Omit<ShotFrame, 'frame'>) =>
  shot.variant === null && shot.preset === null && shot.width === null;

const recordedSizesOf = ({ product, part }: { product: ResolvedProduct; part: string }): StateSizes => {
  const resolved = product.parts.find((candidate) => partKeyOf(candidate) === part);

  if (!resolved || part.startsWith('pages/')) return {};

  const owner = partOwnerOf({ product, part: resolved });
  const record = readPictures(owner.dir)[part]?.record;

  return record?.sizes && record.partHash === partHashOf({ product: owner, dir: dirname(resolved.file) })
    ? record.sizes
    : {};
};

const sizesOf = ({ product, sketch, drawn }: { product: ResolvedProduct; sketch: Sketch; drawn: readonly Drawn[] }) => {
  if (sketch.layer === 'pages') return Object.keys(product.presets).map((preset) => ({ preset, width: null }));

  const widths = [...new Set(drawn.flatMap((entry) => entry.widths ?? []))].sort((a, b) => a - b);

  return widths.length > 0
    ? widths.map((width) => ({ preset: null, width }))
    : [{ preset: null, width: null as number | null }];
};

/**
 * The frame size of each shot of `part` the sketch view shows, read from the pictures drawn before in the default
 * theme: one per state of the product's part and of each variant in `drawn`, at each preset of a page, else each
 * declared width, else fitted. A picture an older picture code drew from the same files counts as kept. A fitted shot of
 * the product's part without a kept picture takes the size its record in pictures.json holds, else with `drawUnsized`
 * it is drawn now; any other shot without a kept picture is left out.
 */
export const shotFramesOf = async ({
  product,
  sketch,
  part,
  drawn,
  pictureOf,
  drawUnsized = false,
  onLeftOut,
}: {
  product: ResolvedProduct;
  sketch: Sketch;
  part: string;
  drawn: readonly Drawn[];
  pictureOf: PictureOf;
  drawUnsized?: boolean;
  onLeftOut?: (shot: LeftOutShot) => void;
}): Promise<ShotFrame[]> => {
  const sizes = sizesOf({ product, sketch, drawn });
  const recorded = recordedSizesOf({ product, part });
  const recordedOf = (shot: Omit<ShotFrame, 'frame'>) => {
    const size = isProductFit(shot) ? recorded[shot.state] : undefined;

    return size
      ? [{ ...shot, frame: { width: size.width + 2 * FRAME_FIT_PADDING, height: size.height + 2 * FRAME_FIT_PADDING } }]
      : [];
  };
  const pictureOfShot = (shot: Omit<ShotFrame, 'frame'>, { scheme, kept }: { scheme: string; kept?: 'size' }) =>
    pictureOf({
      product: product.name,
      part,
      state: shot.state,
      preset: shot.preset,
      width: shot.width,
      sketch: shot.variant === null ? null : { target: sketch.target, variant: shot.variant },
      interaction: null,
      params: new URLSearchParams({ scheme }),
      ...(kept ? { kept } : {}),
    });
  const drawnOf = async (shot: Omit<ShotFrame, 'frame'>) => {
    if (!drawUnsized || !isProductFit(shot)) return [];

    const picture = await pictureOfShot(shot, { scheme: 'light' }).catch(() => null);

    return picture ? [{ ...shot, frame: picture.size ?? pngSizeOf(picture.png) }] : [];
  };
  const keptOf = async (shot: Omit<ShotFrame, 'frame'>): Promise<ShotFrame[] | LeftOutShot> => {
    let heldMs: number | null = null;

    for (const scheme of SCHEMES) {
      const picture = await pictureOfShot(shot, { scheme, kept: 'size' }).catch((error: unknown) => {
        if (error instanceof NotKeptError && error.heldMs !== null) heldMs = Math.max(heldMs ?? 0, error.heldMs);

        return null;
      });

      if (picture) return [{ ...shot, frame: picture.size ?? pngSizeOf(picture.png) }];
    }

    const recorded = recordedOf(shot);
    const sized = recorded.length > 0 ? recorded : await drawnOf(shot);

    return sized.length > 0 ? sized : { ...shot, heldMs };
  };

  const frames = await Promise.all(
    drawn.flatMap(({ variant, states }) =>
      states.flatMap((state) => sizes.map((size) => keptOf({ part, variant, state, ...size }))),
    ),
  );

  return frames.flatMap((entry) => {
    if (Array.isArray(entry)) return entry;

    onLeftOut?.(entry);

    return [];
  });
};

const shotNameOf = (shot: Omit<ShotFrame, 'frame'>) =>
  `${shot.variant ?? 'current'} ${shot.state}${shot.preset ? ` @${shot.preset}` : shot.width === null ? '' : ` @${shot.width}`}`;

/** With this env var at `1`, a design server logs `leftOutLineOf` for each sketch listing that left a shot out. */
export const LISTING_LOG_ENV = 'ETHLETE_DESIGN_LISTING_LOG';

/** The server log line for a listing of `target` that left shots out, naming each listed and each left-out shot. */
export const leftOutLineOf = ({
  target,
  listed,
  leftOut,
}: {
  target: string;
  listed: readonly ShotFrame[];
  leftOut: readonly LeftOutShot[];
}) =>
  `design-explore: sketch listing ${target} left out ${leftOut.length} of ${listed.length + leftOut.length} frame(s): ${leftOut
    .map(
      (shot) =>
        `${shotNameOf(shot)} (${shot.heldMs === null ? 'no draw asked, none stored' : `draw still running after ${shot.heldMs} ms`})`,
    )
    .join(', ')}; listed: ${listed.map(shotNameOf).join(', ') || 'none'}`;
