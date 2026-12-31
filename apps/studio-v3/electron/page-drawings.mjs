import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BindingType } from '@angular/compiler';
import { valueOf } from './baustein-inputs.mjs';
import { drawingIdsOf, drawingsIn, drawingsOfText } from './drawings-file.mjs';
import { isPageId, ownFilesOf } from './page.mjs';
import { COMPONENTS_DIR, ELEMENTS_DIR } from './page-files.mjs';
import { hasIdOn, partPathOf } from './pressable-ids.mjs';
import { sectionElementOf } from './section-contract.mjs';
import { readClass } from './split-class.mjs';
import { editedOf } from './split-rename.mjs';
import { PAGES_DIR } from './start-page-replace.mjs';

const PART = /^studio-(element|component)-([a-z0-9-]+)$/u;
const DIRS = { element: ELEMENTS_DIR, component: COMPONENTS_DIR };

/** The path of the drawings of page `id` in its product. */
export const pageDrawingsFileOf = (id) => ownFilesOf(id).drawings;

const membersOf = (node, errors) =>
  Object.fromEntries(
    (node.inputs ?? [])
      .filter(({ type }) => type === BindingType.Property || type === BindingType.TwoWay)
      .flatMap(({ keySpan, value, sourceSpan }) => {
        const found = valueOf(value);
        if (!found) errors.push(`${sourceSpan} hat keinen festen Wert.`);

        return found ? [[keySpan.toString(), found.value]] : [];
      }),
  );

const partsOf = (nodes, { folder, own, errors }) =>
  nodes.flatMap((node) => {
    const attribute = node.attributes?.find(({ name }) => PART.test(name))?.name;
    const [, kind, id] = PART.exec(attribute ?? '') ?? [];
    const members = membersOf(node, errors);
    const names = Object.keys(members);
    if (kind && !own.includes(id) && !existsSync(join(folder, DIRS[kind], id)))
      errors.push(`Den Teil ${attribute} gibt es nicht.`);
    if (!kind && names.length) errors.push(`${node.startSourceSpan} ist kein Teil der Seite.`);

    return [
      ...(kind && names.length ? [{ attribute, members }] : []),
      ...partsOf(node.children ?? [], { folder, own, errors }),
    ];
  });

const pressOf = ({ attributes }) => attributes.find(({ name }) => name === 'data-press')?.value.match(/\S+/gu) ?? [];

const whenOf = ({ attributes }) => attributes.find(({ name }) => name === 'data-when')?.value.trim() ?? '';

const conditionOf = (node, { folder, own = [], errors = [] }) => ({
  members: membersOf(node, errors),
  parts: partsOf(node.children ?? [], { folder, own, errors }),
});

/** The drawings of the page that `file` of the product `folder` holds, in their order, each the page in one `condition`: the values of members of its class and of its parts, the ids it `press`es and the state of the browser it names (`when`). `parts` are the ids of parts that only a round has yet. `errors` are those of a file that holds no drawing for them. */
export const pageDrawingsIn = (folder, file, { parts: roundParts = [] } = {}) => {
  const { drawn, errors } = drawingsIn(join(folder, file));
  const ids = drawingIdsOf(drawn.map(({ name }) => name));
  const startsBefore = ({ span }, { node }) => node.sourceSpan.start.offset <= span.start.offset;
  const holderOf = (error) =>
    Math.max(
      0,
      drawn.findLastIndex((one) => startsBefore(error, one)),
    );
  const drawings = drawn.map(({ name, node }, index) => {
    const own = errors.filter((error) => holderOf(error) === index).map(String);
    const condition = conditionOf(node, { folder, own: roundParts, errors: own });
    const press = pressOf(node);
    const when = whenOf(node);

    return {
      id: ids[index],
      name,
      condition: { ...condition, ...(press.length && { press }), ...(when && { when }) },
      ...(own.length && { error: own.join('\n') }),
    };
  });

  return { drawings, errors: drawings.length ? [] : errors.map(String) };
};

/** The drawings of page `id` of the product `folder`, as `pageDrawingsIn` gives them. */
export const pageDrawingsOf = (folder, id) => pageDrawingsIn(folder, pageDrawingsFileOf(id));

/** The drawings file of the variant or alternative `id` in `roundDir`. */
export const roundDrawingsFileOf = (roundDir, id) => `${roundDir}/${id}.drawings.html`;

const ELEMENT_SOURCE = /^elements\/([^/]+)\/\1\.component\.ts$/u;
const membersIn = (source) => new Set(readClass(source).members.keys());
const nodesIn = (nodes) => nodes.flatMap((node) => [node, ...nodesIn(node.children ?? [])]);

