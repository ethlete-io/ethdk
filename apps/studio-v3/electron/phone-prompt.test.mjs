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

test('the start page prompt and the worker brief say how to declare a device-only node, and the review lists them', () => {
  const brief = [{ id: 'a', name: 'A', direction: 'd', recommended: true }];
  for (const prompt of [instructionsOf(false), workerPromptOf(brief[0], brief, '/nonexistent')]) {
    assert.match(prompt, /data-only="phone"` or `data-only="desktop"/u);
    assert.match(prompt, /one node restyled by CSS/u);
  }
  const review = repairPromptOf([], {
    shots: [{ device: 'phone', path: '/x.png', width: 390, height: 844 }],
    files: 'f',
    only: { phone: ['Leiste', 'form.suche'], desktop: [] },
  });
  assert.match(review, /Nur Mobil: Leiste, form\.suche\. Nur Desktop: keins\./u);
});

test('the start page prompt draws an Angular template with Tailwind, Studio elements and refusals fixed before done', () => {
  for (const prompt of [instructionsOf(false), instructionsOf(false, { freePage: true })]) {
    const start = prompt.slice(prompt.indexOf('## Start page'), prompt.indexOf('### Changes to the page'));

    assert.match(start, /an Angular template/u);
    assert.doesNotMatch(start, /any HTML/u);
    assert.match(start, /Layout, spacing, size and type are Tailwind utilities/u);
    assert.match(start, /only what utilities cannot say/u);
    assert.match(start, /No preflight, browser defaults apply/u);
    assert.match(start, /No Tailwind colour name exists/u);
    assert.doesNotMatch(start, /any CSS|\.leiste \{|your own media query/u);
    assert.match(start, /var\(--et-tone-fill-rest\)/u);
    for (const tag of ['studio-part', 'studio-logo', 'studio-icon', 'studio-media', 'studio-repeat', 'studio-field'])
      assert.match(start, new RegExp(`^- \`<${tag}[ >]`, 'mu'));
    assert.match(start, /never hand-build a\s+control an SDK part covers/u);
    assert.match(start, /\| assetUrl/u);
    assert.match(start, /fix every one before you end the turn/u);
  }
});

test('a variant session knows the record of an SDK part and may write it, and no sentence prefers its own markup', () => {
  const brief = [{ id: 'a', name: 'A', direction: 'd', recommended: true }];
  const worker = workerPromptOf(brief[0], brief, '/nonexistent');
  assert.match(worker, /`pages\/start\/layouts-round-1\/parts\/a\.json`/u);
  assert.match(worker, /`pages\/start\/layouts-round-1\/data\/a\.json`/u);
  for (const prompt of [instructionsOf(false), instructionsOf(false, { freePage: true })]) {
    assert.equal(prompt.split('{ "parts": { "<id>": { "name"').length, 2, 'the record format stands once');
    assert.equal(prompt.split('"rows": [{ "<feld>": "<Text>" }]').length, 2, 'the data set format stands once');
    assert.match(prompt, /A field listed in `images` holds each row's own picture id/u);
    assert.match(prompt, /at most\s+100\) for THIS/u);
    assert.doesNotMatch(prompt, /plain markup is fine too|may build its own anatomy/u);
    assert.match(prompt, /own anatomy in plain markup only where none does/u);
  }
});
