import ts from 'typescript';
import { classOf } from './split-class.mjs';

const RUNS_ALONE = /^(?:effect|afterRenderEffect|afterNextRender|afterEveryRender|setInterval|setTimeout)$/u;
const LIFECYCLE = /^ng(?:OnInit|OnDestroy|DoCheck|After\w+)$/u;
const QUERIES = new Set(['viewChild', 'viewChildren', 'ViewChild', 'ViewChildren']);

const walk = (node, visit) => {
  visit(node);
  ts.forEachChild(node, (child) => walk(child, visit));
};

const factsOf = (node) => {
  const members = new Set();
  const names = new Set();
  const calls = [];
  walk(node, (child) => {
    if (ts.isPropertyAccessExpression(child) && child.expression.kind === ts.SyntaxKind.ThisKeyword)
      members.add(child.name.text);
    if (ts.isIdentifier(child)) names.add(child.text);
    if (ts.isCallExpression(child)) calls.push(child);
  });

  return { members, names, calls };
};

const calleeOf = ({ expression }) =>
  (ts.isPropertyAccessExpression(expression) && ts.isIdentifier(expression.expression)
    ? expression.expression
    : expression
  ).getText();

/** Whether a view query of the node looks for an element or Baustein that is not on the page: an optional or plural query by `#ref` only finds nothing then. */
const missesTarget = ({ calls }, isMissing) =>
  calls.some((call) => {
    const callee = calleeOf(call);
    const [target] = call.arguments;
    if (!QUERIES.has(callee) || !target) return false;
    if (!ts.isStringLiteralLike(target)) return isMissing(target.getText());

    return call.expression.getText().endsWith('.required') && isMissing(target.text);
  });

