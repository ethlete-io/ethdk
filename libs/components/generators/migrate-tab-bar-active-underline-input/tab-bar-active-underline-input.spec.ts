import { createTreeWithEmptyWorkspace } from '@nx/devkit/testing';
import { describe, expect, it } from 'vitest';
import migrateTabBarActiveUnderlineInput from './migration';
import { removeActiveUnderlineInput } from './tab-bar-active-underline-input';

describe('migrate-tab-bar-active-underline-input', () => {
  it('removes a bound input and reports it as not always on', () => {
    expect(removeActiveUnderlineInput('<et-tab-group [activeUnderline]="false" variant="primary">')).toEqual({
      content: '<et-tab-group variant="primary">',
      disabled: true,
    });
  });

  it('removes a static attribute and an input that is literally true without a note', () => {
    expect(removeActiveUnderlineInput('<et-nav-tabs activeUnderline="false">')).toEqual({
      content: '<et-nav-tabs>',
      disabled: true,
    });
    expect(removeActiveUnderlineInput('<et-nav-tabs [activeUnderline]="true" fit="fill">')).toEqual({
      content: '<et-nav-tabs fit="fill">',
      disabled: false,
    });
  });

  it('treats a dynamic value as possibly off', () => {
    expect(removeActiveUnderlineInput('<et-tab-group [activeUnderline]="underline()">')).toEqual({
      content: '<et-tab-group>',
      disabled: true,
    });
  });

  it('handles a multi-line tag', () => {
    expect(removeActiveUnderlineInput('<et-tab-group\n  variant="primary"\n  [activeUnderline]="false"\n>')).toEqual({
      content: '<et-tab-group\n  variant="primary"\n>',
      disabled: true,
    });
  });

  it('returns null when there is nothing to remove and leaves other elements alone', () => {
    expect(removeActiveUnderlineInput('<et-tab-group variant="primary">')).toBeNull();
    expect(removeActiveUnderlineInput('<other [activeUnderline]="false">')).toBeNull();
  });

  it('rewrites templates and inline templates, and tells where the divider rule is needed', async () => {
    const tree = createTreeWithEmptyWorkspace();

    tree.write('apps/shop/src/app/a.html', '<et-tab-group [activeUnderline]="false"></et-tab-group>');
    tree.write(
      'apps/shop/src/app/b.ts',
      'import { TabGroupComponent } from \'@ethlete/components\';\nconst t = `<et-nav-tabs [activeUnderline]="true"></et-nav-tabs>`;',
    );
    tree.write('apps/shop/src/app/c.ts', 'const t = \'<et-tab-group [activeUnderline]="false">\';');

    await migrateTabBarActiveUnderlineInput(tree, { skipFormat: true });

    expect(tree.read('apps/shop/src/app/a.html', 'utf-8')).toBe('<et-tab-group></et-tab-group>');
    expect(tree.read('apps/shop/src/app/b.ts', 'utf-8')).toContain('`<et-nav-tabs></et-nav-tabs>`');
    expect(tree.read('apps/shop/src/app/c.ts', 'utf-8')).toContain('[activeUnderline]="false"');
  });
});
