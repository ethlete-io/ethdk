import { existsSync } from 'node:fs';
import type { FSWatcher } from 'vite';

const DESIGN_FILE = /^.*\/\.ethlete\/design\/[^/]+(?=\/)/u;
const JOURNAL = '/start/replacing.json';
const COMPONENT = '.component.ts';
const POLL_MS = 20;
const QUIET_MS = 120;
const LONGEST_HOLD_MS = 5_000;

type Held = { events: Map<string, string>; since: number; last: number };

/** The component source that reads the template or stylesheet `file`, by its name. */
const sourceOf = (file: string) => file.replace(/(?:\.component)?\.(?:html|css)$/u, COMPONENT);

/**
 * Holds the watcher events of a product while Studio replaces its files (`start/replacing.json` exists) and hands them
 * on together once every file stands, sources first. A template or stylesheet whose component source changed too goes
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
    const [own, others] = [[] as string[], [] as string[]];
    for (const file of events.keys()) {
      (!isSource(file) && isWritten(file) && isWritten(sourceOf(file)) ? own : others).push(file);
    }
    await Promise.allSettled(own.map(replaced));
    for (const file of others.sort((a, b) => Number(isSource(b)) - Number(isSource(a)))) {
      emit(events.get(file) as string, file);
    }
  };

  const wait = (product: string, held: Held) => {
    const now = Date.now();
    const isOver = !existsSync(`${product}${JOURNAL}`) && now - held.last >= QUIET_MS;
    if (isOver || now - held.since >= LONGEST_HOLD_MS) void flush(product, held);
    else setTimeout(() => wait(product, held), POLL_MS).unref();
  };

  watcher.emit = ((event: string, file?: unknown, ...rest: unknown[]) => {
    const product =
      typeof file === 'string' && ['add', 'change', 'unlink'].includes(event) ? DESIGN_FILE.exec(file)?.[0] : undefined;
    if (!product || typeof file !== 'string') return emit(event, file, ...rest);
    let held = products.get(product);
    if (!held) {
      if (!existsSync(`${product}${JOURNAL}`)) return emit(event, file, ...rest);
      held = { events: new Map(), since: Date.now(), last: 0 };
      products.set(product, held);
      wait(product, held);
    }
    held.last = Date.now();
    held.events.set(file, event === 'change' && held.events.get(file) === 'add' ? 'add' : event);

    return true;
  }) as typeof watcher.emit;
};
