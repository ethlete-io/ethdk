import { DomElementSchemaRegistry } from '@angular/compiler';
import { pageIdOf } from './page.mjs';

export const HTML_TAGS = new Set(
  new DomElementSchemaRegistry().allKnownElementNames().filter((name) => !name.includes(':')),
);
/** True for a name that says no more than an HTML tag. */
export const isTagName = (name) => HTML_TAGS.has(pageIdOf(name));
