import { BoardEntry, BoardState, statesOf } from './explorer-tree';
import { firstPartOf, freeTreeOf, scopedCssOf, withDataRowsOf } from './free-section';
import { FreeSectionComponent } from './free-section.component';
import { DataRow, PartRecord, SiteIcons } from './studio-bridge';

export type BoardSectionPreview = { site: typeof FreeSectionComponent; inputs: Record<string, unknown> };

export type BoardSectionPreviewOptions = {
  parts: readonly PartRecord[];
  dataRows: Record<string, DataRow[]>;
  icons: SiteIcons | null;
  brand: string;
  headingFont: string | null;
  headingWeight: number | null;
};

export const boardPreviewKeyOf = (partId: string, { id, state }: { id: string; state: BoardState }) =>
  `${partId}:${id}:${state}`;

/** The stored section of each part of a section-list page, drawn once per appearance and state, by `boardPreviewKeyOf`. */
export const boardSectionPreviewsOf = (entries: readonly BoardEntry[], options: BoardSectionPreviewOptions) => {
  const { dataRows, icons, brand, headingFont, headingWeight } = options;
  const previews = new Map<string, BoardSectionPreview>();
  for (const entry of entries) {
    const preview = entry.preview;
    if (!preview) continue;
    try {
      const node = firstPartOf(withDataRowsOf(freeTreeOf(preview.html), dataRows), entry.id);
      if (!node) continue;
      const sectionScope = `board-${entry.id}`;
      const css = scopedCssOf(preview.css, {
        scope: `[data-studio-section=${JSON.stringify(sectionScope)}]`,
        heading: { font: headingFont, weight: headingWeight },
      });
      const nodes = [node];
      for (const appearance of entry.appearances) {
        const parts = options.parts.map((part) =>
          part.id === entry.id ? { ...part, appearance: appearance.appearance } : part,
        );
        for (const state of statesOf(entry.kind)) {
          previews.set(boardPreviewKeyOf(entry.id, { id: appearance.id, state }), {
            site: FreeSectionComponent,
            inputs: {
              nodes,
              css,
              sectionScope,
              parts,
              icons,
              brand,
              headingFont,
              headingWeight,
              disabled: state === 'disabled',
            },
          });
        }
      }
    } catch {
      continue;
    }
  }

  return previews;
};
