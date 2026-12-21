import { parseTemplate, TmplAstRecursiveVisitor, tmplAstVisitAll } from '@angular/compiler';
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { serialized } from './adopt.mjs';
import { writeAllAtomic } from './atomic-write.mjs';
import { JSDOM } from 'jsdom';
import {
  COMPONENTS_DIR,
  componentEntriesOf,
  componentsIn,
  composedFilesOf,
  composedPageJsonOf,
  ELEMENTS_DIR,
  elementEntriesOf,
  elementsIn,
  elementsOf,
  partsCssOf,
  PROP_TYPES,
  USE_MARK,
  usesOf,
} from './composed-page.mjs';
import { extractPromptOf, extractRepairPromptOf } from './extract-prompt.mjs';
import { navTwinFindingsOf } from './markup-rules.mjs';
import { repeatGroupsOf, sameBuild, tooSmall } from './repeats.mjs';
import { freePageOf, pageFilesOf, START_PAGE_ID } from './page.mjs';
import { finishStartPageReplace } from './start-page-replace.mjs';

/** The chat line when Studio keeps the picked page free; `reason` says why. */
export const EXTRACT_DONE_TEXT = 'Die Seite ist jetzt in Bausteine zerlegt.';

export const extractRefusalOf = (reason) => `Die Seite bleibt eine freie Seite: ${reason}.`;

/** The tools of the component turn. */
export const LIFT_TOOLS = 'Read,Write,Edit,Glob';

/** The `lift` session of `extractElements` over one spawned agent: `spawn(onEvent)` starts it and returns `{ send(text), stop() }`; `send` resolves at the turn's end and rejects on a failed turn, the agent's exit or after `timeoutMs`. */
export function liftSessionOf(spawn, { timeoutMs }) {
  let waiting = null;
  let gone = null;
  const settle = (error) => {
    const current = waiting;
    waiting = null;
    if (!current) return;
    clearTimeout(current.timer);
    if (error) current.reject(new Error(error));
    else current.resolve();
  };
  const agent = spawn((event) => {
    if (event.type === 'turn-end') settle(event.error ?? null);
    if (event.type === 'exit') {
      gone = event.error ?? 'Der Agent wurde beendet.';
      settle(gone);
    }
  });

  return {
    send: (text) =>
      new Promise((resolve, reject) => {
        if (gone) return reject(new Error(gone));
        const timer = setTimeout(() => settle('keine Antwort in der Zeit'), timeoutMs);
        waiting = { resolve, reject, timer };
        agent.send(text);
      }),
    stop: () => {
      settle('abgebrochen');
      agent.stop();
    },
  };
}

const CHANNEL_TOLERANCE = 8;
const PIXEL_SHARE = 0.0002;

/** How two BGRA bitmaps of the same frame differ: `same` while their sizes match and at most 0.02 % of the pixels differ by more than 8 in a channel. */
export function bitmapDiffOf(before, after) {
  if (before.width !== after.width || before.height !== after.height) {
    return { same: false, pixels: null, size: [before.width, before.height, after.width, after.height] };
  }
  let pixels = 0;
  let box = null;
  for (let at = 0; at < before.bitmap.length; at += 4) {
    for (let channel = 0; channel < 4; channel++) {
      if (Math.abs(before.bitmap[at + channel] - after.bitmap[at + channel]) > CHANNEL_TOLERANCE) {
        pixels++;
        const x = (at / 4) % before.width;
        const y = Math.floor(at / 4 / before.width);
        box = box
          ? {
              left: Math.min(box.left, x),
              top: Math.min(box.top, y),
              right: Math.max(box.right, x),
              bottom: Math.max(box.bottom, y),
            }
          : { left: x, top: y, right: x, bottom: y };
        break;
      }
    }
  }

  return { same: pixels <= before.width * before.height * PIXEL_SHARE, pixels, box };
}

const read = (path) => readFile(path, 'utf8').catch(() => null);

const ANGULAR_NODE_VISITS = [
  'visitTemplate',
  'visitIfBlock',
  'visitForLoopBlock',
  'visitSwitchBlock',
  'visitDeferredBlock',
  'visitBoundaryBlock',
  'visitLetDeclaration',
  'visitComponent',
  'visitDirective',
  'visitReference',
  'visitVariable',
  'visitBoundAttribute',
  'visitBoundEvent',
  'visitBoundText',
  'visitIcu',
];

