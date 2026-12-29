import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { placeStandOf } from './drawing-places.mjs';
import { SDK_DRAWINGS_DIR } from './page-files.mjs';
import { THEMES_FILE } from './product-themes.mjs';
import { REST_ROW } from './sdk-drawings.mjs';

const filesUnder = (folder) =>
  existsSync(folder)
    ? readdirSync(folder, { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map((entry) => join(entry.parentPath, entry.name))
        .sort()
    : [];

/** `file` of a drawing as it lies in `folder`: a state names the files of the product also when it was read from the shown copy. */
const fileIn = (folder, file) => {
  const path = file.replaceAll('\\', '/');

  return join(folder, path.slice(path.lastIndexOf(`${SDK_DRAWINGS_DIR.replaceAll('\\', '/')}/`)));
};

const rowCountOf = (folder, { file }) =>
  readFileSync(fileIn(folder, file).replace(/\.component\.ts$/u, '.html'), 'utf8').split(
    /<div data-use-row=|<td data-use-column=/u,
  ).length - 1;

const shotOf = (shots, { id, name }) => shots.find((shot) => shot.id === (name ? `drawing-${id}` : 'drawing'));

/** What the picture of the drawings of `part` depends on, as one hash. The answers live as long as the process, so its SDK build is the same for all. */
const pictureKeyOf = (folder, part) => {
  const hash = createHash('sha256').update(`${placeStandOf(folder)}:${part.id}`);
  const themes = join(folder, THEMES_FILE);
  const drawn = part.drawings.flatMap(({ file, device = 'desktop' }) => {
    hash.update(`${device}:`);

    return filesUnder(dirname(fileIn(folder, file)));
  });
  for (const file of [...drawn, ...(existsSync(themes) ? [themes] : [])]) hash.update(readFileSync(file));
  for (const file of filesUnder(join(folder, 'assets'))) {
    const { size, mtimeMs } = statSync(file);
    hash.update(`${file}:${size}:${mtimeMs}`);
  }

  return hash.digest('hex');
};

const pixelsOf = ({ bitmap, width }, box) => {
  const [x, y, w, h] = [box.x, box.y, box.width, box.height].map(Math.round);
  const lines = Array.from({ length: h }, (_, line) => {
    const start = ((y + line) * width + x) * 4;

    return bitmap.subarray(start, start + w * 4);
  });

  return { size: `${w}x${h}`, bytes: Buffer.concat(lines) };
};

/** The browser rounds the edges of the same picture differently from one place to the next. */
const ROUNDING = 1;

const looksLike = (one, other) =>
  one.size === other.size &&
  (one.bytes.equals(other.bytes) ||
    one.bytes.every((value, index) => Math.abs(value - other.bytes[index]) <= ROUNDING));

const alikeInGrid = (shot) => {
  const cells = (shot?.sections ?? []).filter(({ column }) => column !== undefined);
  const alikeAlong = (along, across) => {
    const { [REST_ROW]: rests = [], ...others } = Object.groupBy(cells, (cell) => cell[along]);

    return Object.entries(others).flatMap(([id, own]) => {
      const isAlike =
        own.length === rests.length &&
        own.every((cell) => {
          const rest = rests.find((one) => one[across] === cell[across]);

          return !!rest && looksLike(pixelsOf(shot, cell), pixelsOf(shot, rest));
        });

      return isAlike ? [id] : [];
    });
  };

  return [...alikeAlong('column', 'line'), ...alikeAlong('line', 'column')];
};

const alikeInGridsOf = (part, shots) =>
  part.drawings.flatMap((drawing) => {
    const ids = alikeInGrid(shotOf(shots, drawing));

    return ids.length ? [[drawing.id, ids]] : [];
  });

/** The rows and columns of each drawing in `shots` that look like the one at rest. */
export const alikeRowsOf = (part, shots) =>
  Object.fromEntries([
    ...alikeInGridsOf(part, shots),
    ...[...Map.groupBy(part.drawings, ({ kind }) => kind).values()].flatMap((drawings) => {
      const found = drawings.map((drawing) => ({ id: drawing.id, shot: shotOf(shots, drawing) }));
      const holder = found.find(({ shot }) => shot?.sections.some(({ id }) => id === REST_ROW))?.shot;
      if (!holder) return [];
      const rest = pixelsOf(
        holder,
        holder.sections.find(({ id }) => id === REST_ROW),
      );

      return found.flatMap(({ id, shot }) => {
        const rows = (shot?.sections ?? []).filter(
          (row) => row.id !== REST_ROW && looksLike(pixelsOf(shot, row), rest),
        );

        return rows.length ? [[id, rows.map((row) => row.id)]] : [];
      });
    }),
  ]);

const hasAllRows = (folder, part, shots) =>
  part.drawings.every((drawing) => {
    const count = rowCountOf(folder, drawing);
    const shot = shotOf(shots, drawing);

    return !count || (!!shot && shot.sections.length + shot.hiddenRows >= count);
  });

const areSameShots = (shots, others) =>
  shots.length === others.length &&
  shots.every((shot, index) => {
    const other = others[index];

    return (
      shot.id === other.id &&
      shot.sections.length === other.sections.length &&
      shot.sections.every(
        (row, at) =>
          row.id === other.sections[at].id && looksLike(pixelsOf(shot, row), pixelsOf(other, other.sections[at])),
      )
    );
  });

/** Compares the rows and columns of every SDK drawing of a product with the one at rest, one component at a time behind all other work, and holds the answers in memory. `isBusy` tells of a render somebody waits for: none starts then, and one it stopped is made again later. */
export const sdkAlikeOf = ({ renderSdkPart, isBusy = () => false, onAnswer = () => undefined, pauseMs = 1500 }) => {
  const answers = new Map();
  const runs = new Map();
  let last = Promise.resolve();
  const heldKey = (folder, part) => `${folder}|${part.id}`;

  /** The equal rows, null when two pictures do not agree on all rows. */
  const rowsOf = async (folder, { part, page, state }) => {
    const shots = [];
    for (let picture = 0; picture < 2; picture++) {
      shots.push((await renderSdkPart(state, page, part)).shots);
      if (!hasAllRows(folder, part, shots[picture])) return null;
    }

    return areSameShots(...shots) ? alikeRowsOf(part, shots[0]) : null;
  };

  /** Whether `one` needs a later try. */
  const compare = async (folder, one, { isCurrent, isLastTry }) => {
    const { part } = one;
    if (!part.drawings.some((drawing) => rowCountOf(folder, drawing))) return false;
    const key = pictureKeyOf(folder, part);
    if (answers.get(heldKey(folder, part))?.key === key) return false;
    const startedAt = performance.now();
    const rows = await rowsOf(folder, one).catch((error) => {
      if (error.isGivenUp) throw error;

      return null;
    });
    // Order: read again after the pictures, a file written during them belongs to another one.
    if (!isCurrent() || pictureKeyOf(folder, part) !== key) return false;
    if (!rows && !isLastTry) return true;
    answers.set(heldKey(folder, part), { key, rows });
    onAnswer({ part: part.id, rows, ms: Math.round(performance.now() - startedAt) });

    return false;
  };

  /** Starts on what has no answer yet and throws an older run of the product away. `folder` is the one the files of `state` lie in. */
  const warm = (folder, state) => {
    const run = {};
    runs.set(folder, run);
    const isCurrent = () => runs.get(folder) === run;
    const parts = new Map();
    for (const { page } of state.pages ?? [])
      for (const part of (page?.component && page.sdkParts) || [])
        if (part.drawings && !parts.has(part.id)) parts.set(part.id, { part, page });
    const shown = { ...state, pages: undefined };
    const due = [...parts.values()].map((one) => ({ ...one, state: shown, isLastTry: false }));
    last = last.then(async () => {
      for (const one of due) {
        do await new Promise((resolve) => setTimeout(resolve, pauseMs));
        while (isCurrent() && isBusy());
        if (!isCurrent()) return;
        try {
          if (await compare(folder, one, { isCurrent, isLastTry: one.isLastTry }))
            due.push({ ...one, isLastTry: true });
        } catch (error) {
          if (error.isGivenUp) due.push(one);
        }
      }
    });

    return last;
  };

  /** The ids of the rows and columns by drawing that look like the one at rest; null without an answer for what the files hold now. */
  const alikeOf = (folder, part) => {
    const held = answers.get(heldKey(folder, part));

    return held && held.key === pictureKeyOf(folder, part) ? held.rows : null;
  };
  const stop = () => runs.clear();

  return { warm, alikeOf, stop };
};
