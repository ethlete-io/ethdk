import { createTreeWithEmptyWorkspace } from '@nx/devkit/testing';
import { describe, expect, it } from 'vitest';
import migrateScrollableStartFade from './migration';
import { removeScrollableStartFade } from './scrollable-start-fade';

const APP_A_STYLES = 'apps/app-a/src/styles/title.scss';
const APP_A_TEMPLATE = 'apps/app-a/src/app/shell.component.html';
const APP_B_README = 'apps/app-b/README.md';

const createTree = (files: Record<string, string>) => {
  const tree = createTreeWithEmptyWorkspace();

  for (const [path, content] of Object.entries(files)) tree.write(path, content);

  return tree;
};

describe('migrate-scrollable-start-fade', () => {
  it('replaces reads with their fallback and removes declarations in a stylesheet', async () => {
    const tree = createTree({
      [APP_A_STYLES]: [
        '.title {',
        '  inset-inline-start: var(--et-scrollable-start-fade, 0px);',
        '  padding-inline-start: calc(var(--et-scrollable-start-fade-size, var(--gap, 1rem)) + 2px);',
        '  margin-inline-start: var(--et-scrollable-start-fade);',
        '}',
        '.track { --et-scrollable-start-fade: 4rem; color: red; }',
        '',
      ].join('\n'),
    });

    await migrateScrollableStartFade(tree, { skipFormat: true });

    expect(tree.read(APP_A_STYLES, 'utf-8')).toBe(
      [
        '.title {',
        '  inset-inline-start: 0px;',
        '  padding-inline-start: calc(var(--gap, 1rem) + 2px);',
        '  margin-inline-start: 0px;',
        '}',
        '.track {color: red; }',
        '',
      ].join('\n'),
    );
  });

  it('replaces reads in inline style attributes', async () => {
    const tree = createTree({
      [APP_A_TEMPLATE]: '<div style="inset-inline-start: var(--et-scrollable-start-fade, 0px)"></div>\n',
    });

    await migrateScrollableStartFade(tree, { skipFormat: true });

    expect(tree.read(APP_A_TEMPLATE, 'utf-8')).toBe('<div style="inset-inline-start: 0px"></div>\n');
  });

  it('leaves unscanned files and similar names alone and is idempotent', async () => {
    const tree = createTree({ [APP_B_README]: 'var(--et-scrollable-start-fade, 0px)\n' });

    await migrateScrollableStartFade(tree, { skipFormat: true });

    expect(tree.read(APP_B_README, 'utf-8')).toBe('var(--et-scrollable-start-fade, 0px)\n');
    expect(removeScrollableStartFade('.a { inset: var(--et-scrollable-mask-start-size, 0px); }')).toBeNull();
    expect(
      removeScrollableStartFade(removeScrollableStartFade('.a { inset: var(--et-scrollable-start-fade, 1px); }') ?? ''),
    ).toBeNull();
  });
});
