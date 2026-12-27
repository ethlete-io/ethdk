import { existsSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { bausteineIn, isGeneratedPage } from './bausteine.mjs';
import { drawingsOfText } from './drawings-file.mjs';
import { placesIn } from './states-places.mjs';
import { KINDS, statesAgainOf, statesPromptOf } from './states-prompt.mjs';
import { jsonIn, quietSessionOf } from './split-names-turn.mjs';

const STATES_TURN_TIMEOUT_MS = 300_000;

const textOf = (path) => (existsSync(path) ? readFileSync(path, 'utf8') : '');
const isStates = (value) => Boolean(value?.states) && typeof value.states === 'object';

const drawingsPathOf = (key) => `${key}/${basename(key)}.drawings.html`;

/** The components `keys` (`components/<id>`) of the product `folder` that stand there, with what the question for their states says about them. */
const componentsOf = (folder, keys) => {
  const all = bausteineIn(folder, basename(folder));
  const places = placesIn(folder, all, isGeneratedPage);

  return all
    .filter(({ kind, id }) => kind === 'component' && keys.includes(`components/${id}`))
    .map(({ id, dir, attribute }) => {
      const own = places.filter((place) => place.attribute === attribute);

      return {
        key: `components/${id}`,
        attribute,
        name: JSON.parse(textOf(join(dir, `${id}.json`)) || '{}').name ?? id,
        html: textOf(join(dir, `${id}.html`)),
        css: textOf(join(dir, `${id}.css`)),
        source: textOf(join(dir, `${id}.component.ts`)),
        uses: own.map(({ markup }) => markup),
        sources: own.map(({ path }) => path.replace(/\.html$/u, '.component.ts')),
        drawings: textOf(join(dir, `${id}.drawings.html`)),
      };
    });
};

/** The drawings in the answer `given` for one kind of `component`: none for "none", null when it is no answer. */
const drawnIn = (given, { key, attribute }) => {
  if (typeof given !== 'string') return null;
  if (given.trim().toLowerCase() === 'none') return [];
  const { drawn, errors } = drawingsOfText(given, drawingsPathOf(key));
  const isWhole = !errors.length && drawn.length > 0 && drawn.every(({ html }) => html.includes(attribute));

  return isWhole ? drawn : null;
};

/**
 * Asks an agent, in a session of its own, for the drawings of the states of the components `keys`; what the answer leaves out is asked for once more.
 * `done` never rejects: `{ drawn, asked, reason, turnMs }`, `drawn` the drawings by key, `asked` the markup each component had. `stop()` ends it.
 */
export function statesTurnOf(folder, keys, { spawn, timeoutMs = STATES_TURN_TIMEOUT_MS }) {
  const session = quietSessionOf({ spawn, timeoutMs });
  const answered = new Map();
  const from = performance.now();
  const components = componentsOf(folder, keys);
  const openOf = () =>
    components.flatMap(({ key }) => KINDS.filter((kind) => !answered.has(`${key} ${kind}`)).map((kind) => [key, kind]));
  const ask = async (prompt) => {
    const states = jsonIn(await session.ask(prompt), isStates)?.states ?? {};
    for (const component of components)
      for (const kind of KINDS) {
        const at = `${component.key} ${kind}`;
        const drawn = drawnIn(states[component.key]?.[kind], component);
        if (drawn && !answered.has(at)) answered.set(at, drawn);
      }
  };
  const run = async () => {
    if (!components.length) return null;
    const sources = [...new Set(components.flatMap((one) => one.sources))].map((path) => textOf(join(folder, path)));
    await ask(statesPromptOf(components, sources));
    if (openOf().length) await ask(statesAgainOf(openOf()));

    return openOf().length
      ? `without ${openOf()
          .map((one) => one.join(' '))
          .join(', ')}`
      : null;
  };
  const done = run()
    .catch((error) => error.message)
    .finally(() => session.end())
    .then((reason) => ({
      drawn: new Map(components.map(({ key }) => [key, KINDS.flatMap((kind) => answered.get(`${key} ${kind}`) ?? [])])),
      asked: new Map(components.map(({ key, html }) => [key, html])),
      reason,
      turnMs: Math.round(performance.now() - from),
    }));

  return { done, stop: session.stop };
}

/** The drawings files, by path, that take the drawings of `answer` (see `statesTurnOf`) in, and the keys it `settled`. Those a file holds stay as they are; a component that changed since it was asked for is not settled. */
export const statesWriteOf = (folder, { drawn, asked }) => {
  const next = {};
  const settled = [];
  for (const [key, drawings] of drawn) {
    const id = basename(key);
    if (textOf(join(folder, key, `${id}.html`)) !== asked.get(key)) continue;
    settled.push(key);
    const path = drawingsPathOf(key);
    const standing = textOf(join(folder, path));
    const names = drawingsOfText(standing, path).drawn.map(({ name }) => name);
    const added = drawings.filter(({ name }) => !names.includes(name)).map(({ html }) => html);
    if (added.length) next[path] = `${[standing.trimEnd(), ...added].filter(Boolean).join('\n')}\n`;
  }

  return { next, settled };
};
