import { defineLabels, toInjectFn, toProvideFn, toToken } from '@ethlete/core';

/** The strings the color picker panel renders, and the messages of the color validators. */
export type ColorInputLabels = {
  /** Accessible name of the picker overlay. */
  dialog: string;
  /** Accessible name of the button that opens the picker. */
  pickerTrigger: string;
  /** Description of that button while the control is read-only. */
  readonly: string;
  /** Accessible name of the two-dimensional saturation and brightness surface. */
  area: string;
  /** Accessible name of the saturation slider inside that surface. */
  saturation: string;
  /** Accessible name of the brightness slider inside that surface. */
  brightness: string;
  /** Accessible name of the hue track. */
  hue: string;
  /** Accessible name of the opacity track. */
  alpha: string;
  /** Accessible name of the color entry field inside the panel. */
  value: string;
  /** Name of the hex notation - the panel shows it beside the entry field. */
  hex: string;
  /** Name of the `rgb()` notation. */
  rgb: string;
  /** Name of the `hsl()` notation. */
  hsl: string;
  /** Accessible name of the button that switches the entry field to the next notation. */
  notation: (currentNotation: string) => string;
  /** Advisory shown under the entry field after an entry in another notation was converted. */
  notationConverted: (targetNotation: string) => string;
  /** Accessible name of the preset swatch group. */
  swatches: string;
  /** Accessible name of one preset swatch, with its 1-based position in the group. */
  swatch: (color: string, position: number) => string;
  /** Accessible name of the button that samples a color from the screen. */
  eyedropper: string;
  /** Message of the `hexColor` and `rgbColor` validators, with the notations the field accepts. */
  invalidColor: (notations: readonly string[]) => string;
  /** Message of the `colorContrast` rule, with the measured and the required ratio. */
  contrastTooLow: (measured: number, required: number) => string;
};

/** The built-in English labels. */
export const DEFAULT_COLOR_INPUT_LABELS: ColorInputLabels = {
  dialog: 'Choose a color',
  pickerTrigger: 'Choose a color',
  readonly: 'Read-only',
  area: 'Saturation and brightness',
  saturation: 'Saturation',
  brightness: 'Brightness',
  hue: 'Hue',
  alpha: 'Opacity',
  value: 'Color value',
  hex: 'Hex',
  rgb: 'RGB',
  hsl: 'HSL',
  notation: (currentNotation) => `Change notation, currently ${currentNotation}`,
  notationConverted: (targetNotation) => `Converted to ${targetNotation}.`,
  swatches: 'Preset colors',
  swatch: (color, position) => `Swatch ${position}, ${color}`,
  eyedropper: 'Pick a color from the screen',
  invalidColor: (notations) => `Enter a color as ${notations.join(' or ')}`,
  contrastTooLow: (measured, required) => `Contrast is ${measured}:1, needs at least ${required}:1`,
};

/** The built-in German labels, used when the current locale is a German one. */
export const GERMAN_COLOR_INPUT_LABELS: ColorInputLabels = {
  dialog: 'Farbe auswählen',
  pickerTrigger: 'Farbe auswählen',
  readonly: 'Schreibgeschützt',
  area: 'Sättigung und Helligkeit',
  saturation: 'Sättigung',
  brightness: 'Helligkeit',
  hue: 'Farbton',
  alpha: 'Deckkraft',
  value: 'Farbwert',
  hex: 'Hex',
  rgb: 'RGB',
  hsl: 'HSL',
  notation: (currentNotation) => `Notation ändern, aktuell ${currentNotation}`,
  notationConverted: (targetNotation) => `In ${targetNotation} umgewandelt.`,
  swatches: 'Voreingestellte Farben',
  swatch: (color, position) => `Farbfeld ${position}, ${color}`,
  eyedropper: 'Farbe vom Bildschirm aufnehmen',
  invalidColor: (notations) => `Farbe als ${notations.join(' oder ')} eingeben`,
  contrastTooLow: (measured, required) =>
    `Der Kontrast beträgt ${measured}:1, erforderlich sind mindestens ${required}:1`,
};

/** The label set for a locale. Anything other than English and German needs {@link provideColorInputLabels}. */
export const colorInputLabelsForLocale = (locale: string): ColorInputLabels =>
  locale.toLowerCase().startsWith('de') ? GERMAN_COLOR_INPUT_LABELS : DEFAULT_COLOR_INPUT_LABELS;

const COLOR_INPUT_LABELS_DEF = /* @__PURE__ */ defineLabels<ColorInputLabels>(
  'COLOR_INPUT_LABELS',
  colorInputLabelsForLocale,
);

/**
 * Localize the color picker's strings for everything below this injector, and read the set in
 * effect here as a signal. Partial - whatever you leave out keeps its
 * {@link DEFAULT_COLOR_INPUT_LABELS} value.
 *
 * @example
 * provideColorInputLabels({ hue: 'Farbton', hex: 'Hex' });
 */
export const provideColorInputLabels = /* @__PURE__ */ toProvideFn(COLOR_INPUT_LABELS_DEF);
export const injectColorInputLabels = /* @__PURE__ */ toInjectFn(COLOR_INPUT_LABELS_DEF);
export const COLOR_INPUT_LABELS = /* @__PURE__ */ toToken(COLOR_INPUT_LABELS_DEF);
