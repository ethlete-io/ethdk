import { innermostPartOf, rectHolds, shownRectOf } from '../app/canvas-layout';
import { namedElementsOf } from '../app/page-outline';
import { aloneEntriesOf, aloneIdOf, aloneRootIn } from './alone-outline-dom';
import { DesignComponentSiteComponent } from './design-component-site.component';
import { freeSectionIdOf } from './free-page-frame';
import { componentIdOf, inspectOutlineOf, isDrawn, isSdkPart, outlineElementAt } from './page-outline-dom';

type Point = { x: number; y: number };
type PageSite = { site: DesignComponentSiteComponent; element: HTMLElement };
type Sign = 'component' | 'sdk' | null;
type Named = { element: Element; name: string; sign: Sign; path: readonly number[] };
type Hit = Named & { rect: ReturnType<typeof shownRectOf> };
export type InspectMark = {
  name: string;
  sign: Sign;
  size: string;
  left: number;
  top: number;
  width: number;
  height: number;
};

const signOf = (element: Element, isComponent: boolean): Sign => {
  if (isComponent) return 'component';

  return isSdkPart(element) ? 'sdk' : null;
};

const listedIn = (
  root: Element,
  {
    entries,
    names,
    name,
    isAlone,
  }: {
    entries: Parameters<typeof namedElementsOf>[0];
    names: ReadonlyMap<string, string>;
    name: string;
    isAlone: boolean;
  },
): Named[] => [
  ...(name
    ? [{ element: root, name, sign: isAlone && componentIdOf(root) ? ('component' as const) : null, path: [] }]
    : []),
  ...namedElementsOf(entries, names).flatMap(({ path, name, isComponent }) => {
    const element = outlineElementAt(root, path);

    return element ? [{ element, name, sign: signOf(element, isComponent), path }] : [];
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
    const list = listedIn(root, { entries, names, name, isAlone: !!alone });
    lists.set(root, list);

    return list;
  };

  const hitAt = (pageSite: PageSite, point: Point): Hit | null => {
    const held = listOf(pageSite, point).filter(
      ({ element }) => element.isConnected && rectHolds(element.getBoundingClientRect(), point) && isDrawn(element),
    );
    const hits = held.map((named, index) => ({
      ...named,
      partId: `${index}`,
      rect: shownRectOf(named.element as HTMLElement),
    }));
    const hit = innermostPartOf(hits, point);

    return hit === null ? null : (hits[Number(hit)] ?? null);
  };

  return {
    drop: () => (lists = new WeakMap()),
    hitAt,
    markAt: (pageSite: PageSite, point: Point): InspectMark | null => {
      const hit = hitAt(pageSite, point);
      const size = hit && pageSite.site.sectionDom.localRectOf(hit.element);
      if (!size) return null;
      const { name, sign, rect } = hit;

      return {
        name,
        sign,
        size: `${Math.round(size.width)} × ${Math.round(size.height)}`,
        left: rect.left,
        top: rect.top,
        width: rect.right - rect.left,
        height: rect.bottom - rect.top,
      };
    },
  };
};
