import type { IncomingMessage } from 'node:http';
import { json } from 'node:stream/consumers';
import type { Plugin, ViteDevServer } from 'vite';
import { forceInteractions } from '../../../libs/studio/src/lib/design/force-interactions.ts';
import type { PartCaseDrawing, PartCaseNoteBody } from '../src/app/part-cases.types.ts';
import {
  type LegacyBoard,
  isLegacyBoard,
  legacyCasesOf,
  type PartAddress,
  partCaseNotesOf,
  partCaseSourceOf,
  partCatalogueOf,
  type PartRoots,
  readPartCases,
  registeredThemesOf,
  writeCaseNote,
} from './part-cases.mts';
import { rebuildViewOf } from './part-rebuild.mts';
import { productWidthsOf } from './product-widths.mts';
import { sendJson } from './http.mts';

type RenderedBoard = Omit<PartCaseDrawing, 'entry'>;
type LegacyDrawingBoard = LegacyBoard & {
  widths?: unknown;
  render: (inputs: Record<string, unknown>) => RenderedBoard | Promise<RenderedBoard>;
  frame?: (body: string, inputs: Record<string, unknown>) => string;
};

const noteBodyOf = async (req: IncomingMessage): Promise<Partial<PartCaseNoteBody> | null> => {
  try {
    const body: unknown = await json(req);

    return body && typeof body === 'object' ? body : null;
  } catch {
    return null;
  }
};

const addressOf = (value: Partial<PartAddress>): PartAddress => ({
  product: typeof value.product === 'string' ? value.product : '',
  part: typeof value.part === 'string' ? value.part : '',
  consumer: typeof value.consumer === 'string' ? value.consumer : '',
});

const legacyBoardOf = async (server: ViteDevServer, entry: string) => {
  const module: { default?: LegacyDrawingBoard } = await server.ssrLoadModule(entry);
  const board = module.default;

  return isLegacyBoard(board) ? board : null;
};

export const caseWidthOf = (widths: unknown) => {
  const first: unknown = Array.isArray(widths) ? widths[0] : undefined;

  return typeof first === 'number' && Number.isInteger(first) && first > 0 ? first : null;
};

export const partCasesRoute = (roots: PartRoots): Plugin => ({
  name: 'studio-v2-part-cases',
  configureServer(server) {
    server.middlewares.use('/api/part-catalogue', (req, res, next) => {
      if (req.method !== 'GET') return next();

      sendJson(res, 200, partCatalogueOf(roots));
    });

    server.middlewares.use('/api/part-cases', (req, res, next) => {
      if (req.method !== 'GET') return next();

      const { searchParams } = new URL(req.url ?? '', 'http://localhost');
      const address = addressOf(Object.fromEntries(searchParams));
      const found = partCaseSourceOf(roots, address);
      if (!found) return sendJson(res, 200, null);

      void (async () => {
        const source = { ...found, themes: await registeredThemesOf(roots.project, address.consumer, found.themes) };
        const board = source.legacy ? await legacyBoardOf(server, source.entry) : null;
        const cases = board ? legacyCasesOf(board) : source.legacy ? [] : readPartCases(source);
        const drawings =
          board && source.live
            ? {}
            : board &&
              Object.fromEntries(
                await Promise.all(
                  cases.map(async ({ id, inputs }) => {
                    const drawing = await board.render(inputs);
                    const body = board.frame?.(drawing.body, inputs) ?? drawing.body;

                    return [id, { body, styles: forceInteractions(drawing.styles), entry: source.entry }];
                  }),
                ),
              );
        const { themes, themeEntries } = source;
        const caseWidth = board ? caseWidthOf(board.widths) : null;
        const notes = partCaseNotesOf(source.designRoot, address, roots.project);
        const rebuild = rebuildViewOf(
          source.designRoot,
          address.product,
          address.part,
          notes.map(({ note }) => note.id),
          { project: roots.project, product: address.consumer },
          cases,
        );

        const productWidths = productWidthsOf(source.designRoot, address.product).map(({ width }) => width);
        sendJson(res, 200, {
          ...address,
          cases,
          themes,
          themeEntries,
          notes,
          rebuild,
          widths: address.part.startsWith('pages/') ? productWidthsOf(source.designRoot, address.product) : [],
          smallestWidth: Math.min(...productWidths),
          largestWidth: Math.max(...productWidths),
          ...(drawings ? { drawings, caseWidth } : {}),
        });
      })().catch(next);
    });

    server.middlewares.use('/api/part-case-note', (req, res, next) => {
      if (req.method !== 'POST') return next();

      void (async () => {
        const body = await noteBodyOf(req);
        if (!body) return sendJson(res, 400, { ok: false, reason: 'Ungültige Anfrage.' });

        const address = addressOf(body);
        const source = partCaseSourceOf(roots, address);
        const board = source?.legacy ? await legacyBoardOf(server, source.entry) : null;
        const themes = source && (await registeredThemesOf(roots.project, address.consumer, source.themes));
        const result = writeCaseNote(roots, body, board ? legacyCasesOf(board) : [], themes ?? undefined);

        sendJson(res, result.ok ? 200 : 409, result);
      })().catch(next);
    });
  },
});
