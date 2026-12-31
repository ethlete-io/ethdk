#!/usr/bin/env node
import { appendFileSync, mkdirSync, watch, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

/** Runs in every document of the app. Self-contained: it is sent there as text. */
const lookForBareFrames = () => {
  if (window.__flashRecorder || !window.ResizeObserver) return;
  const SAMPLE = 40;
  const LOST = 0.8;
  const CHANGED = 0.1;
  const LIMIT_MS = 2000;
  const PROBE_DEPTH = 250;
  const INHERITED = [
    'color',
    'fontFamily',
    'fontSize',
    'fontWeight',
    'letterSpacing',
    'lineHeight',
    'listStyleType',
    'textAlign',
    'textTransform',
  ];
  const OWN = [
    'alignItems',
    'backgroundColor',
    'backgroundImage',
    'borderTopLeftRadius',
    'borderTopWidth',
    'boxShadow',
    'columnGap',
    'display',
    'flexDirection',
    'justifyContent',
    'marginTop',
    'maxWidth',
    'objectFit',
    'overflowX',
    'paddingLeft',
    'paddingTop',
    'position',
    'rowGap',
    'textDecorationLine',
  ];
  const totals = { looks: 0, lookMs: 0, longestLookMs: 0, flashes: 0, pages: 0 };
  const sites = new Map();
  const defaults = new Map();
  const channel = new MessageChannel();
  let probe = null;
  let plain = null;
  let observer = null;
  let isAllDirty = true;
  let looked = null;
  let knownSheets = null;

  const defaultOf = (tag) => {
    const name = tag.includes('-') ? 'span' : tag;
    if (!defaults.has(name)) {
      const element = document.createElement(name);
      plain.append(element);
      const style = getComputedStyle(element);
      defaults.set(name, Object.fromEntries([...INHERITED, ...OWN].map((key) => [key, style[key]])));
      element.remove();
    }

    return defaults.get(name);
  };

  /** The values of each element, and how many of them on average neither its tag nor its parent gives it. */
  const lookOf = (elements) => {
    const parents = new Map();
    const inheritedOf = (parent) => {
      if (!parents.has(parent)) {
        const style = getComputedStyle(parent);
        parents.set(
          parent,
          INHERITED.map((key) => style[key]),
        );
      }

      return parents.get(parent);
    };
    let count = 0;
    const values = new Map();
    for (const element of elements) {
      const style = getComputedStyle(element);
      const usual = defaultOf(element.localName);
      const above = inheritedOf(element.parentElement);
      const own = [...INHERITED, ...OWN].map((key, at) => {
        const value = style[key];
        const isOwn = value !== usual[key] && value !== above[at];
        if (isOwn) count++;

        return { value, isOwn };
      });
      values.set(element, own);
    }

    return { elements, values, styled: elements.length ? count / elements.length : 0 };
  };

  /** The share of the styled values that differ between two looks at the same elements; null for two different pages. */
  const changedBetween = (before, now) => {
    const both = now.elements.filter((element) => before.values.has(element));
    if (!both.length || both.length * 2 < now.elements.length) return null;
    let styled = 0;
    let changed = 0;
    for (const element of both)
      before.values.get(element).forEach((one, at) => {
        const other = now.values.get(element)[at];
        if (one.isOwn || other.isOwn) styled++;
        if (one.value !== other.value) changed++;
      });

    return changed / Math.max(1, styled);
  };

  /** The styled values per element of two different pages, only over the kinds of element (tag and classes) both have; null without any. */
  const styledAlike = (...looks) => {
    const [one, other] = looks.map(({ elements, values }) => {
      const kinds = new Map();
      for (const element of elements) {
        const kind = `${element.localName} ${element.getAttribute('class') ?? ''}`;
        kinds.set(kind, [...(kinds.get(kind) ?? []), values.get(element).filter(({ isOwn }) => isOwn).length]);
      }

      return kinds;
    });
    const both = [...one.keys()].filter((kind) => other.has(kind));
    const mean = (counts) => counts.reduce((sum, count) => sum + count, 0) / counts.length;

    return both.length ? [one, other].map((kinds) => mean(both.map((kind) => mean(kinds.get(kind))))) : null;
  };
  const isPlainer = (state, than) => {
    const alike = styledAlike(state, than);

    return !!alike && alike[0] < alike[1] * LOST;
  };

  /** The first few values that differ, as "element property: bare -> styled". */
  const differencesOf = (bare, styled) =>
    bare.elements
      .filter((element) => styled.values.has(element))
      .flatMap((element) =>
        [...INHERITED, ...OWN].flatMap((key, at) => {
          const [from, to] = [bare, styled].map((one) => one.values.get(element)[at].value);

          return from === to ? [] : [`${element.localName} ${key}: ${from.slice(0, 60)} -> ${to.slice(0, 60)}`];
        }),
      )
      .slice(0, 5);

  const sampleOf = (host) => {
    const all = [...host.querySelectorAll('*')].filter((element) => element instanceof HTMLElement);
    const step = Math.max(1, all.length / SAMPLE);

    return Array.from({ length: Math.min(SAMPLE, all.length) }, (_, at) => all[Math.floor(at * step)]);
  };

  const sheetName = (sheet) => {
    const owner = sheet.ownerNode;
    if (!owner) return 'adopted';

    return (owner.dataset?.viteDevId ?? sheet.href ?? owner.textContent.trim().slice(0, 60)) || '(empty style)';
  };
  const sheetsNow = () =>
    new Map(
      [...document.styleSheets, ...document.adoptedStyleSheets].map((sheet) => {
        let rules;
        try {
          rules = sheet.disabled ? 0 : sheet.cssRules.length;
        } catch {
          rules = -1;
        }

        return [sheet.ownerNode ?? sheet, { rules, name: sheetName(sheet), isAdopted: !sheet.ownerNode }];
      }),
    );
  const sheetsReport = (before, now) => {
    const count = (isAdopted) => [...now.values()].filter((sheet) => sheet.isAdopted === isAdopted).length;
    const missing = [...(before ?? [])]
      .filter(([key, { rules }]) => rules !== 0 && !now.get(key)?.rules)
      .map(([key, { name }]) => `${now.has(key) ? 'emptied' : 'gone'}: ${name}`);

    return { styleElements: count(false), adopted: count(true), missing };
  };

  const isShown = (host) => {
    if (!host.isConnected || !host.childElementCount) return false;
    if (!host.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
    const { left, top, right, bottom } = host.getBoundingClientRect();

    return right > 0 && bottom > 0 && left < innerWidth && top < innerHeight && right > left && bottom > top;
  };

  const siteOf = (element) => {
    if (!sites.has(element)) {
      sites.set(element, { element, hosts: new Set(), isDirty: true, shown: null, ref: null, open: null });
      totals.pages++;
    }

    return sites.get(element);
  };

  const findHosts = () => {
    for (const host of document.querySelectorAll('[data-design-host]')) {
      const site = host.closest('et-design-component-site');
      if (site) siteOf(site).hosts.add(host);
    }
    for (const [element, site] of sites) {
      if (!element.isConnected) sites.delete(element);
      else for (const host of site.hosts) if (!host.isConnected) site.hosts.delete(host);
    }
  };

  const look = () => {
    const begin = performance.now();
    findHosts();
    const pages = [];
    for (const site of sites.values()) {
      const shown = [...site.hosts].filter(isShown);
      const isSameHost = shown.length === site.shown?.length && shown.every((host, at) => host === site.shown[at]);
      const isDirty = isAllDirty || site.isDirty || !!site.open || !isSameHost;
      if (!shown.length || !isDirty) {
        pages.push({ site, shown, isDirty: false });
        continue;
      }
      const states = shown.map((host) => {
        const last = site.sample?.host === host ? site.sample : null;
        const kept = (last?.elements ?? []).filter((element) => host.contains(element));
        const isSame = kept.length > 0 && kept.length >= last.elements.length / 2;
        const count = host.getElementsByTagName('*').length;
        const now = lookOf(isSame ? kept : sampleOf(host));

        return { ...now, host, count, fresh: isSame && count !== last.count ? lookOf(sampleOf(host)) : now };
      });
      const [state] = states.toSorted((a, b) => a.styled - b.styled);
      pages.push({ site, shown, isDirty: true, state, isMarked: state.host.hasAttribute('data-design-host') });
    }
    looked = { pages, sheets: sheetsNow(), at: performance.timeOrigin + document.timeline.currentTime };
    const ms = performance.now() - begin;
    totals.looks++;
    totals.lookMs += ms;
    totals.longestLookMs = Math.max(totals.longestLookMs, ms);
  };

  const tell = (site, at, { kind, state }) => {
    const { open } = site;
    const rounded = (value) => value && Math.round(value * 100) / 100;
    totals.flashes++;
    window.__flashSeen?.({
      kind,
      at: open.at,
      ms: Math.round((at - open.at) * 10) / 10,
      frames: open.frames,
      page: open.page,
      host: open.host,
      hasMark: open.isMarked,
      changed: rounded(open.changed),
      styled: {
        before: rounded(open.before?.styled ?? null),
        bare: rounded(open.styled),
        after: rounded(state.styled),
      },
      values: differencesOf(open.look, open.before && !open.isNew ? open.before : state),
      sheets: open.sheets,
    });
  };

  const openAt = (site, { at, state, isMarked, sheets, changed, isNew }) => ({
    at,
    frames: 1,
    isNew,
    isMarked,
    changed,
    before: site.ref,
    look: state,
    styled: state.styled,
    page: site.element.dataset.frameId ?? site.element.closest('[data-frame-box]')?.dataset.frameBox ?? null,
    host: { place: [...site.hosts].indexOf(state.host) + 1, ofHosts: site.hosts.size, shown: site.shown.length },
    sheets: sheetsReport(knownSheets, sheets),
  });

  const isBack = (open, state, isMarked) => {
    if (!open.isMarked && isMarked) return !open.isNew || changedBetween(open.look, state) > 0;
    if (open.isNew) return changedBetween(open.look, state) >= CHANGED && state.styled >= open.styled;
    const left = changedBetween(open.before, state);
    if (left !== null) return left <= open.changed / 3;

    return isPlainer(open.look, state);
  };

  /** Judges one painted frame against the page before it, and a page that came bare against itself later on. */
  const judge = ({ site, shown, isDirty, state, isMarked }, { at, sheets }) => {
    site.shown = shown;
    if (!shown.length) Object.assign(site, { ref: null, open: null, sample: null });
    if (!isDirty) return;
    site.isDirty = false;
    const { open } = site;
    const settle = () => Object.assign(site, { open: null, ref: state.fresh });
    if (!open) {
      const changed = site.ref && changedBetween(site.ref, state);
      const isBare = changed
        ? changed >= CHANGED || !isMarked
        : changed === null && !!site.ref && isPlainer(state, site.ref);
      if (isBare) site.open = openAt(site, { at, state, isMarked, sheets, changed: changed ?? 1, isNew: false });
      else if (changed === null) site.open = openAt(site, { at, state, isMarked, sheets, changed, isNew: true });
      if (!isBare) site.ref = state.fresh;
    } else if (isBack(open, state, isMarked)) {
      tell(site, at, { kind: open.isNew ? 'came bare' : 'flash', state });
      settle();
    } else if (open.isNew && changedBetween(open.look, state) === null) {
      site.open = openAt(site, { at, state, isMarked, sheets, changed: null, isNew: true });
    } else if (at - open.at > LIMIT_MS) {
      if (!open.isMarked || (!open.isNew && open.styled < open.before.styled * 0.3))
        tell(site, at, { kind: 'stays bare', state });
      settle();
    } else {
      open.frames++;
    }
    const { elements } = site.open ? state : state.fresh;
    site.sample = { host: state.host, elements, count: state.count };
  };

  /** An observer made anew is told last in the coming frame, after layout and before paint, so it sees what is painted. */
  const arm = () => {
    if (!probe) return;
    observer?.disconnect();
    observer = new ResizeObserver(() => {
      observer.disconnect();
      const isFirst = !looked;
      look();
      if (isFirst) channel.port2.postMessage(0);
    });
    observer.observe(probe);
  };

  channel.port1.onmessage = () => {
    const frame = looked;
    looked = null;
    isAllDirty = false;
    for (const page of frame.pages) judge(page, frame);
    if (![...sites.values()].some(({ open }) => open)) knownSheets = frame.sheets;
    else requestAnimationFrame(arm);
  };

  const isSheetNode = (node) => ['STYLE', 'LINK'].includes(node.nodeName) || node.parentNode?.nodeName === 'STYLE';
  const watchDocument = () => {
    const root = document.createElement('flash-recorder');
    root.style.cssText = 'position:fixed;width:0;height:0;overflow:hidden;contain:strict;visibility:hidden';
    let inner = root.attachShadow({ mode: 'closed' });
    for (let depth = 0; depth < PROBE_DEPTH; depth++) inner = inner.appendChild(document.createElement('div'));
    inner.style.cssText = 'width:1px;height:1px';
    plain = document.createElement('div');
    plain.style.display = 'none';
    document.documentElement.append(root, plain);
    probe = inner;
    new MutationObserver((records) => {
      let isOurs = true;
      for (const { target, type, attributeName, addedNodes, removedNodes } of records) {
        if (target === plain) continue;
        isOurs = false;
        const element = target instanceof Element ? target : target.parentElement;
        const site = element?.closest('et-design-component-site');
        if (site) siteOf(site).isDirty = true;
        else if (
          isSheetNode(target) ||
          [...addedNodes, ...removedNodes].some(isSheetNode) ||
          (type === 'attributes' && attributeName !== 'style' && element?.querySelector('et-design-component-site'))
        )
          isAllDirty = true;
      }
      if (!isOurs) arm();
    }).observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
    arm();
  };

  const allChanged = () => {
    isAllDirty = true;
    arm();
  };
  const after = (holder, key, kind) => {
    const property = Object.getOwnPropertyDescriptor(holder, key);
    if (!property?.[kind]) return;
    const native = property[kind];
    Object.defineProperty(holder, key, {
      ...property,
      [kind](...values) {
        const result = native.apply(this, values);
        if (key === 'replace') result.then(allChanged, () => undefined);
        else allChanged();

        return result;
      },
    });
  };
  for (const key of ['insertRule', 'deleteRule', 'replace', 'replaceSync'])
    after(CSSStyleSheet.prototype, key, 'value');
  after(StyleSheet.prototype, 'disabled', 'set');
  after(Document.prototype, 'adoptedStyleSheets', 'set');
  document.addEventListener('load', ({ target }) => target.nodeName === 'LINK' && allChanged(), true);
  window.addEventListener('resize', arm);
  window.__flashRecorder = { totals };
  if (document.documentElement) watchDocument();
  else
    new MutationObserver((_, waiting) => {
      if (!document.documentElement) return;
      waiting.disconnect();
      watchDocument();
    }).observe(document, { childList: true });
};

const ALIVE_MS = 5 * 60_000;
const timeOf = (ms) => new Date(ms).toISOString();

/**
 * Writes one JSON line to `file` for each time a visible drawn page stood without its styles in the app behind `page`,
 * also in documents opened later; `project` is the folder whose last write goes with it. Call `stop` before the browser closes.
 */
export const recordFlashes = async ({ page, project, file }) => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, '');
  const write = (line) => appendFileSync(file, `${JSON.stringify(line)}\n`);
  const writes = [];
  const watcher = watch(project, { recursive: true }, (_, name) => {
    if (!name || name.includes('node_modules') || name.includes('.git/') || name.endsWith('.tmp')) return;
    writes.push({ at: Date.now(), name });
    if (writes.length > 500) writes.shift();
  });
  watcher.on('error', (error) => write({ type: 'error', text: `file watch: ${error.message}` }));
  const context = page.context();
  await context.exposeBinding('__flashSeen', (_, { at, ...flash }) => {
    const lastOf = (isWanted) => {
      const last = writes.findLast((one) => one.at <= at && isWanted(one));

      return last ? { file: last.name, msBefore: Math.round(at - last.at) } : null;
    };
    write({
      type: 'flash',
      time: timeOf(at),
      ...flash,
      lastWrite: lastOf(() => true),
      lastPageWrite: lastOf(({ name }) => /\.(?:html|css|ts)$/u.test(name)),
    });
  });
  await context.addInitScript(lookForBareFrames);
  const attach = (frame) => frame.evaluate(lookForBareFrames).catch(() => undefined);
  await Promise.all(page.frames().map(attach));
  const totals = async () => {
    const all = await Promise.all(
      page
        .frames()
        .map((frame) =>
          frame
            .evaluate(() => ({ url: location.pathname, ...window.__flashRecorder?.totals }))
            .catch(() => ({ url: frame.url(), isGone: true })),
        ),
    );

    return all.filter(({ looks, isGone }) => looks || isGone);
  };
  write({ type: 'start', time: timeOf(Date.now()), documents: page.frames().map((frame) => frame.url()) });
  const alive = setInterval(
    async () => write({ type: 'alive', time: timeOf(Date.now()), documents: await totals() }),
    ALIVE_MS,
  );

  return {
    stop: async () => {
      clearInterval(alive);
      watcher.close();
      write({ type: 'end', time: timeOf(Date.now()), documents: await totals() });
    },
  };
};

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values: args } = parseArgs({
    options: { cdp: { type: 'string' }, project: { type: 'string' }, log: { type: 'string' } },
  });
  if (!args.cdp || !args.project || !args.log) {
    console.error('Usage: flash-recorder.mjs --cdp <port> --project <dir> --log <file>');
    process.exit(2);
  }
  const { chromium } = await import('playwright');
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${args.cdp}`);
  const page = browser
    .contexts()
    .flatMap((context) => context.pages())
    .find((candidate) => candidate.url().startsWith('http'));
  if (!page) throw new Error(`no Studio window on port ${args.cdp}`);
  const recorder = await recordFlashes({ page, project: resolve(args.project), file: resolve(args.log) });
  const end = async () => {
    await recorder.stop().catch(() => undefined);
    process.exit(0);
  };
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, end);
  browser.once('disconnected', () => process.exit(0));
}
