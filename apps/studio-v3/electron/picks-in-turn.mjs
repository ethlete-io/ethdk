import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { componentRoundsOf, isSettledIn, pageFilesOf, sectionRoundDirOf, START_PAGE_ID } from './page.mjs';

const namesIn = (dir) => {
  try {
    return readdirSync(dir);
  } catch {
    return [];
  }
};
const jsonAt = (path) => {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return null;
  }
};
const roundDirsIn = (folder, { dir }) =>
  namesIn(join(folder, dir)).flatMap((name) => {
    const round = sectionRoundDirOf(name);

    return round ? [{ ...round, path: `${dir}/${name}` }] : [];
  });
const componentsIn = (folder) => namesIn(join(folder, 'components'));
const writtenComponentsOf = (written) => [
  ...new Set(written.flatMap((path) => /^components\/([^/]+)\//u.exec(path)?.[1] ?? [])),
];

/** The round folders of what a pick replaced: its section or component, or with neither its whole page, and the components it wrote. With `written` not an array it may have replaced every component. The section can be one of the frame, which the start page holds, unless `isOnPage` says that `pageId` holds it. */
const roundPathsOf = (folder, { pageId, section, component, written, isOnPage = false }) => {
  const pages = component ? [] : section && !isOnPage ? [...new Set([pageId, START_PAGE_ID])] : [pageId];
  const components = component
    ? [section]
    : Array.isArray(written)
      ? writtenComponentsOf(written)
      : componentsIn(folder);

  return [
    ...pages
      .flatMap((id) => roundDirsIn(folder, pageFilesOf(id)))
      .filter((round) => !section || round.section === section),
    ...components.flatMap((id) => roundDirsIn(folder, componentRoundsOf(id))),
  ].map(({ path }) => path);
};

/** The folders of the direct changes no turn end has taken over or dropped. */
export const openDirectPathsOf = (folder) =>
  [...namesIn(join(folder, 'pages')).map(pageFilesOf), ...componentsIn(folder).map(componentRoundsOf)].flatMap(
    (owner) => {
      const stored = jsonAt(join(folder, owner.changes));

      return roundDirsIn(folder, owner)
        .filter((round) => !isSettledIn(stored, round))
        .map(({ path }) => path)
        .filter((path) =>
          namesIn(join(folder, path)).some(
            (name) => name.endsWith('.json') && jsonAt(join(folder, path, name))?.direct === true,
          ),
        );
    },
  );

/** Remembers per running turn what the person picked during it: a change this turn drew of the same place began from the text before the pick. */
export const picksInTurnOf = () => {
  const picks = new Map();
  const outdated = new Set();

  return {
    /** Notes the pick `place` in the running turns of the chats `keys`, before it is written: a turn can end meanwhile. Resolve it with the files it wrote, or null when it failed. */
    begun: (keys, folder, place) => {
      const pick = { folder, place };
      for (const key of keys) picks.set(key, [...(picks.get(key) ?? []), pick]);

      return (written) => {
        pick.place = written && { ...place, written };
      };
    },
    /** Call it before the next turn of chat `key` starts: what that one draws knows the picks. */
    turnEnded: (key) => {
      for (const { folder, place } of picks.get(key) ?? [])
        for (const path of place ? roundPathsOf(folder, place) : []) outdated.add(join(folder, path));
      picks.delete(key);
    },
    /** Notes a step beside work: what the turns of `keys` still draw of `places`, and what already stands there, began from the text before it. */
    stepped: (keys, folder, places) => {
      for (const place of places) {
        for (const key of keys) picks.set(key, [...(picks.get(key) ?? []), { folder, place }]);
        for (const path of roundPathsOf(folder, place)) outdated.add(join(folder, path));
      }
    },
    isOutdated: (folder, path) => outdated.has(join(folder, path)),
    clear: () => {
      picks.clear();
      outdated.clear();
    },
  };
};
