/** The `studio:design` helpers a template can use, each with the markup that needs it. */
/** @type {[string, RegExp][]} */
const STUDIO_HELPERS = [
  ['SheetTriggerDirective', /\[etSheetTrigger\]/u],
  ['StudioFrameBoxPipe', /\|\s*studioFrameBox\b/u],
  ['StudioPartPipe', /\|\s*studioPart\b/u],
];

/** The names of the `studio:design` helpers `markup` needs. @param {string} markup */
export const studioHelpersIn = (markup) => STUDIO_HELPERS.filter(([, uses]) => uses.test(markup)).map(([name]) => name);

/** The `studio-*` elements a design template keeps as written, each with the `studio:design` component that renders it. */
/** @type {Readonly<Record<string, string>>} */
export const STUDIO_ELEMENT_HELPERS = { 'studio-icon': 'StudioIconComponent', 'studio-logo': 'StudioLogoComponent' };

/** The names a template's generated `studio:design` import can hold. */
export const STUDIO_HELPER_NAMES = [...STUDIO_HELPERS.map(([name]) => name), ...Object.values(STUDIO_ELEMENT_HELPERS)];