/** Whether `html` parses as an Angular template that binds, branches, loops or references, which a split into plain html parts would show as literal text. */
export const usesAngularTemplateSyntax = (html) => {
  const { nodes, errors } = parseTemplate(html, 'page.html', { preserveWhitespaces: true });
  if (errors?.length) return false;
  let found = false;
  const visitor = new TmplAstRecursiveVisitor();
  for (const name of ANGULAR_NODE_VISITS) {
    visitor[name] = () => {
      found = true;
    };
  }
  tmplAstVisitAll(visitor, nodes);

  return found;
};

const DEVICE_NAMES = { desktop: 'Desktop', phone: 'Mobil' };

const DEVICES = ['desktop', 'phone'];

/** Whether the start page of `folder` has a scaffolded component, so it draws as an Angular page. */
export const isAngularPageIn = (folder) =>
  existsSync(join(folder, pageFilesOf(START_PAGE_ID).dir, 'page.component.ts'));

/** Splits the free start page of `folder` into its elements unless it is an Angular page (`isAngularPageIn`) or already split (`split` in its `page.json`), both `skipped`, provided its look does not change: Studio stages the elements in `pages/start/extract/`, renders the page before and after in its desktop and phone frame (`look(before, after)` resolves `{ device, same }` per frame) and swaps them in only when every frame is the same; the original files stay as `free.html` and `free.css`. With `lift` (a function that opens an agent session `{ send(text), stop() }` working in the staging folder it is given, `send` resolving at the turn's end) the structures the page repeats become components in one agent turn, with one repair turn. Resolves `{ state: 'extracted' | 'refused' | 'skipped', reason?, turnMs? }`. */
export async function extractElements(folder, { look, lift = null }) {
  const files = pageFilesOf(START_PAGE_ID);
  const pagePath = join(folder, files.page);
  const staging = join(folder, files.dir, 'extract');
  await serialized(folder, () => restoreUnfinishedSwap(folder, files));
  const pageText = await read(pagePath);
  if (pageText === null || !isUnsplitFreeJson(pageText) || isAngularPageIn(folder)) return { state: 'skipped' };
  const html = await read(join(folder, files.html));
  const css = (await read(join(folder, files.css))) ?? '';
  const refuse = async (reason) => {
    await rm(staging, { recursive: true, force: true });

    return { state: 'refused', reason };
  };
  if (html !== null && usesAngularTemplateSyntax(html)) {
    return refuse('sie nutzt Angular-Bindungen, Bausteine tragen nur festes HTML');
  }
  try {
    return await splitAndSwap({ folder, files, look, lift, staging, pageText, html, css, refuse });
  } catch (error) {
    return refuse(`Studio konnte sie nicht in Bausteine zerlegen (${error.message})`);
  }
}

const isUnsplitFreeJson = (text) => {
  try {
    const { free, split } = JSON.parse(text);

    return free === true && split !== true;
  } catch {
    return false;
  }
};

const FREE_PAGE_JSON = `${JSON.stringify({ free: true }, null, 2)}\n`;

/** Finishes a start page replacement Studio stopped in the middle of, and puts a start page back to its free files when it stopped in the middle of a split's swap; call it under `serialized(folder)`. */
export async function restoreUnfinishedSwap(folder, files = pageFilesOf(START_PAGE_ID)) {
  await finishStartPageReplace(folder);
  const pagePath = join(folder, files.page);
  const text = await read(pagePath);
  let data;
  try {
    data = text === null ? null : JSON.parse(text);
  } catch {
    return;
  }
  if (data?.composed !== true || data.pending !== true) return;
  const free = [await read(join(folder, files.dir, 'free.html')), await read(join(folder, files.dir, 'free.css'))];
  if (free[0] === null) return;
  await writeAllAtomic([
    [join(folder, files.html), free[0]],
    [join(folder, files.css), free[1] ?? ''],
    [pagePath, FREE_PAGE_JSON],
  ]);
  await removeParts(folder, data.parts);
}

