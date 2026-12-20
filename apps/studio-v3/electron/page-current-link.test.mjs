import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { frameOf, pageInFrameOf, pageOf } from './page.mjs';

const product = new URL('./fixtures/cases/r2-tomflix/.ethlete/design/tomflix/pages/', import.meta.url);
const read = (id) => readFileSync(new URL(`${id}/page.json`, product), 'utf8');
const startPage = pageOf(read('start'));
const sammlung = pageOf(read('sammlung'), { id: 'sammlung' });

const activeLinksOf = (page) =>
  page.sections
    .filter((section) => section.area === 'top')
    .flatMap((section) => [...section.html.matchAll(/<a\b[^>]*class="[^"]*\bis-active\b[^"]*"[^>]*>([^<]*)<\/a>/gu)])
    .map((match) => match[1]);

test('the shared header of the Sammlung page marks Sammlung, not Start', () => {
  const page = pageInFrameOf(sammlung, frameOf(startPage));
  assert.deepEqual(activeLinksOf(page), ['Sammlung']);
});

test('the start page keeps Start as its current link', () => {
  assert.deepEqual(activeLinksOf(startPage), ['Start']);
});

test('the frame of the start page is not changed by a further page', () => {
  pageInFrameOf(sammlung, frameOf(startPage));
  assert.deepEqual(activeLinksOf(startPage), ['Start']);
});
