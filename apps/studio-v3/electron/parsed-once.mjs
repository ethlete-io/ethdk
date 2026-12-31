import { parseTemplate } from '@angular/compiler';
import { onceByContent } from './by-content.mjs';

/** `parseTemplate` remembered by its values: whoever reads the nodes may not change them. */
export const parsedOnce = onceByContent(
  (
    /** @type {string} */ html,
    /** @type {string} */ file,
    /** @type {import('@angular/compiler').ParseTemplateOptions} */ options = {},
  ) => parseTemplate(html, file, options),
);
