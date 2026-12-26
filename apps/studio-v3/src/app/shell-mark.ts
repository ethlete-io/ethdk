// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { CanvasSelection } from './canvas-layout';
import { drawingFrameOf } from './canvas-layout.ts';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { BoardSelection, CanvasMark } from './explorer-tree';
import { placedAt, roundMarksPage } from './explorer-tree.ts';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { GuideStep } from './studio-state';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { StoodRow } from './page-outline';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { MarkedUse } from './used-places';

type Place = CanvasMark['place'];
type NodePick = { key: string; current: GuideStep; step: GuideStep };
type OutlinePick = {
  section: string;
  value: string;
  image?: string;
  set?: string;
  /** Where the page draws the marked element and what it stands in, the innermost first. */
  inspected?: readonly string[];
  /** The rows the marked element had when it was marked. */
  stood?: StoodRow;
};
type Replacing = { key: string; section: string };

export type MarkPicks = {
  nodePick: NodePick | null;
  board: BoardSelection | null;
  outlinePick: OutlinePick | null;
  componentRowPick: string | null;
  replacing: Replacing | null;
};

export type MarkState = { canvas: CanvasMark; picks: MarkPicks };

export type MarkEvent =
  | { type: 'projectChanged' }
  | { type: 'productStarted' }
  | { type: 'productSelected'; node: NodePick | null }
  | { type: 'deviceShown'; place?: Place; keepsOutlinePick: boolean }
  | { type: 'rowPicked' }
  | { type: 'boardShown'; board: BoardSelection | null }
  | { type: 'placeOpened'; place: Place; node: NodePick; selection?: CanvasSelection | null }
  | { type: 'pageOpened'; node?: NodePick }
  | { type: 'outlineRowMarked'; row: OutlinePick; selection?: CanvasSelection | null }
  | { type: 'componentRowPicked'; value: string }
  | { type: 'usesMarked'; used: MarkedUse | null }
  | { type: 'sectionPicked'; place: Place; selection?: CanvasSelection | null }
  | { type: 'placeMarked'; place: Place }
  | { type: 'pageRoundsOpened' }
  | { type: 'variantChosen'; selection: CanvasSelection | null; changeMode: boolean }
  | { type: 'selectionCleared' }
  | { type: 'escaped'; place?: Place }
  | { type: 'replaceStarted'; replacing: Replacing }
  | { type: 'replaceEnded' };

export const NOTHING_PICKED: MarkPicks = {
  nodePick: null,
  board: null,
  outlinePick: null,
  componentRowPick: null,
  replacing: null,
};

export const markReduce = (state: MarkState, event: MarkEvent): MarkState => {
  const { canvas, picks } = state;
  const unselected = { ...canvas, selection: null };

  switch (event.type) {
    case 'projectChanged':
      return { canvas: { ...unselected, place: null, shownSection: null }, picks: { ...picks, nodePick: null } };
    case 'productStarted':
      return { canvas: unselected, picks: { ...picks, board: null } };
    case 'productSelected':
      return { canvas: unselected, picks: { ...picks, board: null, nodePick: event.node } };
    case 'deviceShown':
      return {
        canvas: event.place === undefined ? canvas : { ...canvas, place: event.place },
        picks: event.keepsOutlinePick ? picks : { ...picks, outlinePick: null },
      };
    case 'rowPicked':
      return { canvas, picks: { ...picks, outlinePick: null } };
    case 'boardShown':
      return { canvas, picks: { ...picks, board: event.board } };
    case 'placeOpened':
      return {
        canvas: { ...canvas, ...placedAt(event.place, canvas), selection: event.selection ?? null },
        picks: { ...picks, board: null, nodePick: event.node },
      };
    case 'pageOpened':
      return {
        canvas: {
          ...unselected,
          place: null,
          shownSection: event.node && event.node.step !== 'startseite' ? null : canvas.shownSection,
        },
        picks: { ...picks, board: null, nodePick: event.node ?? picks.nodePick },
      };
    case 'outlineRowMarked':
      return {
        canvas: event.selection ? { ...canvas, selection: event.selection } : canvas,
        picks: { ...picks, outlinePick: event.row },
      };
    case 'componentRowPicked':
      return { canvas, picks: { ...picks, componentRowPick: event.value } };
    case 'usesMarked':
      return canvas.place && 'section' in canvas.place
        ? { canvas: { ...canvas, place: { ...canvas.place, used: event.used } }, picks }
        : state;
    case 'sectionPicked':
      return {
        canvas: { ...canvas, ...placedAt(event.place, canvas), selection: event.selection ?? null },
        picks: { ...picks, outlinePick: null, replacing: null },
      };
    case 'placeMarked':
      return { canvas: { ...unselected, ...placedAt(event.place, canvas) }, picks };
    case 'pageRoundsOpened':
      return { canvas: { ...canvas, shownSection: null }, picks };
    case 'variantChosen': {
      const { selection, changeMode } = event;
      const variant = selection?.variant;
      const leavesSection = !selection && !!canvas.place && 'section' in canvas.place;
      const leavesPlace = changeMode && (leavesSection || (!!variant && roundMarksPage(variant.kind)));

      const { shownSection } = canvas;
      const isElsewhere =
        !canvas.place || ('section' in canvas.place && canvas.place.section !== shownSection?.section);
      const place = variant?.kind === 'section' && shownSection && isElsewhere ? shownSection : canvas.place;

      return { canvas: { ...canvas, place: leavesPlace ? null : place, selection }, picks };
    }
    case 'selectionCleared':
      return { canvas: unselected, picks };
    case 'escaped': {
      const leavesSection = event.place !== undefined && !!canvas.place && 'section' in canvas.place;
      const isInDrawing = !!canvas.selection?.id.startsWith(drawingFrameOf(''));
      const selection = leavesSection && isInDrawing ? canvas.selection : null;

      return {
        canvas: { ...canvas, place: event.place === undefined ? canvas.place : event.place, selection },
        picks: { ...picks, replacing: null, outlinePick: picks.outlinePick?.inspected ? null : picks.outlinePick },
      };
    }
    case 'replaceStarted':
      return { canvas, picks: { ...picks, replacing: event.replacing } };
    case 'replaceEnded':
      return { canvas, picks: { ...picks, replacing: null } };
  }
};
