import { sectionLabelOf } from './explorer-tree.ts';
import { wayLineOf } from './page-outline.ts';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { PageEntry } from './studio-state';

/** A page a link of the prototype means and the product does not have; `name` is what the link calls it. */
export type MissingPage = { id: string; name: string; section: string | null };

/** The missing page with the page its link stands on; null while nobody can ask for it. */
export const pageOfferOf = (missing: MissingPage, { pages, on }: { pages: readonly PageEntry[]; on: string }) =>
  pages.some(({ page }) => page?.component) && !pages.some(({ id }) => id === missing.id) ? { ...missing, on } : null;

export type PageOffer = NonNullable<ReturnType<typeof pageOfferOf>>;

/** The message that asks for the offered page: the person's words, where the link stands, and for the agent alone the id the link carries. */
export const pageWishOf = ({ id, name, section, on }: PageOffer, pages: readonly PageEntry[]) => {
  const entry = pages.find((candidate) => candidate.id === on);
  const known = entry?.page?.sections.find((candidate) => candidate.id === section);
  const place = wayLineOf([entry?.name, entry?.page && known && sectionLabelOf(entry.page, known)]) || null;

  return {
    text: `Baue die Seite, zu der „${name}“ führt.`,
    lead: `Der Link „${name}“ hat data-page="${id}".`,
    about: place ?? undefined,
    context: place,
  };
};