/** The edits that set each member the split moved from the class of the page to one of its `elements` on the tag of that element. */
const movedMembersOf = (node, { page, elements }) => {
  const edits = [];
  const moved = new Map();
  for (const { keySpan, sourceSpan } of node.inputs ?? []) {
    const name = keySpan.toString();
    const owner = page.has(name) ? null : elements.find(({ members }) => members.has(name));
    if (!owner) continue;
    edits.push({ from: sourceSpan.start.offset, to: sourceSpan.end.offset, text: '' });
    moved.set(owner.attribute, [...(moved.get(owner.attribute) ?? []), sourceSpan.toString()]);
  }
  let added = '';
  for (const [attribute, members] of moved) {
    const placed = nodesIn(node.children)
      .flatMap(({ attributes }) => attributes ?? [])
      .find(({ name }) => name === attribute);
    const at = placed?.sourceSpan.end.offset;
    if (placed) edits.push({ from: at, to: at, text: ` ${members.join(' ')}` });
    else added += `<section ${attribute} ${members.join(' ')}></section>`;
  }
  if (!added) return edits;
  const { start, end } = node.startSourceSpan;
  const isClosedAtOnce = node.startSourceSpan.toString().endsWith('/>');
  const at = isClosedAtOnce ? end.offset - 2 : (node.endSourceSpan?.start ?? end).offset;
  const closed = isClosedAtOnce
    ? `>${added}</${start.file.content.slice(start.offset + 1).match(/^[\w-]+/u)[0]}>`
    : added;

  return [...edits, { from: at, to: isClosedAtOnce ? end.offset : at, text: closed }];
};

const valuesOn = (node) => ({
  ...Object.fromEntries((node.attributes ?? []).map(({ name, value }) => [name, value])),
  ...membersOf(node, []),
});

/** The drawings the part `attribute` of the product `folder` has of its own. */
const ownDrawingsOf = (folder, attribute) => {
  const { drawn } = drawingsIn(join(folder, `${partPathOf(attribute)}.drawings.html`));

  return drawn.map(({ node }) => node);
};

/** Whether `node` draws the page only to show one part with values the part's own drawings already show. */
const isDrawnAtPart = (folder, node) => {
  const { members: ofPage, parts } = conditionOf(node, { folder });
  if (parts.length !== 1 || Object.keys(ofPage).length || pressOf(node).length || whenOf(node)) return false;
  const [{ attribute, members }] = parts;

  return nodesIn(ownDrawingsOf(folder, attribute))
    .filter(({ attributes }) => attributes?.some(({ name }) => name === attribute))
    .map(valuesOn)
    .some((values) =>
      Object.entries(members).every(([name, value]) => JSON.stringify(values[name]) === JSON.stringify(value)),
    );
};

/** The element of the product `folder` that is the section `key` on page `pageId`. */
const elementOfSection = (folder, pageId, key) =>
  sectionElementOf(readIfThere(join(folder, ownFilesOf(pageId).html)), key)
    ?.attributes.map(({ name }) => PART.exec(name))
    .find(Boolean)?.[2];

/** The path of the drawings of the part that the round `place` of page `pageId` changes; null when it is not in the page. */
export const partDrawingsFileOf = (folder, { pageId, place }) => {
  const id = place.component ? place.section : elementOfSection(folder, pageId, place.section);

  return id ? `${partPathOf(`studio-${place.component ? 'component' : 'element'}-${id}`)}.drawings.html` : null;
};

/** The drawings of the part itself that stand in `roundDir` beside a change offered instead of taken over, as `[absolute path, text]` for the pick of it; none without. */
export const offeredDrawingsOf = (folder, { pageId, roundDir, place }) => {
  const names = readdirSync(join(folder, roundDir));
  const isOfAlternative = (file) =>
    names.some((name) => name !== file && name.startsWith(file.slice(0, -'drawings.html'.length)));
  const file = names.find((name) => name.endsWith('.drawings.html') && !isOfAlternative(name));
  const to = file && partDrawingsFileOf(folder, { pageId, place });

  return to ? [[join(folder, to), readFileSync(join(folder, roundDir, file), 'utf8')]] : [];
};

/** Whether the part that the round `place` of page `pageId` changes has several drawings of its own, in a file `isWritten` accepts. */
export const showsAtPart = (folder, { pageId, place, isWritten }) => {
  const file = partDrawingsFileOf(folder, { pageId, place });

  return !!file && isWritten(join(folder, file)) && drawingsIn(join(folder, file)).drawn.length > 1;
};

const readIfThere = (path) => (existsSync(path) ? readFileSync(path, 'utf8') : '');

