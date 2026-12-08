import { SwitchValues } from './direction-switches';
import { NotePoint, NoteSummary, PartSummary } from './sketch.types';

export type PartTheme = { surface: string | null; color: string | null };
export type PartThemeChoices = { surface: string[]; color: string[] };
export type PartCase = {
  id: string;
  row: string;
  column: string;
  inputs: SwitchValues;
  interaction: string;
  theme: PartTheme;
};
export type PartCaseNote = { id: string; theme: PartTheme; note: NoteSummary };
export type PartCaseDrawing = { body: string; styles: string };
export type PartCasesReply = {
  product: string;
  part: string;
  consumer: string;
  cases: PartCase[];
  themes: PartThemeChoices;
  themeEntries: string[];
  notes: PartCaseNote[];
  drawings?: Record<string, PartCaseDrawing>;
};
export type PartCatalogueReply = { consumers: string[]; parts: PartSummary[] };
export type PartCaseNoteBody = {
  product: string;
  part: string;
  consumer: string;
  caseId: string;
  theme: PartTheme;
  text: string;
  point?: NotePoint | null;
};

export const samePartTheme = (first: PartTheme, second: PartTheme) =>
  first.surface === second.surface && first.color === second.color;
