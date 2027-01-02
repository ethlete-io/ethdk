// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { CanvasLayout, CanvasOption, CanvasRound } from './canvas-layout';
import {
  pageLayoutOf,
  pageVariantsLayoutOf,
  roundRowIdOf,
  roundsLayoutOf,
  shownRoundsOf,
  withNameRoom,
} from './canvas-layout.ts';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { PageHeights } from './canvas-reveal';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { ChatDesign } from './chat-design';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { ComponentTreeRow } from './component-tree';
import { sdkPartIdOf } from './component-tree.ts';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { CanvasMark } from './explorer-tree';
import {
  componentRoundsOf,
  NEW_SECTIONS,
  newSectionRoundsOf,
  pageNameOf,
  pagePartsOf,
  sectionRoundsOf,
} from './explorer-tree.ts';
import { foundationCanvasOf } from './foundation-canvas.ts';
import { adoptedSiteOf, layoutCanvasOf, logoCanvasOf } from './logo-canvas.ts';
import { drawingsLayoutOf, drawnFrameOfComponent, isUseDrawing, repeatedErrorsOf, sdkLayoutOf } from './sdk-layout.ts';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { ComponentFrames, MeasureFrame, SdkFrame } from './sdk-screen';
import { inputNamesOf } from './sdk-screen.ts';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { GuideStep, LeavingDrawings, PlaceSize, SectionAlternative, StartPage } from './studio-state';

const DRAWING_FILE =
  /\/\.ethlete\/design\/[^/]+\/(?:sdk-drawings|(?:elements|components)\/[^/]+\/drawings)\/[^/]+\/[^/]+$/u;

/** Whether a change of `paths` can move a component on its page: a drawing Studio writes stands on none. */
export const canMovePlace = (paths: readonly string[]) => paths.some((path) => !DRAWING_FILE.test(path));

export const returnedRoundRowOf = (rounds: readonly CanvasRound[], target: CanvasMark['returnedTo']) => {
  const round =
    target &&
    rounds.find(
      ({ kind, number, targetId }) =>
        number === target.number &&
        (target.kind === 'page' ? kind === undefined : kind === target.kind && targetId === target.targetId),
    );

  return round ? roundRowIdOf(round) : null;
};

export type AskedPlace = { key: string; component: string; section: string };

const alonePagesOf = (
  { drawn }: SectionAlternative,
  { ownView, page }: { ownView: ComponentFrames | null; page: StartPage },
): CanvasOption['alonePages'] =>
  Object.fromEntries(
    (['desktop', 'phone'] as const).flatMap((device): [string, StartPage][] => {
      const frame = ownView?.[device];
      if (!frame) return [];
      if (!drawn) return [[device, { ...page, alone: frame.alone, aloneUse: { key: frame.key, inputs: [] } }]];
      const { row, ...component } = drawn;
      const trial = { use: row ? { sectionId: null, component: null, row } : null, values: {} };

      return [[device, { ...frame.page, component, alone: 'data-drawing', drawingOf: frame.alone, trial }]];
    }),
  );

const isEmptyFrame = ({ inWork, component }: SectionAlternative) => !!inWork && !component;

