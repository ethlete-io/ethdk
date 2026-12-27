/* eslint-disable ethlete/no-dom-query -- the page is the agent's own markup; no Angular query sees it */
import { innermostPartOf, shownRectOf } from '../app/canvas-layout';
import { sectionPartIdOf } from '../app/explorer-tree';
import { FrameOutline, OutlineEntry } from '../app/page-outline';
import { componentFrameOutlineOf, elementsUpFrom, outlineElementAt, pathFrom, selectorOf } from './page-outline-dom';

const COMPONENT_PREFIX = 'studio-component-';

const SECTION_PREFIX = 'studio-element-';

export const aloneIdOf = (attribute: string) => {
  if (attribute.startsWith(SECTION_PREFIX)) return sectionPartIdOf(attribute.slice(SECTION_PREFIX.length));

  return attribute.startsWith(COMPONENT_PREFIX) ? attribute.slice(COMPONENT_PREFIX.length) : attribute;
};

export const aloneRootIn = (host: Element) => host.querySelector<HTMLElement>('[data-studio-alone]');

const withSelectors = (
  entries: readonly OutlineEntry[],
  { root, attribute }: { root: Element; attribute: string },
): OutlineEntry[] =>
  entries.map((entry) => {
    const element = entry.path && outlineElementAt(root, entry.path);

    return {
      ...entry,
      ...(element && {
        selector: selectorOf(
          elementsUpFrom(element, (one) => one !== root),
          `[${attribute}]`,
        ),
      }),
      ...(entry.children && { children: withSelectors(entry.children, { root, attribute }) }),
    };
  });

/** What the component standing alone under `host` holds; null while the frame still shows another one. */
export const aloneOutlineOf = (
  host: Element,
  { file, device, attribute }: { file: string; device: FrameOutline['device']; attribute: string },
): FrameOutline | null => {
  const root = aloneRootIn(host);
  if (root && !root.hasAttribute(attribute)) return null;

  const outline = componentFrameOutlineOf(root, { file, device, id: aloneIdOf(attribute) });
  const { component } = outline;

  return root && component
    ? { ...outline, component: { ...component, entries: withSelectors(component.entries, { root, attribute }) } }
    : outline;
};

export const aloneEntriesOf = (root: Element) =>
  componentFrameOutlineOf(root, { file: '', device: 'desktop', id: '' }).component?.entries ?? [];

const pathsIn = (entries: readonly OutlineEntry[]): number[][] =>
  entries.flatMap(({ path, children }) => [...(path ? [path] : []), ...pathsIn(children ?? [])]);

/** The path of the innermost listed element of the component alone under a canvas point. */
export const aloneElementPathAt = (host: Element, point: { x: number; y: number }) => {
  const root = aloneRootIn(host);
  if (!root) return null;
  const { component } = componentFrameOutlineOf(root, { file: '', device: 'desktop', id: '' });
  const paths = pathsIn(component?.entries ?? []);
  const hit = innermostPartOf(
    paths.flatMap((path, index) => {
      const element = outlineElementAt(root, path);

      return element ? [{ partId: `${index}`, rect: shownRectOf(element as HTMLElement) }] : [];
    }),
    point,
  );

  return hit === null ? null : (paths[Number(hit)] ?? null);
};

export const aloneElementAt = (host: Element, path: readonly number[]) => {
  const root = aloneRootIn(host);

  return root ? (outlineElementAt(root, path) ?? null) : null;
};

export const alonePathOf = (host: Element, element: Element) => {
  const root = aloneRootIn(host);

  return root?.contains(element) ? pathFrom(root, element) : null;
};
