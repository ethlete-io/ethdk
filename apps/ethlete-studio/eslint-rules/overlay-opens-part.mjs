import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const CHECKOUT = fileURLToPath(new URL('../../../', import.meta.url));
const DESIGN = resolve(CHECKOUT, '.ethlete/design/studio');
const APP = 'apps/ethlete-studio/src/app';
const IMPLEMENTS = /\bimplements\s*:\s*(?:\{[^{}]*?\bcomponent\s*:\s*)?(['"`])([^'"`\r\n]+)\1/gu;
const BASELINE = [
  {
    opener: 'design-parts/sketches/sketches.component.ts',
    file: 'design-parts/sketches/sketch-confirm.component.ts',
    component: 'SketchConfirmComponent',
  },
  {
    opener: 'design-parts/system-page/open-points-chip.component.ts',
    file: 'design-parts/system-page/open-points-popover.component.ts',
    component: 'OpenPointsPopoverComponent',
  },
];

const readImplementedFiles = () => {
  const implemented = new Set();

  for (const layer of ['foundations', 'components', 'elements', 'pages']) {
    const folder = resolve(DESIGN, layer);

    if (!existsSync(folder)) continue;

    for (const part of readdirSync(folder, { withFileTypes: true })) {
      const file = resolve(folder, part.name, `${part.name}.ts`);

      if (!part.isDirectory() || !existsSync(file)) continue;

      for (const [, , component] of readFileSync(file, 'utf8').matchAll(IMPLEMENTS))
        implemented.add(resolve(CHECKOUT, component));
    }
  }

  return implemented;
};

let implementedFiles;

const nameOf = (node) => (node?.type === 'Identifier' ? node.name : node?.value);

const componentOf = (node) => {
  while (
    node &&
    ['TSAsExpression', 'TSNonNullExpression', 'TSSatisfiesExpression', 'TSTypeAssertion'].includes(node.type)
  )
    node = node.expression;

  return node;
};

const memberNameOf = (node) =>
  node.type === 'MemberExpression' && (!node.computed || node.property.type === 'Literal')
    ? nameOf(node.property)
    : undefined;

const variableOf = (source, node) => {
  for (let scope = source.getScope(node); scope; scope = scope.upper) {
    const variable = scope.set.get(node.name);

    if (variable) return variable;
  }
};

const importedOf = (source, node) => {
  if (node?.type === 'Identifier') {
    const binding = variableOf(source, node)?.defs[0];

    if (binding?.type === 'ImportBinding' && binding.node.type !== 'ImportNamespaceSpecifier')
      return { file: binding.parent.source.value, name: nameOf(binding.node.imported) ?? node.name };
  }

  if (node?.type === 'MemberExpression' && node.object.type === 'Identifier') {
    const binding = variableOf(source, node.object)?.defs[0];
    const name = memberNameOf(node);

    if (binding?.type === 'ImportBinding' && binding.node.type === 'ImportNamespaceSpecifier' && name)
      return { file: binding.parent.source.value, name };
  }
};

const isOverlayInjection = (source, node) => {
  if (node?.type !== 'CallExpression') return false;

  const imported = importedOf(source, node.callee);

  return imported?.file === '@ethlete/components' && imported.name === 'injectOverlayManager';
};

const isOverlay = (source, node) => {
  if (isOverlayInjection(source, node)) return true;
  if (node.type === 'Identifier') {
    const binding = variableOf(source, node)?.defs[0];

    return binding?.type === 'Variable' && isOverlayInjection(source, binding.node.init);
  }

  if (node.type !== 'MemberExpression' || node.object.type !== 'ThisExpression') return false;

  const owner = source.getAncestors(node).findLast((ancestor) => ancestor.type === 'ClassBody');

  return owner?.body.some(
    (field) =>
      field.type === 'PropertyDefinition' &&
      nameOf(field.key) === memberNameOf(node) &&
      isOverlayInjection(source, field.value),
  );
};

const callerArgumentsOf = (source, parameter) => {
  if (parameter?.type !== 'Identifier') return null;

  const binding = variableOf(source, parameter)?.defs[0];

  if (binding?.type !== 'Parameter') return null;

  const fn = binding.node;
  const declaration = fn.parent;

  if (declaration.type !== 'VariableDeclarator' || declaration.id.type !== 'Identifier') return null;
  if (declaration.parent.parent.type === 'ExportNamedDeclaration') return null;

  const references = source.getDeclaredVariables(declaration)[0]?.references.filter((reference) => reference.isRead());

  if (!references?.length) return null;

  const calls = references.map(({ identifier }) => identifier.parent);

  if (calls.some((call, index) => call.type !== 'CallExpression' || call.callee !== references[index].identifier))
    return null;

  const index = fn.params.indexOf(binding.name);

  return calls.map((call) => ({ target: call.arguments[index], call }));
};

const componentFileOf = (opener, imported) => {
  if (!imported?.file.startsWith('.')) return null;

  const path = resolve(dirname(opener), imported.file);

  return /\.ts$/u.test(path) ? path : `${path.replace(/\.js$/u, '')}.ts`;
};

export const overlayOpensPart = {
  meta: {
    type: 'problem',
    docs: { description: 'Requires a design part for each component opened by the Studio overlay manager.' },
    schema: [],
    messages: {
      missingPart: 'Make a design part with `implements` for {{component}}.',
      dynamicComponent:
        'Pass a component imported from a file named by a design part with `implements` (got {{component}}).',
    },
  },
  create(context) {
    const source = context.sourceCode;
    const opener = relative(resolve(CHECKOUT, APP), context.filename).split(sep).join('/');
    const implemented = (implementedFiles ??= readImplementedFiles());

    const check = ({ target, call }) => {
      const imported = importedOf(source, componentOf(target));
      const file = componentFileOf(context.filename, imported);

      if (file && implemented.has(file)) return;
      if (
        BASELINE.some(
          (entry) =>
            entry.opener === opener &&
            entry.component === imported?.name &&
            file === resolve(CHECKOUT, APP, entry.file),
        )
      )
        return;

      context.report({
        node: target ?? call,
        messageId: imported ? 'missingPart' : 'dynamicComponent',
        data: { component: imported?.name ?? (target ? source.getText(target) : 'no argument') },
      });
    };

    return {
      CallExpression(call) {
        const callee = call.callee;

        if (memberNameOf(callee) !== 'open' || !isOverlay(source, callee.object)) return;

        const target = call.arguments[0];

        if (
          opener === 'design-harness/design-harness.component.ts' &&
          target?.type === 'TSAsExpression' &&
          target.expression.type === 'Identifier' &&
          target.expression.name === 'component' &&
          nameOf(source.getAncestors(call).findLast((ancestor) => ancestor.type === 'MethodDefinition')?.key) ===
            'openDialog'
        )
          return;

        for (const argument of callerArgumentsOf(source, componentOf(target)) ?? [{ target, call }]) check(argument);
      },
    };
  },
};