export const canvasOf = (
  chat: ChatDesign | null,
  {
    step,
    roundSection,
    roundComponent,
    ownView = null,
    askedAt,
  }: {
    step: GuideStep;
    roundSection: string | null;
    roundComponent: string | null;
    /** The frames of the component the person opened by itself; null when it was reached from a place on the page. */
    ownView?: ComponentFrames | null;
    askedAt: AskedPlace | null;
  },
): { rounds: CanvasRound[]; current: CanvasOption | null; adoptedRound: number | null } => {
  const adopted = chat?.adopted ?? null;
  if (!chat) return { rounds: [], current: null, adoptedRound: null };

  if (step === 'logo') return logoCanvasOf(chat, adopted);

  if (step === 'startseite' && adopted) {
    const site = adoptedSiteOf(chat, adopted);
    if (chat.page) {
      const page = chat.page;
      const section = page.sections.find((candidate) => candidate.id === roundSection);
      const startPage = {
        id: 'page',
        name: pageNameOf(page),
        recommended: false,
        ...site,
        page: chat.page,
      };
      const component = page.components?.find((candidate) => candidate.id === roundComponent);
      if (component) {
        const at = askedAt?.key === chat.key && askedAt.component === component.id ? askedAt.section : null;
        const { id, name } = component;
        const isAlone = !!(ownView?.desktop || ownView?.phone);

        return {
          rounds: componentRoundsOf(chat.sectionRounds, { component, page, at }).map(
            ({ alternatives, sectionId, ...round }) => ({
              ...round,
              ...(isAlone ? { alone: { id, name } } : {}),
              options: alternatives.map(({ alternative, page: shown }) => ({
                ...(isAlone
                  ? { alonePages: alonePagesOf(alternative, { ownView, page: shown }) }
                  : { section: sectionId, places: alternative.places }),
                id: alternative.id,
                name: alternative.name,
                recommended: alternative.recommended,
                inWork: alternative.inWork,
                drawing: alternative.drawing,
                ...site,
                page: isEmptyFrame(alternative) ? null : shown,
              })),
            }),
          ),
          current: startPage,
          adoptedRound: null,
        };
      }

      const optionOf = (alternative: SectionAlternative, changed: string) => ({
        section: changed,
        places: alternative.places,
        id: alternative.id,
        name: alternative.name,
        recommended: alternative.recommended,
        inWork: alternative.inWork,
        drawing: alternative.drawing,
        ...site,
        page: isEmptyFrame(alternative) ? null : { ...page, component: alternative.component },
      });
      const added = (page.split ? newSectionRoundsOf(chat.sectionRounds) : []).map(({ alternatives, ...round }) => ({
        ...round,
        kind: 'new' as const,
        targetId: NEW_SECTIONS,
        options: alternatives.map(({ alternative, sectionId }) => optionOf(alternative, sectionId)),
      }));

      const ofSection =
        section && page.split
          ? sectionRoundsOf(chat.sectionRounds, { section, page }).map(({ alternatives, ...round }) => ({
              ...round,
              kind: 'section' as const,
              targetId: section.id,
              only: section.only,
              options: alternatives.map(({ alternative }) => optionOf(alternative, section.id)),
            }))
          : [];

      return {
        rounds:
          ofSection.length > 0
            ? [...added, ...ofSection].sort((a, b) => a.number - b.number || (a.kind === 'section' ? -1 : 1))
            : [
                ...layoutCanvasOf(
                  { ...chat, layoutRounds: shownRoundsOf(chat.layoutRounds, chat.adoptedUpTo.startseite ?? null) },
                  adopted,
                ).rounds,
                ...added,
              ],
        current: startPage,
        adoptedRound: null,
      };
    }

    return layoutCanvasOf(chat, adopted);
  }

  if (step === 'startseite') return layoutCanvasOf(chat, null);

  const foundation = adopted && foundationCanvasOf(chat, { step, adopted });
  if (foundation) return foundation;

  const { typography } = chat;
  const schrift = typography && typography.heading.font === adopted?.fonts.heading ? typography : null;

  return {
    rounds: [],
    current: adopted
      ? {
          ...adopted,
          recommended: false,
          direction: schrift ? { ...adopted, foundations: { schrift } } : adopted,
          palette: null,
          typography: null,
          spacing: null,
          icons: null,
        }
      : null,
    adoptedRound: adopted?.round ?? null,
  };
};

export type SdkPart = NonNullable<StartPage['sdkParts']>[number];
export type SdkDrawing = NonNullable<SdkPart['drawings']>[number];

/** `drawings` without those that left as a whole. */
export const drawingsLeftOf = <T extends { id: string }>(drawings: T[] | undefined, leaving: LeavingDrawings) =>
  drawings?.filter(({ id }) => !leaving[id]?.isGone);