const removeParts = async (folder, parts) => {
  for (const [dir, ids] of [
    [ELEMENTS_DIR, parts?.elements],
    [COMPONENTS_DIR, parts?.components],
  ]) {
    for (const id of Array.isArray(ids) ? ids : []) {
      if (typeof id === 'string' && /^[^/\\.][^/\\]*$/u.test(id))
        await rm(join(folder, dir, id), { recursive: true, force: true });
    }
  }
};

const LIVE_PAGE_FILES = ['page.html', 'page.css', 'page.json', 'free.html', 'free.css'];

const filesUnder = async (root, at = '') => {
  const entries = await readdir(join(root, at), { withFileTypes: true }).catch(() => []);
  const nested = await Promise.all(
    entries.map((entry) => (entry.isDirectory() ? filesUnder(root, join(at, entry.name)) : [join(at, entry.name)])),
  );

  return nested.flat();
};

const liveFilesOf = async (folder, files) => {
  const paths = [
    ...LIVE_PAGE_FILES.map((name) => join(files.dir, name)),
    ...(await filesUnder(folder, ELEMENTS_DIR)),
    ...(await filesUnder(folder, COMPONENTS_DIR)),
  ];

  return new Map(await Promise.all(paths.map(async (path) => [path, await read(join(folder, path))])));
};

const changedLiveFilesOf = async (folder, files, before) => {
  const now = await liveFilesOf(folder, files);

  return [...new Set([...before.keys(), ...now.keys()])].filter(
    (path) => (before.get(path) ?? null) !== (now.get(path) ?? null),
  );
};

const restoreLiveFiles = async (folder, before, changed) => {
  const back = changed.filter((path) => (before.get(path) ?? null) !== null);
  await writeAllAtomic(back.map((path) => [join(folder, path), before.get(path)]));
  for (const path of changed.filter((path) => (before.get(path) ?? null) === null)) {
    await rm(join(folder, path), { force: true });
  }
};

const COMPONENT_ID = /^[a-z0-9][a-z0-9-]*$/u;

const placeKeyOf = (section, path) => `${section}|${path.join('.')}`;

const markOf = (element) => {
  let at = element;
  while (!at.hasAttribute(USE_MARK) && at.children.length === 1) at = at.children[0];

  return at.getAttribute(USE_MARK);
};

const ITEM_OF = new Map([
  ['UL', 'LI'],
  ['OL', 'LI'],
  ['MENU', 'LI'],
]);

const isItemOf = (collection, item) => {
  const tag = ITEM_OF.get(collection.tagName);
  if (tag) return item.tagName === tag;
  if (collection.getAttribute('role') === 'list') return item.getAttribute('role') === 'listitem';

  return null;
};

const listMateOf = (root, section) => {
  let item = root;
  while (item.parentElement !== section && item.parentElement.children.length === 1) item = item.parentElement;
  const collection = item.parentElement;
  const peers = [...collection.children].filter((sibling) => sibling !== item && markOf(sibling));
  const structured = isItemOf(collection, item);
  const entries = peers.filter((peer) =>
    structured === null ? sameBuild(item, peer) : structured && isItemOf(collection, peer),
  );
  const mates = entries.map(markOf);

  return mates.find((mate, index) => mates.indexOf(mate) !== index) ?? null;
};

const NOT_TEXT =
  'a, button, img, input, select, textarea, svg, picture, video, audio, canvas, iframe, ul, ol, li, menu, nav, table, form, studio-slot, studio-use, [studio-src], [role="list"]';

const CONTROL = 'a, button, input, select, textarea, summary';

const bareWrapper = ({ html, props }) => {
  if (Object.keys(props).length) return false;
  const { body } = new JSDOM(html.trim()).window.document;
  if (body.textContent.trim()) return false;
  let at = body.children.length === 1 ? body.children[0] : null;
  while (at && at.tagName !== 'STUDIO-SLOT') {
    if (at.matches(CONTROL) || at.matches('[aria-label], [aria-labelledby], [role]')) return false;
    at = at.children.length === 1 ? at.children[0] : null;
  }

  return Boolean(at);
};

const textOnly = (html) => {
  const { body } = new JSDOM(html.trim()).window.document;

  return !body.querySelector(NOT_TEXT) && Boolean(body.textContent.trim() || body.querySelector('studio-prop'));
};

