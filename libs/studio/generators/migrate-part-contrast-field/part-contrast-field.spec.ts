import { createTreeWithEmptyWorkspace } from '@nx/devkit/testing';
import { describe, expect, it } from 'vitest';
import migratePartContrastField from './migration';
import { removePartContrastField } from './part-contrast-field';

const OBJECT_PART = [
  "import { definePart, html } from '@design-system';",
  '',
  'type Props = Record<string, never>;',
  '',
  'export default definePart<Props>({',
  "  note: 'The colors.',",
  "  madeBy: ['claude-opus-5-5'],",
  '  contrast: {',
  '    exceptions: [',
  '      {',
  "        selector: '.text-subtle',",
  "        reason: 'Only the table shows it.',",
  '      },',
  '    ],',
  '  },',
  '  states: { default: {} },',
  '  render: () => html`<p>a</p>`,',
  '});',
  '',
].join('\n');

const OBJECT_PART_MIGRATED = OBJECT_PART.replace(/ {2}contrast: \{[\s\S]*?\n {2}\},\n/, '');

const SHARED_PART = [
  "import { definePart, drawing, html } from '@design-system';",
  'import {',
  '  PAGE_CONTRAST,',
  '  PAGE_STYLES,',
  "} from '@shared/page';",
  '',
  'export default definePart<Props>({',
  '  states: { default: {} },',
  '  contrast: PAGE_CONTRAST,',
  '  render: () => drawing({ styles: PAGE_STYLES, body: html`<p>a</p>` }),',
  '});',
  '',
].join('\n');

const SHARED_PART_MIGRATED = [
  "import { definePart, drawing, html } from '@design-system';",
  'import {',
  '  PAGE_STYLES,',
  "} from '@shared/page';",
  '',
  'export default definePart<Props>({',
  '  states: { default: {} },',
  '  render: () => drawing({ styles: PAGE_STYLES, body: html`<p>a</p>` }),',
  '});',
  '',
].join('\n');

const CLEAN_PART = SHARED_PART_MIGRATED;
const PART_PATH = '.ethlete/design/app-a/foundations/colors/colors.ts';
const SHARED_PATH = '.ethlete/design/app-a/sketches/pages-overview/g/overview.ts';
const OTHER_PATH = 'apps/app-b/src/contrast.ts';

const createTree = (files: Record<string, string>) => {
  const tree = createTreeWithEmptyWorkspace();

  for (const [path, content] of Object.entries(files)) tree.write(path, content);

  return tree;
};

describe('removePartContrastField', () => {
  it('removes an object literal contrast field and keeps the other fields', () => {
    expect(removePartContrastField(OBJECT_PART)).toBe(OBJECT_PART_MIGRATED);
  });

  it('removes an identifier contrast field and its import', () => {
    expect(removePartContrastField(SHARED_PART)).toBe(SHARED_PART_MIGRATED);
  });

  it('keeps the import when the identifier is used elsewhere', () => {
    const source = `${SHARED_PART}export const TABLE = PAGE_CONTRAST;\n`;

    expect(removePartContrastField(source)).toBe(
      `${SHARED_PART_MIGRATED.replace('  PAGE_STYLES,\n', '  PAGE_CONTRAST,\n  PAGE_STYLES,\n')}export const TABLE = PAGE_CONTRAST;\n`,
    );
  });

  it('returns null for a part without contrast', () => {
    expect(removePartContrastField(CLEAN_PART)).toBeNull();
  });

  it('ignores a contrast field outside definePart', () => {
    expect(removePartContrastField('const style = { contrast: 1 };\ndefinePart({ states: {} });\n')).toBeNull();
  });

  it('is stable on a second run', () => {
    const once = removePartContrastField(OBJECT_PART);

    expect(once).not.toBeNull();
    expect(removePartContrastField(once as string)).toBeNull();
  });
});

describe('migrate-part-contrast-field', () => {
  it('rewrites the part files and leaves other files byte-identical', async () => {
    const tree = createTree({ [PART_PATH]: OBJECT_PART, [SHARED_PATH]: SHARED_PART, [OTHER_PATH]: CLEAN_PART });

    await migratePartContrastField(tree, { skipFormat: true });

    expect(tree.read(PART_PATH, 'utf-8')).toBe(OBJECT_PART_MIGRATED);
    expect(tree.read(SHARED_PATH, 'utf-8')).toBe(SHARED_PART_MIGRATED);
    expect(tree.read(OTHER_PATH, 'utf-8')).toBe(CLEAN_PART);
  });

  it('changes nothing on a second run', async () => {
    const tree = createTree({ [PART_PATH]: OBJECT_PART, [SHARED_PATH]: SHARED_PART });

    await migratePartContrastField(tree, { skipFormat: true });

    const snapshot = [tree.read(PART_PATH, 'utf-8'), tree.read(SHARED_PATH, 'utf-8')];
    await migratePartContrastField(tree, { skipFormat: true });

    expect([tree.read(PART_PATH, 'utf-8'), tree.read(SHARED_PATH, 'utf-8')]).toEqual(snapshot);
    expect(tree.listChanges().filter((change) => change.path === OTHER_PATH)).toEqual([]);
  });

  it('scans only the include prefixes', async () => {
    const tree = createTree({ [PART_PATH]: OBJECT_PART, 'apps/app-b/part.ts': OBJECT_PART });

    await migratePartContrastField(tree, { include: ['apps/app-b'], skipFormat: true });

    expect(tree.read(PART_PATH, 'utf-8')).toBe(OBJECT_PART);
    expect(tree.read('apps/app-b/part.ts', 'utf-8')).toBe(OBJECT_PART_MIGRATED);
  });
});