type LayoutInput = Readonly<{
  canvasState: () => ReturnType<typeof canvasOf>;
  sdkTried: () => NonNullable<Parameters<typeof sdkLayoutOf>[0]['tried']>;
  aloneSdkRow: () => ComponentTreeRow | null;
  sdkFrames: () => SdkFrame[] | null;
  sdkDrawn: () => { part: SdkPart; page: StartPage; leaving?: LeavingDrawings } | null;
  ownLeaving?: () => LeavingDrawings;
  placeSize?: () => PlaceSize | null;
  markedSdkDrawing: () => SdkDrawing | null;
  design: () => ChatDesign | null;
  heights: () => PageHeights['heights'];
  sdkRoom: () => number | null;
  labelWidthOf: (label: string) => number;
  aloneComponent: () => {
    id: string;
    pickedId: string;
    name: string;
  } | null;
  aloneFrames: () => ComponentFrames | null;
  measureFrame: () => MeasureFrame | null;
  /** Whether the drawings are drawn unseen beside the measured page. */
  isMeasuredBeside?: () => boolean;
  placelessFrame: () => MeasureFrame | null;
  repeatedErrors: () => ReturnType<typeof repeatedErrorsOf>;
  pageTrial: () => Partial<Record<'desktop' | 'phone', StartPage['trial']>>;
  expanded: () => ReadonlySet<number>;
  markedSection: () => string | null;
  step: () => GuideStep;
  adoptedUpTo: () => number | null;
}>;

export const layoutAtOf = (input: LayoutInput) => {
  const layoutAt = plainLayoutAtOf(input);

  return (zoom: number) => withNameRoom(layoutAt(zoom), input.labelWidthOf);
};

const triedOf = ({ values = {}, entry }: Partial<NonNullable<StartPage['trial']>> = {}) => ({
  values,
  ...(entry !== undefined && { entry }),
});

