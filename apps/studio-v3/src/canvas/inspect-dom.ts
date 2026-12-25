import { innermostPartOf, rectHolds, shownRectOf } from '../app/canvas-layout';
import { namedElementsOf } from '../app/page-outline';
import { aloneEntriesOf, aloneIdOf, aloneRootIn } from './alone-outline-dom';
import { DesignComponentSiteComponent } from './design-component-site.component';
import { freeSectionIdOf } from './free-page-frame';
import { inspectOutlineOf, isDrawn, outlineElementAt } from './page-outline-dom';

type Point = { x: number; y: number };
type PageSite = { site: DesignComponentSiteComponent; element: HTMLElement };
type Named = { element: Element; name: string };
export type InspectMark = { name: string; size: string; left: number; top: number; width: number; height: number };

const listedIn = (
  root: Element,
  {
    entries,
    names,
    name,
  }: { entries: Parameters<typeof namedElementsOf>[0]; names: ReadonlyMap<string, string>; name: string },
): Named[] => [
  ...(name ? [{ element: root, name }] : []),
  ...namedElementsOf(entries, names).flatMap(({ path, name }) => {
    const element = outlineElementAt(root, path);

    return element ? [{ element, name }] : [];
  }),
];

/** The named elements of the page frames, read once per section until `drop()`. */
export const createInspector = () => {
  let lists = new WeakMap<Element, Named[]>();

  const listOf = ({ site, element: host }: PageSite, point: Point): Named[] => {
    const names = new Map((site.page()?.components ?? []).map(({ id, name }) => [id, name]));
    const alone = site.alone();
    const id = alone ? null : site.sectionDom.sectionIdAt(point);
    const root = alone
      ? aloneRootIn(host)
      : site.sectionDom.sectionElementsOf().find((section) => freeSectionIdOf(section) === id);
    if (!root) return [];
    const known = lists.get(root);
    if (known) return known;
    const name = alone
      ? (typeof alone === 'string' && names.get(aloneIdOf(alone))) || ''
      : (root.getAttribute('data-name')?.trim() ?? '');
    const entries = alone ? aloneEntriesOf(root) : inspectOutlineOf(root, name);
    const list = listedIn(root, { entries, names, name });
    lists.set(root, list);

    return list;
  };

  return {
    drop: () => (lists = new WeakMap()),
    markAt: (pageSite: PageSite, point: Point): InspectMark | null => {
      const held = listOf(pageSite, point).filter(
        ({ element }) => element.isConnected && rectHolds(element.getBoundingClientRect(), point) && isDrawn(element),
      );
      const hits = held.map(({ element }, index) => ({
        partId: `${index}`,
        rect: shownRectOf(element as HTMLElement),
      }));
      const hit = innermostPartOf(hits, point);
      const found = hit === null ? undefined : held[Number(hit)];
      const rect = hit === null ? undefined : hits[Number(hit)]?.rect;
      const size = found && pageSite.site.sectionDom.localRectOf(found.element);
      if (!found || !rect || !size) return null;

      return {
        name: found.name,
        size: `${Math.round(size.width)} × ${Math.round(size.height)}`,
        left: rect.left,
        top: rect.top,
        width: rect.right - rect.left,
        height: rect.bottom - rect.top,
      };
    },
  };
};
