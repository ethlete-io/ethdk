import { posix } from 'node:path';
import {
  BindingType,
  CombinedRecursiveAstVisitor,
  DomElementSchemaRegistry,
  ImplicitReceiver,
  parseTemplate,
  ThisReceiver,
  tmplAstVisitAll,
} from '@angular/compiler';
import ts from 'typescript';
import { designClassOf } from './design-component.mjs';
import { pageIdOf } from './page.mjs';
import { sdkRowsOf } from './sdk-hosts.mjs';
import { classOf } from './split-class.mjs';
import { statesOfComponent, wordEditsIn } from './state-words.mjs';
import { HTML_TAGS } from './tag-name.mjs';

const BAUSTEIN_FILE = /^(elements|components)\/([^/]+)\/\2(\.[^/]+)$/u;
const VARIANT_FILE = /^(elements|components)\/([^/]+)\/\2-round-\d+\/[^/]+(?<!\.drawings)\.html$/u;
const MARK = /studio-(element|component)-([a-z0-9]+(?:-[a-z0-9]+)*)(?![\w-])/gu;
const LABEL_LENGTH = 40;
const HOST_READ = /(?<![\w$.'])([\w$]+)\(\) === '/gu;
const INPUT = /^[a-z][A-Za-z0-9]*$/u;
const NO_NAME = /^(?:studio-|data-|aria-|on|class$|style$|role$|href$|id$|type$|name$|src$|tabindex$)/u;
const NO_WORD = /['"`\\<>{}&]/u;

const schema = new DomElementSchemaRegistry();
// Angular writes a static input on its host too, and an output beside a DOM event of its name would answer both.
const hostNamesOf = (tags) =>
  new Set([
    ...tags
      .flatMap((tag) => [...schema.allKnownAttributesOfElement(tag), ...schema.allKnownEventsOfElement(tag)])
      .map((name) => name.toLowerCase()),
    ...['capture', 'char', 'fetchpriority', 'is', 'list', 'role'],
  ]);
const HOST_NAMES = hostNamesOf([...HTML_TAGS]);
// Only `body` has it, and no Baustein stands on that.
HOST_NAMES.delete('text');

export const escaped = (text) =>
  text.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('{', '&#123;');
const classSuffixOf = (kind, id) => designClassOf([kind, id]).className.slice('Design'.length);
const cleanedOf = (name) => (typeof name === 'string' ? name.normalize('NFC').replace(/\s+/gu, ' ').trim() : '');
const isKeyword = (name) => ts.identifierToKeywordKind(ts.factory.createIdentifier(name)) !== undefined;

const inputNameOf = (name) =>
  pageIdOf(cleanedOf(name).replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2')).replace(/-([a-z0-9])/gu, (_, letter) =>
    letter.toUpperCase(),
  );

const sourceOf = (path, text) => ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);

/** `text` with each of `edits` (`{ from, to, text }`) put in; they must not overlap. */
export const editedOf = (text, edits) => {
  const all = new Map(edits.map((edit) => [edit.from, edit]));
  let out = '';
  let at = 0;
  for (const edit of [...all.values()].sort((a, b) => a.from - b.from)) {
    out += text.slice(at, edit.from) + edit.text;
    at = edit.to;
  }

  return out + text.slice(at);
};

/** The elements of a template that place a Baustein, its expressions with their place in the text, and the names it declares. */
const readTemplate = (html, path) => {
  const { nodes, errors } = parseTemplate(html, path, { preserveWhitespaces: true });
  if (errors?.length) throw new Error(errors.map(String).join('\n'));
  const places = [];
  const expressions = [];
  const declared = new Set();
  let current = null;
  let loops = 0;
  const inExpression = (value, span, visit) => {
    if (value?.source === undefined || !span) return visit();
    current = { source: value.source, from: span.start.offset, to: span.end.offset, reads: [] };
    expressions.push(current);
    visit();
    current = null;
  };
  tmplAstVisitAll(
    new (class extends CombinedRecursiveAstVisitor {
      visitElement(element) {
        for (const { name } of element.attributes)
          for (const [, kind, id] of name.matchAll(MARK)) places.push({ kind, id, element, path, isInLoop: loops > 0 });
        super.visitElement(element);
      }
      visitForLoopBlock(block) {
        loops++;
        super.visitForLoopBlock(block);
        loops--;
      }
      visitTemplate(template) {
        const own = sdkRowsOf(template) ? 1 : 0;
        loops += own;
        super.visitTemplate(template);
        loops -= own;
      }
      visitBoundAttribute(input) {
        inExpression(input.value, input.valueSpan, () => super.visitBoundAttribute(input));
      }
      visitBoundEvent(event) {
        inExpression(event.handler, event.handlerSpan, () => super.visitBoundEvent(event));
      }
      visitReference({ name }) {
        declared.add(name);
      }
      visitVariable({ name }) {
        declared.add(name);
      }
      visitLetDeclaration(node) {
        declared.add(node.name);
        super.visitLetDeclaration(node);
      }
      visitArrowFunction(ast, context) {
        for (const { name } of ast.parameters) declared.add(name);
        super.visitArrowFunction(ast, context);
      }
      visitPropertyRead(ast, context) {
        if (ast.receiver instanceof ImplicitReceiver || ast.receiver instanceof ThisReceiver) {
          const read = { name: ast.name, from: ast.nameSpan.start, to: ast.nameSpan.end };
          if (current) current.reads.push(read);
          else expressions.push({ source: null, reads: [read] });
        }
        super.visitPropertyRead(ast, context);
      }
    })(),
    nodes,
  );

  return { places, expressions, declared };
};

/** Whether Studio can read the template `html`. */
export const isReadable = (html) => {
  try {
    return Boolean(readTemplate(html, 'template.html'));
  } catch {
    return false;
  }
};

/** The edits that rename what a template reads from its class, null where a read cannot be found in the text. */
const readEditsOf = (html, { expressions }, names) => {
  const edits = [];
  for (const { source, from, to, reads } of expressions) {
    const isAt = (text, base) => reads.every((read) => text.slice(read.from - base, read.to - base) === read.name);
    const named = (base) =>
      reads
        .filter(({ name }) => names.has(name))
        .map((read) => ({ from: read.from - base, to: read.to - base, text: names.get(read.name) }));
    if (isAt(html, 0)) edits.push(...named(0));
    // The offsets count an entity such as `&quot;` as the one character it stands for.
    else if (source !== null && isAt(source, from)) {
      if (named(from).length) edits.push({ from, to, text: escaped(editedOf(source, named(from))) });
    } else return null;
  }

  return edits;
};

/** `html` with what it reads from its class under the names of `names` (`Map` of old to new). Throws where it declares such a name itself or a read cannot be found in the text. */
export const templateWithReadsNamed = (html, names) => {
  const template = readTemplate(html, 'template.html');
  const own = [...names.keys()].find((name) => template.declared.has(name));
  if (own)
    throw new Error(`"${own}" heißt hier der Datensatz und eine Zeile oder Variable der Vorlage: benenne sie um`);
  const edits = readEditsOf(html, template, names);
  if (!edits) throw new Error(`Studio kann ${[...names.keys()].join(', ')} in der Vorlage nicht umbenennen`);

  return editedOf(html, edits);
};

const isInput = ({ type }) => type === undefined || type === BindingType.Property || type === BindingType.TwoWay;
/** What stands on a tag: its attributes, input bindings and output bindings. */
export const givenOn = ({ attributes, inputs, outputs }) => [...attributes, ...inputs.filter(isInput), ...outputs];
/** The name of something from `givenOn` as it is written. */
export const spanTextOf = ({ keySpan }) => keySpan?.toString() ?? '';

const membersOf = (path, source) => (source && classOf(sourceOf(path, source))?.members) ?? [];
const memberNamesOf = (members) => members.flatMap((member) => (member.name ? [member.name.getText()] : []));

/** The states of a component whose words can change in each of its open rounds too, with what those write; `taken` are the words only a round has. */
const statesInRounds = (states, variants, files) =>
  states.flatMap((state) => {
    const inRounds = variants.map(({ base, members, template }) => {
      const isUsed =
        memberNamesOf(members).includes(state.input) ||
        template.expressions.some(({ reads }) => reads.some(({ name }) => name === state.input));
      if (!isUsed) return { words: [], spots: [] };

      return statesOfComponent({ files, base, members, places: [] }).find(({ input }) => input === state.input);
    });
    if (!inRounds.every(Boolean)) return [];
    const taken = inRounds.flatMap(({ words }) => words).filter((word) => !state.words.includes(word));

    return [{ ...state, spots: [...state.spots, ...inRounds.flatMap(({ spots }) => spots)], taken }];
  });

/** The Bausteine a split wrote into `files`: each with the `key` an answer names it by, its label, tag, `html`, `inputs`, those of them that are `states` (see `statesOfComponent`) and the `places` (`{ path, element, isInLoop }`) its tag stands at. With `beside`, files of the product outside the split, their places count too, and `variants` are the templates of its open rounds. */
export const bausteineOf = (files, beside = {}) => {
  const all = { ...beside, ...files };
  const templates = new Map(
    Object.entries(all)
      .filter(([path]) => path.endsWith('.html'))
      .map(([path, html]) => [path, readTemplate(html, path)]),
  );
  const places = [...templates.values()].flatMap((template) => template.places);

  return Object.keys(files).flatMap((path) => {
    const [, dir, id, ending] = BAUSTEIN_FILE.exec(path) ?? [];
    if (ending !== '.json') return [];
    const { name, tag } = JSON.parse(files[path]);
    const kind = dir.slice(0, -1);
    const base = `${dir}/${id}/${id}`;
    const source = files[`${base}.component.ts`];
    const members = membersOf(`${id}.ts`, source);
    const variants = Object.keys(beside).flatMap((one) => {
      const [, ownDir, ownId] = VARIANT_FILE.exec(one) ?? [];
      if (ownDir !== dir || ownId !== id) return [];
      const variantBase = one.slice(0, -'.html'.length);
      const code = `${variantBase}.component.ts`;

      return [
        { base: variantBase, html: beside[one], template: templates.get(one), members: membersOf(code, beside[code]) },
      ];
    });
    const own = places.filter((place) => place.kind === kind && place.id === id);
    const givenAt = (element, input) => givenOn(element).find((one) => spanTextOf(one) === input);

    return [
      {
        key: `${dir}/${id}`,
        kind,
        id,
        base,
        name,
        tag,
        html: files[`${base}.html`],
        template: templates.get(`${base}.html`),
        inputs: kind === 'component' ? memberNamesOf(members) : [],
        states:
          kind === 'component'
            ? statesInRounds(statesOfComponent({ files: all, base, members, places: own, givenAt }), variants, all)
            : [],
        places: own,
        variants,
      },
    ];
  });
};

/** A word Studio gave a look by number. */
export const LOOK_WORD = /^aussehen-\d+$/u;

/** Where a component of `bausteine` has each word of its state `input`: the labels of the Bausteine it stands in there, and the texts it gets there. */
export const wordPlacesOf = ({ places }, { input, words }, bausteine) =>
  words.map((word) => {
    const at = places.filter(({ element }) =>
      givenOn(element).some(
        (one) => spanTextOf(one) === input && (one.value === word || Boolean(one.value?.source?.includes(`'${word}'`))),
      ),
    );
    const labels = at.flatMap(({ path }) => bausteine.find(({ base }) => path === `${base}.html`)?.name ?? []);
    const texts = at.flatMap(({ element }) =>
      element.attributes.filter((one) => one.value.trim() && spanTextOf(one) !== input && !NO_NAME.test(one.name)),
    );

    return { word, labels: [...new Set(labels)], texts: [...new Set(texts.map(({ value }) => cleanedOf(value)))] };
  });

/** A name for each word that Studio numbered: the one place that has it, else a text only it comes with, else a letter. */
export const lookWordsOf = (baustein, state, bausteine) => {
  const all = wordPlacesOf(baustein, state, bausteine);
  const used = new Set(state.words.map((word) => word.toLowerCase()));
  const isFree = (name) => name.length <= LABEL_LENGTH && !NO_WORD.test(name) && !used.has(name.toLowerCase());
  const onlyIn = (kind, own) =>
    own[kind].filter((name) => isFree(name) && all.every((other) => other === own || !other[kind].includes(name)));

  return all.flatMap((own, index) => {
    if (!LOOK_WORD.test(own.word)) return [];
    const label = own.labels.length === 1 ? onlyIn('labels', own)[0] : undefined;
    const name = label ?? onlyIn('texts', own)[0] ?? `Aussehen ${String.fromCodePoint(65 + (index % 26))}`;
    used.add(name.toLowerCase());

    return [[own.word, name]];
  });
};

/** The `entries` (`{ own, next }`: the names a thing has now, and the one it gets) that can stand together beside the names in `used`; a name one entry gives up is free for another. */
const settledOf = (entries, things, used, skip) => {
  let left = entries;
  for (;;) {
    const moving = new Set(left.map(({ thing }) => thing));
    const inUse = new Set([...used, ...things.filter(({ thing }) => !moving.has(thing)).flatMap(({ own }) => own)]);
    const clash = left.find(
      ({ next }, index) => inUse.has(next) || left.slice(0, index).some((other) => other.next === next),
    );
    if (!clash) return left;
    skip(clash.key, 'the name is in use');
    left = left.filter((entry) => entry !== clash);
  }
};

const inputEntriesOf = (baustein, entries, skip) => {
  const { inputs, places } = baustein;
  const templates = [baustein, ...baustein.variants];
  if (!entries.length) return new Map();
  const own = new Set(inputs);
  if (!templates.every(({ html, template }) => readEditsOf(html, template, new Map()))) {
    for (const { key } of entries) skip(key, 'its template cannot be edited');

    return new Map();
  }
  const others = [
    ...templates.flatMap(({ template }) => [
      ...template.declared,
      ...template.expressions.flatMap(({ reads }) => reads.map(({ name }) => name)),
    ]),
    ...baustein.variants.flatMap(({ members }) => memberNamesOf(members)),
    ...places.flatMap(({ element }) => [
      ...givenOn(element).map(spanTextOf),
      ...element.references.map((one) => one.name),
    ]),
  ].filter((name) => !own.has(name));
  const isSdkHost = places.some(({ element }) => element.attributes.some(({ name }) => /^et(?:-|[A-Z])/u.test(name)));
  const hostNames = isSdkHost ? HOST_NAMES : hostNamesOf([baustein.tag]);
  const valid = entries.flatMap(({ key, input, name }) => {
    const next = inputNameOf(name);
    const reason = templates.some(({ template }) => template.declared.has(input))
      ? 'the template declares its name too'
      : !INPUT.test(next) || next.length > LABEL_LENGTH
        ? 'no valid name'
        : isKeyword(next) || hostNames.has(next.toLowerCase())
          ? 'a name of the language or of HTML'
          : null;
    if (reason) skip(key, reason);

    return reason ? [] : [{ key, thing: input, next: next.toLowerCase(), written: next }];
  });
  const settled = settledOf(
    valid,
    inputs.map((input) => ({ thing: input, own: [input.toLowerCase()] })),
    others.map((name) => name.toLowerCase()),
    skip,
  );

  return new Map(settled.map(({ thing, written }) => [thing, written]));
};

/** The new words of a component's states, by input. */
const wordEntriesOf = ({ states }, entries, skip) =>
  new Map(
    states.map(({ input, words, taken }) => {
      const valid = entries.flatMap(({ key, input: own, word, name }) => {
        if (own !== input) return [];
        const next = cleanedOf(name);
        const isValid = next && next.length <= LABEL_LENGTH && !NO_WORD.test(next);
        if (!isValid) skip(key, 'no valid name');

        return isValid ? [{ key, thing: word, next: next.toLowerCase(), written: next }] : [];
      });
      const settled = settledOf(
        valid,
        words.map((word) => ({ thing: word, own: [word.toLowerCase()] })),
        taken.map((word) => word.toLowerCase()),
        skip,
      );

      return [input, new Map(settled.map(({ thing, written }) => [thing, written]))];
    }),
  );

const renamedSourceOf = (path, text, { idOf, classNames, inputs, nextPathOf, wordEdits }) => {
  const file = sourceOf(path, text);
  const edits = [...wordEdits];
  const put = (node, next) => edits.push({ from: node.getStart(file), to: node.getEnd(), text: next });
  const visit = (node) => {
    if (ts.isIdentifier(node) && classNames.has(node.text)) put(node, classNames.get(node.text));
    if (ts.isStringLiteralLike(node)) {
      const old = node.text;
      const folder = posix.dirname(path);
      const beside = posix.join(folder, old);
      let next = old.replace(MARK, (_, kind, id) => `studio-${kind}-${idOf(kind, id)}`);
      // Each read alone, since the words beside it have edits of their own.
      if (ts.isNoSubstitutionTemplateLiteral(node))
        for (const { index, 1: input } of node.getText(file).matchAll(HOST_READ))
          if (inputs.has(input)) {
            const from = node.getStart(file) + index;
            edits.push({ from, to: from + input.length, text: inputs.get(input) });
          }
      if (old.startsWith('.') && nextPathOf(beside) !== beside) {
        next = posix.relative(posix.dirname(nextPathOf(path)), nextPathOf(beside));
        if (!next.startsWith('.')) next = `./${next}`;
      }
      const quote = node.getText(file)[0];
      if (next !== old) put(node, `${quote}${next}${quote}`);
    }
    if (ts.isPropertyDeclaration(node) && node.parent === classOf(file) && inputs.has(node.name.getText()))
      put(node.name, inputs.get(node.name.getText()));
    if (
      ts.isPropertyAccessExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ThisKeyword &&
      inputs.has(node.name.text)
    )
      put(node.name, inputs.get(node.name.text));
    ts.forEachChild(node, visit);
  };
  visit(file);

  return editedOf(text, edits);
};

/**
 * The `files` of a split (see `splitComponentFilesOf`) with the names of `answer`, `{ names: { <key>: name } }`: a key is
 * `elements/<id>`, `components/<id>`, `components/<id>.<input>` or, for a word of a state, `components/<id>.<input>.<word>`. The name is the label, its ascii form the id. An entry that
 * names nothing known, gives no valid name or takes one in use is left out alone, `skipped` holds it as `{ key, reason }`;
 * `renamed` maps each key that got another id, input name or word to its new one. `taken` are ids the product uses besides these files.
 * `beside` are files of the product outside the split, by path: the returned `beside` holds those that change with a name, and a name one of them cannot take is left out.
 */
export function renamedSplitOf(files, answer, { taken = [], beside = {} } = {}) {
  const skipped = [];
  const skip = (key, reason) => skipped.push({ key, reason });
  const given = answer?.names;
  const names = given && typeof given === 'object' && !Array.isArray(given) ? Object.entries(given) : [];
  if (!names.length) return { files, beside: {}, renamed: {}, skipped };

  const bausteine = bausteineOf(files, beside);
  const isNameInCss = Object.entries(files).some(
    ([path, text]) => path.endsWith('.css') && text.includes('[data-name'),
  );
  const labels = [];
  const inputNames = new Map(bausteine.map((baustein) => [baustein, []]));
  const wordNames = new Map(bausteine.map((baustein) => [baustein, []]));
  for (const [key, name] of names) {
    const [, target, input, word] = /^([^.]*)(?:\.([^.]*)(?:\.(.*))?)?$/su.exec(key);
    const baustein = bausteine.find((one) => one.key === target);
    if (!baustein || (input !== undefined && !baustein.inputs.includes(input))) skip(key, 'nothing has this id');
    else if (word !== undefined) {
      if (baustein.states.some((state) => state.input === input && state.words.includes(word)))
        wordNames.get(baustein).push({ key, input, word, name });
      else skip(key, 'no state has this word');
    } else if (input !== undefined) inputNames.get(baustein).push({ key, input, name });
    else {
      const label = cleanedOf(name);
      const next = pageIdOf(label);
      if (!next || label.length > LABEL_LENGTH) skip(key, 'no valid name');
      else if (HTML_TAGS.has(next) || /^(?:et|ng|studio|split-place)-/u.test(next))
        skip(key, 'a name of HTML or the SDK');
      else if (baustein.kind === 'element' && isNameInCss) skip(key, 'the css reads its label');
      else labels.push({ key, thing: baustein, next, label });
    }
  }
  const standing = Object.values(files).flatMap((text) => [...text.matchAll(MARK)]);
  const settled = settledOf(
    labels,
    bausteine.map((one) => ({ thing: one, own: [one.id, pageIdOf(one.name)] })),
    [
      ...taken,
      ...standing
        .filter(([, kind, id]) => !bausteine.some((one) => one.kind === kind && one.id === id))
        .map(([, , id]) => id),
    ],
    skip,
  );
  const entryOf = new Map(settled.map((entry) => [entry.thing, entry]));
  const inputsOf = new Map(bausteine.map((one) => [one, inputEntriesOf(one, inputNames.get(one), skip)]));
  const wordsOf = new Map(bausteine.map((one) => [one, wordEntriesOf(one, wordNames.get(one), skip)]));
  const wordEditsOf = (path) =>
    bausteine.flatMap((one) =>
      one.states.flatMap((state) => wordEditsIn(path, state, wordsOf.get(one).get(state.input))),
    );

  const find = (kind, id) => bausteine.find((one) => one.kind === kind && one.id === id);
  const idOf = (kind, id) => entryOf.get(find(kind, id))?.next ?? id;
  const markOf = (text) => text.replace(MARK, (_, kind, id) => `studio-${kind}-${idOf(kind, id)}`);
  const nextPathOf = (path) =>
    path.replace(BAUSTEIN_FILE, (_, dir, id, ending) => {
      const next = idOf(dir.slice(0, -1), id);

      return `${dir}/${next}/${next}${ending}`;
    });
  const classNames = new Map();
  for (const [one, { next }] of entryOf) {
    const source = files[`${one.base}.component.ts`];
    const className = source && classOf(sourceOf(one.base, source))?.name?.text;
    const suffix = classSuffixOf(one.kind, one.id);
    if (className?.endsWith(suffix))
      classNames.set(className, className.slice(0, -suffix.length) + classSuffixOf(one.kind, next));
  }

  const placeEditsOf = ({ kind, id, element }) => {
    const baustein = find(kind, id);
    if (!baustein) return [];
    const entry = entryOf.get(baustein);
    const inputs = inputsOf.get(baustein);
    const edits = [];
    for (const one of givenOn(element)) {
      const text = spanTextOf(one);
      const at = { from: one.keySpan?.start.offset, to: one.keySpan?.end.offset };
      if (text === `studio-${kind}-${id}`) edits.push({ ...at, text: markOf(text) });
      else if (inputs.has(text)) edits.push({ ...at, text: inputs.get(text) });
    }
    const label = element.attributes.find(({ name }) => name === 'data-name');
    if (entry && label)
      edits.push({
        from: label.sourceSpan.start.offset,
        to: label.sourceSpan.end.offset,
        text: `data-name="${escaped(entry.label)}"`,
      });

    return edits;
  };
  const ownerOf = (path) =>
    bausteine.find(({ base, variants }) =>
      path in files ? path.startsWith(`${base}.`) : variants.some((one) => path.startsWith(`${one.base}.`)),
    );
  const textOf = (path, text) => {
    const owner = ownerOf(path);
    const inputs = inputsOf.get(owner) ?? new Map();
    if (path.endsWith('.json')) {
      const entry = entryOf.get(owner);

      return entry ? JSON.stringify({ ...JSON.parse(text), name: entry.label }) : text;
    }
    if (path.endsWith('.css')) return markOf(text);
    if (path.endsWith('.ts'))
      return renamedSourceOf(path, text, { idOf, classNames, inputs, nextPathOf, wordEdits: wordEditsOf(path) });
    if (!path.endsWith('.html')) return text;
    const template = (path in files && owner?.template) || readTemplate(text, path);

    return editedOf(text, [
      ...template.places.flatMap(placeEditsOf),
      ...wordEditsOf(path),
      ...(inputs.size ? readEditsOf(text, template, inputs) : []),
    ]);
  };

  return {
    files: Object.fromEntries(Object.entries(files).map(([path, text]) => [nextPathOf(path), textOf(path, text)])),
    beside: Object.fromEntries(
      Object.entries(beside)
        .map(([path, text]) => [path, textOf(path, text)])
        .filter(([path, text]) => text !== beside[path]),
    ),
    renamed: Object.fromEntries([
      ...settled.filter(({ thing, next }) => thing.id !== next).map(({ key, next }) => [key, next]),
      ...[...inputsOf].flatMap(([one, all]) =>
        [...all].filter(([input, next]) => input !== next).map(([input, next]) => [`${one.key}.${input}`, next]),
      ),
      ...[...wordsOf].flatMap(([one, all]) =>
        [...all].flatMap(([input, words]) =>
          [...words]
            .filter(([word, next]) => word !== next)
            .map(([word, next]) => [`${one.key}.${input}.${word}`, next]),
        ),
      ),
    ]),
    skipped,
  };
}
