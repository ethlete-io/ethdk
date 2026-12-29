import { isUnnamed, splitComponentFilesOf } from './split-components.mjs';
import { filledOf, knownFilesOf, markedNamesIn } from './split-known.mjs';
import { namesPromptOf } from './split-names-prompt.mjs';
import { bausteineOf, givenOn, lookWordsOf, renamedSplitOf, spanTextOf } from './split-rename.mjs';
import { signalStateOf } from './split-state.mjs';

const listsOf = (files) => {
  const bausteine = bausteineOf(files);
  const ofKind = (kind) => bausteine.filter((one) => one.kind === kind);

  return {
    elements: ofKind('element').map(({ id, name }) => ({ id, name })),
    components: ofKind('component').map(({ id, name, inputs, places }) => ({ id, name, uses: places.length, inputs })),
  };
};

const takenOf = ({ taken = [], known = [] }) => [...taken, ...known.map(({ id }) => id)];
const recordsOf = ({ components, widened }) => [...components, ...widened];

/** The key of the component that each key joined by `joined` (see `splitComponentsOf`) belongs to now. */
const headsOf = (joined) => {
  const heads = new Map();
  const headOf = (key) => (heads.has(key) ? headOf(heads.get(key)) : key);
  for (const { id, of } of joined)
    for (const key of of) {
      const own = headOf(key);
      if (own !== `components/${id}`) heads.set(own, `components/${id}`);
    }

  return headOf;
};

const valuesOn = (element) =>
  new Map(
    givenOn(element).map((given) => [
      spanTextOf(given),
      given.handler
        ? `(${given.handler.source})`
        : typeof given.value === 'string'
          ? JSON.stringify(given.value)
          : `[${given.value.source}]`,
    ]),
  );

/**
 * What each input of the components in `before` is called in `after`, the same split with components joined: a join names the
 * inputs anew, so an input is the one that gets its values at the same places. Null where not just one does.
 */
const inputsAfter = (before, after, headOf) => {
  const old = bausteineOf(before);
  const now = new Map(bausteineOf(after).map((one) => [one.key, one]));
  const isKept = ({ key, base }) =>
    headOf(key) === key &&
    now.has(key) &&
    ['.html', '.component.ts'].every((ending) => before[base + ending] === after[base + ending]);
  const changed = new Set(old.filter((one) => one.kind === 'component' && !isKept(one)).map(({ base }) => base));
  const placesIn = (bausteine) => {
    const byPath = new Map();
    for (const { key, kind, places } of bausteine)
      if (kind === 'component')
        for (const { path, element } of places)
          byPath.set(path, [...(byPath.get(path) ?? []), { key, element, at: element.sourceSpan.start.offset }]);
    for (const places of byPath.values()) places.sort((a, b) => a.at - b.at);

    return byPath;
  };
  const nowPlaces = placesIn([...now.values()]);
  const pairs = new Map(old.map(({ key }) => [key, []]));
  for (const [path, places] of placesIn(old)) {
    const others = nowPlaces.get(path) ?? [];
    // Inside a changed component the values are read from inputs that have other names now.
    if (changed.has(path.replace(/\.html$/u, ''))) continue;
    if (String(places.map(({ key }) => headOf(key))) !== String(others.map(({ key }) => key))) continue;
    for (const [index, { key, element }] of places.entries())
      pairs.get(key).push([valuesOn(element), valuesOn(others[index].element)]);
  }

  return new Map(
    old.flatMap((one) =>
      one.inputs.map((input) => {
        if (!changed.has(one.base)) return [`${one.key}.${input}`, input];
        const given = pairs.get(one.key).filter(([values]) => values.has(input));
        const fits = (now.get(headOf(one.key))?.inputs ?? []).filter((next) =>
          given.every(([values, others]) => values.get(input) === others.get(next)),
        );

        return [`${one.key}.${input}`, given.length && fits.length === 1 ? fits[0] : null];
      }),
    ),
  );
};

/** `names` with the keys of the joined split; of two names for one thing the first good one counts, that of the thing itself before others. */
const namesAfter = (names, targetOf) => {
  const next = {};
  const askedBy = new Map();
  const skipped = [];
  const entries = Object.entries(names).map(([key, name]) => ({ key, name, target: targetOf(key) }));
  const isText = (name) => typeof name === 'string' && name.trim() !== '';
  const rankOf = ({ key, name, target }) => (isText(name) ? 0 : 2) + (key === target ? 0 : 1);
  for (const { key, name, target } of entries.sort((a, b) => rankOf(a) - rankOf(b))) {
    if (target === null) skipped.push({ key, reason: 'the joined component has no such input' });
    else if (askedBy.has(target)) skipped.push({ key, reason: 'what it was joined with has a name' });
    else {
      next[target] = name;
      askedBy.set(target, key);
    }
  }

  return { names: next, askedBy, skipped };
};

