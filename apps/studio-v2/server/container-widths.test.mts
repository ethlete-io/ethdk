import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { forgetStudioUrl, recordStudioUrl } from './cell-picture.mts';
import { containerWidthsOf } from './container-widths.mts';
import { writeFileMaking } from './sketch-actions.mts';

test('container measurements open the merged user preview before waiting for its frame', async (context) => {
  const designRoot = mkdtempSync(join(tmpdir(), 'studio-v2-container-widths-'));
  const product = 'example';
  const part = 'components/card';
  const user = 'components/rail';
  const writePart = (name: string, source: string) =>
    writeFileMaking(join(designRoot, product, name, 'direction.component.ts'), source);

  context.after(() => {
    forgetStudioUrl(designRoot);
    rmSync(designRoot, { recursive: true, force: true });
  });
  writeFileMaking(join(designRoot, product, 'merged.json'), JSON.stringify({ [part]: 'a', [user]: 'a' }));
  writePart(part, "@Component({ selector: 'et-test-card' })\nexport class Card {}\n");
  writePart(user, `import { Card } from '@design/${part}';\nexport default class Rail {}\n`);
  recordStudioUrl(designRoot, { address: '127.0.0.1', family: 'IPv4', port: 4510 });

  let opened = false;
  const frame = {
    first: () => frame,
    locator: () => ({
      first: () => ({
        waitFor: async () => {
          if (!opened) throw new Error('The preview frame has not been mounted');
        },
      }),
    }),
    evaluate: async () => 320,
  };
  const openButton = {
    and: () => openButton,
    click: async () => {
      opened = true;
    },
  };
  const page = {
    goto: async () => undefined,
    locator: () => frame,
    getByRole: (_role: string, { name, exact }: { name: string; exact: boolean }) => {
      assert.equal(name, user);
      assert.equal(exact, true);
      return openButton;
    },
    evaluate: async () => undefined,
    setViewportSize: async () => undefined,
    close: async () => undefined,
  };
  context.mock.method(chromium, 'launch', async () => ({ newPage: async () => page, close: async () => undefined }));

  assert.deepEqual(await containerWidthsOf(designRoot, product, part), [{ user, width: 320 }]);
});
