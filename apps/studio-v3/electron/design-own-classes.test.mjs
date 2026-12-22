import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { parse } from 'postcss';
import { declaredClassesOf, staleTemplateOf, withoutOwnClasses } from '../design-own-classes.mts';
import { designTemplateTransform } from '../design-source-fence.mts';
import { contentOnlyCssOf, frameOnlyCssOf } from './replaced-css.mjs';

test('declaredClassesOf reads every selector, escaped names included, and no name that is only negated or quoted', () => {
  const css = `.a.flex > b, .md\\:hidden { x: y } @media (width > 1px) { .c:is(.d) { x: y } }
.w-1\\/2 { x: y } .\\32 xl { x: y } .h-\\[5vh\\].z { x: y } .e:not(.hidden) { x: y } [title=".grid"] { x: url(a.png) }`;
  assert.deepEqual([...declaredClassesOf(css)].sort(), [
    '2xl',
    'a',
    'c',
    'd',
    'e',
    'flex',
    'h-[5vh]',
    'md:hidden',
    'w-1/2',
    'z',
  ]);
});

test('an element lists its classes that the stylesheet beside its template declares, for that page only', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-own-classes-'));
  try {
    const round = join(dir, '.ethlete/design/app/pages/start/layouts-round-1');
    await mkdir(round, { recursive: true });
    await writeFile(join(round, 'a.css'), '.flex { gap: 1px; } .hidden { opacity: 0; }');
    await writeFile(join(round, 'b.css'), '.kopf { gap: 1px; }');
    const html = '<p class="flex p-4">x</p><p [class.hidden]="x">x</p><p [class]="x">x</p><p class="p-4">x</p>';
    assert.equal(
      designTemplateTransform(html, join(round, 'a.html')),
      '<p data-free-el data-own-classes="flex" class="flex p-4">x</p><p data-free-el data-own-classes="hidden" [class.hidden]="x">x</p><p data-free-el data-own-classes="flex hidden" [class]="x">x</p><p data-free-el class="p-4">x</p>',
    );
    assert.doesNotMatch(designTemplateTransform('<p class="flex">x</p>', join(round, 'b.html')), /own-classes/u);
    assert.equal(staleTemplateOf(join(round, 'a.css')), null);
    await writeFile(join(round, 'a.css'), '.flex { gap: 1px; }');
    assert.equal(staleTemplateOf(join(round, 'a.css')), join(round, 'a.html'));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('in a framed page the frame and the content list only the classes of their own css', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-own-classes-'));
  try {
    const round = join(dir, '.ethlete/design/app/pages/team/layouts-round-1');
    await mkdir(round, { recursive: true });
    const css = (frame, content) => [frameOnlyCssOf(frame), contentOnlyCssOf(content)].join('\n');
    await writeFile(join(round, 'a.page.css'), css('.grid, .flex { gap: 1px; }', '.block, .flex:hover { gap: 1px; }'));
    const p = '<p class="grid flex block">x</p>';
    const shown = designTemplateTransform(
      `<div class="grid block">${p}<main data-page-content class="grid block">@if (x) {${p}}</main>${p}</div>`,
      join(round, 'a.page.html'),
    );
    assert.deepEqual(
      [...shown.matchAll(/<(\w+)[^>]*? data-own-classes="([^"]*)"/gu)].map(([, tag, names]) => `${tag} ${names}`),
      ['div grid', 'p grid flex', 'main block', 'p flex block', 'p grid flex'],
    );
    assert.equal(staleTemplateOf(join(round, 'a.page.css')), null);
    await writeFile(join(round, 'a.page.css'), css('.block, .flex { gap: 1px; }', '.grid, .flex:hover { gap: 1px; }'));
    assert.equal(staleTemplateOf(join(round, 'a.page.css')), join(round, 'a.page.html'));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('withoutOwnClasses narrows each utility to elements that do not own its class', () => {
  const css = withoutOwnClasses(
    parse('@layer design-utilities { [data-design-host] .md\\:flex:hover { x: y; & > b { x: y } } }'),
  ).toString();
  assert.ok(css.includes('[data-design-host] .md\\:flex:where(:not([data-own-classes~="md:flex"])):hover {'), css);
  assert.ok(css.includes('& > b {'), css);
});
