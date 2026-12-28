import { sectionLabelOf } from './explorer-tree.ts';
import { wayLineOf } from './page-outline.ts';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { PageEntry } from './studio-state';

/** What a control of the prototype means and the product does not have; `name` is what the control says. */
export type MissingPage = { id: string; name: string; section: string | null };

/** The missing page with the page its link stands on; null while nobody can ask for it. */
export const pageOfferOf = (missing: MissingPage, { pages, on }: { pages: readonly PageEntry[]; on: string }) =>
  pages.some(({ page }) => page?.component) && !pages.some(({ id }) => id === missing.id) ? { ...missing, on } : null;

export type PageOffer = NonNullable<ReturnType<typeof pageOfferOf>>;

/** An accepted offer; the message that asks for it gets the id `messageId`. */
export type PageAsk = PageOffer & { messageId: string };

/** The message that asks for what the control means: the person's words, where it stands, and for the agent alone the id it carries. */
export const pageWishOf = ({ id, name, section, on }: PageOffer, pages: readonly PageEntry[]) => {
  const entry = pages.find((candidate) => candidate.id === on);
  const known = entry?.page?.sections.find((candidate) => candidate.id === section);
  const place = wayLineOf([entry?.name, entry?.page && known && sectionLabelOf(entry.page, known)]) || null;

  return {
    text: `Baue, was „${name}“ zeigen soll.`,
    lead: `„${name}“ hat data-page="${id}".`,
    about: place ?? undefined,
    context: place,
  };
};