const navAreasMissingOf = (original, sectionOf) => {
  const source = new JSDOM(original).window.document;
  const lines = [];
  for (const nav of source.querySelectorAll('nav, [role="navigation"]')) {
    const section = nav.closest('[data-section]');
    if (!section || section === nav || section.parentElement?.closest('[data-section]')) continue;
    if (nav.querySelectorAll('a[href]').length < 2) continue;
    const rest = section.cloneNode(true);
    const path = [];
    for (let at = nav; at !== section; at = at.parentElement) path.unshift([...at.parentElement.children].indexOf(at));
    path.reduce((at, index) => at.children[index], rest).remove();
    if (!rest.textContent.trim() && !rest.querySelector('img, svg, button, input')) continue;
    const id = section.getAttribute('data-section').trim();
    const placed = path.reduce((at, index) => at?.children[index] ?? null, sectionOf(id));
    if (!placed?.hasAttribute(USE_MARK)) {
      lines.push(
        `in ${id} steht eine Navigation mit mehreren Links neben anderem Inhalt: sie ist ein eigener Bereich und wird ein Baustein mit ihren Links und dem aktuellen Zustand`,
      );
    }
  }

  return lines;
};

/** What keeps the staged components of a split page from standing in for its repeated structures `groups`: unknown or badly declared props, a use of an unknown component or prop, a repeated place that is no component use, a use where Studio found no repetition that is no single area of a section, is too small or is one entry of a list of another component, a component the page never uses, two components of the same build. Empty when they fit. */
export function componentFindingsOf({ groups, shell, elements, components, original = null }) {
  const lines = [];
  const elementIds = new Set(elements.map(({ id }) => id));
  const byId = new Map(components.map((component) => [component.id, component]));
  for (const component of components) {
    const where = `components/${component.id}`;
    if (!COMPONENT_ID.test(component.id) || elementIds.has(component.id)) {
      lines.push(`${where}: die id ist ungültig oder gehört schon einem Element`);
    }
    const props = Object.entries(component.props);
    for (const [name, type] of props) {
      if (!PROP_TYPES.has(type)) lines.push(`${where}.json: prop „${name}“ braucht "text", "asset" oder "flag"`);
    }
    const html = component.html.trim();
    if (!/^<[a-z]/u.test(html)) lines.push(`${where}.html muss mit dem Wurzel-Element beginnen`);
    if (usesOf(html).some(({ part }) => part === component.id)) lines.push(`${where}.html verwendet sich selbst`);
    if ((html.match(/<studio-slot\b/gu) ?? []).length > 1) lines.push(`${where}.html hat mehr als einen <studio-slot>`);
    const refs = [
      ...[...html.matchAll(/<studio-prop\s+name="([^"]+)"/gu)].map(([, name]) => [name, ['text']]),
      ...[...html.matchAll(/studio-src="([^"]+)"/gu)].map(([, name]) => [name, ['asset']]),
      ...[...html.matchAll(/studio-if="([^"]+)"/gu)].map(([, name]) => [name, ['text', 'asset', 'flag']]),
    ];
    for (const [name, types] of refs) {
      if (!types.includes(component.props[name])) {
        lines.push(`${where}.html nutzt „${name}“, aber die json erklärt es nicht als ${types.join(' oder ')}`);
      }
    }
  }
  for (const holder of [
    ...elements.map((element) => ({ ...element, where: `elements/${element.id}` })),
    ...components.map((component) => ({ ...component, where: `components/${component.id}` })),
  ]) {
    for (const { part, props } of usesOf(holder.html)) {
      const component = byId.get(part);
      if (!component) {
        lines.push(`${holder.where}: <studio-use part="${part}"> nennt keinen Baustein`);
        continue;
      }
      for (const [name, value] of Object.entries(props)) {
        const type = component.props[name];
        if (!type) lines.push(`${holder.where}: ${part} kennt keine prop „${name}“`);
        else if ((type === 'flag') !== (value === true)) {
          lines.push(`${holder.where}: ${part} „${name}“ ist ${type === 'flag' ? 'ein flag ohne Wert' : 'kein flag'}`);
        }
      }
    }
  }
  const nameOf = (name) => (typeof name === 'string' ? name.trim().toLowerCase() : '');
  const named = [
    ...elements.map(({ id, name }) => ({ where: `elements/${id}`, key: nameOf(name), component: false })),
    ...components.map(({ id, name }) => ({ where: `components/${id}`, key: nameOf(name), component: true })),
  ].filter(({ key }) => key);
  for (const [index, first] of named.entries()) {
    for (const other of named.slice(index + 1)) {
      if (first.key === other.key && (first.component || other.component)) {
        lines.push(
          `${first.where} und ${other.where} heißen beide „${first.key}“: der Name eines Bausteins unterscheidet sich von jedem Element und jedem anderen Baustein`,
        );
      }
    }
  }
  if (lines.length) return lines;
  const { document } = new JSDOM(
    composedFilesOf({ shell, css: '', order: [], elements, components }, { mark: true }).html,
  ).window;
  const sectionOf = (id) =>
    [...document.querySelectorAll('[data-section]')].find(
      (section) =>
        section.getAttribute('data-section').trim() === id && !section.parentElement?.closest('[data-section]'),
    );
  const atPath = (section, path) => path.reduce((at, index) => at?.children[index] ?? null, section);
  const expected = new Set();
  for (const group of groups) {
    const missing = group.places.filter(({ section, path }) => {
      expected.add(placeKeyOf(section, path));

      return !atPath(sectionOf(section), path)?.hasAttribute(USE_MARK);
    });
    if (missing.length) {
      lines.push(
        `nicht jede Wiederholung ist ein Baustein: ${group.id} fehlt in ${[...new Set(missing.map(({ section }) => section))].join(', ')} (${missing.length} von ${group.places.length})`,
      );
    }
  }
  const roots = [...document.querySelectorAll(`[${USE_MARK}]`)];
  const countOf = (id) => roots.filter((root) => root.getAttribute(USE_MARK) === id).length;
  for (const root of roots) {
    const id = root.getAttribute(USE_MARK);
    const section = root.closest('[data-section]');
    const path = [];
    for (let at = root; at && at !== section; at = at.parentElement)
      path.unshift([...at.parentElement.children].indexOf(at));
    if (section && expected.has(placeKeyOf(section.getAttribute('data-section').trim(), path))) continue;
    const listed = section && path.length && countOf(id) === 1 ? listMateOf(root, section) : null;
    if (!section || countOf(id) > 1 || !path.length) {
      lines.push(`${id} sitzt an keiner Wiederholung, die Studio gefunden hat`);
    } else if (listed) {
      lines.push(
        `${id} gibt es nur einmal und steht in der Liste von ${listed}: ein Baustein braucht zwei Verwendungen, ein einzelner Eintrag bleibt im Element`,
      );
    } else if (countOf(id) === 1 && bareWrapper(byId.get(id))) {
      lines.push(
        `${id} ist nur eine Hülle um einen <studio-slot> ohne Eigenschaft, Namen, Rolle oder Bedienelement und damit kein Bereich: sie bleibt im Element, ihr Inhalt steht dort direkt`,
      );
    } else if (countOf(id) === 1 && textOnly(byId.get(id).html)) {
      lines.push(
        `${id} besteht nur aus Text (Überschrift, Absatz) ohne Liste, Bild, Bedienelement oder Linkgruppe und damit kein Bereich: der Text bleibt im Element`,
      );
    } else if (tooSmall(root)) {
      lines.push(
        `${id} ist zu klein für einen eigenen Bereich: ein einzelner Text, Link, Knopf oder ein Bild bleibt im Element`,
      );
    }
  }
  const firsts = components.map(({ id }) => roots.find((root) => root.getAttribute(USE_MARK) === id)).filter(Boolean);
  for (const [index, first] of firsts.entries()) {
    for (const other of firsts.slice(index + 1)) {
      if (sameBuild(first, other)) {
        lines.push(
          `${first.getAttribute(USE_MARK)} und ${other.getAttribute(USE_MARK)} haben denselben Aufbau: ein Baustein, was nur einer hat wird ein studio-if`,
        );
      }
    }
  }
  if (original) lines.push(...navAreasMissingOf(original, sectionOf));
  for (const { agentText } of navTwinFindingsOf(document.body.innerHTML)) lines.push(agentText);

  return lines;
}

