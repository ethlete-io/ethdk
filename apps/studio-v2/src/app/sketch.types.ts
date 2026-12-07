export type DirectionSummary = { key: string; round: string | null; note: string | null; entry: string | null };

export type SketchSummary = {
  product: string;
  id: string;
  target: string | null;
  status: string | null;
  rounds: { key: string; title: string | null }[];
  directions: DirectionSummary[];
};
