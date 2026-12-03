import { BracketPosition } from './math';
import { path, PathOptions } from './path';

export type CurveOptions = {
  lineStartingCurveAmount: number;
  lineEndingCurveAmount: number;
  path: PathOptions;
  inverted?: boolean;
  /**
   * Where the vertical part of the connector sits, in px from the feeding card. `null` or omitted turns
   * it at the middle of the gap.
   */
  turnOffset?: number | null;
  /**
   * Where the closing straight run stops, as an inline coordinate. Omitted, it runs into the target card;
   * a merge stops both arms where they meet and draws the rest once.
   */
  endInline?: number;
};

// eslint-disable-next-line max-params -- geometry helper: (from, to, options) reads naturally positional
const curveGeometry = (from: BracketPosition, to: BracketPosition, options: CurveOptions) => {
  const inverted = options.inverted ?? false;

  const fromInline = inverted ? from.inline.start : from.inline.end;
  const toInline = inverted ? to.inline.end : to.inline.start;
  const fromBlock = from.block.center;
  const toBlock = to.block.center;

  // Both bends have to fit inside the block and the inline distance between the two cards, or the line
  // turns past its target and comes back. Scaling them down instead - to nothing, for two cards on the
  // same row - is also what keeps the six commands below identical for every connector: a CSS `d`
  // transition interpolates only between two paths of the same shape.
  const requestedCurve = options.lineStartingCurveAmount + options.lineEndingCurveAmount;
  const totalInline = Math.abs(toInline - fromInline);
  const room = Math.min(Math.abs(toBlock - fromBlock), totalInline);
  const curveScale = requestedCurve > room ? room / requestedCurve : 1;

  const startCurve = options.lineStartingCurveAmount * curveScale;
  const endCurve = options.lineEndingCurveAmount * curveScale;
  const straightTotal = totalInline - startCurve - endCurve;
  const turnOffset = options.turnOffset ?? null;
  const leadingStraight =
    turnOffset === null ? straightTotal / 2 : Math.max(0, Math.min(turnOffset - startCurve, straightTotal));
  const trailingStraight = straightTotal - leadingStraight;

  const straightEnd = inverted ? fromInline - leadingStraight : fromInline + leadingStraight;
  const straightStart = inverted ? toInline + trailingStraight : toInline - trailingStraight;

  return { inverted, fromInline, toInline, fromBlock, toBlock, startCurve, endCurve, straightEnd, straightStart };
};

/** The inline coordinate where a curve's closing straight run into its target card begins. */
// eslint-disable-next-line max-params -- geometry helper: (from, to, options) reads naturally positional
export const curveStraightStart = (from: BracketPosition, to: BracketPosition, options: CurveOptions) =>
  curveGeometry(from, to, options).straightStart;

export const curvePath = (
  from: BracketPosition,
  to: BracketPosition,
  direction: 'up' | 'down',
  options: CurveOptions,
  // eslint-disable-next-line max-params -- geometry helper: (from, to, direction, options) reads naturally positional
) => {
  const { inverted, fromInline, toInline, fromBlock, toBlock, startCurve, endCurve, straightEnd, straightStart } =
    curveGeometry(from, to, options);

  const firstCurveEndX = inverted ? straightEnd - startCurve : straightEnd + startCurve;
  const firstCurveEndY = direction === 'down' ? fromBlock + startCurve : fromBlock - startCurve;

  const secondCurveStartY = direction === 'down' ? toBlock - endCurve : toBlock + endCurve;
  const secondCurveEndX = straightStart;
  const secondCurveEndY = toBlock;
  const secondCurveBezierX = inverted ? straightStart + endCurve : straightStart - endCurve;

  const d = [
    `M ${fromInline} ${fromBlock}`,
    `H ${straightEnd}`,
    `Q ${firstCurveEndX} ${fromBlock}, ${firstCurveEndX} ${firstCurveEndY}`,
    `V ${secondCurveStartY}`,
    `Q ${secondCurveBezierX} ${toBlock}, ${secondCurveEndX} ${secondCurveEndY}`,
    `H ${options.endInline ?? toInline}`,
  ].join(' ');

  return path(d, options.path);
};
