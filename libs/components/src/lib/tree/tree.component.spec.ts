import { ApplicationRef, Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { EMPTY, Subject } from 'rxjs';
import '../../test-helpers';
import { ICON_IMPORTS, IconDefinition, provideIcons } from '../icon';
import { TreeDataSource, TreeDirective, TreeNode, TreeSelectionMode } from './headless';
import { TREE_IMPORTS } from './tree.imports';

// files → folders, three levels, synchronous
const TREE: Record<string, TreeNode<string>[]> = {
  __root__: [
    { value: 'src', label: 'src' },
    { value: 'docs', label: 'docs' },
    { value: 'readme', label: 'README.md', isLeaf: true },
    { value: 'empty', label: 'empty' },
  ],
  src: [
    { value: 'src/app', label: 'app' },
    { value: 'src/main', label: 'main.ts', isLeaf: true },
    { value: 'src/locked', label: 'locked', disabled: true },
  ],
  'src/app': [{ value: 'src/app/routes', label: 'routes.ts', isLeaf: true }],
  docs: [{ value: 'docs/guide', label: 'guide.md', isLeaf: true }],
  empty: [],
};

const keyOf = (parent: TreeNode<string> | null) => (parent ? parent.value : '__root__');

const syncSource: TreeDataSource<string> = {
  loadChildren: (parent) => TREE[keyOf(parent)] ?? [],
};

@Component({
  selector: 'et-test-tree-host',
  template: `
    <et-tree
      [dataSource]="dataSource()"
      [selectionMode]="selectionMode()"
      [value]="value()"
      [expandedValues]="expandedValues()"
      [disabled]="disabled()"
      [markerExpandsOnly]="markerExpandsOnly()"
      [rowActivatesOnly]="rowActivatesOnly()"
      (valueChange)="value.set($event)"
      (expandedValuesChange)="expandedValues.set($event)"
      (nodeActivate)="activatedLabels.push($event.label)"
    />
  `,
  imports: [TREE_IMPORTS],
})
class TreeHostComponent {
  public dataSource = signal<TreeDataSource<string> | null>(syncSource);
  public selectionMode = signal<TreeSelectionMode>('single');
  public value = signal<string | string[] | null>(null);
  public expandedValues = signal<readonly string[]>([]);
  public disabled = signal(false);
  public markerExpandsOnly = signal(false);
  public rowActivatesOnly = signal(false);
  public activatedLabels: string[] = [];
}

// no bindings at all, so the component's own input defaults are the ones under test
@Component({
  selector: 'et-test-tree-default-host',
  template: `<et-tree [dataSource]="dataSource" />`,
  imports: [TREE_IMPORTS],
})
class TreeDefaultHostComponent {
  public dataSource: TreeDataSource<string> = { loadChildren: () => [] };
}

const HOST_ICON: IconDefinition = {
  name: 'host-only',
  data: `<svg width="100%" height="100%" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1" data-host-icon></svg>`,
};

// A row template holding an icon only this host registers. The tree provides its own icon set, which
// would shadow this one if the template were rendered with the injector of the element it lands on.
@Component({
  selector: 'et-test-tree-template-host',
  template: `
    <et-tree [dataSource]="dataSource">
      <ng-template etTreeNodeDef let-node let-row="row">
        <i etIcon="host-only"></i>
        <span class="et-test-label">{{ node.label }} @ {{ row.level }}</span>
      </ng-template>
    </et-tree>
  `,
  imports: [TREE_IMPORTS, ICON_IMPORTS],
  providers: [provideIcons(HOST_ICON)],
})
class TreeTemplateHostComponent {
  public dataSource: TreeDataSource<string> = syncSource;
}

describe('TreeComponent', () => {
  let fixture: ComponentFixture<TreeHostComponent>;
  let tree: TreeDirective<string>;

  const tick = () => TestBed.inject(ApplicationRef).tick();

  /** Runs change detection until the load pipeline (an effect-driven observable) has settled. */
  const settle = async () => {
    for (let round = 0; round < 6; round++) {
      tick();
      await Promise.resolve();
    }
  };

  const rows = () => Array.from(fixture.nativeElement.querySelectorAll('.et-tree-node') as NodeListOf<HTMLElement>);
  const labels = () => rows().map((row) => row.querySelector('.et-tree-node-label')?.textContent?.trim());
  const rowByLabel = (label: string) =>
    rows().find((row) => row.querySelector('.et-tree-node-label')?.textContent?.trim() === label);
  const status = () => fixture.nativeElement.querySelector('.et-tree-status') as HTMLElement | null;
  const press = (element: HTMLElement, key: string) =>
    element.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));

  beforeEach(async () => {
    TestBed.configureTestingModule({ imports: [TreeHostComponent] });
    fixture = TestBed.createComponent(TreeHostComponent);
    fixture.detectChanges();
    tree = fixture.debugElement.children[0]!.injector.get(TreeDirective);
    await settle();
  });

  it('renders the root level as an ARIA tree', () => {
    const host = fixture.nativeElement.querySelector('et-tree') as HTMLElement;

    expect(host.getAttribute('role')).toBe('tree');
    expect(host.getAttribute('aria-multiselectable')).toBeNull();
    expect(labels()).toEqual(['src', 'docs', 'README.md', 'empty']);
  });

  it('states the position of every row, which a flat tree has to do itself', () => {
    const [first] = rows();

    expect(first?.getAttribute('aria-level')).toBe('1');
    expect(first?.getAttribute('aria-posinset')).toBe('1');
    expect(first?.getAttribute('aria-setsize')).toBe('4');
  });

  it('marks branches expandable and leaves not', () => {
    expect(rowByLabel('src')?.getAttribute('aria-expanded')).toBe('false');
    expect(rowByLabel('README.md')?.getAttribute('aria-expanded')).toBeNull();
  });

  it('gives the first row the only tab stop', () => {
    expect(rows().map((row) => row.tabIndex)).toEqual([0, -1, -1, -1]);
  });

  it('moves the tab stop to the last focused row', () => {
    rows()[2]?.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    tick();

    expect(rows().map((row) => row.tabIndex)).toEqual([-1, -1, 0, -1]);
  });

  it('hands focus to the collapsed branch when a descendant row held it', async () => {
    fixture.componentInstance.expandedValues.set(['docs']);
    await settle();

    rowByLabel('guide.md')?.focus();
    tick();

    const docs = tree.visibleRows().find((row) => row.node.value === 'docs')!.node;

    tree.collapse(docs);
    await settle();

    expect(document.activeElement).toBe(rowByLabel('docs'));
    expect(rows().map((row) => row.tabIndex)).toEqual([-1, 0, -1, -1]);
  });

  it('hands focus to the outermost surviving ancestor on collapseAll', async () => {
    fixture.componentInstance.expandedValues.set(['src', 'src/app', 'docs']);
    await settle();

    rowByLabel('routes.ts')?.focus();
    tick();

    tree.collapseAll();
    await settle();

    expect(document.activeElement).toBe(rowByLabel('src'));
    expect(rows().map((row) => row.tabIndex)).toEqual([0, -1, -1, -1]);
  });

  it('hands DOM focus to the surviving ancestor when an outside collapse removes the focused row', async () => {
    fixture.componentInstance.expandedValues.set(['docs']);
    await settle();

    rowByLabel('guide.md')?.focus();
    tick();

    fixture.componentInstance.expandedValues.set([]);
    await settle();

    expect(document.activeElement).toBe(rowByLabel('docs'));
    expect(rows().map((row) => row.tabIndex)).toEqual([-1, 0, -1, -1]);
  });

  it('leaves the tab stop on the surviving ancestor after an outside collapse, without stealing focus', async () => {
    fixture.componentInstance.expandedValues.set(['docs']);
    await settle();

    rowByLabel('guide.md')?.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    tick();

    fixture.componentInstance.expandedValues.set([]);
    await settle();

    expect(rows().map((row) => row.tabIndex)).toEqual([-1, 0, -1, -1]);
    expect(document.activeElement).toBe(document.body);
  });

  it('loads and reveals the children of a branch when it is expanded', async () => {
    rowByLabel('src')?.click();
    await settle();

    expect(rowByLabel('src')?.getAttribute('aria-expanded')).toBe('true');
    expect(labels()).toEqual(['src', 'app', 'main.ts', 'locked', 'docs', 'README.md', 'empty']);
    expect(rowByLabel('app')?.getAttribute('aria-level')).toBe('2');
  });

  it('collapses a branch again without unloading it', async () => {
    const loaded: string[] = [];

    fixture.componentInstance.dataSource.set({
      loadChildren: (parent) => {
        loaded.push(keyOf(parent));

        return TREE[keyOf(parent)] ?? [];
      },
    });
    await settle();

    rowByLabel('src')?.click();
    await settle();
    rowByLabel('src')?.click();
    await settle();
    rowByLabel('src')?.click();
    await settle();

    expect(labels()).toContain('app');
    expect(loaded.filter((key) => key === 'src').length).toBe(1);
  });

  it('loads a branch that starts out expanded', async () => {
    fixture.componentInstance.expandedValues.set(['src', 'src/app']);
    await settle();

    expect(labels()).toEqual(['src', 'app', 'routes.ts', 'main.ts', 'locked', 'docs', 'README.md', 'empty']);
  });

  it('selects the activated row in single mode', () => {
    rowByLabel('README.md')?.click();
    tick();

    expect(fixture.componentInstance.value()).toBe('readme');
    expect(rowByLabel('README.md')?.getAttribute('aria-selected')).toBe('true');
    expect(fixture.componentInstance.activatedLabels).toEqual(['README.md']);
  });

  it('toggles selection in multiple mode', () => {
    fixture.componentInstance.selectionMode.set('multiple');
    tick();

    const host = fixture.nativeElement.querySelector('et-tree') as HTMLElement;

    expect(host.getAttribute('aria-multiselectable')).toBe('true');

    rowByLabel('README.md')?.click();
    tick();
    rowByLabel('docs')?.click();
    tick();

    expect(fixture.componentInstance.value()).toEqual(['readme', 'docs']);

    rowByLabel('README.md')?.click();
    tick();

    expect(fixture.componentInstance.value()).toEqual(['docs']);
  });

  it('never selects while the mode is none, but still expands and emits', async () => {
    fixture.componentInstance.selectionMode.set('none');
    tick();

    rowByLabel('src')?.click();
    await settle();

    expect(fixture.componentInstance.value()).toBeNull();
    expect(rowByLabel('src')?.getAttribute('aria-selected')).toBeNull();
    expect(rowByLabel('src')?.getAttribute('aria-expanded')).toBe('true');
    expect(fixture.componentInstance.activatedLabels).toEqual(['src']);
  });

  it('ignores a disabled node', async () => {
    fixture.componentInstance.expandedValues.set(['src']);
    await settle();

    const locked = rowByLabel('locked');

    expect(locked?.getAttribute('aria-disabled')).toBe('true');

    locked?.click();
    await settle();

    expect(locked?.getAttribute('aria-expanded')).toBe('false');
    expect(fixture.componentInstance.value()).toBeNull();
  });

  it('ignores every interaction while the whole tree is disabled', async () => {
    fixture.componentInstance.disabled.set(true);
    tick();

    rowByLabel('src')?.click();
    await settle();

    expect(rowByLabel('src')?.getAttribute('aria-expanded')).toBe('false');
    expect(fixture.componentInstance.value()).toBeNull();
  });

  describe('a click on the marker', () => {
    const clickMarker = async (label: string) => {
      const marker = rowByLabel(label)?.querySelector('.et-tree-node-marker');

      (marker?.firstElementChild ?? marker)?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await settle();
    };

    it('expands and selects by default', async () => {
      await clickMarker('src');

      expect(rowByLabel('src')?.getAttribute('aria-expanded')).toBe('true');
      expect(fixture.componentInstance.value()).toBe('src');
      expect(fixture.componentInstance.activatedLabels).toEqual(['src']);
    });

    it('only expands and collapses a branch with markerExpandsOnly', async () => {
      fixture.componentInstance.markerExpandsOnly.set(true);
      await settle();

      await clickMarker('src');

      expect(labels()).toContain('app');
      expect(rowByLabel('src')?.tabIndex).toBe(0);

      await clickMarker('src');

      expect(labels()).not.toContain('app');
      expect(fixture.componentInstance.value()).toBeNull();
      expect(fixture.componentInstance.activatedLabels).toEqual([]);
    });

    it('leaves the rest of the row and leaves as they are with markerExpandsOnly', async () => {
      fixture.componentInstance.markerExpandsOnly.set(true);
      await settle();

      rowByLabel('src')?.click();
      await settle();

      expect(rowByLabel('src')?.getAttribute('aria-expanded')).toBe('true');
      expect(fixture.componentInstance.value()).toBe('src');

      await clickMarker('README.md');

      expect(fixture.componentInstance.value()).toBe('readme');
      expect(fixture.componentInstance.activatedLabels).toEqual(['src', 'README.md']);
    });

    it('retries a failed branch without selecting it with markerExpandsOnly', async () => {
      let shouldFail = true;

      fixture.componentInstance.markerExpandsOnly.set(true);
      fixture.componentInstance.dataSource.set({
        loadChildren: (parent) => {
          if (parent?.value === 'src' && shouldFail) throw new Error('Network unreachable');

          return TREE[keyOf(parent)] ?? [];
        },
      });
      await settle();
      await clickMarker('src');

      expect(rowByLabel('src')?.querySelector('.et-tree-node-error')).not.toBeNull();

      shouldFail = false;
      await clickMarker('src');

      expect(labels()).toContain('app');
      expect(fixture.componentInstance.value()).toBeNull();
    });

    it('does nothing on a disabled node or in a disabled tree with markerExpandsOnly', async () => {
      fixture.componentInstance.markerExpandsOnly.set(true);
      fixture.componentInstance.expandedValues.set(['src']);
      await settle();
      await clickMarker('locked');

      expect(fixture.componentInstance.expandedValues()).toEqual(['src']);

      fixture.componentInstance.disabled.set(true);
      await settle();
      await clickMarker('src');
      await clickMarker('docs');

      expect(fixture.componentInstance.expandedValues()).toEqual(['src']);
    });
  });

  describe('with rowActivatesOnly', () => {
    const clickMarker = async (label: string) => {
      rowByLabel(label)
        ?.querySelector('.et-tree-node-marker')
        ?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await settle();
    };

    beforeEach(async () => {
      fixture.componentInstance.rowActivatesOnly.set(true);
      await settle();
    });

    it('a click on a row and Enter select and activate without expanding or collapsing', async () => {
      rowByLabel('src')?.click();
      await settle();

      expect(rowByLabel('src')?.getAttribute('aria-expanded')).toBe('false');
      expect(fixture.componentInstance.value()).toBe('src');

      fixture.componentInstance.expandedValues.set(['src']);
      await settle();
      press(rowByLabel('src')!, 'Enter');
      await settle();

      expect(rowByLabel('src')?.getAttribute('aria-expanded')).toBe('true');
      expect(fixture.componentInstance.activatedLabels).toEqual(['src', 'src']);
    });

    it('the marker still expands and collapses, and selects unless markerExpandsOnly is set', async () => {
      await clickMarker('src');

      expect(rowByLabel('src')?.getAttribute('aria-expanded')).toBe('true');
      expect(fixture.componentInstance.value()).toBe('src');

      fixture.componentInstance.markerExpandsOnly.set(true);
      await settle();
      await clickMarker('docs');

      expect(rowByLabel('docs')?.getAttribute('aria-expanded')).toBe('true');
      expect(fixture.componentInstance.value()).toBe('src');
    });

    it('the arrow keys still expand and collapse', async () => {
      press(rowByLabel('src')!, 'ArrowRight');
      await settle();

      expect(rowByLabel('src')?.getAttribute('aria-expanded')).toBe('true');

      press(rowByLabel('src')!, 'ArrowLeft');
      await settle();

      expect(rowByLabel('src')?.getAttribute('aria-expanded')).toBe('false');
    });

    it('a click on a failed branch still reloads it', async () => {
      let shouldFail = true;

      fixture.componentInstance.dataSource.set({
        loadChildren: (parent) => {
          if (parent?.value === 'src' && shouldFail) throw new Error('Network unreachable');

          return TREE[keyOf(parent)] ?? [];
        },
      });
      fixture.componentInstance.expandedValues.set(['src']);
      await settle();

      expect(rowByLabel('src')?.querySelector('.et-tree-node-error')).not.toBeNull();

      shouldFail = false;
      rowByLabel('src')?.click();
      await settle();

      expect(labels()).toContain('app');
    });
  });

  it('moves focus down, up and to the ends with the arrow keys, Home and End', () => {
    const first = rows()[0]!;

    first.focus();
    press(first, 'ArrowDown');
    tick();

    expect(document.activeElement).toBe(rowByLabel('docs'));

    press(rowByLabel('docs')!, 'ArrowUp');
    tick();

    expect(document.activeElement).toBe(rowByLabel('src'));

    press(rowByLabel('src')!, 'End');
    tick();

    expect(document.activeElement).toBe(rowByLabel('empty'));

    press(rowByLabel('empty')!, 'Home');
    tick();

    expect(document.activeElement).toBe(rowByLabel('src'));
  });

  it('expands with ArrowRight and steps into the branch on the second press', async () => {
    const src = rowByLabel('src')!;

    src.focus();
    press(src, 'ArrowRight');
    await settle();

    expect(rowByLabel('src')?.getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).toBe(rowByLabel('src'));

    press(rowByLabel('src')!, 'ArrowRight');
    await settle();

    expect(document.activeElement).toBe(rowByLabel('app'));
  });

  it('collapses with ArrowLeft, then walks up to the parent', async () => {
    fixture.componentInstance.expandedValues.set(['src', 'src/app']);
    await settle();

    const routes = rowByLabel('routes.ts')!;

    routes.focus();
    press(routes, 'ArrowLeft');
    await settle();

    expect(document.activeElement).toBe(rowByLabel('app'));

    press(rowByLabel('app')!, 'ArrowLeft');
    await settle();

    expect(rowByLabel('app')?.getAttribute('aria-expanded')).toBe('false');

    press(rowByLabel('app')!, 'ArrowLeft');
    await settle();

    expect(document.activeElement).toBe(rowByLabel('src'));
  });

  it('selects with Space without expanding the branch', () => {
    const src = rowByLabel('src')!;

    src.focus();
    press(src, ' ');
    tick();

    expect(fixture.componentInstance.value()).toBe('src');
    expect(rowByLabel('src')?.getAttribute('aria-expanded')).toBe('false');
  });

  it('expands every sibling of the focused row with *', async () => {
    const src = rowByLabel('src')!;

    src.focus();
    press(src, '*');
    await settle();

    expect(labels()).toEqual(['src', 'app', 'main.ts', 'locked', 'docs', 'guide.md', 'README.md', 'empty']);
  });

  it('moves focus to the row a typed prefix matches', () => {
    const src = rowByLabel('src')!;

    src.focus();
    press(src, 'd');
    tick();

    expect(document.activeElement).toBe(rowByLabel('docs'));
  });

  describe('type-ahead', () => {
    const fruitSource: TreeDataSource<string> = {
      loadChildren: (parent) =>
        parent
          ? []
          : ['apple', 'banana', 'bandana', 'berry', 'new file', 'new folder'].map((label) => ({
              value: label,
              label,
              isLeaf: true,
            })),
    };

    const type = (keys: string) => {
      for (const key of keys) {
        press(document.activeElement as HTMLElement, key);
        tick();
      }
    };

    beforeEach(async () => {
      fixture.componentInstance.dataSource.set(fruitSource);
      await settle();
      rowByLabel('apple')!.focus();
    });

    it('stays on the focused row while it still matches the longer prefix', () => {
      type('ba');

      expect(document.activeElement).toBe(rowByLabel('banana'));
    });

    it('walks through the matches when the same letter is repeated', () => {
      type('bbb');

      expect(document.activeElement).toBe(rowByLabel('berry'));
    });

    it('treats Space as part of a running query instead of selecting', () => {
      type('new f');

      expect(document.activeElement).toBe(rowByLabel('new file'));
      expect(fixture.componentInstance.value()).toBeNull();

      type('o');

      expect(document.activeElement).toBe(rowByLabel('new folder'));
    });
  });

  it('shows the empty state when the root loads nothing', async () => {
    fixture.componentInstance.dataSource.set({ loadChildren: () => [] });
    await settle();

    expect(rows().length).toBe(0);
    expect(status()?.textContent?.trim()).toBe('Nothing to show');
    expect(status()?.getAttribute('role')).toBe('treeitem');
  });

  it('shows the message of a failed branch and reloads it when the row is activated again', async () => {
    let shouldFail = true;

    fixture.componentInstance.dataSource.set({
      loadChildren: (parent) => {
        if (parent?.value === 'src' && shouldFail) {
          throw new Error('Network unreachable');
        }

        return TREE[keyOf(parent)] ?? [];
      },
    });
    await settle();

    rowByLabel('src')?.click();
    await settle();

    expect(rowByLabel('src')?.querySelector('.et-tree-node-error')?.textContent).toContain('Network unreachable');

    shouldFail = false;
    rowByLabel('src')?.click();
    await settle();

    expect(rowByLabel('src')?.querySelector('.et-tree-node-error')).toBeNull();
    expect(labels()).toContain('app');
  });

  it('reopens a collapsed failed branch and loads it in one click', async () => {
    let shouldFail = true;

    fixture.componentInstance.dataSource.set({
      loadChildren: (parent) => {
        if (parent?.value === 'src' && shouldFail) {
          throw new Error('Network unreachable');
        }

        return TREE[keyOf(parent)] ?? [];
      },
    });
    await settle();

    rowByLabel('src')?.click();
    await settle();
    tree.collapse(tree.visibleRows()[0]!.node);
    await settle();

    shouldFail = false;
    rowByLabel('src')?.click();
    await settle();

    expect(labels()).toContain('app');
  });

  it('loads a collapsed failed branch again when ArrowRight expands it', async () => {
    let shouldFail = true;

    fixture.componentInstance.dataSource.set({
      loadChildren: (parent) => {
        if (parent?.value === 'src' && shouldFail) {
          throw new Error('Network unreachable');
        }

        return TREE[keyOf(parent)] ?? [];
      },
    });
    await settle();

    rowByLabel('src')?.click();
    await settle();
    tree.collapse(tree.visibleRows()[0]!.node);
    await settle();

    shouldFail = false;
    press(rowByLabel('src')!, 'ArrowRight');
    await settle();

    expect(rowByLabel('src')?.querySelector('.et-tree-node-error')).toBeNull();
    expect(labels()).toContain('app');
  });

  it('keeps the retried result when the response of the abandoned load arrives last', async () => {
    const pending: Subject<TreeNode<string>[]>[] = [];

    fixture.componentInstance.dataSource.set({
      loadChildren: (parent) => {
        if (parent?.value !== 'src') return TREE[keyOf(parent)] ?? [];

        const response = new Subject<TreeNode<string>[]>();
        pending.push(response);

        return response;
      },
    });
    await settle();

    rowByLabel('src')?.click();
    await settle();
    tree.retry(tree.visibleRows()[0]!.node);
    await settle();

    expect(pending.length).toBe(2);

    pending[1]!.next([{ value: 'src/fresh', label: 'fresh', isLeaf: true }]);
    await settle();
    pending[0]!.next([{ value: 'src/stale', label: 'stale', isLeaf: true }]);
    await settle();

    expect(labels()).toContain('fresh');
    expect(labels()).not.toContain('stale');
  });

  it('retries a failed root load with Space', async () => {
    let shouldFail = true;

    fixture.componentInstance.dataSource.set({
      loadChildren: (parent) => {
        if (shouldFail) {
          throw new Error('Nope');
        }

        return TREE[keyOf(parent)] ?? [];
      },
    });
    await settle();

    shouldFail = false;
    press(status()!, ' ');
    await settle();

    expect(labels()).toEqual(['src', 'docs', 'README.md', 'empty']);
  });

  it('offers a failed root load as a retryable row', async () => {
    let shouldFail = true;

    fixture.componentInstance.dataSource.set({
      loadChildren: (parent) => {
        if (shouldFail) {
          throw new Error('Nope');
        }

        return TREE[keyOf(parent)] ?? [];
      },
    });
    await settle();

    expect(status()?.textContent).toContain('Nope');

    shouldFail = false;
    status()?.click();
    await settle();

    expect(labels()).toEqual(['src', 'docs', 'README.md', 'empty']);
  });

  it('drops what it learned from a swapped data source', async () => {
    fixture.componentInstance.expandedValues.set(['src']);
    await settle();

    expect(labels()).toContain('app');

    fixture.componentInstance.dataSource.set({
      loadChildren: () => [{ value: 'other', label: 'other', isLeaf: true }],
    });
    await settle();

    expect(labels()).toEqual(['other']);
  });

  it('treats a children observable that completes without emitting as an empty level', async () => {
    fixture.componentInstance.dataSource.set({ loadChildren: () => EMPTY });
    await settle();

    expect(tree.rootStatus()).toBe('loaded');
    expect(status()?.textContent?.trim()).toBe('Nothing to show');
  });

  it('resolves children from a promise', async () => {
    fixture.componentInstance.dataSource.set({
      loadChildren: (parent) => Promise.resolve(TREE[keyOf(parent)] ?? []),
    });
    await settle();

    expect(labels()).toEqual(['src', 'docs', 'README.md', 'empty']);
  });

  it('exposes the flattened rows with their level and load state', async () => {
    fixture.componentInstance.expandedValues.set(['src']);
    await settle();

    expect(tree.visibleRows().map((row) => [row.node.label, row.level, row.isExpanded])).toEqual([
      ['src', 1, true],
      ['app', 2, false],
      ['main.ts', 2, false],
      ['locked', 2, false],
      ['docs', 1, false],
      ['README.md', 1, false],
      ['empty', 1, false],
    ]);
    expect(tree.rootStatus()).toBe('loaded');
  });

  it('uses its own labels when nothing is bound', async () => {
    const defaultFixture = TestBed.createComponent(TreeDefaultHostComponent);

    defaultFixture.detectChanges();

    for (let round = 0; round < 6; round++) {
      TestBed.inject(ApplicationRef).tick();
      await Promise.resolve();
    }

    expect(defaultFixture.nativeElement.querySelector('.et-tree-status')?.textContent?.trim()).toBe('Nothing to show');
  });

  it('renders a projected row template with the DI of the place it was written', async () => {
    const templateFixture = TestBed.createComponent(TreeTemplateHostComponent);

    templateFixture.detectChanges();

    for (let round = 0; round < 6; round++) {
      TestBed.inject(ApplicationRef).tick();
      await Promise.resolve();
    }

    const labels = Array.from(
      templateFixture.nativeElement.querySelectorAll('.et-test-label') as NodeListOf<HTMLElement>,
    ).map((label) => label.textContent?.trim());

    expect(labels).toEqual(['src @ 1', 'docs @ 1', 'README.md @ 1', 'empty @ 1']);
    expect(templateFixture.nativeElement.querySelectorAll('[data-host-icon]').length).toBe(4);
  });
});
