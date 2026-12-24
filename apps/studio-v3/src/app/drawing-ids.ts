const URL_REF = /url\(\s*["']?#([^"')]+)["']?\s*\)/gu;
const URL_ID = /(?<=url\(\s*["']?#)[^"')]+(?=["']?\s*\))/gu;

/** The attribute that keeps the id of a drawing's element as its file writes it. */
export const WRITTEN_ID_ATTRIBUTE = 'data-written-id';

/** The custom property through which a stylesheet finds the element `id` of the frame it applies in. */
export const idRefVarOf = (id: string) =>
  `--studio-ref-${id.replace(/[^a-z0-9-]/giu, (char) => `_${char.codePointAt(0)?.toString(16)}_`)}`;

/** `value` with the id in each `url(#id)` replaced by `nameOf`. */
export const withUrlIds = (value: string, nameOf: (id: string) => string) => value.replace(URL_ID, (id) => nameOf(id));

/** A css value whose `url(#id)` points to that element of the frame it applies in. */
export const frameUrlRefsOf = (value: string) =>
  value.replace(URL_REF, (whole, id: string) => `var(${idRefVarOf(id)}, ${whole})`);
