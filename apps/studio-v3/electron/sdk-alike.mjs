import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { drawingPlaceOf, placeStandOf } from './drawing-places.mjs';
import { COMPONENTS_DIR, SDK_DRAWINGS_DIR } from './page-files.mjs';
import { THEMES_FILE } from './product-themes.mjs';
import { sdkPartIdsDrawnOn } from './sdk-hosts.mjs';
import {
  BROWSER_COLUMNS,
  drawWithUse,
  pickedUseOf,
  pickUse,
  REST,
  REST_ROW,
  standInListsOf,
  useKeysOf,
  valuesOfKind,
} from './sdk-drawings.mjs';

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
  const own = path.lastIndexOf(`/${basename(folder)}/${COMPONENTS_DIR}/`);
  if (own >= 0) return join(folder, path.slice(own + basename(folder).length + 2));

  return join(folder, path.slice(path.lastIndexOf(`${SDK_DRAWINGS_DIR.replaceAll('\\', '/')}/`)));
};

/** The folders of a drawing: its own and those of its levels, of which the last holds the table. */
const foldersOf = (folder, { id, file }) => {
  const own = dirname(fileIn(folder, file));
  const levels = existsSync(dirname(own))
    ? readdirSync(dirname(own)).filter((name) => name.startsWith(`${id}-level-`))
    : [];

  return [own, ...levels.sort().map((name) => join(dirname(own), name))];
};

const markupOf = (folder, drawing) =>
  foldersOf(folder, drawing)
    .map((own) => readFileSync(join(own, `${basename(own)}.html`), 'utf8'))
    .join('\n');

/** What the id of an own component starts with among the parts, so it is never taken for one of the SDK. */
const OWN_PART = 'own:';
const OWN_ATTRIBUTE = 'studio-component-';

const rowCountOf = (folder, drawing) =>
  markupOf(folder, drawing).split(/<div data-use-row=|<td data-use-column=/u).length - 1;

