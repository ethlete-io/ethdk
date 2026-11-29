import { readFileSync } from 'fs';
import { join } from 'path';
import { chromium, type Browser } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ActionElement, actionOwnersOf, actionScanScriptOf, embeddedOwnersScriptOf, ownScopeOf } from './actions';

const AGENT_CONNECT_OPEN = readFileSync(
  join(__dirname, '../__fixtures__/studio-agent-connect-dialog-open-b1028.html'),
  'utf8',
);

const DECLARED: Record<string, string[]> = {
  'components/copy-button': ['emit:copySucceed'],
  'components/button': [],
  'components/dialog': [],
};

describe('action owners of a host-declared action', () => {
  let browser: Browser | undefined;

  beforeAll(async () => {
    browser = await chromium.launch().catch(() => undefined);
  });

  afterAll(async () => {
    await browser?.close();
  });

  it('checks the copy buttons of agent-connect-dialog, whose emit:copy no embedded part declares, as its own', async (context) => {
    if (!browser) return context.skip('no browser');

    const page = await browser.newPage();

    try {
      await page.setContent(AGENT_CONNECT_OPEN);

      const found = (await page.evaluate(actionScanScriptOf(['body']))) as ActionElement[];
      const owners = (await page.evaluate(embeddedOwnersScriptOf('components/agent-connect-dialog'))) as Record<
        string,
        string[]
      >;
      const design = found.map((element) => ({
        ...element,
        owners: actionOwnersOf({
          action: element.action,
          owners: owners[String(element.probe)] ?? [],
          declaredOf: (part) => DECLARED[part],
        }),
      }));
      const scope = ownScopeOf({ design, app: [], hosts: [], samples: new Set() });

      expect(scope.design.map((element) => element.action)).toEqual([
        'emit:close',
        'emit:copy',
        'emit:copy',
        'emit:copy',
      ]);
    } finally {
      await page.close();
    }
  });

  it('keeps an action the embedded part declares, or whose declared actions are unknown, with that part', () => {
    const owners = ['components/copy-button'];

    expect(actionOwnersOf({ action: 'emit:copySucceed', owners, declaredOf: (part) => DECLARED[part] })).toEqual(
      owners,
    );
    expect(actionOwnersOf({ action: 'emit:copy', owners, declaredOf: () => undefined })).toEqual(owners);
    expect(actionOwnersOf({ action: null, owners, declaredOf: () => [] })).toEqual(owners);
  });
});
