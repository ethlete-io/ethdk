import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Chromium, chromiumOf } from '../browser';
import { readConfig } from '../design-config';
import { INSPECT_LOADS_PER_PAGE, renderIssueLineOf, renderIssuesOf } from './render-check';

const REPO = resolve(__dirname, '../../../../../..');
const STUDIO_MENU_ROUND = [
  'elements/studio-menu',
  'pages/flows',
  'pages/inbox',
  'pages/inventory',
  'pages/sketches',
  'pages/system',
];

const countingChromiumOf = (options: { switches: boolean }) => {
  const loads: string[] = [];
  const counting = async (at: string) => {
    const resolved = await chromiumOf(at);

    if (!resolved) return null;

    const launch: Chromium['launch'] = async (launched) => {
      const browser = await resolved.chromium.launch(launched);
      const newContext = browser.newContext.bind(browser);

      browser.newContext = async (...args) => {
        const created = await newContext(...args);

        if (!options.switches)
          await created.addInitScript(() =>
            Object.defineProperty(window, 'etSwitchState', { get: () => undefined, set: () => undefined }),
          );

        created.on('request', (request) => {
          if (
            request.isNavigationRequest() &&
            request.frame().parentFrame() === null &&
            request.url().includes('/frame.html')
          )
            loads.push(request.url());
        });

        return created;
      };

      return browser;
    };

    return { ...resolved, chromium: { ...resolved.chromium, launch } as Chromium };
  };

  return { loads, chromiumOf: counting };
};

const drawRound = async (switches: boolean) => {
  const config = readConfig(REPO);

  if (!config) throw new Error(`${REPO} has no design config`);

  const counted = countingChromiumOf({ switches });
  const result = await renderIssuesOf({
    target: REPO,
    config,
    jobs: [{ product: 'studio', sketch: null, parts: STUDIO_MENU_ROUND }],
    chromiumOf: counted.chromiumOf,
  });

  if ('unavailable' in result) throw new Error(result.unavailable);

  return { result, loads: counted.loads };
};

describe('the render check on the parts the studio-menu round draws', () => {
  it('opens one page per eight states of a part and finds what a fresh load per state finds', async () => {
    const fresh = await drawRound(false);
    const reused = await drawRound(true);
    const statesPerPart = STUDIO_MENU_ROUND.map(
      (part) => reused.result.drawn.filter((drawn) => drawn.part === part).length,
    );
    const linesOf = ({ result }: typeof fresh) => [...result.issues, ...result.warnings].map(renderIssueLineOf).sort();

    expect(fresh.loads.length).toBeGreaterThanOrEqual(statesPerPart.reduce((sum, states) => sum + states, 0));
    expect(reused.loads.length).toBeLessThanOrEqual(
      statesPerPart.reduce((sum, states) => sum + Math.ceil(states / INSPECT_LOADS_PER_PAGE), 0),
    );
    expect(linesOf(reused)).toEqual(linesOf(fresh));
  }, 600_000);
});
