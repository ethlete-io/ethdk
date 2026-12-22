import { readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { bausteineIn } from './bausteine.mjs';
import { ELEMENTS_DIR } from './composed-page.mjs';
import { designClassOf, designSourceOf, importPathOf, templateImportsOf } from './design-component.mjs';
import { relocatedSourceOf } from './free-adopt-imports.mjs';
import { pageFilesOf, sectionRoundDirOf } from './page.mjs';
import { sectionElementOf } from './section-contract.mjs';
import { withNewSectionOf } from './section-preview.mjs';
import { neighbourSpansOf } from './split-moves.mjs';
import { partKindsOf } from './studio-part-markup.mjs';

const elementOf = (folder, id) => {
  const names = [basename(folder), 'element', id];

  return { id, dir: join(folder, ELEMENTS_DIR, id), names, selector: `section[studio-element-${id}]` };
};

const newestRoundOf = (pageDir, section) =>
  Math.max(
    0,
    ...readdirSync(pageDir)
      .map(sectionRoundDirOf)
      .filter((round) => round?.section === section)
      .map(({ number }) => number),
  );

/** What a pick of `alternative` (from `roundDir`, a round of `section`, of a new section after it with `after`) writes on the split page `pageId`: `entries` (`[absolute path, text]`, the page last, so a stopped write shows no section without its files) and `settled`, the older rounds of a new section's id that count as done. Throws when the alternative cannot stand on the page. */
export async function pickedSectionOf(folder, { pageId, section, roundDir, alternative, after }) {
  const { id, name, section: own, component, unreadable } = alternative;
  if (unreadable || component?.error) {
    throw new Error(`Alternative „${name}“ lässt sich nicht übernehmen: ${component?.error ?? 'sie ist nicht lesbar'}`);
  }
  const files = pageFilesOf(pageId);
  const pagePath = join(folder, files.html);
  const pageHtml = readFileSync(pagePath, 'utf8');
  const bausteine = bausteineIn(folder, basename(folder));
  const placed = after ? [] : sectionElementOf(pageHtml, section).attributes.map((attribute) => attribute.name);
  const target = after ? elementOf(folder, own.id) : bausteine.find(({ attribute }) => placed.includes(attribute));
  const fromDir = join(folder, roundDir);
  const textOf = (ending) => readFileSync(join(fromDir, `${id}.${ending}`), 'utf8');
  const html = textOf('html');
  const { source, copies } = await relocatedSourceOf({
    source: textOf('component.ts'),
    fromDir,
    toDir: target.dir,
    roundDir: fromDir,
  });
  const read = templateImportsOf(html, `${target.id}.html`, { kindOf: partKindsOf(folder), bausteine });
  const pathOf = (ending) => join(target.dir, `${target.id}.${ending}`);

  return {
    entries: [
      ...copies,
      ...(after
        ? [[pathOf('json'), `${JSON.stringify({ name: own.name, page: pageId, tag: 'section' }, null, 2)}\n`]]
        : []),
      [pathOf('css'), textOf('css')],
      [
        pathOf('component.ts'),
        designSourceOf({
          ...designClassOf(target.names),
          selector: target.selector,
          source,
          imports: read.imports,
          studioImports: read.studioImports,
          bausteine: (read.used ?? []).map((baustein) => ({
            className: baustein.className,
            from: importPathOf(target.dir, join(baustein.dir, `${baustein.id}.component`)),
          })),
          isBaustein: true,
          files: { template: `${target.id}.html`, style: `${target.id}.css` },
        }),
      ],
      [pathOf('html'), html],
      ...(after ? [[pagePath, withNewSectionOf(pageHtml, section, own)]] : []),
    ],
    settled: after ? { [own.id]: newestRoundOf(join(folder, files.dir), own.id) } : {},
  };
}

/** The html that holds the own sections of the split page `pageId` with `section` and its neighbour above (`delta` -1) or below (1) in each other's place, every other character kept. */
export function movedPageOf(folder, { pageId, section, delta }) {
  if (delta !== -1 && delta !== 1) throw new Error('"delta" ist -1 oder 1');
  const { html, spans } = neighbourSpansOf(folder, { pageId, section, delta });
  if (!spans) throw new Error(`Abschnitt "${section}" kann nicht weiter dorthin`);
  const [[from, to], [nextFrom, nextTo]] = spans;

  return `${html.slice(0, from)}${html.slice(nextFrom, nextTo)}${html.slice(to, nextFrom)}${html.slice(from, to)}${html.slice(nextTo)}`;
}