async function dropUnusedComponents(staging) {
  const shell = await read(join(staging, 'page.html'));
  const elements = await elementsIn(join(staging, ELEMENTS_DIR));
  const components = await componentsIn(join(staging, COMPONENTS_DIR));
  const used = new Set();
  const visit = (html) => {
    for (const { part } of usesOf(html)) {
      if (used.has(part)) continue;
      used.add(part);
      const component = components.find(({ id }) => id === part);
      if (component) visit(component.html);
    }
  };
  visit(shell);
  for (const { html } of elements) visit(html);
  for (const { id } of components) {
    if (!used.has(id)) await rm(join(staging, COMPONENTS_DIR, id), { recursive: true, force: true });
  }
}

async function stagedPartsOf(staging, css) {
  const shell = await read(join(staging, 'page.html'));
  const elements = await elementsIn(join(staging, ELEMENTS_DIR));
  const components = await componentsIn(join(staging, COMPONENTS_DIR));
  const marked = composedFilesOf({ shell, css: '', order: [], elements, components }, { mark: true }).html;
  const split = partsCssOf({ marked, css });
  const withCss = (part) => ({ ...part, css: split.byOwner.get(part.id) ?? '' });

  return {
    shell,
    css: split.css,
    order: split.order,
    elements: elements.map(withCss),
    components: components.map(withCss),
  };
}

