import { BindingType } from '@angular/compiler';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, join, relative } from 'node:path';
import { declaredIn } from './baustein-inputs.mjs';
import { bausteineIn, newComponentOf } from './bausteine.mjs';
import { ELEMENTS_DIR, drawnCssOf } from './page-files.mjs';
import { designClassOf, designSourceOf, importPathOf, templateImportsOf } from './design-component.mjs';
import { relocatedSourceOf } from './free-adopt-imports.mjs';
import { ownFilesOf, pageFilesOf, sectionRoundDirOf, START_PAGE_ID } from './page.mjs';
import { replacedPageCssOf } from './replaced-css.mjs';
import { sectionElementOf } from './section-contract.mjs';
import {
  framePlaceOf,
  newElementOf,
  withEmptySectionOf,
  withNewSectionOf,
  withSectionNameOf,
} from './section-preview.mjs';
import { pickedSetsOf } from './round-sets.mjs';
import { cutWithKnownOf } from './split-kept.mjs';
import { componentNamesIn, filledOf, knownIn, pickedKnownFilesOf } from './split-known.mjs';
import { neighbourSpansOf } from './split-moves.mjs';
import { splitSectionOf } from './split-section.mjs';
import { withStandingOf } from './split-standing.mjs';
import { tailwindSectionOf, utilityTestOf } from './split-tailwind.mjs';

const elementOf = (folder, { id, tag = 'section' }) => {
  const names = [basename(folder), 'element', id];

  return { id, tag, dir: join(folder, ELEMENTS_DIR, id), names, selector: `${tag}[studio-element-${id}]` };
};

const newestRoundOf = (pageDir, section) =>
  Math.max(
    0,
    ...readdirSync(pageDir)
      .map(sectionRoundDirOf)
      .filter((round) => round?.section === section)
      .map(({ number }) => number),
  );

/** The attributes on the tag of a placed section that its css can name, as text: the static ones, and each bound class as one it can have. */
const placedAttributesOf = (element) =>
  [
    ...(element?.attributes ?? [])
      .filter(({ name }) => !/^(?:studio-|data-section$|data-name$)/u.test(name))
      .map(({ sourceSpan }) => ` ${sourceSpan}`),
    ...(element?.inputs ?? [])
      .filter(({ type }) => type === BindingType.Class)
      .map(({ name }) => ` [class.${name}]="studioHost"`),
  ].join('');

const CLASS_LISTS = new Set(['class', 'className', 'ngClass']);

/** Whether the page binds something on the tag of a section that decides which rules of `css` apply, other than a class by its name. */
const isLookBound = ({ inputs }, css) =>
  inputs.some(
    ({ name, type }) => type !== BindingType.Class && (CLASS_LISTS.has(name) || css.includes(`[${name.toLowerCase()}`)),
  );

/** The class names each element inside a section was drawn with; `names` starts with those of its own tag. */
const ownNamesOf = ({ names }) => names?.slice(1);

const wholeOf = ({ html, css, names }) => ({
  html,
  css,
  names: ownNamesOf({ names }),
  cutHtml: html,
  files: {},
  components: [],
  taken: [],
  changes: [],
  refused: [],
});

