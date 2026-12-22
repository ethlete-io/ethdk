import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

/** Rewrites the stored start page of `product` (sections with their own html and css) as a split page: one element per section, its markup and css word for word. */
export const splitStartPage = async (product) => {
  const pages = join(product, 'pages');
  const start = join(pages, 'start');
  const { sections } = JSON.parse(await readFile(join(start, 'page.json'), 'utf8'));
  await rm(pages, { recursive: true, force: true });
  await mkdir(start, { recursive: true });
  await writeFile(join(start, 'page.json'), '{ "free": true, "split": true }');
  await writeFile(
    join(start, 'page.html'),
    sections
      .map(({ id, name }) => `<div studio-element-${id} data-section="${id}" data-name="${name}"></div>`)
      .join('\n'),
  );
  await writeFile(
    join(start, 'page.css'),
    '[data-section="kopf"] { position: sticky; top: 0; z-index: 20; }\n:root { background: var(--et-surface-background); color: var(--et-surface-text); }',
  );
  await writeFile(join(start, 'page.component.ts'), 'export class Seite {}');
  for (const { id, name, html, css } of sections) {
    const element = join(product, 'elements', id);
    await mkdir(element, { recursive: true });
    await writeFile(join(element, `${id}.json`), JSON.stringify({ name, page: 'start', tag: 'div' }));
    await writeFile(join(element, `${id}.html`), html);
    await writeFile(join(element, `${id}.css`), css);
  }
};
