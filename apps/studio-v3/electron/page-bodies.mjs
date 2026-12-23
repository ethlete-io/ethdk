import { childrenOf } from '../src/app/free-section.ts';
import { sectionLabelOf } from '../src/app/explorer-tree.ts';

/** The nodes of a free page cut at its sections: per outermost `data-section` element its id and its nodes, inside the loops that stand around it, and as `rest` what stands in no section. */
export const freeSectionBodiesOf = (nodes) => {
  const sections = [];
  const cut = (list, wrap) =>
    list.flatMap((node) => {
      const sectionId =
        node.kind === 'raw' ? node.attributes.find(([name]) => name === 'data-section')?.[1] : undefined;
      if (sectionId !== undefined) {
        sections.push({ sectionId: sectionId.trim(), nodes: [wrap(node)] });

        return [];
      }
      const inner = node.kind === 'loop' ? (child) => wrap({ ...node, children: [child] }) : wrap;
      const children = childrenOf(node);

      return [children.length ? { ...node, children: cut(children, inner) } : node];
    });
  const rest = cut(nodes, (node) => node);

  return { sections, rest };
};

/** The bodies of a split page whose uses a board lists, `tree` giving its parsed nodes: one per section under the name the explorer shows, and one without a name for what stands in no section. */
export const splitBodiesOf = (page, tree) => {
  let cut;
  const bodies = () => (cut ??= freeSectionBodiesOf(tree()));

  return [
    ...page.sections.map((section) => ({
      id: section.id,
      name: sectionLabelOf(page, section),
      tree: () =>
        bodies()
          .sections.filter(({ sectionId }) => sectionId === section.id)
          .flatMap(({ nodes }) => nodes),
    })),
    { id: '', name: '', tree: () => bodies().rest },
  ];
};
