import { readFileSync } from 'fs';
import { AddressInfo } from 'net';
import { resolve } from 'path';
import { isDeepStrictEqual } from 'util';
import { readConfig } from '../design-config';
import { createDesignServer } from '../serve';
import { awaitFonts, Browser, DRAW_TIMEOUT_MS } from '../thumb';
import { componentSelectorOf } from './actions';
import { inputInitialsOf } from './dropped-props';
import { LiveError, liveSpecOf, openLivePage } from './live-compare';
import { partKeyOf, ResolvedProduct } from './resolve-product';
import { partLinkOf } from './sketch/part-definition';
import { angularCompilerOf, componentTemplateOf, missingStateOf } from './undesigned-branches';

type Props = Record<string, unknown>;
type Page = Awaited<ReturnType<Awaited<ReturnType<Browser['newContext']>>['newPage']>>;
type LiveBuilt = { props: Props; picture?: Buffer };

const COMPONENT_WAIT_MS = 2_000;
const INPUT_POLL_MS = 100;
const MIN_VISIBLE_SHARE = 0.98;

const visibleShareOf = (element: Element) => {
  const box = element.getBoundingClientRect();
  const width = Math.min(box.right, element.ownerDocument.documentElement.clientWidth) - Math.max(box.left, 0);
  const height = Math.min(box.bottom, element.ownerDocument.documentElement.clientHeight) - Math.max(box.top, 0);
  const area = box.width * box.height;

  return area > 0 ? (Math.max(width, 0) * Math.max(height, 0)) / area : 0;
};

const liveInputsOf = (elements: Element[]) => {
  const ng = (
    globalThis as typeof globalThis & {
      ng?: {
        getComponent(element: Element): Record<string, unknown> | null;
        getDirectiveMetadata(component: object): { inputs: Record<string, string> } | null;
        isSignal(value: unknown): value is () => unknown;
      };
    }
  ).ng;

  return elements.map((element) => {
    const component = ng?.getComponent?.(element);
    const inputs = component && ng?.getDirectiveMetadata?.(component)?.inputs;

    if (!component || !inputs) return null;

    return Object.fromEntries(
      Object.entries(inputs).flatMap(([input, property]) => {
        const value = component[property];
        try {
          const current = ng?.isSignal?.(value) ? value() : value;
          const json = JSON.stringify(current);

          return json === undefined ? [] : [[input, JSON.parse(json) as unknown]];
        } catch {
          return [];
        }
      }),
    );
  });
};

export const liveBuiltShotOf = async (options: {
  target: string;
  product: ResolvedProduct;
  browser: Browser;
  url: string;
  part: string;
  branch: string;
  props: Props;
}): Promise<LiveBuilt | null> => {
  const { target, product, browser, url, part, branch, props } = options;
  const resolved = product.parts.find((candidate) => partKeyOf(candidate) === part);

  if (!resolved) return null;

  const link = partLinkOf(resolved.source);
  const component = link.kind === 'component' ? link.path : link.kind === 'route' ? link.component : null;
  const compiler = await angularCompilerOf();

  if (!component || !compiler) return null;

  const file = resolve(target, component);
  const source = readFileSync(file, 'utf8');
  const selector = componentSelectorOf(source);
  const template = componentTemplateOf(file);

  if (selector === null || template === null) return null;

  const inputs = inputInitialsOf(source);
  const size = Object.values(product.presets).find((preset) => preset.height !== undefined);
  const viewport = { width: size?.width ?? 1280, height: size?.height ?? 800 };
  let base: LiveBuilt | null = null;
  let visible = false;
  const fallback = () => {
    if (visible && base === null) throw new LiveError(`cannot read the live Angular inputs of ${selector}`);

    return base;
  };
  const inspect = async (page: Page) => {
    const hosts = page.locator(selector).filter({ visible: true });

    await hosts
      .first()
      .waitFor({ timeout: COMPONENT_WAIT_MS })
      .catch(() => undefined);
    if ((await hosts.count()) === 0) return null;
    visible = true;
    await awaitFonts(page);
    await page.waitForLoadState('networkidle', { timeout: DRAW_TIMEOUT_MS }).catch(() => undefined);

    const started = Date.now();
    let wait = COMPONENT_WAIT_MS;

    do {
      const instances = await hosts.evaluateAll(liveInputsOf);

      for (const [index, liveProps] of instances.entries()) {
        if (liveProps === null) continue;

        const state = missingStateOf({ compiler, template, inputs, states: { fallback: props }, branch, liveProps });

        base ??= { props: state?.props ?? liveProps };

        if (
          state === null ||
          !Object.entries(state.props).every(([name, value]) => isDeepStrictEqual(liveProps[name], value))
        )
          continue;

        const host = hosts.nth(index);

        if ((await host.evaluate(visibleShareOf)) < MIN_VISIBLE_SHARE) {
          wait = DRAW_TIMEOUT_MS;
          continue;
        }

        return {
          props: liveProps,
          picture: await host.screenshot({ animations: 'disabled', timeout: DRAW_TIMEOUT_MS }),
        };
      }

      await page.waitForTimeout(INPUT_POLL_MS);
    } while (Date.now() - started < wait);

    return null;
  };
  const live = liveSpecOf({ target, product });

  if (typeof live === 'string') {
    const routes = new Set([
      ...(link.kind === 'route' ? [link.route] : []),
      '/',
      ...product.parts.flatMap(({ source }) => {
        const page = partLinkOf(source);

        return page.kind === 'route' ? [page.route] : [];
      }),
    ]);
    const context = await browser.newContext({ viewport });

    try {
      const page = await context.newPage();

      for (const route of routes) {
        const address = new URL(route, url);

        if (address.origin !== new URL(url).origin) continue;
        await page.goto(address.href, { timeout: DRAW_TIMEOUT_MS });

        const captured = await inspect(page);

        if (captured) return captured;
      }

      return fallback();
    } finally {
      await context.close();
    }
  }

  const config = readConfig(target) ?? {};
  const server = await createDesignServer({ target, config, listen: true, port: 0 });

  try {
    await server.listen();

    for (const page of Object.values(live.spec.pages)) {
      for (const state of Object.values(page.states)) {
        const context = await browser.newContext({ viewport, timezoneId: 'UTC' });

        try {
          const opened = await openLivePage({
            ...live,
            context,
            url,
            size: viewport,
            page,
            state,
            server: `http://localhost:${(server.httpServer?.address() as AddressInfo).port}`,
            checkout: target,
            timeout: DRAW_TIMEOUT_MS,
            useLiveData: true,
          });
          const captured = await inspect(opened.page);

          if (captured) return captured;
        } catch (error) {
          if (!(error instanceof LiveError)) throw error;
        } finally {
          await context.close();
        }
      }
    }

    return fallback();
  } finally {
    await server.close();
  }
};
