import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  CombinedRecursiveAstVisitor,
  ImplicitReceiver,
  PropertyRead,
  SafePropertyRead,
  TmplAstRecursiveVisitor,
  tmplAstVisitAll,
} from '@angular/compiler';
import ts from 'typescript';
import { classOf } from './split-class.mjs';
import { parsedOnce } from './parsed-once.mjs';

export const HELD = 'studioHeld';
export const UNMET = 'studioUnmet';
export const SIGNAL = /^\(?([\w$]+)\(\)\)?$/u;
const MARK = /\$any\(\{ studioEmpty: '([\w$]+)', isKnown: (true|false) \}\)/gu;
const UNMET_LET = new RegExp(`@let ${UNMET}\\d+ = [\\s\\S]*?;\\n`, 'gu');
const NOTHING = [undefined, null, ''];

export const standInMarkOf = (name, isKnown) => `$any({ studioEmpty: '${name}', isKnown: ${isKnown} })`;

const nodesOf = (html) => parsedOnce(html, '', { preserveWhitespaces: true }).nodes;
const writtenOf = (value) => JSON.stringify(value).replaceAll('&', '\\u0026').replaceAll('<', '\\u003c');
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

const literalOf = (node) => {
  if (ts.isAsExpression(node) || ts.isSatisfiesExpression(node) || ts.isParenthesizedExpression(node))
    return literalOf(node.expression);
  if (ts.isStringLiteralLike(node)) return node.text;
  if (ts.isNumericLiteral(node)) return Number(node.text);
  if (node.kind === ts.SyntaxKind.TrueKeyword) return true;
  if (node.kind === ts.SyntaxKind.FalseKeyword) return false;
  if (node.kind === ts.SyntaxKind.NullKeyword) return null;
  if (ts.isArrayLiteralExpression(node)) return node.elements.map(literalOf).filter((value) => value !== undefined);
  if (!ts.isObjectLiteralExpression(node)) return undefined;

  return Object.fromEntries(
    node.properties.flatMap((one) => {
      const value = ts.isPropertyAssignment(one) && 'text' in one.name ? literalOf(one.initializer) : undefined;

      return value === undefined ? [] : [[one.name.text, value]];
    }),
  );
};

const listsIn = (source) => {
  const lists = [];
  const visit = (node) => {
    if (ts.isDecorator(node)) return;
    const value = literalOf(node);
    const rows = (Array.isArray(value) ? value : [value]).filter(isObject);
    if (rows.length) lists.push(rows);
    ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile('page.ts', source, ts.ScriptTarget.Latest, true));

  return lists;
};

export const dataListsIn = (folder) => {
  try {
    return readdirSync(join(folder, 'data'))
      .filter((name) => name.endsWith('.json'))
      .sort()
      .flatMap((name) => {
        try {
          const { rows } = JSON.parse(readFileSync(join(folder, 'data', name), 'utf8'));

          return Array.isArray(rows) ? [rows.filter(isObject)] : [];
        } catch {
          return [];
        }
      });
  } catch {
    return [];
  }
};

const isEmptyIn = (source, name) => {
  const file = ts.createSourceFile('page.ts', source, ts.ScriptTarget.Latest, true);
  const initializer = classOf(file)?.members.find((member) => member.name?.getText() === name)?.initializer;
  if (!initializer) return false;
  const isSignal = ts.isCallExpression(initializer) && initializer.expression.getText() === 'signal';
  const first = isSignal ? initializer.arguments[0] : initializer;
  if (!first || first.getText() === 'undefined') return true;
  const value = literalOf(first);

  return value === null || value === '' || value === false || (Array.isArray(value) && first.elements?.length === 0);
};

const readAt = (row, path) => path.reduce((value, key) => value?.[key], row);

const rowWith = (lists, paths) => {
  const has = (row, path) => !NOTHING.includes(readAt(row, path));
  const list = lists.find((rows) => paths.every((path) => rows.some((row) => has(row, path))));
  const countOf = (row) => paths.filter((path) => has(row, path)).length;

  return list?.reduce((best, row) => (countOf(row) > countOf(best) ? row : best));
};

const readsIn = (visit) => {
  const reads = [];
  const called = new Set();
  visit(
    new (class extends CombinedRecursiveAstVisitor {
      visitCall(call, context) {
        called.add(call.receiver);
        super.visitCall(call, context);
      }
      visitPropertyRead(read, context) {
        this.take(read);
        super.visitPropertyRead(read, context);
      }
      visitSafePropertyRead(read, context) {
        this.take(read);
        super.visitSafePropertyRead(read, context);
      }
      take(read) {
        const path = [];
        let at = read;
        while (at instanceof PropertyRead || at instanceof SafePropertyRead) {
          path.unshift(at.name);
          at = at.receiver;
        }
        if (!(at instanceof ImplicitReceiver)) return;
        const [name, ...members] = path;
        reads.push({ name, path: called.has(read) ? members.slice(0, -1) : members });
      }
    })(),
  );

  return reads;
};

