import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import postcss, { type Rule } from 'postcss';
import { drawingUtilities } from './drawing-utilities.mts';

const designWith = (files: Record<string, string>) => {
  const root = mkdtempSync(join(tmpdir(), 'drawing-utilities-'));

  for (const [path, content] of Object.entries(files)) {
    mkdirSync(join(root, path, '..'), { recursive: true });
    writeFileSync(join(root, path), content);
  }

  return root;
};

const direction = (classes: string) =>
  `import { Component } from '@angular/core';\n@Component({ template: '<div class="${classes}"></div>' })\nexport default class DirectionComponent {}\n`;

const rulesOf = (css: string) => {
  const root = postcss.parse(css);
  const scoped = new Set<Rule>();
  const rules = new Map<string, { scoped: boolean; decls: Record<string, string> }>();

  root.walkAtRules('scope', (scope) => {
    if (scope.params === '([data-direction-root])') scope.walkRules((rule) => void scoped.add(rule));
  });
  root.walkRules((rule) => {
    const decls: Record<string, string> = {};

    rule.walkDecls((decl) => void (decls[decl.prop] = decl.value));
    rules.set(rule.selector, { scoped: scoped.has(rule), decls });
  });

  return rules;
};

test('a drawing utility takes its value from the foundation vars, scoped to the drawing root', async () => {
  const design = designWith({
    'tomflix/sketches/components-filmkarte/a/direction.component.ts': direction(
      'p-4 rounded-md bg-surface-background font-sans text-tone-on-fill bg-red-500',
    ),
  });

  try {
    const rules = rulesOf(await drawingUtilities(design).css());

    assert.deepEqual(rules.get('.p-4'), { scoped: true, decls: { padding: 'calc(var(--et-spacing, 0.4rem) * 4)' } });
    assert.deepEqual(rules.get('.rounded-md'), {
      scoped: true,
      decls: { 'border-radius': 'var(--et-radius-md, 0.6rem)' },
    });
    assert.deepEqual(rules.get('.bg-surface-background'), {
      scoped: true,
      decls: { 'background-color': 'var(--et-surface-background)' },
    });
    assert.deepEqual(rules.get('.font-sans'), { scoped: true, decls: { 'font-family': 'var(--et-font-family)' } });
    assert.deepEqual(rules.get('.text-tone-on-fill'), { scoped: true, decls: { color: 'var(--et-tone-on-fill)' } });
    assert.equal(rules.has('.bg-red-500'), false);
  } finally {
    rmSync(design, { recursive: true, force: true });
  }
});

test('@property and the properties layer stay at the top level', async () => {
  const design = designWith({ 'tomflix/components/card/direction.component.ts': direction('translate-x-2 shadow-md') });

  try {
    const root = postcss.parse(await drawingUtilities(design).css());
    const topLevel = root.nodes.flatMap((node) => (node.type === 'atrule' ? [`${node.name} ${node.params}`] : []));

    assert.ok(topLevel.includes('property --tw-translate-x'), topLevel.join('\n'));
    assert.ok(topLevel.includes('layer properties'), topLevel.join('\n'));
    root.walkAtRules('scope', (scope) =>
      scope.walkAtRules((inner) => assert.ok(!['property', 'keyframes'].includes(inner.name), inner.toString())),
    );
  } finally {
    rmSync(design, { recursive: true, force: true });
  }
});

test('a class added to a drawing later is in the next stylesheet', async () => {
  const design = designWith({ 'tomflix/components/card/direction.component.ts': direction('p-2') });

  try {
    const utilities = drawingUtilities(design);

    assert.equal(rulesOf(await utilities.css()).has('.gap-3'), false);
    writeFileSync(join(design, 'tomflix/components/card/direction.component.ts'), direction('p-2 gap-3'));
    assert.equal(await utilities.changed(), true);
    assert.equal(await utilities.changed(), false);
    assert.deepEqual(rulesOf(await utilities.css()).get('.gap-3')?.decls, {
      gap: 'calc(var(--et-spacing, 0.4rem) * 3)',
    });
  } finally {
    rmSync(design, { recursive: true, force: true });
  }
});

test('an interaction utility applies under data-et-force, also where the device cannot hover', async () => {
  const design = designWith({
    'tomflix/components/card/direction.component.ts': direction(
      'hover:bg-surface-tint focus-visible:p-2 active:p-3 group group-hover:p-1',
    ),
  });

  try {
    const css = await drawingUtilities(design).css();
    const rules = rulesOf(css);

    assert.deepEqual(
      rules.get('.hover\\:bg-surface-tint:is(:hover, [data-et-force~="hover"], [data-et-force~="active"])'),
      { scoped: true, decls: { 'background-color': 'var(--et-surface-tint)' } },
    );
    assert.ok(rules.has('.focus-visible\\:p-2:is(:focus-visible, [data-et-force~="focus-visible"])'), css);
    assert.ok(rules.has('.active\\:p-3:is(:active, [data-et-force~="active"])'), css);
    assert.ok(
      rules.has(
        '.group-hover\\:p-1:is(:where(.group):is(:hover, [data-et-force~="hover"], [data-et-force~="active"]) *)',
      ),
      css,
    );
    postcss.parse(css).walkAtRules('media', (media) => assert.notEqual(media.params, '(hover: hover)', css));
  } finally {
    rmSync(design, { recursive: true, force: true });
  }
});
