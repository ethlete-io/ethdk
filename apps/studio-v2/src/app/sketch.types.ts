import { AxisPick, ThemeUse } from './axis-rows.mjs';
import { TypeScale } from './foundation-example.mjs';
import { PlacedColorPair } from '@ethlete/studio/theme-contrast';

export type DirectionSummary = {
  key: string;
  round: string | null;
  from?: string | null;
  note: string | null;
  description: string | null;
  cost: string | null;
  /** What the last ready pass printed for this direction. */
  readyHints?: string[];
  drawnProblems?: string[];
  entry: string | null;
  host?: { entry: string; query: string; parent?: boolean } | null;
  users?: { part: string; host: { entry: string; query: string } }[];
  piece?: string | null;
  revision: number;
  themes: string[];
  themeUse?: ThemeUse;
  scale?: Record<string, string>;
  iconOverrides?: { name: string; svg: string }[];
  changedAt?: string | null;
};

export type NotePoint = { x: number; y: number };

/** What round 1 on a rebuilt part draws: every base form at the noted case's interaction and theme. */
export type SketchScope = {
  note: string;
  caseId: string;
  theme: { surface: string | null; color: string | null };
  forms: { inputs: Record<string, unknown>; caseId: string; theme: { surface: string | null; color: string | null } }[];
  touches: string[];
  consumer?: { project: string; product: string };
};

export type NoteSummary = {
  id: string;
  text: string;
  round: string | null;
  direction: string | null;
  point: NotePoint | null;
  width: string | null;
  addressed: {
    by: 'user' | 'agent';
    reason: string;
    openedRound?: { key: string; directions: string[] };
  } | null;
};

export type SketchSummary = {
  product: string;
  id: string;
  target: string | null;
  status: string | null;
  rounds: { key: string; title: string | null }[];
  directions: DirectionSummary[];
  /** The product widths a page sketch is drawn in; empty for every other sketch. */
  widths: { name: string; width: number; height: number }[];
  /** The product's widths, also for a sketch that is no page. */
  productWidths: number[];
  unchangedUsers: string[];
  /** The width of the container each user of the changed part gives it, null when unmeasured. */
  containers: { user: string; width: number | null }[];
  picked: string | null;
  picks: Record<string, string>;
  /** The direction picked per product width of a page, keyed by width name. */
  widthPicks: Record<string, string>;
  /** The one direction of the last round once it combined the picks per width and is drawn. */
  combined: string | null;
  roundOpen: boolean;
  merges: string | null;
  /** A checking sketch an agent adapted to its changed base: the changed case ids and the entry of the direction before. */
  adapted: { changed: string[]; before: string } | null;
  scope: SketchScope | null;
  /** The input or theme on the rows and on the columns of a scoped work-out grid; null before Tom picks. */
  axes: AxisPick | null;
  parent: { sketch: string; direction: string; target: string | null; ofOpenSketch: boolean } | null;
  mode: 'work-out' | 'three-directions' | null;
  wayOpen: boolean;
  change: {
    part: string;
    title: string | null;
    entry: string | null;
    notes: string[];
    parts: { part: string; direction: string }[];
  } | null;
  waitsFor: { product: string; sketch: string } | null;
  /** Why Mergen waits for the agent: the sub-sketches a picked page still needs. */
  awaits: string | null;
  /** The merged parts a checking sketch is compared against, oldest first. */
  checkingFor: string[];
  notes: NoteSummary[];
  addressedNotes: NoteSummary[];
  lastNote: string | null;
  discarded: { name: string; reason: string }[];
  progress: string[];
  /** The directions the agent draws again after it reported ready. */
  drawing: string[];
};

export type PartSummary = {
  product: string;
  part: string;
  variant: string | null;
  round?: string;
  entry: string;
  themes: string[];
  themeUse?: ThemeUse;
  scale?: Record<string, string>;
  ownScale?: Record<string, string>;
  placedColorPairs?: PlacedColorPair[];
  surfaceLevelMinDeltaE?: unknown;
  base?: 'sdk' | null;
  spacingFactors?: number[];
  typeScale?: TypeScale;
  notes: NoteSummary[];
  changedAt: string | null;
  discarded: { name: string; reason: string }[];
  parent: string | null;
  widths: SketchSummary['widths'];
  inherited?: boolean;
  iconOverrides?: { name: string; svg: string }[];
  iconUse?: string[];
  sdk?: { className: string; selector: string; users: string[]; foundations: string[] };
  override?: { className: string; reason: string; diff: string[] | null };
  deviations?: (
    | { kind: 'rule'; className: string; selector: string; properties: string[]; part: string; file: string }
    | { kind: 'override'; className: string; reason: string; part: string }
  )[];
};

export type DesignSummary = { products: string[]; sketches: SketchSummary[]; parts: PartSummary[] };