const showsAtRest = (node) => !node.inputs?.length && !node.children?.length && !pressOf(node).length && !whenOf(node);

/**
 * What a pick of the variant or alternative `id` in `roundDir` leaves in the drawings file of page `pageId`, as `[absolute path, text]`;
 * none without drawings. A page variant gives the `files` of its split and replaces the drawings with those Studio can read, any other one only those of the same name.
 */
export const pickedDrawingsOf = (folder, { pageId, roundDir, id, files = null }) => {
  const file = roundDrawingsFileOf(roundDir, id);
  const from = join(folder, file);
  const { drawn } = drawingsIn(from);
  const read = files ? pageDrawingsIn(folder, file).drawings : [];
  const picked = drawn.filter(
    ({ node }, index) => !read[index]?.error && !showsAtRest(node) && !isDrawnAtPart(folder, node),
  );
  if (!picked.length) return [];
  const to = join(folder, pageDrawingsFileOf(pageId));
  if (files) {
    const page = membersIn(files[ownFilesOf(pageId).source]);
    const elements = Object.entries(files).flatMap(([path, source]) => {
      const own = ELEMENT_SOURCE.exec(path)?.[1];

      return own ? [{ attribute: `studio-element-${own}`, members: membersIn(source) }] : [];
    });
    const edits = drawn.flatMap((one) =>
      picked.includes(one)
        ? movedMembersOf(one.node, { page, elements })
        : [{ from: one.node.sourceSpan.start.offset, to: one.node.sourceSpan.end.offset, text: '' }],
    );

    return [[to, editedOf(readIfThere(from), edits)]];
  }
  const standing = drawingsIn(to).drawn;
  const stands = ({ name }) => standing.some((one) => one.name === name);
  const edits = standing.flatMap(({ name, node: { sourceSpan } }) => {
    const next = picked.find((one) => one.name === name);

    return next ? [{ from: sourceSpan.start.offset, to: sourceSpan.end.offset, text: next.html }] : [];
  });
  const kept = editedOf(readIfThere(to), edits).trimEnd();
  const added = picked.filter((one) => !stands(one)).map(({ html }) => html);

  return [[to, `${[...(kept ? [kept] : []), ...added].join('\n')}\n`]];
};

/**
 * The files `next` (`{ path: text }`) and `remove` of a change to the product `folder`, without the drawings it leaves behind: one of any
 * page that sets a member, names a part or presses an id that stands now and is gone once the change is written.
 */
export const withoutLostDrawingsOf = (folder, { next, remove = [] }) => {
  const isGone = (path) => remove.some((own) => path === own || path.startsWith(`${own}/`));
  const now = (path) => readIfThere(join(folder, path));
  const then = (path) => next[path] ?? (isGone(path) ? '' : now(path));
  const loses = (path, members) => {
    const [before, after] = [now(path), then(path)].map(membersIn);

    return Object.keys(members).some((member) => before.has(member) && !after.has(member));
  };
  const isLost = (page, { members, parts }) =>
    loses(ownFilesOf(page).source, members) ||
    parts.some(({ attribute, members: own }) => loses(`${partPathOf(attribute)}.component.ts`, own));
  const losesPart = (node) =>
    nodesIn(node.children ?? [])
      .flatMap(({ attributes }) => attributes ?? [])
      .filter(({ name }) => PART.test(name))
      .map(({ name }) => `${partPathOf(name)}.html`)
      .some((path) => now(path) && !then(path));
  const losesPressOf = (page) => {
    let has = null;

    return (node) =>
      pressOf(node).some((id) => {
        has ??= [now, then].map((read) => hasIdOn(page, read));

        return has[0](id) && !has[1](id);
      });
  };
  const left = { ...next };
  const emptied = [];
  const pages = existsSync(join(folder, PAGES_DIR)) ? readdirSync(join(folder, PAGES_DIR)) : [];
  for (const page of pages.filter(isPageId)) {
    const path = pageDrawingsFileOf(page);
    const text = then(path);
    if (!text) continue;
    const { drawn } = drawingsOfText(text, path);
    const losesPress = losesPressOf(page);
    const lost = drawn.filter(
      ({ node }) => losesPart(node) || losesPress(node) || isLost(page, conditionOf(node, { folder })),
    );
    if (!lost.length) continue;
    const edits = lost.map(({ node: { sourceSpan } }) => ({
      from: sourceSpan.start.offset,
      to: sourceSpan.end.offset + (text[sourceSpan.end.offset] === '\n' ? 1 : 0),
      text: '',
    }));
    delete left[path];
    if (lost.length === drawn.length) emptied.push(path);
    else left[path] = editedOf(text, edits);
  }

  return { next: left, remove: [...remove, ...emptied] };
};
