import { readFileSync } from 'node:fs';
import { SDK_PARTS } from '../src/app/sdk-parts.ts';
import { SDK_PART_DOCS_FILE } from './sdk-parts-prompt.mjs';

/** The short SDK part catalog of a free-page session: one line per registry row, so a family added to the registry shows up here by itself. */
export const freePageCatalogOf = (rows = SDK_PARTS, docs = JSON.parse(readFileSync(SDK_PART_DOCS_FILE, 'utf8'))) =>
  [
    '### SDK parts',
    '',
    'Where an SDK part fits, write `<studio-part ref="<part id>">` in the page; your own anatomy in plain markup is fine too. The part kinds:',
    ...Object.entries(rows).map(([kind, row]) => `- \`${kind}\` (\`${row.host}\`): ${docs[kind]?.default ?? kind}`),
  ].join('\n');
