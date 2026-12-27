import { createHash } from 'node:crypto';

/**
 * Names the text of a template, so that a mark on the canvas tells whether its file is still the one it was drawn from.
 *
 * @param {string} text
 */
export const sourceTextMarkOf = (text) => createHash('sha256').update(text).digest('hex').slice(0, 12);

const ORDERED_FILE = /^(?:pages\/[a-z0-9-]+\/page|(?:elements|components)\/([^/]+)\/\1)\.html$/u;

/**
 * Whether Studio itself writes a new order of the pieces drawn from `file` (its path in the product).
 *
 * @param {string} file
 */
export const isOrderedFile = (file) => ORDERED_FILE.test(file);