const PAGE_SOURCE = 'pages/start/page.component.ts';

/** The split with the class of the page beside it: its sections get their values from there. */
const splitWithClassOf = (source, options) => {
  const split = splitComponentFilesOf(source, { ...options, movesMembers: true });
  const code = split.source ?? source.source;

  return code ? { ...split, files: { ...split.files, [PAGE_SOURCE]: code } } : split;
};

const MARKED = 'the agent named this component itself';
const KEPT = 'something else names it by its id';

const NUMBERED = /^(.*\D)([1-9]\d*)$/u;
export const isNumbered = (input) => NUMBERED.test(input);
const letterOf = (number) =>
  (number > 26 ? letterOf(Math.floor((number - 1) / 26)) : '') + String.fromCodePoint(65 + ((number - 1) % 26));

const LETTERED = /^(.*[^A-Z])([A-Z]+)$/u;
/** True for an input of `inputs` that Studio numbered, or gave a letter in place of the number, as `standInsOf` does. */
export const isStandIn = (input, inputs) => isNumbered(input) || inputs.includes(LETTERED.exec(input)?.[1]);

/** What Studio calls the things in `files` that have no name of their own until an agent gives one: no class, no number on an input or a look. */
const standInsOf = (files) => {
  const all = bausteineOf(files);

  return Object.fromEntries(
    all
      .filter(({ kind }) => kind === 'component')
      .flatMap((one) => {
        const { key, name, inputs, states } = one;

        return [
          ...(isUnnamed(name) ? [[key, name]] : []),
          ...inputs.flatMap((input) => {
            const [, word, number] = NUMBERED.exec(input) ?? [];

            return word ? [[`${key}.${input}`, `${word}${letterOf(Number(number))}`]] : [];
          }),
          ...states.flatMap((state) =>
            lookWordsOf(one, state, all).map(([word, next]) => [`${key}.${state.input}.${word}`, next]),
          ),
        ];
      }),
  );
};

const joinedSplitOf = ({ source, options, plain, marked }, asked, kept) => {
  if (!source || !Array.isArray(asked) || !asked.length) return { split: plain, joined: [], unjoined: [] };
  const reasonOf = (entry) => {
    const keys = [entry].flat();
    if (keys.some((key) => marked.has(key))) return MARKED;

    return keys.some((key) => kept.has(key)) ? KEPT : null;
  };
  const same = asked.filter((entry) => !reasonOf(entry));
  const refused = asked.filter(reasonOf).map((entry) => ({ entry, reason: reasonOf(entry) }));
  const none = { split: plain, joined: [], unjoined: refused };
  if (!same.length) return none;
  try {
    const split = splitWithClassOf(source, { ...options, same });

    const unjoined = [...refused, ...split.unjoined];

    return split.joined.length ? { ...split, split, unjoined } : { ...none, unjoined };
  } catch (error) {
    return { ...none, unjoined: [...refused, ...same.map((entry) => ({ entry, reason: error.message }))] };
  }
};

/**
 * A whole page (`{ html, css, source }`) split into sections and components: `files` are complete and draw the page as it was,
 * `elements` and `components` list what is in them, `prompt` asks an agent for `{ names, same }` (null when there is nothing
 * to name). `marked` are the keys of the components the agent named itself: they keep name and build, their inputs get names. The answer goes to `finishedSplitOf`, with this result. `options` are those of `splitComponentFilesOf`.
 */
export function splitOf(page, options = {}) {
  const source = signalStateOf(page);
  const plain = splitWithClassOf(source, options);
  const files = filledOf({ ...plain.files, ...knownFilesOf(recordsOf(plain)) });

  const names = markedNamesIn(source.html);
  const marked = new Set(
    plain.components.filter(({ name }) => names.has(name) && !isUnnamed(name)).map(({ id }) => `components/${id}`),
  );

  return {
    source,
    options,
    plain,
    files,
    marked,
    ...listsOf(files),
    prompt: namesPromptOf({ files: plain.files, marked, takenNames: options.takenNames }),
  };
}

