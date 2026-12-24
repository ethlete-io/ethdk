// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { CanvasFrame, CanvasLayout, CanvasOption } from './canvas-layout';
import { pageLayoutOf } from './canvas-layout.ts';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { SdkFrame } from './sdk-screen';
import { alonePathsOf } from './sdk-screen.ts';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { StartPage } from './studio-bridge';

const LABEL_W = 240;
const FRAME_GAP = 120;

/** The frames of an SDK part side by side, each with room for its title however narrow the part is; the title is the page, when they stand on more than one. */
export const sdkLayoutOf = ({
  part,
  frames,
  inputs,
  current,
  pageOf,
  heights,
  zoom,
}: {
  part: { id: string; name: string };
  frames: readonly SdkFrame[];
  /** The names of the inputs the uses set. */
  inputs: readonly string[];
  current: CanvasOption;
  pageOf: (pageId: string) => { name: string; page: StartPage } | null;
  heights: Readonly<Record<string, number>>;
  zoom: number;
}): CanvasLayout | null => {
  const isOnePage = new Set(frames.map(({ pageId }) => pageId)).size < 2;
  const layouts = frames.flatMap(({ id, pageId, device, places, key }) => {
    const shown = pageOf(pageId);
    if (!shown) return [];
    const alone = alonePathsOf(places);
    const idBase = id.slice(0, id.lastIndexOf(':'));
    const layout = pageLayoutOf({
      option: { ...current, id: idBase, name: part.name, page: shown.page },
      devicePages: { [device]: { ...shown.page, alone, aloneUse: { key, inputs } } },
      heights,
      zoom,
      label: part.name,
      idBase,
      fit: true,
      component: {
        id: `sdk-${part.id}`,
        name: part.name,
        sdk: { part: part.id, pageId, sections: [...new Set(places.map(({ section }) => section))].filter(Boolean) },
      },
    });

    return [{ layout, idBase, note: isOnePage ? null : shown.name }];
  });
  const [first] = layouts;
  if (!first) return null;
  let x = 0;
  const placed = layouts.flatMap(({ layout, idBase, note }) =>
    layout.frames.map((frame): CanvasFrame => {
      const labelW = Math.max(frame.w, LABEL_W);
      const at = x;
      x += labelW + FRAME_GAP;

      return {
        ...frame,
        x: at,
        labelW,
        optionId: idBase,
        label: note ?? '',
        selectLabel: [note, part.name].filter(Boolean).join(' · '),
      };
    }),
  );

  return {
    ...first.layout,
    frames: placed,
    bounds: { width: x - FRAME_GAP, height: Math.max(...layouts.map(({ layout }) => layout.bounds.height)) },
  };
};
