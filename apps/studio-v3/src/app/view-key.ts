const START_PAGE = 'start';

type ViewKey = { productId: string; step: string; pageId?: string | null };

/** The key a view (zoom, pan, scroll) is remembered under: one per product, step and page; the start page has no page part. */
export const zoomKeyOf = ({ productId, step, pageId }: ViewKey) =>
  pageId && pageId !== START_PAGE ? `${productId}:${step}:${pageId}` : `${productId}:${step}`;

/** What the canvas shows, as the scope its scrolls and measures belong to: frame ids like `page:desktop` are shared by all pages. */
export const canvasScopeOf = (target: ViewKey | null, step: string) => (target ? zoomKeyOf(target) : step);
