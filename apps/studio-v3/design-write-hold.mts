import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { FSWatcher } from 'vite';

const DESIGN_FILE = /^.*\/\.ethlete\/design\/[^/]+(?=\/)/u;
const JOURNAL = '/start/replacing.json';
const COMPONENT = '.component.ts';
const UNDRAWN_FILE = /\/\.ethlete\/design\/[^/]+\/start\/|\.tmp$/u;
const POLL_MS = 20;
const QUIET_MS = 120;
const CHECK_WRITER_MS = 5_000;

type Held = { events: Map<string, string>; hasJournal: boolean; since: number; last: number };

/** The component source that reads the template or stylesheet `file`, by its name. */
export const sourceOf = (file: string) => file.replace(/(?:\.component)?\.(?:html|css)$/u, COMPONENT);

/** Whether the Studio that runs this server, or this process, still writes; a journal that a failed write or an ended Studio left does not count. */
const isWriting = (product: string) => {
  const journal = `${product}${JOURNAL}`;
  try {
    if (statSync(journal).mtimeMs === 0) return false;
    const { writer } = JSON.parse(readFileSync(journal, 'utf8')) as { writer?: number };

    return writer === process.pid || writer === process.ppid;
  } catch {
    return false;
  }
};

/**
 * Holds the watcher events of a product while Studio replaces its files (`start/replacing.json` exists) and hands them
 * on together once every file stands, sources first; the journal itself goes to no listener. A template or stylesheet whose component source changed too goes
 * to `replaced`, not to the watcher: the old class cannot draw the new template.
 */
export const holdDesignWrites = (
  watcher: FSWatcher,
  { replaced }: { replaced: (file: string) => Promise<unknown> },
) => {
  const emit = watcher.emit.bind(watcher) as (event: string, file?: unknown, ...rest: unknown[]) => boolean;
  const products = new Map<string, Held>();

  const flush = async (product: string, { events }: Held) => {
    products.delete(product);
    const isWritten = (file: string) => events.has(file) && events.get(file) !== 'unlink';
    const isSource = (file: string) => file.endsWith(COMPONENT);
    const isReplaced = (file: string) => sourceOf(file) !== file && isWritten(file) && isWritten(sourceOf(file));
    const [own, others] = [[] as string[], [] as string[]];
    for (const file of events.keys()) {
      (isReplaced(file) ? own : others).push(file);
    }
    await Promise.allSettled(own.map(replaced));
    for (const file of others.sort((a, b) => Number(isSource(b)) - Number(isSource(a)))) {
      emit(events.get(file) as string, file);
    }
  };

  const wait = (product: string, held: Held) => {
    const now = Date.now();
    const hasJournal = existsSync(`${product}${JOURNAL}`);
    if (held.hasJournal && !hasJournal) held.since = now;
    held.hasJournal = hasJournal;
    const isOver = !hasJournal && now - Math.max(held.last, held.since) >= QUIET_MS;
    const isLong = now - held.since >= CHECK_WRITER_MS;
    if (isOver || (isLong && !isWriting(product))) return void flush(product, held);
    if (isLong) held.since = now;
    setTimeout(() => wait(product, held), POLL_MS).unref();
  };

  const hold = (product: string) => {
    const held: Held = { events: new Map(), hasJournal: true, since: Date.now(), last: 0 };
    products.set(product, held);
    wait(product, held);

    return held;
  };

  // Ordering: a busy server hears of a short write only after its journal is gone. The raw event of the journal still
  // comes before every event of the files written under it; its `add` may never come.
  watcher.on('raw', (_event: string, name?: string | null, details?: { watchedPath?: string }) => {
    const path = join(details?.watchedPath ?? '', name ?? '');
    const product = path.endsWith(JOURNAL) ? DESIGN_FILE.exec(path)?.[0] : undefined;
    if (!product || path !== `${product}${JOURNAL}`) return;
    const held = products.get(product);
    if (held) held.since = Date.now();
    else hold(product);
  });

  watcher.emit = ((event: string, file?: unknown, ...rest: unknown[]) => {
    const product =
      typeof file === 'string' && ['add', 'change', 'unlink'].includes(event) ? DESIGN_FILE.exec(file)?.[0] : undefined;
    if (!product || typeof file !== 'string') return emit(event, file, ...rest);
    const isJournal = file === `${product}${JOURNAL}`;
    let held = products.get(product);
    if (!held) {
      if (!existsSync(`${product}${JOURNAL}`)) return isJournal || emit(event, file, ...rest);
      held = hold(product);
    }
    if (isJournal) return true;
    if (!UNDRAWN_FILE.test(file)) held.last = Date.now();
    held.events.set(file, event === 'change' && held.events.get(file) === 'add' ? 'add' : event);

    return true;
  }) as typeof watcher.emit;
};