const readSource = (source) => {
  const file = ts.createSourceFile('page.component.ts', source ?? '', ts.ScriptTarget.Latest, true);
  const declared = classOf(file);
  const constructor = declared?.members.find(ts.isConstructorDeclaration);
  const nodeOf = (node) => ({ node, text: node.getFullText().trim(), ...factsOf(node) });

  return {
    base: declared?.heritageClauses?.find(({ token }) => token === ts.SyntaxKind.ExtendsKeyword)?.getText() ?? '',
    members: (declared?.members ?? [])
      .filter((node) => node !== constructor && node.name)
      .map((node) => ({ ...nodeOf(node), name: node.name.text ?? node.name.getText() })),
    statements: (constructor?.body?.statements ?? []).map(nodeOf),
    imports: file.statements.filter(ts.isImportDeclaration).map((node) => ({
      text: node.getText(),
      names: (/^import\s+(?:type\s+)?([^'"]*?)\s*from/u.exec(node.getText())?.[1] ?? '').match(/[\w$]+/gu) ?? [],
    })),
    helpers: file.statements
      .filter((node) => !ts.isImportDeclaration(node) && node !== declared)
      .map((node) => ({
        ...nodeOf(node),
        declares: ts.isVariableStatement(node)
          ? node.declarationList.declarations.map(({ name }) => name.getText())
          : [node.name?.text].filter(Boolean),
      })),
  };
};

/** The names of the members of the class in `source`. */
export const memberNamesOf = (source) => new Set(readSource(source).members.map(({ name }) => name));

/** The text of every class that `source` declares, a second one beside the page's (a dialog's component) too. */
export const classTextsOf = (source) =>
  ts
    .createSourceFile('page.component.ts', source, ts.ScriptTarget.Latest, true)
    .statements.filter(ts.isClassDeclaration)
    .map((node) => node.getText());

const runsAlone = ({ node, name, calls }) =>
  LIFECYCLE.test(name) ||
  Boolean(ts.canHaveDecorators(node) && ts.getDecorators(node)?.length) ||
  (ts.isPropertyDeclaration(node) &&
    calls.some((call) => RUNS_ALONE.test(calleeOf(call)) || /\.subscribe$/u.test(call.expression.getText())));

/** The names of the class members that need something that is not on the page, directly or through another member. */
export const missingMembersOf = (source, isMissing) => {
  const { members } = readSource(source);
  const missing = new Set(members.filter((member) => missesTarget(member, isMissing)).map(({ name }) => name));
  for (let size = -1; size < missing.size;) {
    size = missing.size;
    for (const { name, members: read } of members) if ([...read].some((other) => missing.has(other))) missing.add(name);
  }

  return missing;
};

/**
 * The class of a further page: of the start page's class `frame` only the members `needed` names, what those read and
 * what works on them by itself (constructor statements, lifecycle methods, effects), then the whole class `content`.
 * Throws when both declare one name differently.
 */
export const furtherClassOf = ({ frame, content = null, needed, missing }) => {
  const start = readSource(frame);
  const own = readSource(content);
  if (own.base) throw new Error('content.component.ts: die Klasse darf keine andere erweitern');
  const names = new Set(needed);
  const kept = new Set();
  const isUsable = ({ members }) => ![...members].some((name) => missing.has(name));
  for (let size = -1; size < names.size + kept.size;) {
    size = names.size + kept.size;
    const units = [...start.members, ...start.statements];
    for (const unit of units) {
      if (kept.has(unit) || missing.has(unit.name) || !isUsable(unit)) continue;
      const touches = [...unit.members].some((name) => names.has(name));
      const isStatement = unit.name === undefined;
      const declares =
        isStatement && ts.isVariableStatement(unit.node)
          ? unit.node.declarationList.declarations.map(({ name }) => name.getText())
          : [];
      const isRead = declares.some((name) =>
        start.statements.some((other) => other !== unit && kept.has(other) && other.names.has(name)),
      );
      if (!names.has(unit.name) && !isRead && !(touches && (isStatement || runsAlone(unit)))) continue;
      kept.add(unit);
      for (const name of unit.members) names.add(name);
    }
  }
  const members = start.members.filter((member) => kept.has(member));
  const statements = start.statements.filter((statement) => kept.has(statement));
  const used = new Set([...members, ...statements].flatMap((unit) => [...unit.names]));
  for (const name of start.base.match(/[\w$]+/gu) ?? []) used.add(name);
  const helpers = new Set();
  for (let size = -1; size < helpers.size;) {
    size = helpers.size;
    for (const helper of start.helpers) {
      if (!helper.declares.some((name) => used.has(name))) continue;
      helpers.add(helper);
      for (const name of helper.names) used.add(name);
    }
  }
  const merged = (first, second, namesOf) => {
    const texts = new Map(first.flatMap((unit) => namesOf(unit).map((name) => [name, unit.text])));
    const added = second.filter((unit) => {
      const clash = namesOf(unit).find((name) => texts.has(name));
      if (clash && texts.get(clash) !== unit.text)
        throw new Error(
          `content.component.ts: "${clash}" gibt es schon im Rahmen der Startseite, nimm einen anderen Namen`,
        );

      return !clash;
    });

    return [...first, ...added].map(({ text }) => text);
  };
  const body = merged(members, own.members, ({ name }) => [name]);
  const blocks = [statements, own.statements]
    .filter((list) => list.length)
    .map((list) => `{\n${list.map(({ text }) => text).join('\n')}\n}`);
  const constructor = blocks.length
    ? [`constructor() {\n${[...(start.base ? ['super();'] : []), ...blocks].join('\n')}\n}`]
    : [];
  const imports = [
    ...start.imports
      .filter((statement) => statement.names.some((name) => used.has(name)))
      .map(({ text }) => text.replace(/(['"])\.\//u, '$1../start/')),
    ...own.imports.map(({ text }) => text),
  ];

  return [
    ...new Set(imports),
    `export class Page ${start.base ? `${start.base} ` : ''}{`,
    ...body.slice(0, members.length),
    ...constructor,
    ...body.slice(members.length),
    '}',
    ...merged(
      [...start.helpers].filter((helper) => helpers.has(helper)),
      own.helpers,
      ({ declares }) => declares,
    ),
    '',
  ].join('\n');
};