const diffLinesOf = (changed) =>
  changed.map(({ device, diff }) => {
    const name = DEVICE_NAMES[device] ?? device;
    if (!diff) return `${name}: kein Bild`;
    if (!diff.box) return `${name}: das Bild hat eine andere Größe`;
    const { left, top, right, bottom } = diff.box;

    return `${name}: ${diff.pixels} Pixel weichen ab, im Bereich x ${left}-${right}, y ${top}-${bottom}`;
  });

async function splitAndSwap({ folder, files, look, lift, staging, pageText, html, css, refuse }) {
  const pagePath = join(folder, files.page);
  let split;
  try {
    freePageOf({ html, css });
    split = elementsOf({ html, css });
  } catch (error) {
    return refuse(`Studio konnte sie nicht in Bausteine zerlegen (${error.message})`);
  }
  const stagedElements = join(staging, ELEMENTS_DIR);
  const staged = [
    [join(staging, 'page.html'), split.shell],
    [join(staging, 'page.css'), split.css],
    [join(staging, 'page.json'), composedPageJsonOf(split.order)],
    ...elementEntriesOf(stagedElements, split.elements, START_PAGE_ID),
  ];
  await rm(staging, { recursive: true, force: true });
  for (const dir of new Set(staged.map(([path]) => dirname(path)))) await mkdir(dir, { recursive: true });
  await writeAllAtomic(staged);
  const groups = lift ? repeatGroupsOf(html) : [];
  const turns = lift ? lift(staging) : null;
  const liveBefore = turns ? await liveFilesOf(folder, files) : null;
  const turnMs = [];
  const refuseTimed = async (reason) => ({ ...(await refuse(reason)), turnMs });
  const turn = async (text) => {
    const startedAt = Date.now();
    await turns.send(text);
    turnMs.push(Date.now() - startedAt);
  };
  let parts;
  try {
    if (turns) {
      await mkdir(join(staging, COMPONENTS_DIR), { recursive: true });
      await turn(extractPromptOf(groups, '.'));
    }
    for (let attempt = 0; ; attempt++) {
      if (liveBefore) {
        const changed = await changedLiveFilesOf(folder, files, liveBefore);
        if (changed.length) {
          await restoreLiveFiles(folder, liveBefore, changed);

          return refuseTimed(`der Agent hat außerhalb der Bausteine geschrieben (${changed.join(', ')})`);
        }
      }
      if (turns) await dropUnusedComponents(staging);
      parts = await stagedPartsOf(staging, css);
      let lines = turns ? componentFindingsOf({ groups, original: html, ...parts }) : [];
      if (!lines.length) {
        let frames;
        try {
          frames = await look({ html, css }, composedFilesOf(parts));
        } catch (error) {
          return refuseTimed(`der Vergleich vorher/nachher ging nicht (${error.message})`);
        }
        const shown = DEVICES.map(
          (device) => frames.find((frame) => frame.device === device) ?? { device, same: false, diff: null },
        );
        const changed = shown.filter((frame) => !frame.same);
        if (!changed.length) break;
        if (!turns || attempt >= 1 || !frames.length) {
          return refuseTimed(
            `in Bausteinen sähe sie anders aus (${changed.map((frame) => DEVICE_NAMES[frame.device] ?? frame.device).join(', ') || 'kein Bild'})`,
          );
        }
        lines = [`die zusammengesetzte Seite sieht anders aus als die gewählte: ${diffLinesOf(changed).join('; ')}`];
      }
      if (!turns || attempt >= 1) return refuseTimed(lines[0]);
      await turn(extractRepairPromptOf(lines));
    }
  } catch (error) {
    return refuseTimed(`der Agent hat die Bausteine nicht fertig bekommen (${error.message})`);
  } finally {
    turns?.stop();
  }

  return serialized(folder, async () => {
    const now = [await read(pagePath), await read(join(folder, files.html)), await read(join(folder, files.css))];
    if (now[0] !== pageText || now[1] !== html || (now[2] ?? '') !== css) {
      await rm(staging, { recursive: true, force: true });

      return { state: 'skipped' };
    }
    const stale = await stalePartsIn(folder);
    const before = await liveFilesOf(folder, files);
    const live = [
      ...elementEntriesOf(join(folder, ELEMENTS_DIR), parts.elements, START_PAGE_ID),
      ...componentEntriesOf(join(folder, COMPONENTS_DIR), parts.components),
    ];
    const written = {
      elements: parts.elements.map(({ id }) => id),
      components: parts.components.map(({ id }) => id),
    };
    for (const dir of new Set(live.map(([path]) => dirname(path)))) await mkdir(dir, { recursive: true });
    try {
      await writeAllAtomic([
        [join(folder, files.dir, 'free.html'), html],
        [join(folder, files.dir, 'free.css'), css],
        ...live,
        [pagePath, composedPageJsonOf(parts.order, { pending: true, parts: written })],
      ]);
      await writeAllAtomic([
        [join(folder, files.html), parts.shell],
        [join(folder, files.css), parts.css],
      ]);
      await rm(staging, { recursive: true, force: true }).catch(() => undefined);
      await writeAllAtomic([[pagePath, composedPageJsonOf(parts.order)]]);
    } catch (error) {
      await changedLiveFilesOf(folder, files, before)
        .then((changed) => restoreLiveFiles(folder, before, changed))
        .then(() => removeParts(folder, partsNotIn(written, stale)))
        .catch(() => undefined);
      throw error;
    }
    await removeParts(folder, partsNotIn(stale, written)).catch(() => undefined);

    return { state: 'extracted', components: parts.components.length, turnMs };
  });
}