const elementsIn = (html) => {
  const elements = [];
  tmplAstVisitAll(
    new (class extends TmplAstRecursiveVisitor {
      visitElement(element) {
        elements.push(element);
        super.visitElement(element);
      }
    })(),
    nodesOf(html),
  );

  return elements;
};

/**
 * What stands in where the page has no row or object for a use now: an object written in `sources` (the code on the way
 * to the use), else a row of `dataLists`, else the value one of the `others` gives the same of `fields`. `markup` holds
 * what the parts on the way read from their inputs. After `fill`, `given` holds the values taken from the others, and
 * `isUnfilled` tells that the use has nothing real.
 */
export const standInsOf = ({ sources, markup, dataLists, others, fields }) => {
  const given = {};
  let isUnfilled = false;
  let lists;
  const listsNow = () => (lists ??= [...sources.flatMap(listsIn), ...dataLists()]);
  const isEmpty = (text) => {
    const name = SIGNAL.exec(text)?.[1] ?? /^\(?([\w$]+)\)?$/u.exec(text)?.[1];

    return !!name && sources.some((source) => isEmptyIn(source, name));
  };
  const heldIn = (html) =>
    [...html.matchAll(new RegExp(`@let (${HELD}\\d+) = \\(([\\w$]+\\(\\))\\) \\|\\| .*\\n`, 'gu'))].reduce(
      (text, [line, name, signal]) => {
        const [before, after] = text.split(line);
        const call = new RegExp(`(?<![\\w$.])${signal.replace(/[$()]/gu, '\\$&')}`, 'gu');
        const isRead = new RegExp(`${call.source}(?:\\?\\.|["'])`, 'u').test(after.replace(UNMET_LET, ''));

        return isRead ? before + line + after.replace(call, name) : before + after;
      },
      html,
    );
  const pathsOf = (name, reads, elements) => {
    const own = reads.filter((read) => read.name === name && read.path.length).map(({ path }) => path);
    const handed = elements
      .flatMap(({ inputs }) => inputs)
      .filter(({ value }) => value.ast instanceof PropertyRead && value.ast.name === name)
      .flatMap((input) => [...markup.matchAll(new RegExp(`\\b${input.name}\\(\\)\\??\\.([\\w$]+)`, 'gu'))])
      .map(([, key]) => [key]);

    return [...own, ...handed];
  };
  const withOthers = (html, empty) => {
    const changes = elementsIn(html).flatMap((element) =>
      element.inputs.flatMap((input) => {
        const names = new Set(readsIn((visitor) => visitor.visit(input.value)).map(({ name }) => name));
        const missing = empty.filter(({ name }) => names.has(name));
        if (!missing.length || !input.valueSpan) return [];
        const isKnown = missing.some((one) => one.isKnown);
        const isUse = element.attributes.some(({ name }) => name === 'data-drawing');
        const other = isUse && others.map((use) => use.given[input.name]).find((one) => !NOTHING.includes(one?.value));
        if (isKnown && other) given[input.name] = other;
        else if (isKnown) isUnfilled = true;
        const isText = fields.some(({ key, kind }) => key === input.name && kind === 'text');
        if (!other && !(isUse && isText)) return [];
        const test = missing.map(({ name }) => `$any(${name})?.studioEmpty`).join(' || ');
        const value = writtenOf(other ? other.value : '').replaceAll('"', '&quot;');

        return [{ start: input.valueSpan.start.offset, end: input.valueSpan.end.offset, test, value }];
      }),
    );

    return changes
      .sort((a, b) => b.start - a.start)
      .reduce(
        (text, { start, end, test, value }) =>
          `${text.slice(0, start)}${test} ? ${value} : (${text.slice(start, end)})${text.slice(end)}`,
        html,
      );
  };
  const fill = (template) => {
    const html = heldIn(template);
    const marks = [...html.matchAll(MARK)].map(([mark, name, isKnown]) => ({
      mark,
      name,
      isKnown: isKnown === 'true',
    }));
    if (!marks.length) return html;
    const nodes = nodesOf(html.replace(UNMET_LET, ''));
    const reads = readsIn((visitor) => nodes.forEach((node) => visitor.visit(node)));
    const elements = elementsIn(html);
    const found = marks.map((one) => {
      const paths = pathsOf(one.name, reads, elements);

      return { ...one, row: paths.length ? rowWith(listsNow(), paths) : undefined };
    });
    const filled = withOthers(
      html,
      found.filter(({ row }) => !row),
    );

    return found.reduce(
      (text, { mark, row }) => (row ? text.replace(mark, () => `$any(${writtenOf(row)})`) : text),
      filled,
    );
  };

  return {
    isEmpty,
    fill,
    given,
    get isUnfilled() {
      return isUnfilled;
    },
  };
};
