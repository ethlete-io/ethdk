import { createTreeWithEmptyWorkspace } from '@nx/devkit/testing';
import { describe, expect, it } from 'vitest';
import migrateScrollableEndSpace from './migration';
import { removeScrollableEndSpace } from './scrollable-end-space';

const APP_A_STYLES = 'apps/app-a/src/styles/scroll.scss';
const APP_A_TEMPLATE = 'apps/app-a/src/app/shell.component.html';
const APP_B_README = 'apps/app-b/README.md';

const createTree = (files: Record<string, string>) => {
  const tree = createTreeWithEmptyWorkspace();

  for (const [path, content] of Object.entries(files)) tree.write(path, content);

  return tree;
};

describe('migrate-scrollable-end-space', () => {
  it('removes the declaration from a stylesheet and keeps the other properties', async () => {
    const tree = createTree({
      [APP_A_STYLES]: [
        'et-scrollable {',
        '  --et-scrollable-buttons-offset: 1rem;',
        '  --et-scrollable-buttons-end-space: calc(var(--x) + 4rem);',
        '  --et-scrollable-buttons-extent: 30px;',
        '}',
        '.b { --et-scrollable-buttons-end-space: 4rem }',
        '',
      ].join('\n'),
    });

    await migrateScrollableEndSpace(tree, { skipFormat: true });

    expect(tree.read(APP_A_STYLES, 'utf-8')).toBe(
      [
        'et-scrollable {',
        '  --et-scrollable-buttons-offset: 1rem;',
        '  --et-scrollable-buttons-extent: 30px;',
        '}',
        '.b {}',
        '',
      ].join('\n'),
    );
  });

  it('removes the declaration from inline style attributes and Tailwind properties', async () => {
    const tree = createTree({
      [APP_A_TEMPLATE]: [
        '<et-scrollable style="--et-scrollable-buttons-end-space: 4rem" />',
        '<et-scrollable style="--et-scrollable-buttons-offset: 1rem; --et-scrollable-buttons-end-space: 4rem" />',
        '<et-scrollable style="--et-scrollable-buttons-end-space: 4rem; inline-size: 10rem" />',
        '',
      ].join('\n'),
    });

    await migrateScrollableEndSpace(tree, { skipFormat: true });

    expect(tree.read(APP_A_TEMPLATE, 'utf-8')).toBe(
      [
        '<et-scrollable style="" />',
        '<et-scrollable style="--et-scrollable-buttons-offset: 1rem;" />',
        '<et-scrollable style="inline-size: 10rem" />',
        '',
      ].join('\n'),
    );
  });

  it('leaves unscanned files and similar names alone and is idempotent', async () => {
    const tree = createTree({ [APP_B_README]: '--et-scrollable-buttons-end-space: 4rem;\n' });

    await migrateScrollableEndSpace(tree, { skipFormat: true });

    expect(tree.read(APP_B_README, 'utf-8')).toBe('--et-scrollable-buttons-end-space: 4rem;\n');
    expect(removeScrollableEndSpace('.a { --et-scrollable-buttons-offset: 1rem; }')).toBeNull();
    expect(
      removeScrollableEndSpace(removeScrollableEndSpace('.a { --et-scrollable-buttons-end-space: 1px; }') ?? ''),
    ).toBeNull();
  });
});
