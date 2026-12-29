import { ASTWithSource, Conditional, LiteralPrimitive, ParenthesizedExpression } from '@angular/compiler';
import ts from 'typescript';

const quoted = (text) => `'${text.replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'`;
const plainOf = (ast) =>
  ast instanceof ASTWithSource
    ? plainOf(ast.ast)
    : ast instanceof ParenthesizedExpression
      ? plainOf(ast.expression)
      : ast;

/** The literals of the words an input can be (`input<'a' | 'b'>()`), null for any other member. */
const literalsOf = ({ initializer }) => {
  if (!initializer || !ts.isCallExpression(initializer) || initializer.expression.getText() !== 'input') return null;
  if (initializer.arguments.length || initializer.typeArguments?.length !== 1) return null;
  const [type] = initializer.typeArguments;
  const literals = (ts.isUnionTypeNode(type) ? [...type.types] : [type]).map((one) =>
    ts.isLiteralTypeNode(one) && ts.isStringLiteral(one.literal) ? one.literal : null,
  );

  return literals.every(Boolean) ? literals : null;
};

/** Where `text` compares the input of its component with a word, null when it reads the input in any other way. */
const readsIn = (text, input, words) => {
  const reads = [...text.matchAll(new RegExp(`(?<![\\w$.'])${input}\\b`, 'gu'))];
  const spots = reads.map(({ index }) => {
    const lead = `${input}() === `;
    const word = words.find((one) => text.startsWith(lead + quoted(one), index));
    const from = index + lead.length;

    return word === undefined ? null : { word, from, to: from + quoted(word).length, isQuoted: true };
  });

  return spots.every(Boolean) ? spots : null;
};

/** The same for the look a component has at its own tag: its decorator writes that as one template text. */
const hostReadsIn = (member, input, words) => {
  const spots = [];
  const visit = (node) => {
    if (ts.isNoSubstitutionTemplateLiteral(node)) {
      const at = node.getStart();
      const reads = readsIn(node.getText(), input, words);
      spots.push(...(reads?.map((spot) => ({ ...spot, from: at + spot.from, to: at + spot.to })) ?? [null]));
    }
    ts.forEachChild(node, visit);
  };
  for (const decorator of ts.getDecorators(member.parent) ?? []) visit(decorator);

  return spots.every(Boolean) ? spots : null;
};

/** Where a place gives the input a word, null when it can give anything that is not written there. */
const givenIn = (html, { value, valueSpan }, words) => {
  if (typeof value === 'string') {
    const from = valueSpan?.start.offset;

    return words.includes(value) && html.startsWith(value, from)
      ? [{ word: value, from, to: from + value.length, isQuoted: false }]
      : null;
  }
  const spots = [];
  for (let ast = plainOf(value); ; ast = plainOf(ast.falseExp)) {
    if (ast instanceof LiteralPrimitive && (ast.value === undefined || ast.value === null)) return spots;
    const last = ast instanceof Conditional ? plainOf(ast.trueExp) : ast;
    if (!(last instanceof LiteralPrimitive) || !words.includes(last.value)) return null;
    const { start: from, end: to } = last.sourceSpan;
    if (html.slice(from, to) !== quoted(last.value)) return null;
    spots.push({ word: last.value, from, to, isQuoted: true });
    if (last === ast) return spots;
  }
};

/**
 * The states of a component: `[{ input, words, spots }]` for each input that is one of a few words, where Studio knows every
 * `{ path, word, from, to, isQuoted }` that writes one. An input whose words come from the data is none: they are content.
 */
export const statesOfComponent = ({ files, base, members, places, givenAt }) =>
  members.flatMap((member) => {
    const literals = member.name && literalsOf(member);
    if (!literals) return [];
    const input = member.name.getText();
    const words = literals.map(({ text }) => text);
    const [html, source] = [`${base}.html`, `${base}.component.ts`];
    if (new RegExp(`this\\.${input}\\b`, 'u').test(files[source])) return [];
    const reads = readsIn(files[html] ?? '', input, words);
    const hostReads = hostReadsIn(member, input, words);
    const given = places.map(({ path, element }) => {
      const one = givenAt(element, input);
      if (!one) return [];

      return one.handler ? null : givenIn(files[path], one, words)?.map((spot) => ({ ...spot, path }));
    });
    if (!reads || !hostReads || !(reads.length + hostReads.length) || !given.every(Boolean)) return [];
    const declared = literals.map((literal) => ({
      path: source,
      word: literal.text,
      from: literal.getStart(),
      to: literal.getEnd(),
      isQuoted: true,
    }));

    const read = [
      ...reads.map((spot) => ({ ...spot, path: html })),
      ...hostReads.map((spot) => ({ ...spot, path: source })),
    ];

    return [{ input, words, spots: [...declared, ...read, ...given.flat()] }];
  });

/** The edits that write the words of `names` (old to new) at the `spots` in `path`. */
export const wordEditsIn = (path, { spots }, names) =>
  spots
    .filter((spot) => spot.path === path && names.has(spot.word))
    .map(({ word, from, to, isQuoted }) => ({ from, to, text: isQuoted ? `'${names.get(word)}'` : names.get(word) }));