/** The section with its pieces as components of the product; as it is, with the reason in the log, when it cannot be split alone. */
const componentsCutOf = async (folder, { drawn, replaced, unused, next, target, element, component, bausteine }) => {
  const declared = component && declaredIn(drawn.source);
  const texts = declared ? JSON.stringify(declared.map(({ value }) => value ?? '')) : drawn.source;
  // The name of an input is no class name that the class reads: the element keeps such a name, and no later section matches it.
  const convert = async (section) => ({
    ...(await tailwindSectionOf(folder, { ...section, source: section.source.replace(drawn.source, () => texts) })),
    source: section.source,
  });
  // Each place of a component has its own classes on the tag, so no split can tell which rules for it apply.
  if (component && /:host\(/u.test(drawn.css)) return wholeOf(await convert(drawn));
  try {
    if (/:host\(/u.test(drawn.css) && element && isLookBound(element, drawn.css))
      throw new Error('a binding on its tag can change its look');
    const taken = [...new Set([...bausteine.map(({ id }) => id), target.id])];
    const usesIn = (markup, id) =>
      [...markup.matchAll(new RegExp(`\\sstudio-component-${id}(?=[\\s=/>])`, 'gu'))].length;
    const known = withStandingOf(
      folder,
      knownIn(folder).filter(({ id }) => !component || id !== target.id),
      { next },
    ).map((one) => {
      const isUnused = unused.includes(join('components', one.id));
      const before = usesIn(replaced, one.id);
      const placed = usesIn(drawn.html, one.id);

      return {
        ...one,
        isUnused,
        isReplaced: isUnused || (before > 0 && !placed),
        replacedUses: before - placed,
      };
    });
    const cut = (section) => ({
      ...wholeOf(section),
      ...splitSectionOf(
        { ...section, id: target.id },
        { known, taken, takenNames: componentNamesIn(folder), isFinal: true },
      ),
      cutHtml: section.html,
      names: ownNamesOf(section),
    });

    return await cutWithKnownOf(drawn, { known, convert, cut });
  } catch (error) {
    console.error(`Studio v3: the section ${target.id} of ${basename(folder)} is not split: ${error.message}`);

    return wholeOf(await convert(drawn));
  }
};

/** What a pick of `alternative` (from `roundDir`, a round of `section`, of a new section after it with `after`) writes on the split page `pageId`; or of the component `section` with `component`, which leaves the page as it is; a section that is plain markup becomes an element, and its pieces take the components of the product, or become new ones: `entries` (`[absolute path, text]`, the page last, so a stopped write shows no section without its files) and `settled`, the older rounds of a new section's id that count as done. `unusedAfter` names the folders of the components nothing uses any more once the files it is given (`{ path: text }`) are written. Throws when the alternative cannot stand on the page. */
export async function pickedSectionOf(
  folder,
  { pageId, section, roundDir, alternative, after, component: isComponent, unusedAfter },
) {
  const { id, name, section: own, component, unreadable } = alternative;
  if (unreadable || component?.error) {
    throw new Error(`Alternative „${name}“ lässt sich nicht übernehmen: ${component?.error ?? 'sie ist nicht lesbar'}`);
  }
  const pagePath = join(folder, ownFilesOf(pageId).html);
  const pageHtml = readFileSync(pagePath, 'utf8');
  const bausteine = bausteineIn(folder, basename(folder));
  const element = after || isComponent ? null : sectionElementOf(pageHtml, section);
  const placed = element?.attributes.map((attribute) => attribute.name) ?? [];
  const current = bausteine.find(({ kind, id: ownId, attribute }) =>
    isComponent ? kind === 'component' && ownId === section : placed.includes(attribute),
  );
  const target = current ?? elementOf(folder, after ? own : newElementOf(element, { section, pageId, bausteine }));
  const isReplaced = !after && !current && pageId !== START_PAGE_ID;
  const nextHtml = isComponent
    ? pageHtml
    : after
      ? withNewSectionOf(pageHtml, own.after, own, framePlaceOf(folder, { pageId, section: own.after }))
      : withSectionNameOf(
          current ? pageHtml : withEmptySectionOf(pageHtml, section, ` studio-element-${target.id}`),
          section,
          own.name,
        );
  const pageCss =
    after || current
      ? null
      : replacedPageCssOf(folder, {
          pageId,
          html: pageHtml,
          section,
          mark: `studio-element-${target.id}`,
          isUtility: await utilityTestOf(),
        });
  const fromDir = join(folder, roundDir);
  const textOf = (ending) => readFileSync(join(fromDir, `${id}.${ending}`), 'utf8');
  const picked = await pickedSetsOf(folder, {
    file: join(fromDir, `${id}.html`),
    html: textOf('html'),
    source: textOf('component.ts'),
    isShared: after,
  });
  const { source, copies } = await relocatedSourceOf({
    source: picked.source,
    fromDir,
    toDir: target.dir,
    roundDir: fromDir,
  });
  const css = await drawnCssOf(fromDir, id);
  const drawn = {
    tag: target.tag ?? 'div',
    attributes: placedAttributesOf(element),
    html: picked.html,
    css,
    source,
  };
  const ownPath = join(target.dir, `${target.id}.html`);
  const replaced = current && existsSync(ownPath) ? readFileSync(ownPath, 'utf8') : '';
  const next = { [relative(folder, pagePath)]: nextHtml, [relative(folder, ownPath)]: drawn.html };
  const cut = await componentsCutOf(folder, {
    drawn,
    replaced,
    unused: await unusedAfter(next),
    next,
    target,
    element,
    component: isComponent,
    bausteine,
  });
  const read = templateImportsOf(cut.html, `${target.id}.html`, {
    bausteine: [...bausteine, ...cut.components.map((one) => newComponentOf(folder, one))],
  });
  const pathOf = (ending) => join(target.dir, `${target.id}.${ending}`);
  const htmlPath = relative(folder, pathOf('html'));
  const { [htmlPath]: html, ...pieces } = filledOf({ ...cut.files, [htmlPath]: cut.html });
  const known = isComponent ? knownIn(folder) : [];
  const record = isComponent
    ? pickedKnownFilesOf(
        known.find((one) => one.id === target.id),
        { cut: { ...cut, html }, source, known },
      )
    : {};
  const isStyled = Boolean(cut.css.trim()) || existsSync(pathOf('css'));

  return {
    refused: cut.refused,
    entries: [
      ...picked.files,
      ...copies,
      ...Object.entries({ ...pieces, ...record }).map(([path, text]) => [join(folder, path), text]),
      ...(current
        ? []
        : [
            [
              pathOf('json'),
              `${JSON.stringify({ name: own.name, page: pageId, tag: target.tag, ...(isReplaced ? { replaced: true } : {}) }, null, 2)}\n`,
            ],
          ]),
      ...(isStyled ? [[pathOf('css'), cut.css]] : []),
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
          styled: isStyled,
          files: { template: `${target.id}.html`, style: `${target.id}.css` },
        }),
      ],
      [pathOf('html'), html],
      ...(pageCss && pageCss.next !== pageCss.css ? [[join(folder, pageCss.path), pageCss.next]] : []),
      ...(nextHtml === pageHtml ? [] : [[pagePath, nextHtml]]),
    ],
    settled: after ? { [own.id]: newestRoundOf(join(folder, pageFilesOf(pageId).dir), own.id) } : {},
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
