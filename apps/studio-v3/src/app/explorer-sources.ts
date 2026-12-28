// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { TreeNode } from '@ethlete/components';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { ComponentTreeRow, UsedRow } from './component-tree';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { BoardSelection, explorerOf } from './explorer-tree';
import {
  boardGroupsOf,
  boardValueOf,
  drawingNodeValueOf,
  nodeValueOf,
  pageNodeValueOf,
  useLabelOf,
} from './explorer-tree.ts';
import { drawingFrameOf } from './canvas-layout.ts';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { OutlineRow } from './page-outline';
import { openedRowsOf } from './page-outline.ts';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { Chat, GuideStep } from './studio-state';
import { usedValueOf } from './used-places.ts';

type ExplorerGroup = ReturnType<typeof explorerOf>[number];

type ExplorerInput = Readonly<{
  selectedNode: () => GuideStep;
  chat: () => Chat | null;
  board: () => BoardSelection | null;
  componentRowValue: () => string | null;
  foldedByHand: () => ReadonlyMap<string, boolean>;
  markedSection: () => string | null;
  selectedId: () => string | null;
  explorer: () => ExplorerGroup[];
  shownPage: () => ExplorerGroup['nodes'][number] | undefined;
  outlineTree: () => readonly (Pick<OutlineRow, 'value' | 'label' | 'children'> & { disabled: boolean })[];
  outlineValue: () => string | null;
  aloneSdkRow: () => ComponentTreeRow | null;
  componentTree: () => ComponentTreeRow[];
  componentRows: () => ComponentTreeRow[];
  usedRows: () => UsedRow[];
}>;

/** The tree groups of the explorer, each with the rows it loads, its marked row and its open rows. */
export const explorerSourcesOf = (input: ExplorerInput) => {
  const node = input.selectedNode();
  const pageId = input.chat()?.pageId ?? null;
  const shown = input.board();
  const chat = input.chat();
  const boardSources = chat
    ? boardGroupsOf({
        dataSets: chat.dataSets,
        principles: chat.principles,
      }).map((group) => {
        const nodes: TreeNode<string>[] = group.items.map((item) => ({
          value: boardValueOf({ view: group.id, id: item.id }),
          label: item.name,
          isLeaf: true,
        }));
        const value = shown?.view === group.id && shown.id ? boardValueOf(shown) : null;

        return {
          id: group.id,
          name: group.name,
          source: { loadChildren: (parent: TreeNode<string> | null) => (parent ? [] : nodes) },
          value,
          expanded: [] as string[],
          key: JSON.stringify(nodes),
        };
      })
    : [];

  const componentRowValue = input.componentRowValue();
  const foldedByHand = input.foldedByHand();
  const outlineChildrenOf = (value: string, rows: OutlineRow[]): [string, TreeNode<string>[]][] =>
    rows.length
      ? [
          [value, rows.map((row) => ({ value: row.value, label: row.label, isLeaf: !row.children.length }))],
          ...rows.flatMap((row) => outlineChildrenOf(row.value, row.children)),
        ]
      : [];
  const marked = node === 'startseite' ? input.markedSection() : null;
  const guideSources = input.explorer().map((group) => {
    const nodes: TreeNode<string>[] = group.nodes.map((item) => ({
      value: nodeValueOf(item),
      label: item.name,
      isLeaf: !item.drawings,
      disabled: item.state === 'open',
    }));
    const drawings = Object.fromEntries(
      group.nodes.flatMap((item) =>
        item.drawings
          ? [
              [
                nodeValueOf(item),
                item.drawings.map(({ id, name }): TreeNode<string> => ({
                  value: drawingNodeValueOf(item.pageId, id),
                  label: name,
                  isLeaf: true,
                })),
              ] as const,
            ]
          : [],
      ),
    );
    const pageValue = pageNodeValueOf(pageId);
    const drawn = group.nodes
      .find((item) => nodeValueOf(item) === pageValue)
      ?.drawings?.find(({ id }) => drawingFrameOf(id) === input.selectedId());
    const isShown = !shown && !componentRowValue && group.nodes.some((item) => item.step === node);
    const value = !isShown
      ? null
      : node !== 'startseite'
        ? node
        : drawn
          ? drawingNodeValueOf(pageId, drawn.id)
          : marked
            ? null
            : pageValue;

    return {
      id: group.id,
      name: group.name,
      source: {
        loadChildren: (parent: TreeNode<string> | null) => (parent ? (drawings[parent.value] ?? []) : nodes),
      },
      value,
      expanded: Object.keys(drawings).filter((row) => foldedByHand.get(row)),
      key: JSON.stringify([nodes, drawings]),
    };
  });

  const shownPage = input.shownPage();
  const outlineTree = input.outlineTree();
  const outlineValue = input.outlineValue();
  const outlineNodes: TreeNode<string>[] = shownPage
    ? [
        ...outlineTree.map(({ value, label, children, disabled }) => ({
          value,
          label,
          isLeaf: !children.length,
          disabled,
        })),
      ]
    : [];
  const outlineChildren: Record<string, TreeNode<string>[]> = Object.fromEntries(
    outlineTree.flatMap((row) => outlineChildrenOf(row.value, row.children)),
  );
  const outlineSources =
    shownPage && !input.aloneSdkRow() && (shownPage.sections.length || shownPage.elements.length || outlineTree.length)
      ? [
          {
            id: 'aufbau',
            name: 'Aufbau',
            source: {
              loadChildren: (parent: TreeNode<string> | null) =>
                parent ? (outlineChildren[parent.value] ?? []) : outlineNodes,
            },
            value: outlineValue,
            expanded: [] as string[],
            key: JSON.stringify([outlineNodes, outlineChildren]),
          },
        ]
      : [];

  const componentTree = input.componentTree();
  const nodesOf = (rows: ComponentTreeRow[]) =>
    rows.map((row): TreeNode<string> => ({ value: row.value, label: row.label, isLeaf: !row.children.length }));
  const rowsByValue = new Map(input.componentRows().map((row) => [row.value, row]));
  const rootNodes = nodesOf(componentTree);
  const value = shown ? null : componentRowValue;
  const componentSources = componentTree.length
    ? [
        {
          id: 'komponenten',
          name: 'Komponenten',
          source: {
            loadChildren: (parent: TreeNode<string> | null) =>
              parent ? nodesOf(rowsByValue.get(parent.value)?.children ?? []) : rootNodes,
          },
          value,
          expanded: [
            ...new Set([
              ...componentTree.flatMap(openedRowsOf),
              ...[...foldedByHand.keys()].filter((row) => rowsByValue.get(row)?.children.length),
            ]),
          ].filter((row) => foldedByHand.get(row) !== false),
          key: JSON.stringify(
            input.componentRows().map(({ value, label, note, around }) => [value, label, note, around]),
          ),
        },
      ]
    : [];

  const usedNodes = input.usedRows().map(({ pageName, sectionName }, index): TreeNode<string> => ({
    value: usedValueOf(index),
    label: useLabelOf({ pageName, section: sectionName }),
    isLeaf: true,
  }));
  const usedSources = usedNodes.length
    ? [
        {
          id: 'verwendet',
          name: 'Verwendet',
          source: { loadChildren: (parent: TreeNode<string> | null) => (parent ? [] : usedNodes) },
          value: null,
          expanded: [] as string[],
          key: JSON.stringify(['verwendet', usedNodes]),
        },
      ]
    : [];

  return [...guideSources, ...componentSources, ...boardSources, ...outlineSources, ...usedSources];
};
