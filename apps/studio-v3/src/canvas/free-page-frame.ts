export const freeSectionIdOf = (element: Element) => element.getAttribute('data-section')?.trim() || null;

export type LocalRect = { left: number; top: number; width: number; height: number };
