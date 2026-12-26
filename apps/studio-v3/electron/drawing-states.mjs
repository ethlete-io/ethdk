import { existsSync, readFileSync } from 'node:fs';
import { pagePartsOf, sectionOfPart } from '../src/app/explorer-tree.ts';
import { pageDrawingsFileOf } from './page-drawings.mjs';

/** A window that never answers must not hold the check of a turn for ever. */
const ANSWER_LIMIT_MS = 10_000;

const namesState = ({ file, error }) => {
  const template = file.replace(/\.component\.ts$/u, '.html');

  return !error && existsSync(template) && /\sdata-when=/u.test(readFileSync(template, 'utf8'));
};

const pageFileOf = ({ component }) => pageDrawingsFileOf(/\/pages\/([^/]+)\//u.exec(component.file)[1]);

const partFileOf = (part) => {
  const section = sectionOfPart(part);

  return section === null ? `components/${part}/${part}.drawings.html` : `elements/${section}/${section}.drawings.html`;
};

/**
 * Asks the window which drawings of a component, a section or the page name a browser state that matches nothing in them, and
 * resolves with their error lines. Only what the canvas shows is looked at; the window answers at once when it shows none.
 */
export const drawingStatesOf = ({ ipcMain, emit, limitMs = ANSWER_LIMIT_MS }) => {
  const asked = new Map();
  let lastId = 0;
  let tail = Promise.resolve();
  ipcMain.handle('canvas:named-states', (_event, { id, missing }) => asked.get(id)?.(missing));

  const ask = async ({ productId, page, dataSets }) => {
    const id = ++lastId;
    const { promise, resolve } = Promise.withResolvers();
    asked.set(id, resolve);
    const timer = setTimeout(() => {
      emit({ type: 'states-asked', id, asked: null });
      resolve([]);
    }, limitMs);
    emit({ type: 'states-asked', id, asked: { productId, page, dataSets } });
    const missing = await promise;
    clearTimeout(timer);
    asked.delete(id);

    return missing.map(
      ({ component, words }) =>
        `${component ? partFileOf(component) : pageFileOf(page)} ist ungültig: Nicht zu zeigen: ${words}`,
    );
  };

  return async (state) => {
    const isNamed =
      state.page?.drawings?.some(({ condition, error }) => condition.when && !error) ||
      pagePartsOf(state.page).some(({ drawings }) => drawings?.some(namesState));
    if (!isNamed) return [];
    // The canvas looks at one question at a time: a second one would take the place of the first, which then waits for the limit.
    const answer = tail.then(() => ask(state));
    tail = answer.catch(() => undefined);

    return answer;
  };
};
