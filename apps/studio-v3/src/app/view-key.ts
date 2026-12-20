const START_PAGE = 'start';

/** The key a view (zoom, pan, scroll) is remembered under: one per product, step and page; the start page has no page part. */
export const zoomKeyOf = ({ productId, step, pageId }: { productId: string; step: string; pageId?: string | null }) =>
  pageId && pageId !== START_PAGE ? `${productId}:${step}:${pageId}` : `${productId}:${step}`;
