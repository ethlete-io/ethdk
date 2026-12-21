import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SDK_PARTS } from '../src/app/sdk-parts.ts';
import { instructionsOf } from './agent-process.mjs';
import { repairPromptOf, workerPromptOf } from './layout-fan-out.mjs';

const ONE_HANDED = /one-handed/u;

test('the start page prompt asks for explicit phone navigation and a one-handed check, also for a Codex or later round', () => {
  const prompt = instructionsOf(false);

  assert.match(prompt, /390 px, not\s+the desktop page squeezed/u);
  assert.match(prompt, /bottom bar for a few peer destinations/u);
  assert.match(prompt, ONE_HANDED);
  assert.match(prompt.slice(prompt.indexOf('### Changes to the page')), ONE_HANDED);
});

test('the worker brief and the shot review carry the phone decisions', () => {
  const brief = [{ id: 'a', name: 'A', direction: 'd', recommended: true }];
  const worker = workerPromptOf(brief[0], brief, '/nonexistent');

  assert.match(worker, /Decide the phone \(390 px\) explicitly/u);
  assert.match(worker, /bottom bar for a few peer destinations/u);
  assert.match(
    repairPromptOf([], { shots: [{ device: 'phone', path: '/x.png', width: 390, height: 844 }], files: 'f' }),
    /einhändig/u,
  );
});

test('a free-page session gets the SDK part catalog of the registry instead of the section format', () => {
  const prompt = instructionsOf(false, { freePage: true });

  assert.equal(prompt.includes('### Section format'), false);
  assert.match(prompt, /### SDK parts/u);
  for (const kind of Object.keys(SDK_PARTS)) assert.match(prompt, new RegExp(`- \`${kind}\` \\(`, 'u'), kind);
  assert.match(prompt, /### Changes to the page/u);
});
