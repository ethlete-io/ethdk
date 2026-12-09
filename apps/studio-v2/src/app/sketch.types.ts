export type DirectionSummary = {
  key: string;
  round: string | null;
  from?: string | null;
  note: string | null;
  description: string | null;
  cost: string | null;
  entry: string | null;
  host?: { entry: string; query: string; parent?: boolean } | null;
  users?: { part: string; host: { entry: string; query: string } }[];
  piece?: string | null;
  revision: number;
  themes: string[];
  changedAt?: string | null;
};

export type NotePoint = { x: number; y: number };

export type NoteSummary = {
  id: string;
  text: string;
  round: string | null;
  direction: string | null;
  point: NotePoint | null;
};

export type SketchSummary = {
  product: string;
  id: string;
  target: string | null;
  status: string | null;
  rounds: { key: string; title: string | null }[];
  directions: DirectionSummary[];
  picked: string | null;
  picks: Record<string, string>;
  merges: string | null;
  parent: { sketch: string; direction: string; target: string | null; ofOpenSketch: boolean } | null;
  mode: 'work-out' | 'three-directions' | null;
  change: { part: string; entry: string | null; notes: string[] } | null;
  waitsFor: { product: string; sketch: string } | null;
  notes: NoteSummary[];
  addressedNotes: NoteSummary[];
  lastNote: string | null;
  discarded: { name: string; reason: string }[];
  progress: string[];
};

export type PartSummary = {
  product: string;
  part: string;
  variant: string | null;
  entry: string;
  themes: string[];
  notes: NoteSummary[];
  changedAt: string | null;
};

export type DesignSummary = { sketches: SketchSummary[]; parts: PartSummary[] };
