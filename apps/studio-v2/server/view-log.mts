import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { dirname, join, sep } from 'node:path';
import type { Plugin } from 'vite';
import { sendJson } from './http.mts';

export type ViewLogEntry = { at: number; kind: string } & Record<string, unknown>;

const MAX_BYTES = 4 * 1024 * 1024;
const MAX_BODY_BYTES = 512 * 1024;
const DESIGN_DIR = `${sep}.ethlete${sep}design${sep}`;

/** The log of what Studio showed for the project that holds `designRoot`, beside the design folder. */
export const viewLogFileOf = (designRoot: string) => join(dirname(designRoot), 'logs', 'studio-view.jsonl');

/** Appends `entries`; a log over 4 MiB first drops its older half. */
export const appendViewLog = (file: string, entries: readonly ViewLogEntry[]) => {
  if (!entries.length) return;

  mkdirSync(dirname(file), { recursive: true });
  if (existsSync(file) && statSync(file).size > MAX_BYTES) {
    const lines = readFileSync(file, 'utf8').split('\n').filter(Boolean);

    writeFileSync(file, lines.slice(Math.floor(lines.length / 2)).join('\n') + '\n');
  }
  appendFileSync(file, entries.map((entry) => JSON.stringify(entry)).join('\n') + '\n');
};

/** The entries of the last `minutes` before `now`, oldest first. */
export const readViewLog = (file: string, minutes: number, now = Date.now()) => {
  if (!existsSync(file)) return [];

  const since = now - minutes * 60_000;

  return readFileSync(file, 'utf8')
    .split('\n')
    .flatMap((line) => {
      if (!line) return [];
      try {
        const entry = JSON.parse(line) as ViewLogEntry;

        return typeof entry.at === 'number' && entry.at >= since ? [entry] : [];
      } catch {
        return [];
      }
    })
    .sort((a, b) => a.at - b.at);
};

/** `product/layer/name` and the direction of a design file, or null outside a design folder. */
export const designPlaceOf = (file: string) => {
  const path = file.split('?')[0] ?? '';
  const at = path.indexOf(DESIGN_DIR.replaceAll(sep, '/'));
  if (at < 0) return null;

  const [product, kind, ...rest] = path.slice(at + DESIGN_DIR.length).split('/');
  if (!product || !kind) return null;
  if (kind === 'sketches') {
    const [sketch, direction] = rest;

    return sketch ? { part: `${product}/${sketch.replace('-', '/')}`, direction: direction ?? null } : null;
  }
  if (kind === 'merged-v2') {
    const [layer, name] = rest;

    return layer && name ? { part: `${product}/${layer}/${name}`, direction: 'merged' } : null;
  }

  return rest[0] && rest.length > 1 ? { part: `${product}/${kind}/${rest[0]}`, direction: 'merged' } : null;
};

const hashOf = (file: string) => {
  try {
    return createHash('sha1').update(readFileSync(file)).digest('hex').slice(0, 10);
  } catch {
    return null;
  }
};

/** A cell entry with the hash of the source it rendered and its part and direction. */
const withSource = (entry: ViewLogEntry): ViewLogEntry => {
  if (entry.kind !== 'cell' || typeof entry['entry'] !== 'string') return entry;

  const file = entry['entry'];

  return { ...entry, ...designPlaceOf(file), source: hashOf(file) };
};

const KINDS = new Set(['view', 'round', 'styles', 'style+', 'style-', 'cell', 'hmr', 'error', 'longtask']);

/** The view events of a `POST /api/view-log` body; events of an unknown kind are dropped. */
export const entriesOf = (body: unknown): ViewLogEntry[] => {
  const events = (body as { events?: unknown } | null)?.events;

  return Array.isArray(events)
    ? events.filter(
        (event): event is ViewLogEntry =>
          !!event &&
          typeof event === 'object' &&
          typeof (event as ViewLogEntry).at === 'number' &&
          KINDS.has((event as ViewLogEntry).kind),
      )
    : [];
};

const readBody = (req: IncomingMessage) =>
  new Promise<string>((done, fail) => {
    let body = '';
    req.setEncoding('utf8');
    req.on('data', (chunk: string) => {
      body += chunk;
      if (body.length > MAX_BODY_BYTES) {
        fail(new Error('too large'));
        req.destroy();
      }
    });
    req.on('end', () => done(body));
    req.on('error', fail);
  });

/** `POST /api/view-log` with `{ events }` appends the browser's batched view events to the project's view log. */
export const viewLogRoute = (designRoot: string): Plugin => ({
  name: 'studio-v2-view-log',
  configureServer(server) {
    server.middlewares.use('/api/view-log', (req, res: ServerResponse, next) => {
      if (req.method !== 'POST') return next();

      readBody(req).then(
        (text) => {
          appendViewLog(viewLogFileOf(designRoot), entriesOf(JSON.parse(text)).map(withSource));
          sendJson(res, 200, { ok: true });
        },
        () => sendJson(res, 400, { ok: false }),
      );
    });
  },
});

const timeOf = (at: number) => {
  const date = new Date(at);
  const pad = (value: number, size = 2) => String(value).padStart(size, '0');

  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}.${pad(date.getMilliseconds(), 3)}`;
};

type Sheet = { origin?: string; ids?: string[]; selectors?: string; foreign?: boolean; shared?: boolean };

const sheetLine = (sheet: Sheet) =>
  `${sheet.foreign ? 'FOREIGN ' : ''}${sheet.shared ? 'SHARED-ID ' : ''}${sheet.origin ?? '?'}${
    sheet.ids?.length ? ` [${sheet.ids.join(' ')}]` : ''
  }${sheet.selectors ? `  ${sheet.selectors}` : ''}`;

/** One readable line (or a few) per entry, for `sketch-agent log`. */
export const formatViewLog = (entries: readonly ViewLogEntry[]) =>
  entries.flatMap((entry) => {
    const time = timeOf(entry.at);
    const view = typeof entry['view'] === 'string' ? ` (in ${entry['view']})` : '';

    switch (entry.kind) {
      case 'view':
        return [`${time} view    ${String(entry['key'])}`];
      case 'round':
        return [`${time} round   ${String(entry['round'])}${view}`];
      case 'cell':
        return [
          `${time} cell    ${String(entry['part'] ?? entry['entry'])} ${String(entry['direction'] ?? '')} source ${String(
            entry['source'] ?? '?',
          )} ${String(entry['url'] ?? '')}${view}`,
        ];
      case 'styles': {
        const sheets = (entry['sheets'] as Sheet[] | undefined) ?? [];

        return [
          `${time} styles  ${sheets.length} design sheets, ${String(entry['other'] ?? 0)} other${view}`,
          ...sheets.map((sheet) => `           ${sheetLine(sheet)}`),
        ];
      }
      case 'style+':
      case 'style-':
        return [`${time} ${entry.kind}  ${sheetLine(entry as Sheet)}${view}`];
      case 'hmr':
        return [`${time} hmr     ${String(entry['file'] ?? '')} (${String(entry['from'] ?? '')})${view}`];
      case 'error':
        return [`${time} error   ${String(entry['message'] ?? '')}${view}`];
      case 'longtask': {
        const click =
          typeof entry['lastClick'] === 'number'
            ? `, ${entry['at'] - entry['lastClick']} ms after click on ${String(entry['clicked'] ?? '?')}`
            : '';

        return [`${time} long    ${String(entry['duration'] ?? '?')} ms${click}${view}`];
      }
      default:
        return [`${time} ${entry.kind}`];
    }
  });