const plainLayoutAtOf = (input: LayoutInput): ((zoom: number) => CanvasLayout) => {
  const current = input.canvasState().current;
  const page = current?.page;
  const sdkRow = input.aloneSdkRow();
  const sdkFrames = input.sdkFrames();
  const sdkDrawn = input.sdkDrawn();
  if (current && sdkRow && sdkDrawn?.part.drawings && sdkDrawn.page.component) {
    const { part, page: from, leaving } = sdkDrawn;
    const id = `sdk-${part.id}`;
    const drawn = {
      component: {
        id,
        pickedId: id,
        name: sdkRow.label,
        attribute: id.replaceAll('/', '-'),
        sdk: { part: part.id, sections: [], drawn: [] },
      },
      drawings: sdkDrawn.part.drawings,
      page: { ...from, component: sdkDrawn.page.component },
      tried: input.sdkTried(),
      triedId: input.markedSdkDrawing()?.id,
      leaving,
      current,
      heights: input.heights(),
      room: input.sdkRoom(),
      labelWidthOf: input.labelWidthOf,
      rounds: [],
      expanded: input.expanded(),
    };
    const drawnAt = (zoom: number) => drawingsLayoutOf({ ...drawn, tried: { values: drawn.tried.values }, zoom });
    const base = drawnAt(1);
    if (base) return (zoom: number) => drawnAt(zoom) ?? base;
  }
  if (current && sdkRow && sdkFrames?.length) {
    const pages = input.design()?.pages ?? [];
    const options = {
      part: { id: sdkPartIdOf(sdkRow.value), name: sdkRow.label },
      frames: sdkFrames,
      inputs: inputNamesOf(sdkRow.uses ?? []),
      tried: input.sdkTried(),
      current,
      heights: input.heights(),
      room: input.sdkRoom(),
      labelWidthOf: input.labelWidthOf,
      pageOf: (pageId: string) => {
        const shown = pages.find(({ id }) => id === pageId);

        return shown?.page ? { name: shown.name, page: shown.page } : null;
      },
    };
    const base = sdkLayoutOf({ ...options, zoom: 1 });
    if (base) return (zoom: number) => sdkLayoutOf({ ...options, zoom }) ?? base;
  }
  const alone = input.aloneComponent();
  const aloneFrames = input.aloneFrames();
  const measured = input.measureFrame();
  const measureLayoutOf = (() => {
    if (!current || !page?.split || !alone || !measured) return null;
    const { id, key, device, page: from, alone: attribute } = measured;
    const options = {
      option: { ...current, id: `measure:${alone.pickedId}`, name: alone.name, page },
      devicePages: {
        [device]: { ...from, alone: attribute, aloneUse: { key, inputs: [], isMeasured: true as const } },
      },
      deviceIds: { [device]: id },
      heights: input.heights(),
      label: alone.name,
      idBase: `measure-${alone.pickedId}`,
      component: { id: alone.id, name: alone.name },
    };

    return (zoom: number) => pageLayoutOf({ ...options, zoom });
  })();
  if (measureLayoutOf && !input.isMeasuredBeside?.()) return measureLayoutOf;
  if (current && page?.split && alone && aloneFrames) {
    const trials = input.pageTrial();
    const from = aloneFrames.desktop ?? aloneFrames.phone;
    const leaving = input.ownLeaving?.() ?? {};
    const drawings = drawingsLeftOf(pagePartsOf(from?.page).find(({ id }) => id === alone.id)?.drawings, leaving);
    if (from?.page.component && drawings && !drawings[0]?.isPlaceGone) {
      const repeated = input.repeatedErrors()?.frames ?? [];
      const tried = triedOf(trials.desktop ?? trials.phone);
      const isTried = tried.entry !== undefined || Object.keys(tried.values).length > 0;
      const held = drawings[0]?.isTriedOnly ? drawings[0] : null;
      const standing = held ? drawings.slice(1) : drawings;
      const atRest = held && !isTried ? standing.find(({ isRest }) => isRest) : null;
      const shown = standing.filter(
        ({ id }) =>
          !isUseDrawing(alone.id, id) ||
          !repeated.some((frame) => frame.startsWith(`${drawnFrameOfComponent(alone, id)}:`)),
      );
      const drawn = {
        component: { id: alone.id, pickedId: alone.pickedId, name: alone.name, attribute: from.alone },
        drawings: [
          ...(held && isTried ? [{ ...held, name: 'Ausprobiert' }] : []),
          ...(shown.length === 1 && standing.length > 1 ? shown.map((one) => ({ ...one, name: '' })) : shown),
        ],
        triedId: (atRest ?? drawings[0])?.id,
        page: { ...from.page, component: from.page.component },
        tried,
        leaving,
        placeSize: input.placeSize?.(),
        current,
        heights: input.heights(),
        room: input.sdkRoom(),
        labelWidthOf: input.labelWidthOf,
        rounds: input.canvasState().rounds,
        expanded: input.expanded(),
      };
      const base = drawingsLayoutOf({ ...drawn, zoom: 1 });
      if (base)
        return (zoom: number) => {
          const layout = drawingsLayoutOf({ ...drawn, zoom }) ?? base;
          const measuredFrames = measureLayoutOf?.(zoom).frames ?? [];

          return measuredFrames.length ? { ...layout, frames: [...measuredFrames, ...layout.frames] } : layout;
        };
    }
    if (measureLayoutOf) return measureLayoutOf;
    const placeless = input.placelessFrame();
    const options = {
      option: { ...current, id: `component:${alone.pickedId}`, name: alone.name, page },
      ...(placeless && {
        devicePages: {
          [placeless.device]: {
            ...placeless.page,
            alone: placeless.alone,
            aloneUse: { key: placeless.key, inputs: [] },
          },
        },
        deviceIds: { [placeless.device]: placeless.id },
      }),
      heights: input.heights(),
      label: alone.name,
      idBase: `component-${alone.pickedId}`,
      fit: true,
      component: { id: alone.id, name: alone.name },
      rounds: input.canvasState().rounds,
      expanded: input.expanded(),
    };
    if (!placeless) return (zoom: number) => pageLayoutOf({ ...options, zoom });

    return (zoom: number) => {
      const layout = pageLayoutOf({ ...options, zoom });
      const frames = layout.frames.map((frame) =>
        frame.id === placeless.id ? { ...frame, label: '', selectLabel: alone.name } : frame,
      );

      return { ...layout, frames };
    };
  }
  if (current && page) {
    const heights = input.heights();

    const marked = input.markedSection();
    const options = {
      option: { ...current, page },
      heights,
      label: 'Aktuell',
      marked,
      drawings: page.drawings,
      rounds: input.canvasState().rounds,
      expanded: input.expanded(),
    };

    return (zoom: number) => pageLayoutOf({ ...options, zoom });
  }
  if (input.step() === 'startseite' && !current) {
    const variants = {
      rounds: shownRoundsOf(input.canvasState().rounds, input.adoptedUpTo()),
      heights: input.heights(),
      expanded: input.expanded(),
    };

    return (zoom: number) => pageVariantsLayoutOf({ ...variants, zoom });
  }
  const options = {
    rounds: input.canvasState().rounds,
    current: input.canvasState().current,
    currentRound: input.canvasState().adoptedRound,
    adoptedUpTo: input.adoptedUpTo(),
    expanded: input.expanded(),
    heights: input.heights(),
  };

  return (zoom: number) => roundsLayoutOf({ ...options, zoom });
};