const TITLES = {
  rows: /<div data-use-row="([^"]*)"[^>]*>(?:<div data-use-title>([^<]*)<)?/gu,
  columns: /<th scope="col" data-use-column="([^"]*)">([^<]*)</gu,
  lines: /<tr data-use-line="([^"]*)">(?:<th scope="row">([^<]*)<)?/gu,
};
const plainOf = (text) => text.replace(/&#(\d+);/gu, (_, code) => String.fromCodePoint(Number(code)));

/** The titles of the rows, columns and lines of a drawing by their ids, empty for one that shows none. */
const titlesOf = (folder, drawing) => {
  const markup = markupOf(folder, drawing);

  return Object.fromEntries(
    Object.entries(TITLES).map(([along, title]) => [
      along,
      new Map([...markup.matchAll(title)].map(([, id, text]) => [plainOf(id), plainOf(text ?? '')])),
    ]),
  );
};

const titledOf = (own) => own.flatMap(([, title]) => (title ? [title] : []));

const shotOf = (shots, { id, name }) => shots.find((shot) => shot.id === (name ? `drawing-${id}` : 'drawing'));

const browserIds = new Set(BROWSER_COLUMNS.map(({ when }) => when));

const cellsOf = (shot) => (shot?.sections ?? []).filter(({ column }) => column !== undefined);

const takesPlaceOf = (part) => part.drawings.some(({ isSizedByPlace }) => isSizedByPlace);

const placeSizeOf = (folder, part, stand) => {
  const place = takesPlaceOf(part) ? drawingPlaceOf(folder, part.id.slice(OWN_PART.length))?.size : undefined;
  if (!place || place.stand !== stand) return undefined;
  const { width, height, places } = place;

  return { width, height, places };
};

/** What the picture of the drawings of `part` depends on, as one hash. The answers live as long as the process, so its SDK build is the same for all. */
const pictureKeyOf = (folder, part, stand = placeStandOf(folder)) => {
  const hash = createHash('sha256').update(`${stand}:${part.id}:${JSON.stringify(placeSizeOf(folder, part, stand))}`);
  const themes = join(folder, THEMES_FILE);
  const drawn = part.drawings.flatMap((drawing) => {
    hash.update(`${drawing.device ?? 'desktop'}:`);

    return foldersOf(folder, drawing).flatMap(filesUnder);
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
  const cells = cellsOf(shot);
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

/** The rows and columns of each drawing in `shots` that look like the one at rest. A table with a line at rest of its own holds the id of that line only when all its lines look like the component at rest. */
export const alikeRowsOf = (part, shots) =>
  Object.fromEntries([
    ...alikeInGridsOf(part, shots),
    ...[...Map.groupBy(part.drawings, ({ kind }) => kind).values()].flatMap((drawings) => {
      const found = drawings.map((drawing) => ({ id: drawing.id, shot: shotOf(shots, drawing) }));
      const holder = found.find(({ shot }) => shot?.sections.some(({ id }) => id === REST_ROW))?.shot;
      if (!holder) return [];
      const byId = new Map(holder.sections.map((row) => [row.id, pixelsOf(holder, row)]));
      const looksLikeRow = (shot, row, id) => byId.has(id) && looksLike(pixelsOf(shot, row), byId.get(id));

      return found.flatMap(({ id, shot }) => {
        const sections = shot?.sections ?? [];
        const rows = sections.filter(
          (row) => row.column === undefined && row.id !== REST_ROW && looksLikeRow(shot, row, REST_ROW),
        );
        const cells = cellsOf(shot);
        const byLine = [...Map.groupBy(cells, ({ line }) => line)];
        const width = Math.max(...byLine.map(([, own]) => own.length));
        const lines = byLine
          .filter(([, own]) => own.length === width && own.every((cell) => looksLikeRow(shot, cell, cell.column)))
          .map(([line]) => line);
        const inGrid = alikeInGrid(shot);
        const hasOwnRest = byLine.some(([line]) => line === REST_ROW);
        const isAllAtRest =
          lines.includes(REST_ROW) && byLine.every(([line]) => line === REST_ROW || inGrid.includes(line));
        const ids = [
          ...rows.map((row) => row.id),
          ...(hasOwnRest ? (isAllAtRest ? [REST_ROW] : []) : lines),
          ...inGrid,
        ];

        return ids.length ? [[id, ids]] : [];
      });
    }),
  ]);

export const pairsToTry = (values) =>
  values.flatMap((one, at) =>
    values
      .slice(at + 1)
      .filter((other) => other.key !== one.key)
      .map((other) => ({ id: `${one.id} ${other.id}`, alone: [one.id, other.id] })),
  );

export const seenPairsOf = (looks, pairs) =>
  pairs.flatMap(({ id, alone }) => {
    const isSeen =
      looks.has(id) &&
      [REST_ROW, ...alone].every((other) => looks.has(other) && !looksLike(looks.get(id), looks.get(other)));

    return isSeen ? [id] : [];
  });

export const mergedPairsOf = (pairs, looks) => {
  const kept = [];
  for (const { id, pair } of pairs) {
    const same = kept.find((one) => looksLike(looks.get(one.id), looks.get(id)));
    if (same) (same.pair.also ??= []).push(pair.ids);
    else kept.push({ id, pair });
  }

  return kept.map(({ pair }) => pair);
};

/** Tells of the `own` of a row or cell of `part` whether its state stands elsewhere: what reacts is plain content of the use, or belongs to another part that has one of the `views` and shows the state there. */
export const heldElsewhereOf = (part, views) => {
  const idsOn = (element) => {
    const own = element.attributes.filter((name) => name.startsWith(OWN_ATTRIBUTE));

    return [
      ...own.map((name) => views.find(({ attribute }) => attribute === name)?.id ?? name),
      ...sdkPartIdsDrawnOn(element),
    ];
  };

  return ({ heldBy }, state) => {
    if (!heldBy) return false;
    const ids = heldBy.flatMap(idsOn);

    return (
      !ids.length || ids.some((id) => id !== part.id && views.some((view) => view.id === id && view.states.has(state)))
    );
  };
};

/** By drawing the states of the browser that leave it, whole rows and columns as `ids` and single `cells`: one that `isElsewhere`, and one that changes the component as it does at rest in a drawing that shows it. */
export const statesLeavingOf = (drawings, shots, isElsewhere) => {
  const found = drawings.map((drawing) => ({ drawing, shot: shotOf(shots, drawing) }));
  const stateOf = ({ id, line, column }) => [column, line, id].find((one) => browserIds.has(one));
  const isRestOfState = ({ line, column }) => column === undefined || line === REST_ROW || column === REST_ROW;
  const isSeen = (shot, section) => {
    const { id, line, column } = section;
    const isRest = browserIds.has(column)
      ? (one) => one.line === line && one.column === REST_ROW
      : browserIds.has(line)
        ? (one) => one.line === REST_ROW && one.column === column
        : (one) => one.id === REST_ROW && id !== REST_ROW;
    const rest = shot.sections.find(isRest);

    return !rest || !looksLike(pixelsOf(shot, section), pixelsOf(shot, rest));
  };
  const homes = new Map();
  const byHome = found.toSorted((one, other) => {
    const rankOf = ({ drawing, shot }) => (drawing.isRest || shot?.sections.some(({ id }) => id === REST_ROW) ? 0 : 1);

    return rankOf(one) - rankOf(other);
  });
  for (const { shot } of byHome)
    for (const section of shot?.sections ?? [])
      if (
        section.own &&
        !homes.has(stateOf(section)) &&
        isRestOfState(section) &&
        !isElsewhere(section.own, stateOf(section)) &&
        isSeen(shot, section)
      )
        homes.set(stateOf(section), section);
  const isLeaving = (section) => {
    const home = homes.get(stateOf(section));

    return (
      !!section.own &&
      (isElsewhere(section.own, stateOf(section)) ||
        (!!home && home !== section && home.own.change === section.own.change))
    );
  };

  return Object.fromEntries(
    found.flatMap(({ drawing, shot }) => {
      const sections = shot?.sections ?? [];
      const leaving = sections.filter(isLeaving);
      if (!leaving.length) return [];
      const ids = [...new Set(leaving.map(stateOf))].filter((state) =>
        sections.every((section) => stateOf(section) !== state || leaving.includes(section)),
      );
      const cells = leaving.filter((section) => !ids.includes(stateOf(section))).map(({ id }) => id);

      return [[drawing.id, { ids, cells }]];
    }),
  );
};

const agreedOf = (looks, others) =>
  new Map([...looks].filter(([id, look]) => others.has(id) && looksLike(look, others.get(id))));

const SLOT = /<(?:div data-use-row|td data-use-column)="([^"]*)"/gu;

export const trialsOf = (folder, part, rows) =>
  [...Map.groupBy(part.drawings, ({ kind }) => kind)].flatMap(([kind, drawings]) => {
    const [drawing] = drawings;
    const starts = part.inputStarts?.[kind] ?? {};
    const shown = new Set(
      drawings.flatMap((one) => [
        ...[...markupOf(folder, one).matchAll(SLOT)].map(([, id]) => plainOf(id)),
        ...Object.values(titlesOf(folder, one)).flatMap((along) => [...along.keys()]),
        ...Object.entries(one.inputs).flatMap(([key, { value }]) => (value === undefined ? [] : [`${key}=${value}`])),
      ]),
    );
    const restOf = (key) => starts[key]?.value ?? drawing.inputs[key]?.value;
    const values = valuesOfKind(kind).filter((one) => shown.has(one.id) && one.values[one.key] !== restOf(one.key));
    const rest = Object.fromEntries(
      values
        .flatMap((one) => Object.entries(one.values))
        .flatMap(([key, value]) => {
          const start = restOf(key) ?? (typeof value === 'boolean' ? false : undefined);

          return start === undefined ? [] : [[key, start]];
        }),
    );
    const own = new Set([REST_ROW, ...values.map(({ id }) => id)]);
    const slots = [...markupOf(folder, drawing).matchAll(SLOT)].map(([, id]) => plainOf(id));

    const alike = new Set(drawings.flatMap(({ id }) => rows[id] ?? []));
    const tried = values.filter(({ id }) => alike.has(id));

    return new Set(tried.map(({ key }) => key)).size > 1
      ? [
          {
            drawing,
            slots: [...new Set(slots)].filter((id) => own.has(id)),
            rest,
            lists: standInListsOf(kind),
            values: tried,
          },
        ]
      : [];
  });

const restCellOf = (shot) => shot?.sections.find(({ line, column }) => line === REST_ROW && column === REST_ROW);

/** By drawing the one whose row at rest its own rows are compared with. `isHome` tells which grid shows the component at rest by that name. */
export const homesOf = (part, shots, isHome) => {
  const found = part.drawings.map((drawing) => ({ drawing, shot: shotOf(shots, drawing) }));
  const homes = {};
  for (const { drawing, shot } of found) {
    const others = found.filter((one) => one.drawing.kind === drawing.kind && one.drawing !== drawing);
    const cell = restCellOf(shot);
    const home =
      others.find((one) => one.shot?.sections.some(({ id }) => id === REST_ROW)) ??
      (cell &&
        others.find(
          (one) =>
            !isHome(drawing) &&
            isHome(one.drawing) &&
            restCellOf(one.shot) &&
            looksLike(pixelsOf(shot, cell), pixelsOf(one.shot, restCellOf(one.shot))),
        ));
    if (home) homes[drawing.id] = home.drawing.id;
  }

  return homes;
};

export const twinsOf = (part, shots) => {
  const found = part.drawings.map((drawing) => ({ drawing, shot: shotOf(shots, drawing) }));
  const areTwins = (shot, other) => {
    const [cells, others] = [cellsOf(shot), cellsOf(other)];

    return (
      cells.length > 0 &&
      cells.length === others.length &&
      cells.every((cell) => {
        const same = others.find(({ id }) => id === cell.id);

        return !!same && looksLike(pixelsOf(shot, cell), pixelsOf(other, same));
      })
    );
  };

  return Object.fromEntries(
    found.flatMap(({ drawing, shot }, at) => {
      const twin = found.slice(0, at).find((one) => one.drawing.kind === drawing.kind && areTwins(shot, one.shot));

      return twin ? [[drawing.id, twin.drawing.id]] : [];
    }),
  );
};

const isInTable = ([one, other], { drawings, rows }) =>
  drawings.some(({ id, inputs = {}, titles }) => {
    const stays = (along, value) => titles[along].has(value) && !rows[id]?.includes(value);
    const isSet = (value) => Object.entries(inputs).some(([key, own]) => `${key}=${own.value}` === value);
    const isAt = (value, next) =>
      (stays('lines', value) && stays('columns', next)) ||
      (isSet(value) && ['rows', 'columns', 'lines'].some((along) => stays(along, next)));

    return isAt(one, other) || isAt(other, one);
  });

const pairRowsIn = (home, { drawings, pairs }) => {
  const nameOf = (value) => {
    const titleIn = ({ titles }) =>
      Object.values(titles)
        .find((along) => along.has(value))
        ?.get(value);
    const holder = [home, ...drawings].find((one) => titleIn(one) !== undefined);
    const title = holder && titleIn(holder);

    return holder === home ? title : [holder?.name.split(' · ').at(-1), title].filter(Boolean).join(': ');
  };
  const titleOf = (ids) => ids.map(nameOf).join(' · ');

  return pairs.map(({ ids, also = [], values, lists }) => ({
    ...{ id: ids.join(' '), title: titleOf(ids), values },
    ...(also.length && { also: also.map(titleOf).join('\n') }),
    ...(lists && { lists }),
  }));
};

/** What leaves each drawing of `part` as `{ ids, names, isGone, pairs }`: `names` are added to the title of its row, column or line at rest, `isGone` when nothing of its own is left in it, `pairs` are the rows it gets for values that are seen only together. */
export const leavingOf = (folder, part, { rows, homes, twins = {}, pairs = {}, states = {} }) => {
  const drawings = part.drawings.map((drawing) => ({ ...drawing, titles: titlesOf(folder, drawing) }));
  const names = new Map(drawings.map(({ id }) => [id, { rows: [], columns: [], lines: [] }]));
  const gone = new Set();
  const pairRows = new Map();
  const byKind = Map.groupBy(drawings, ({ kind }) => kind);
  const pairsLeft = new Map(
    [...byKind].map(([kind, own]) => [
      kind,
      own
        .flatMap(({ id }) => pairs[id] ?? [])
        .filter(({ ids, also = [] }) => ![ids, ...also].some((one) => isInTable(one, { drawings: own, rows }))),
    ]),
  );
  for (const { id, name, kind, titles } of drawings) {
    const ids = new Set(rows[id]);
    const inPairs = new Set(pairsLeft.get(kind).flatMap((pair) => [pair.ids, ...(pair.also ?? [])].flat()));
    const namesOf = (own) => titledOf(own.filter(([key]) => !inPairs.has(key) && !states[id]?.ids.includes(key)));
    const twin = !ids.has(REST_ROW) && twins[id];
    if (twin) {
      names.get(twin).columns.push(name.split(' · ').at(-1));
      gone.add(id);
      continue;
    }
    const home = drawings.find((one) => one.id === homes[id]);
    const all = Object.values(titles).flatMap((along) => [...along]);
    const left = all.filter(([key]) => ids.has(key));
    if (!left.length) continue;
    const equalOf = (own) => [...own].filter(([key]) => ids.has(key));
    const nameAt = (along, own) => {
      const titled = namesOf(own);
      if (titled.length) names.get(home.id)[along].push(`${name.split(' · ').at(-1)}: ${titled.join(', ')}`);
    };
    const hasOwnRest = titles.lines.has(REST_ROW) && !ids.has(REST_ROW);
    if (home?.titles.rows.size && !hasOwnRest) {
      const own = [...titles.rows, ...titles.lines];
      const equal = equalOf(own);
      nameAt('rows', equal);
      if (equal.length === own.length) gone.add(id);
      else names.get(id).columns.push(...namesOf(equalOf(titles.columns)));
    } else if (home && !home.titles.rows.size && all.every(([key]) => key === REST_ROW || ids.has(key))) {
      nameAt('columns', all);
      gone.add(id);
    } else for (const [along, own] of Object.entries(titles)) names.get(id)[along].push(...namesOf(equalOf(own)));
  }
  for (const [kind, own] of byKind) {
    const home = own.find(({ id }) => !gone.has(id));
    if (home && pairsLeft.get(kind).length)
      pairRows.set(home.id, pairRowsIn(home, { drawings: own, pairs: pairsLeft.get(kind) }));
  }

  return Object.fromEntries(
    drawings.flatMap(({ id }) => {
      const added = Object.entries(names.get(id)).flatMap(([along, own]) =>
        own.length ? [[along, own.join(' · ')]] : [],
      );
      const cells = states[id]?.cells ?? [];
      if (!rows[id] && !cells.length && !added.length && !gone.has(id) && !pairRows.has(id)) return [];

      return [
        [
          id,
          {
            ids: rows[id] ?? [],
            ...(cells.length && { cells }),
            names: Object.fromEntries(added),
            ...(pairRows.has(id) && { pairs: pairRows.get(id) }),
            ...(gone.has(id) && { isGone: true }),
          },
        ],
      ];
    }),
  );
};

/** The rows and columns of the tables of an own component that look like another one in every cell, in the shape of `leavingOf`. The look at rest comes first, so it stays and carries the names; a whole table leaves for one with the same rows. */
export const leavingOwnOf = (folder, part, shots, views = []) => {
  const states = statesLeavingOf(part.drawings, shots, heldElsewhereOf(part, views));
  const tables = part.drawings
    .toSorted((one, other) => Number(!!other.isRest) - Number(!!one.isRest))
    .map((drawing) => ({
      drawing,
      shot: shotOf(shots, drawing),
      titles: titlesOf(folder, drawing),
      ids: [...(states[drawing.id]?.ids ?? [])],
      cells: states[drawing.id]?.cells ?? [],
      notes: new Map(),
      isGone: false,
    }))
    .filter(({ shot }) => cellsOf(shot).length);
  const restFirst = (ids) => [...ids].sort((one, other) => Number(other === REST_ROW) - Number(one === REST_ROW));
  const areAlike = ([table, cells], [other, others], across) =>
    cells.length === others.length &&
    cells.every((cell) => {
      const same = others.find((one) => one[across] === cell[across]);

      return !!same && looksLike(pixelsOf(table.shot, cell), pixelsOf(other.shot, same));
    });
  const nameAt = (table, title, name) => {
    if (title && name) table.notes.set(title, [...(table.notes.get(title) ?? []), name]);
  };
  const idsOf = (table, along) => restFirst(new Set(cellsOf(table.shot).map((cell) => cell[along])));
  const cellsAt = (table, along, id) => cellsOf(table.shot).filter((cell) => cell[along] === id);
  const home = tables.find(({ drawing }) => drawing.isRest);

  for (const [at, table] of tables.entries()) {
    const own = idsOf(table, 'line');
    const twin = tables.slice(0, at).find((other) => {
      const others = idsOf(other, 'line');

      return (
        !other.isGone &&
        own.length === others.length &&
        own.every(
          (id) =>
            others.includes(id) &&
            areAlike([table, cellsAt(table, 'line', id)], [other, cellsAt(other, 'line', id)], 'column'),
        )
      );
    });
    if (twin) {
      nameAt(twin, twin.drawing.name, table.drawing.name);
      table.isGone = true;
      continue;
    }
    for (const [along, across, titles] of [
      ['line', 'column', 'lines'],
      ['column', 'line', 'columns'],
    ]) {
      const ids = idsOf(table, along);
      const kept = ids.includes(REST_ROW) || along === 'column' || !home || home === table ? [] : [[home, REST_ROW]];
      for (const id of ids) {
        if (table.ids.includes(id)) continue;
        const cells = cellsAt(table, along, id);
        const same = kept.find(([other, one]) => areAlike([table, cells], [other, cellsAt(other, along, one)], across));
        if (!same) {
          kept.push([table, id]);
          continue;
        }
        const [other, one] = same;
        table.ids.push(id);
        nameAt(
          other,
          other.titles[titles].get(one) || other.drawing.name,
          table.titles[titles].get(id) || (along === 'line' && table.drawing.name),
        );
      }
      if (along === 'line' && ids.every((id) => table.ids.includes(id))) {
        table.isGone = true;
        break;
      }
    }
  }

  return Object.fromEntries(
    tables.flatMap(({ drawing, ids, cells, notes, isGone }) =>
      ids.length || cells.length || notes.size || isGone
        ? [
            [
              drawing.id,
              {
                ids,
                ...(cells.length && { cells }),
                names: {},
                ...(notes.size && { notes: [...notes].map(([title, names]) => `${title} = ${names.join(', ')}`) }),
                ...(isGone && { isGone }),
              },
            ],
          ]
        : [],
    ),
  );
};

/** What leaves the drawings of `part` while only its use at rest shall be seen. */
const restOnlyOf = (folder, { drawings }) =>
  Object.fromEntries(
    drawings.map((drawing, at) => {
      const ids = new Set(Object.values(titlesOf(folder, drawing)).flatMap((titles) => [...titles.keys()]));
      ids.delete(REST_ROW);

      return [drawing.id, { ids: [...ids], names: {}, ...(at && { isGone: true }) }];
    }),
  );

const ownPartsOf = (page) =>
  (page.components ?? []).flatMap((component) =>
    component.drawings?.some(({ isTable }) => isTable)
      ? [
          {
            id: `${OWN_PART}${component.id}`,
            name: component.name,
            isOwn: true,
            attribute: component.alone?.desktop ?? component.alone?.phone ?? undefined,
            drawings: component.drawings.filter(({ isTable, error }) => isTable && !error),
          },
        ]
      : [],
  );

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

const VALUE_OF = {
  drawing: (drawing) => drawing.id,
  line: (_, { line }) => line,
  column: (_, { column }) => column,
  row: (_, { id, column }) => (column === undefined && !browserIds.has(id) ? id : undefined),
};

/** For each input of `part` that has drawings of its own their number of values and of different looks. */
export const looksByInputOf = (part, shots) =>
  [
    ...Map.groupBy(
      part.drawings.filter(({ shows }) => shows),
      ({ kind, shows }) => `${kind} ${shows.input}`,
    ).values(),
  ].map((drawings) => {
    const [{ kind, shows }] = drawings;
    const values = new Map();
    for (const drawing of drawings) {
      const shot = shotOf(shots, drawing);
      for (const section of shot?.sections ?? []) {
        const value = VALUE_OF[shows.along](drawing, section);
        if (value === undefined) continue;
        const { id, line, column } = section;
        const at = { drawing: [id, line, column], line: [column], column: [line], row: [] }[shows.along].join(' ');
        if (!values.has(value)) values.set(value, new Map());
        values.get(value).set(at, pixelsOf(shot, section));
      }
    }
    const areAlike = (one, other) =>
      one.size === other.size && [...one].every(([at, own]) => other.has(at) && looksLike(own, other.get(at)));
    const looks = [];
    for (const value of values.values()) if (!looks.some((look) => areAlike(look, value))) looks.push(value);

    return { kind, input: shows.input, drawings, values: values.size, looks: looks.length };
  });

/** Compares the rows and columns of every SDK drawing and every table of an own component of a product with the one at rest, one component at a time behind all other work, and holds the answers in memory. `isBusy` tells of a render somebody waits for: none starts then, and one it stopped is made again later. */
export const sdkAlikeOf = ({
  renderSdkPart,
  isBusy = () => false,
  onAnswer = () => undefined,
  onLeaving = () => undefined,
  onPairs = () => undefined,
  onUses = () => undefined,
  pauseMs = 1500,
  batchPauseMs = Math.min(pauseMs, 200),
}) => {
  const answers = new Map();
  const runs = new Map();
  const firstUses = new Map();
  const undrawnChoices = new Map();
  const unstarted = new Set();
  let opened = null;
  const unsteady = new Map();
  let wake = () => undefined;
  let last = Promise.resolve();
  let frames = 0;
  const heldKey = (folder, part) => `${folder}|${part.id}`;

  const choiceKey = (folder, part, { kind, input }) => `${heldKey(folder, part)}|${kind}|${input}`;

  const browserStatesIn = (folder, drawings) =>
    new Set(
      drawings
        .flatMap((drawing) => Object.values(titlesOf(folder, drawing)).flatMap((titles) => [...titles.keys()]))
        .filter((id) => browserIds.has(id)),
    );

  /** The picture of every drawing, null when two pictures do not agree on all rows or `isReady` ends it between them. */
  const steadyShotsOf = async (folder, { part, page, state }, isReady = () => true) => {
    const shots = [];
    for (let picture = 0; picture < 2; picture++) {
      if (picture && !(await isReady())) return null;
      shots.push((await renderSdkPart(state, page, { ...part, readsOwnChanges: !picture })).shots);
      if (!hasAllRows(folder, part, shots[picture])) return null;
    }

    return areSameShots(...shots) ? shots[0] : null;
  };

  /** The equal rows and the homes of the drawings, null without a steady picture. */
  const foundIn = async (folder, one, isReady) => {
    const { part } = one;
    const shots = await steadyShotsOf(folder, one, isReady);
    if (!shots) return null;
    const views = one.viewed.map(({ id, attribute, drawings = [] }) => ({
      id,
      attribute,
      states: browserStatesIn(folder, drawings),
    }));
    if (part.isOwn) {
      const leaving = leavingOwnOf(folder, part, shots, views);

      return { rows: Object.fromEntries(Object.entries(leaving).map(([id, { ids }]) => [id, ids])), leaving };
    }
    const isHome = (drawing) => titlesOf(folder, drawing).columns.get(REST_ROW) === REST;

    const states = Object.assign(
      {},
      ...[...Map.groupBy(part.drawings, ({ kind }) => kind).values()].map((drawings) =>
        statesLeavingOf(drawings, shots, heldElsewhereOf(part, views)),
      ),
    );
    const alike = alikeRowsOf(part, shots);
    const rows = Object.fromEntries(
      part.drawings.flatMap(({ id }) => {
        const ids = new Set([...(alike[id] ?? []), ...(states[id]?.ids ?? [])]);

        return ids.size ? [[id, [...ids]]] : [];
      }),
    );

    return {
      rows,
      states,
      homes: homesOf(part, shots, isHome),
      twins: twinsOf(part, shots),
      byInput: looksByInputOf(part, shots),
    };
  };

  /** Whether `one` needs a later try. */
  const compare = async (folder, one, isOvertaken) => {
    const { part } = one;
    if (!part.drawings.some((drawing) => rowCountOf(folder, drawing))) return false;
    const place = placeSizeOf(folder, part, placeStandOf(folder));
    if (!place && takesPlaceOf(part)) return false;
    const key = pictureKeyOf(folder, part);
    if (answers.get(heldKey(folder, part))?.key === key) return false;
    const startedAt = performance.now();
    const isReady = () => {
      if (isOvertaken()) throw Object.assign(new Error('another component was opened'), { isGivenUp: true });

      return true;
    };
    const found = await foundIn(folder, { ...one, part: { ...part, ...(place && { place }) } }, isReady).catch(
      (error) => {
        if (error.isGivenUp) throw error;

        return null;
      },
    );
    // Order: read again after the pictures, a file written during them belongs to another one.
    if (!runs.has(folder) || pictureKeyOf(folder, part) !== key) return false;
    if (!found && unsteady.get(heldKey(folder, part)) !== key) {
      unsteady.set(heldKey(folder, part), key);

      return true;
    }
    for (const group of found?.byInput ?? []) {
      const at = choiceKey(folder, part, group);
      const keys = undrawnChoices.get(at);
      undrawnChoices.delete(at);
      // Ordering: the drawing of a choice is never tried again, or two uses could take turns and the component never gets an answer.
      if (keys) group.keys = keys;
    }
    const rows = found?.rows ?? null;
    answers.set(heldKey(folder, part), { ...found, key, rows });
    onAnswer({ part: part.id, rows, ms: Math.round(performance.now() - startedAt) });

    return false;
  };

  /** The number of different looks the values of an input have on the use `key`, 0 when it cannot be drawn steadily, null when the run ended. */
  const looksOnUse = async (folder, { part, page, state }, { places, drawings, key, isCurrent, isOvertaken }) => {
    const idle = async () => {
      if (isOvertaken()) throw Object.assign(new Error('another component was opened'), { isGivenUp: true });
      do await new Promise((resolve) => setTimeout(resolve, batchPauseMs));
      while (isCurrent() && isBusy());

      return isCurrent();
    };
    if (!(await idle())) return null;
    const tried = drawWithUse(folder, { part, places, drawings, key, mark: `try-${frames++}` });
    if (!tried) return 0;
    const own = { ...part, drawings: tried.drawings };
    const isThere = () => isCurrent() && own.drawings.every(({ file }) => existsSync(fileIn(folder, file)));
    try {
      const shots = await steadyShotsOf(folder, { part: own, page, state }, idle);
      if (!isThere()) return null;

      return shots ? looksByInputOf(own, shots)[0].looks : 0;
    } catch (error) {
      if (error.isGivenUp) throw error;

      return isThere() ? 0 : null;
    } finally {
      tried.remove();
    }
  };

  /** The inputs of a compared component whose use is still to be chosen: all their values look alike, or the use they had without a choice is another one by now. */
  const openChoicesOf = (folder, { part, places }) => {
    const answer = answers.get(heldKey(folder, part));
    if (!answer?.byInput || answer.key !== pictureKeyOf(folder, part)) return [];

    return answer.byInput.flatMap((group) => {
      const { kind, input, values, looks } = group;
      const picked = pickedUseOf(folder, { kind, input });
      if (values < 2 || (looks > 1 && picked === undefined)) return [];
      const at = choiceKey(folder, part, group);
      const keys = useKeysOf(folder, { kind, places });
      const [first] = keys;
      const shown = keys.includes(picked) ? picked : first;
      const isMade =
        keys.length < 2 ||
        group.keys?.join() === keys.join() ||
        (looks > 1 && (shown === first || firstUses.get(at) === first));

      return isMade ? [] : [{ group, at, keys, first, shown }];
    });
  };

  /** Gives each input of `openChoicesOf` the use on which its values differ most, the first of equal ones. Resolves with the inputs that got another use, null when it ended before all were tried. */
  const chooseUses = async (folder, one, { isCurrent, isOvertaken }) => {
    const { part, places } = one;
    const open = openChoicesOf(folder, one);
    for (const { group, keys, shown } of open) {
      const { drawings, values, looks } = group;
      group.tried ??= new Map([[shown, looks]]);
      for (const key of keys) {
        if (!group.tried.has(key)) {
          const found = await looksOnUse(folder, one, { places, drawings, key, isCurrent, isOvertaken });
          if (found === null) return null;
          group.tried.set(key, found);
        }
        if (group.tried.get(key) === values) break;
      }
    }

    return open.flatMap(({ group, at, keys, first, shown }) => {
      const { kind, input, tried } = group;
      const best = keys.reduce((most, key) => ((tried.get(key) ?? 0) > (tried.get(most) ?? 0) ? key : most), first);
      group.keys = keys;
      firstUses.set(at, first);
      if (best === shown) return [];
      pickUse(folder, { kind, input }, best === first ? null : best);
      undrawnChoices.set(at, keys);

      return [{ part: part.id, kind, input }];
    });
  };

  const looksOf = async (items, { trial, one, drawn, beforeBatch }) => {
    const { drawing, slots, lists } = trial;
    let left = items.filter(({ id }) => !drawn.has(id));
    while (left.length && slots.length) {
      await beforeBatch();
      // A new frame each time: a frame keeps the sizes its rows were given for the picture before.
      const id = `${drawing.id}-pairs-${frames++}`;
      const pairs = left
        .slice(0, slots.length)
        .map((item, at) => ({ slot: slots[at], id: item.id, values: item.values, lists }));
      const { shots } = await renderSdkPart(one.state, one.page, {
        ...one.part,
        drawings: [{ ...drawing, id }],
        pairs: { [id]: pairs },
      });
      for (const shot of shots)
        for (const row of shot.sections) if (row.tried) drawn.set(row.tried, pixelsOf(shot, row));
      const missing = left.filter(({ id }) => !drawn.has(id));
      if (missing.length === left.length) break;
      left = missing;
    }

    return new Map(items.flatMap(({ id }) => (drawn.has(id) ? [[id, drawn.get(id)]] : [])));
  };

  const drawPairs = async (folder, one, { isCurrent }) => {
    const { part } = one;
    const answer = answers.get(heldKey(folder, part));
    if (part.isOwn || !answer?.rows || answer.pairs) return false;
    const isLeft = () => !isCurrent() || pictureKeyOf(folder, part) !== answer.key;
    const beforeBatch = async () => {
      do await new Promise((resolve) => setTimeout(resolve, batchPauseMs));
      while (isCurrent() && isBusy());
      if (isLeft()) throw new Error('the component is another one by now');
    };
    const drawn = (answer.drawn ??= new Map());
    const drawnFor = (name) => drawn.get(name) ?? drawn.set(name, new Map()).get(name);
    const startedAt = performance.now();
    const found = {};
    for (const trial of trialsOf(folder, part, answer.rows)) {
      const { drawing, rest, lists, values } = trial;
      const twice = async (items, name) => {
        const draw = (own, turn) =>
          looksOf(own, { trial, one, drawn: drawnFor(`${drawing.id} ${name} ${turn}`), beforeBatch });
        const first = await draw(items, 'first');

        return { first, again: (own) => draw(own.toReversed(), 'again') };
      };
      const alone = [
        { id: REST_ROW, values: rest },
        ...values.map((value) => ({ ...value, values: { ...rest, ...value.values } })),
      ];
      const singles = await twice(alone, 'alone');
      const looks = agreedOf(singles.first, await singles.again(alone));
      if (!looks.has(REST_ROW)) continue;
      const valuesOf = new Map(values.map((value) => [value.id, value.values]));
      const pairs = pairsToTry(
        values.filter(({ id }) => looks.has(id) && looksLike(looks.get(id), looks.get(REST_ROW))),
      ).map((pair) => ({
        ...pair,
        values: Object.assign({}, rest, ...pair.alone.map((id) => valuesOf.get(id))),
      }));
      const tried = await twice(pairs, 'pairs');
      const seenFirst = new Set(seenPairsOf(new Map([...looks, ...tried.first]), pairs));
      const again = await tried.again(pairs.filter(({ id }) => seenFirst.has(id)));
      const seen = new Set(seenPairsOf(new Map([...looks, ...agreedOf(tried.first, again)]), pairs));
      const drawnPairs = pairs.flatMap(({ id, alone: ids }) => {
        const pair = {
          ids,
          values: Object.assign({}, ...ids.map((own) => valuesOf.get(own))),
          ...(Object.keys(lists).length && { lists }),
        };

        return seen.has(id) ? [{ id, pair }] : [];
      });
      found[drawing.id] = mergedPairsOf(drawnPairs, tried.first);
    }
    if (isLeft()) return false;
    answer.pairs = found;
    delete answer.drawn;
    onPairs({
      part: part.id,
      pairs: found,
      ms: Math.round(performance.now() - startedAt),
    });

    return Object.values(found).some((own) => own.length);
  };

  /** Tells by component what leaves the drawings of `parts`; one without an answer for what the files hold now is not in it. */
  const tellLeaving = (folder, parts, waiting = new Set()) => {
    const held = parts.filter((part) => answers.get(heldKey(folder, part))?.rows);
    const stand = held.length ? placeStandOf(folder) : undefined;
    onLeaving(
      folder,
      Object.fromEntries(
        held.flatMap((part) => {
          const answer = answers.get(heldKey(folder, part));

          return answer.key === pictureKeyOf(folder, part, stand)
            ? [[part.id, answer.leaving ?? leavingOf(folder, part, answer)]]
            : [];
        }),
      ),
      Object.fromEntries(
        parts.flatMap((part) => (!part.isOwn && waiting.has(part.id) ? [[part.id, restOnlyOf(folder, part)]] : [])),
      ),
    );
  };

  /** Resolves with the next component to compare: the one that is open as soon as no render is waited for, else the first one after a pause. */
  const nextOf = async (folder, due, { isCurrent, isOpenedOnly }) => {
    const openOne = () =>
      opened?.productId === basename(folder) ? due.findIndex(({ part }) => part.id === opened.id) : -1;
    for (let isPaused = false; isCurrent(); isPaused = true) {
      const at = openOne();
      if (at < 0 && isOpenedOnly) return null;
      if (!isBusy() && (at >= 0 || isPaused)) return due.splice(Math.max(at, 0), 1)[0];
      await new Promise((resolve) => {
        wake = resolve;
        setTimeout(resolve, at >= 0 ? batchPauseMs : pauseMs);
      });
    }

    return null;
  };

  /** Whether the component that is open belongs to another product whose run has not started. */
  const isBehindOpened = (folder) =>
    !!opened &&
    opened.productId !== basename(folder) &&
    [...unstarted].some((other) => basename(other) === opened.productId);

  /** Starts on what has no answer yet and throws an older run of the product away. `folder` is the one the files of `state` lie in. With `isOpenedOnly` all but the component that is open waits for a later call. */
  const warm = (folder, state, { isOpenedOnly = false } = {}) => {
    const run = { state, isOpenedOnly };
    runs.set(folder, run);
    const isCurrent = () => runs.get(folder) === run;
    const parts = new Map();
    for (const { page } of state.pages ?? [])
      for (const part of page?.component ? [...(page.sdkParts ?? []), ...ownPartsOf(page)] : [])
        if (part.drawings) {
          if (!parts.has(part.id)) parts.set(part.id, { part, page, places: [] });
          parts.get(part.id).places.push(...(part.places ?? []));
        }
    const shown = { ...state, pages: undefined };
    const all = [...parts.values()].map(({ part }) => part);
    const components = (state.pages ?? []).flatMap(({ page }) =>
      (page?.components ?? []).map(({ id }) => ({ id: `${OWN_PART}${id}`, attribute: `${OWN_ATTRIBUTE}${id}` })),
    );
    const due = [...parts.values()].map((one) => ({
      ...one,
      viewed: [...all, ...components],
      state: shown,
    }));
    const waitingNow = () =>
      new Set(
        [...parts.values()].flatMap((one) => {
          const { part } = one;
          const isAnswered = answers.get(heldKey(folder, part))?.key === pictureKeyOf(folder, part);
          const isDue = !isAnswered && part.drawings.some((drawing) => rowCountOf(folder, drawing));

          return isDue || openChoicesOf(folder, one).length ? [part.id] : [];
        }),
      );
    const waiting = waitingNow();
    tellLeaving(folder, all, waiting);
    unstarted.add(folder);
    const chosen = [];
    const isOpened = (id) => opened?.productId === basename(folder) && opened.id === id;
    const isChosenOpened = () => chosen.some(({ part }) => isOpened(part));
    const goesOn = () => isCurrent() && !isBehindOpened(folder);
    const isOvertaken = () => isBehindOpened(folder) || isChosenOpened() || due.some(({ part }) => isOpened(part.id));
    const isNextTaken = () => goesOn() && !isChosenOpened();
    const choose = (one) =>
      chooseUses(folder, one, { isCurrent: goesOn, isOvertaken }).catch((error) => {
        if (error.isGivenUp) throw error;
        console.error(`Studio v3: the uses of ${one.part.id} cannot be compared: ${error.message}`);
        for (const { group, keys } of openChoicesOf(folder, one)) group.keys = keys;

        return [];
      });
    const settle = (ids) => {
      for (const id of ids) waiting.delete(id);
      tellLeaving(folder, all, waiting);
    };
    const take = async (one) => {
      if (!one.isCompared && (await compare(folder, one, isOvertaken))) return due.push(one);
      if (!isCurrent()) return;
      if (!one.isCompared && openChoicesOf(folder, one).length) return due.push({ ...one, isCompared: true });
      const made = one.isCompared ? await choose(one) : [];
      if (!made) return due.push(one);
      if (made.length) chosen.push(...made);
      else if (isCurrent()) settle([one.part.id]);
    };
    const work = async () => {
      while (due.length || chosen.length) {
        const one =
          due.length && !isChosenOpened() ? await nextOf(folder, due, { isCurrent: isNextTaken, isOpenedOnly }) : null;
        if (one) {
          await take(one).catch((error) => {
            if (error.isGivenUp) due.push(one);
          });
        } else if (chosen.length) {
          const made = chosen.splice(0);
          await onUses(folder, made);
          // Ordering: still the same run after the product was read, so no drawing of the choice comes and the answer held is the last one.
          if (isCurrent()) settle(made.map(({ part }) => part));
        } else return;
      }
      if (isOpenedOnly) return;
      const undrawn = [...parts.values()].map((one) => ({ ...one, state: shown }));
      for (const one of undrawn) {
        if (!goesOn()) return;
        const hasPairs = await drawPairs(folder, one, { isCurrent: goesOn }).catch((error) => {
          if (error.isGivenUp) undrawn.push(one);

          return false;
        });
        if (hasPairs && isCurrent()) tellLeaving(folder, all);
      }
    };
    last = last.then(async () => {
      if (isCurrent()) {
        unstarted.delete(folder);
        const still = waitingNow();
        const answered = [...waiting].filter((id) => !still.has(id));
        // Ordering: before the pause of `work`. The run before answered these without telling, and a component opened in the pause would show all its rows.
        if (answered.length) settle(answered);
      }
      await work();
      // Order: not awaited, the new run waits for this one.
      if (isCurrent() && isBehindOpened(folder)) void warm(folder, state, { isOpenedOnly });
    });

    return last;
  };

  /** The ids of the rows and columns by drawing that look like the one at rest; null without an answer for what the files hold now. */
  const alikeOf = (folder, part) => {
    const held = answers.get(heldKey(folder, part));

    return held && held.key === pictureKeyOf(folder, part) ? held.rows : null;
  };
  /** By drawing the pairs of values that are seen only together, as `{ ids, also, values, lists }`; null while not all are drawn for what the files hold now. */
  const pairsOf = (folder, part) => {
    const held = answers.get(heldKey(folder, part));

    return held?.pairs && held.key === pictureKeyOf(folder, part) ? held.pairs : null;
  };
  const placeKnown = (folder) => {
    const run = runs.get(folder);

    return run && warm(folder, run.state, run);
  };
  /** Puts the comparison of the component `id` of a product in front of all that wait; without an `id` none is open any more. */
  const open = (productId, id) => {
    opened = id ? { productId, id } : null;
    wake();
    for (const [folder, run] of runs)
      if (id && run.isOpenedOnly && basename(folder) === productId) void warm(folder, run.state, run);
  };
  const stop = () => runs.clear();

  return { warm, open, placeKnown, alikeOf, pairsOf, stop };
};