const partsNotIn = (parts, other) => ({
  elements: parts.elements.filter((id) => !other.elements.includes(id)),
  components: parts.components.filter((id) => !other.components.includes(id)),
});

const stalePartsIn = async (folder) => ({
  elements: (await elementsIn(join(folder, ELEMENTS_DIR)))
    .filter(({ page }) => page === START_PAGE_ID)
    .map(({ id }) => id),
  components: (await componentsIn(join(folder, COMPONENTS_DIR))).map(({ id }) => id),
});

/** The `look` of `extractElements` on a round render: each page as the one variant of its own stand-in layout round, so both frames sit at the same canvas position, each frame's bitmaps compared with `bitmapDiffOf`. */
export const renderedLookOf =
  ({ renderBitmaps, stateOf }) =>
  async (before, after) => {
    const state = await stateOf();
    const variantOf = (id, freeFiles) => ({
      id,
      name: 'Startseite',
      why: '',
      recommended: false,
      layout: 'free',
      page: freePageOf(freeFiles),
    });
    const shots = async (id, freeFiles) => {
      const round = { number: 1, files: 1, note: '', replies: [], variants: [variantOf(id, freeFiles)] };

      return (await renderBitmaps({ ...state, layoutRounds: [round] }, 1, id)).shots ?? [];
    };
    const was = await shots('vorher', before);
    const now = await shots('nachher', after);

    return DEVICES.map((device) => {
      const shot = was.find((candidate) => candidate.device === device);
      const match = now.find((candidate) => candidate.device === device);
      const diff = shot && match ? bitmapDiffOf(shot, match) : null;

      return { device, same: !!diff?.same, diff, before: shot, after: match };
    });
  };
