// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping; a value import would load studio-bridge and Angular
import type { PageArea, PageSection } from './studio-bridge';

const PAGE_AREAS: readonly PageArea[] = ['top', 'side', 'main', 'bottom', 'floating'];

/** The sections of a page grouped by area in source order (top, side, main, bottom, floating), each area once and only when it holds a section. */
export const pageAreasOf = <T extends { area?: PageSection['area'] }>(
  sections: readonly T[],
): { area: PageArea; sections: T[] }[] =>
  PAGE_AREAS.map((area) => ({
    area,
    sections: sections.filter((section) => (section.area ?? 'main') === area),
  })).filter((group) => group.sections.length > 0);
