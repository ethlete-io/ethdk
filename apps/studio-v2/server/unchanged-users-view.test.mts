import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { forgetStudioUrl, recordStudioUrl, unchangedUsersOf } from './cell-picture.mts';

test('a ready change whose part has no merged users folds none without waiting for a user pair', async (context) => {
  const designRoot = mkdtempSync(join(tmpdir(), 'studio-v2-unchanged-users-'));
  context.after(() => {
    forgetStudioUrl(designRoot);
    rmSync(designRoot, { recursive: true, force: true });
  });
  recordStudioUrl(designRoot, { address: '127.0.0.1', family: 'IPv4', port: 4510 });

  const waited: string[] = [];
  const locatorOf = (selector: string) => ({
    first: () => ({
      waitFor: async () => {
        waited.push(selector);
        if (selector === '[data-user-pair]') throw new Error('Timeout 60000ms exceeded');
      },
    }),
    count: async () => 0,
    all: async () => [],
  });
  const page = {
    goto: async () => undefined,
    locator: locatorOf,
    evaluate: async () => undefined,
  };
  context.mock.method(chromium, 'launch', async () => ({ newPage: async () => page, close: async () => undefined }));

  assert.deepEqual(await unchangedUsersOf(designRoot, 'example', 'foundations-radius'), []);
  assert.deepEqual(waited, ['[data-change-ready]']);
});