/**
 * The `split` of `splitOf` with the `answer` of an agent, `{ names, same }`: first the components it calls one thing become one,
 * then the names count. What is wrong in it is left out alone (`skipped`, `unjoined`), without a good answer `files` are those of `split`.
 * A Baustein whose key is in `kept` keeps its id and its name and joins nothing, one in `closed` keeps its inputs too; `beside` as in `renamedSplitOf`.
 * `renamed` maps each key of `split` that changed: a Baustein to its id now, `components/<id>.<input>` to the input now, `components/<id>.<input>.<word>` to the word of a state now, or
 * to null when no single input of a joined component stands for it.
 */
export function finishedSplitOf(split, answer, { kept = new Set(), closed = new Set(), beside = {} } = {}) {
  const isKept = ([key]) => kept.has(key) || closed.has(key.split('.')[0]);
  const { split: base, joined, unjoined } = joinedSplitOf(split, answer?.same, kept);
  const headOf = headsOf(joined);
  const inputs = joined.length ? inputsAfter(split.plain.files, base.files, headOf) : null;
  const targetOf = (key) => {
    if (!inputs) return key;
    if (!key.includes('.')) return headOf(key);
    const [block, own, ...word] = key.split('.');
    const input = inputs.get(`${block}.${own}`) ?? null;

    return input === null ? null : [headOf(block), input, ...word].join('.');
  };
  const given = answer?.names && typeof answer.names === 'object' && !Array.isArray(answer.names) ? answer.names : {};
  const isMarked = ([key]) => split.marked.has(key);
  const entries = Object.entries(given);
  const { names, askedBy, skipped } = namesAfter(
    Object.fromEntries(entries.filter((entry) => !isMarked(entry) && !isKept(entry))),
    targetOf,
  );
  skipped.push(...entries.filter(isMarked).map(([key]) => ({ key, reason: MARKED })));
  skipped.push(...entries.filter((entry) => !isMarked(entry) && isKept(entry)).map(([key]) => ({ key, reason: KEPT })));
  let named = { files: base.files, beside: {}, renamed: {}, skipped: [] };
  try {
    const taken = takenOf(split.options);
    const standIns = Object.fromEntries(Object.entries(standInsOf(base.files)).filter((entry) => !isKept(entry)));
    named = renamedSplitOf(base.files, { names: { ...standIns, ...names } }, { taken, beside });
    const refused = named.skipped.filter(({ key }) => key in names && key in standIns);
    if (refused.length) {
      const kept = Object.fromEntries(refused.map(({ key }) => [key, standIns[key]]));
      const again = renamedSplitOf(base.files, { names: { ...standIns, ...names, ...kept } }, { taken, beside });
      named = { ...again, skipped: [...again.skipped.filter(({ key }) => !(key in kept)), ...refused] };
    }
  } catch (error) {
    skipped.push({ key: 'names', reason: error.message });
  }
  const { renamed } = named;
  const records = recordsOf(base).map((one) => ({
    ...one,
    id: renamed[`components/${one.id}`] ?? one.id,
    slots: one.slots.map((slot) => {
      const key = `components/${one.id}.${slot.name}`;
      const wordOf = (word) => renamed[`${key}.${word}`] ?? word;
      const words =
        slot.type === 'state'
          ? {
              options: slot.options.map(wordOf),
              flags: slot.flags.map((flag) => ({ ...flag, word: wordOf(flag.word) })),
            }
          : {};

      return { ...slot, ...words, name: renamed[key] ?? slot.name };
    }),
  }));
  const files = filledOf({ ...named.files, ...knownFilesOf(records) });
  const changes = bausteineOf(split.plain.files).flatMap(({ key, id, inputs: own, states }) => {
    const head = headOf(key);
    const next = renamed[head] ?? head.split('/')[1];

    return [
      ...(next === id ? [] : [[key, next]]),
      ...own.flatMap((input) => {
        const target = targetOf(`${key}.${input}`);
        const name = target && (renamed[target] ?? target.slice(target.indexOf('.') + 1));

        return name === input ? [] : [[`${key}.${input}`, name]];
      }),
      ...states.flatMap(({ input, words }) =>
        words.flatMap((word) => {
          const name = renamed[targetOf(`${key}.${input}.${word}`)];

          return name ? [[`${key}.${input}.${word}`, name]] : [];
        }),
      ),
    ];
  });

  return {
    files,
    beside: named.beside,
    ...listsOf(files),
    renamed: Object.fromEntries(changes),
    joined,
    unjoined,
    skipped: [...skipped, ...named.skipped.map(({ key, reason }) => ({ key: askedBy.get(key) ?? key, reason }))],
  };
}
