/* eslint-disable no-restricted-globals, ethlete/no-direct-dom-manipulation, ethlete/no-dom-query -- Playwright runs the comparison in an inert Chromium document. */
import { Part } from '../../../../../design/define-part';
import { resolve } from 'path';
import { DesignConfig } from '../../design-config';
import { assetRoot } from '../../package-root';
import { fsUrl } from '../../vite-paths';
import { drawingOn, WarmDraw } from '../../warm-draw';
import { partDependenciesOf } from '../imports';
import { Problem } from '../problem';
import { partFilesOf } from '../product';
import { partKeyOf, ResolvedProduct } from '../resolve-product';
import { productModuleIdOf, SketchVariant } from '../system-modules';
import { EDIT_OLD } from './edit-old-base';
import { isEditSketch } from './merged-parts';
import { overlaySketch } from './overlay';
import { Sketch, variantDirOf } from './sketch';

type Props = Record<string, unknown>;
type PagePart = Part<Props>;
type PageModule = { default?: PagePart };

type SwitchValue = string | number | boolean;
type SwitchCase = { name: string; value: SwitchValue; comparisons: SwitchValue[] };

const switchCasesOf = (page: PagePart, previous?: PagePart): SwitchCase[] => {
  const baseline = Object.values((previous ?? page).states ?? {})[0];

  return Object.entries(page.switches ?? {}).flatMap(([name, values]) => {
    const existing = new Set([...(previous?.switches?.[name] ?? []), baseline?.[name]]);
    const unique = [...new Set(values)];
    const comparisons = unique.filter((value) => existing.has(value));

    return unique.filter((value) => !existing.has(value)).map((value) => ({ name, value, comparisons }));
  });
};

const routedCasesOf = async ({
  part,
  drawState,
  markNgStyles,
  cases,
  imports,
  page,
}: {
  part: PagePart;
  drawState: typeof import('../../../../../design/define-part').drawState;
  markNgStyles: typeof import('../../../../../design/define-call').markNgStyles;
  cases: SwitchCase[];
  imports: string[];
  page: string;
}) => {
  const base = Object.values(part.states)[0];

  if (!base) return [];

  const draw = async (props: Props) => {
    const restoreStyles = markNgStyles();

    try {
      return await drawState(part, props);
    } finally {
      restoreStyles();
    }
  };

  const partitionOf = (body: string) => {
    const fragment = document.createElement('template');
    const roots: { part: string; markup: string }[] = [];

    fragment.innerHTML = body;

    for (const root of fragment.content.querySelectorAll('[data-et-part]')) {
      if (!fragment.content.contains(root)) continue;

      const keys = (root.getAttribute('data-et-part') ?? '').split(/\s+/u);
      const part = keys.reverse().find((key) => imports.includes(key));

      if (!part || keys.includes(page)) continue;

      roots.push({ part, markup: root.outerHTML });
      root.replaceWith(document.createComment(part));
    }

    return { outside: fragment.innerHTML, roots };
  };

  const routed: { name: string; value: SwitchValue; owner: string }[] = [];

  for (const { name, value, comparisons } of cases) {
    const after = await draw({ ...base, [name]: value });
    const revised = partitionOf(after.body);
    const owners = new Set<string>();

    for (const other of new Set([base[name], ...comparisons])) {
      if (other === value) continue;

      const before = await draw({ ...base, [name]: other });

      if (before.styles !== after.styles) continue;

      const original = partitionOf(before.body);

      if (original.outside !== revised.outside || original.roots.length !== revised.roots.length) continue;
      if (original.roots.some((root, index) => root.part !== revised.roots[index]?.part)) continue;

      const changed = revised.roots.filter((root, index) => root.markup !== original.roots[index]?.markup);

      if (changed.length === 1 && changed[0]) owners.add(changed[0].part);
    }

    const [owner] = owners;

    if (owners.size === 1 && owner) routed.push({ name, value, owner });
  }

  return routed;
};

export const pageSwitchProblemsOf = async (options: {
  target: string;
  config: DesignConfig;
  warm?: WarmDraw;
  product: ResolvedProduct;
  sketch: Sketch;
  variant: string;
}): Promise<Problem[]> => {
  const { product, sketch, variant } = options;
  const directEdit = isEditSketch(sketch) && sketch.variants.includes(EDIT_OLD);

  if (directEdit && variant === EDIT_OLD) return [];

  const pages = partFilesOf(variantDirOf(sketch, variant)).parts.filter((part) => part.layer === 'pages');

  if (pages.length === 0) return [];

  const previous = directEdit ? partFilesOf(variantDirOf(sketch, EDIT_OLD)).parts : product.parts;
  const oldDrawing = directEdit ? { target: sketch.target, variant: EDIT_OLD } : null;
  const overlay = overlaySketch(options);

  return drawingOn(options, async ({ server, queue, base }) => {
    const moduleId = (file: string, drawing: SketchVariant | null) =>
      productModuleIdOf({ file, product: product.name, sketch: drawing });
    const load = async (id: string) => ((await server.ssrLoadModule(id)) as PageModule).default;
    const problems: Problem[] = [];

    for (const page of pages) {
      const part = partKeyOf(page);
      const resolved = overlay.parts.find((candidate) => candidate.file === page.file);

      if (!resolved) continue;

      const imports = partDependenciesOf(resolved)
        .filter((entry) => !entry.stylesheet)
        .map(partKeyOf);

      if (imports.length === 0) continue;

      const oldPage = previous.find((entry) => partKeyOf(entry) === part);
      const problem = { rule: 'STATES', file: page.file, part };

      try {
        const id = moduleId(page.file, { target: sketch.target, variant });
        const current = await load(id);

        if (!current?.switches) continue;

        const before = oldPage ? await load(moduleId(oldPage.file, oldDrawing)) : undefined;
        const cases = switchCasesOf(current, before);

        if (cases.length === 0) continue;

        const routed = await queue.run(async (browser) => {
          const parser = await browser.newPage();
          const url = new URL('/', base);

          url.searchParams.set('product', product.name);

          try {
            await parser.route(url.href, (route) =>
              route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }),
            );
            await parser.goto(url.href);

            return await parser.evaluate<Awaited<ReturnType<typeof routedCasesOf>>>(`(async () => {
              const { default: part } = await import(${JSON.stringify(fsUrl(id))});
              const { drawState } = await import(${JSON.stringify(fsUrl(resolve(assetRoot(), 'define-part.ts')))});
              const { markNgStyles } = await import(${JSON.stringify(fsUrl(resolve(assetRoot(), 'define-call.ts')))});
              return (${routedCasesOf})({ part, drawState, markNgStyles, ...${JSON.stringify({ cases, imports, page: part })} });
            })()`);
          } finally {
            await parser.close();
          }
        });

        for (const { name, value, owner } of routed)
          problems.push({
            ...problem,
            message: `${part} switch ${name}=${JSON.stringify(value)} only changes ${owner} - add the case to ${owner}`,
          });
      } catch (error) {
        problems.push({
          ...problem,
          message: `cannot verify the switch values of ${part}: ${error instanceof Error ? error.message : String(error)}`,
        });
      }
    }

    return problems;
  });
};
