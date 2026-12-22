import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { templateImportsOf } from './design-component.mjs';
import { splitFilesOf } from './split-page.mjs';
import { expandStudioMedia } from './studio-media-markup.mjs';

const expand = (html) => expandStudioMedia(html, 'page.html').html;

test('the tag stays as written; in a repeat its field becomes the bound asset of the row', () => {
  const page = '<studio-media kind="video" label="Probe" class="clip"></studio-media>';
  assert.equal(expand(page), page);
  assert.match(
    expand(
      '<studio-repeat set="neu"><studio-media kind="image" field="poster" purpose="Poster" aspect="2:3"></studio-media></studio-repeat>',
    ),
    /<studio-media kind="image" \[asset\]="studioRow\.poster\?\.trim\(\)" purpose="Poster"/u,
  );
});

test('the placeholder is no unknown element of the template', () => {
  const read = templateImportsOf('<studio-media kind="video" label="Probe"></studio-media>', 'page.html');

  assert.deepEqual(read.unknownElements, []);
  assert.deepEqual(read.studioImports, ['StudioMediaComponent']);
});

test('the split css keeps a rule on the video tag beside the video', () => {
  const { files } = splitFilesOf({
    html: '<section data-section="buehne"><div class="grid"><studio-media kind="video" label="Probe"></studio-media></div></section>',
    css: '.grid studio-media{border-radius:2rem}',
  });

  assert.match(files['elements/buehne/buehne.css'], /studio-media/u);
});

test('a row by a field is its own element, so a row layout reaches it; a row of loose content gets a box', () => {
  const { html } = expandStudioMedia(
    '<studio-repeat set="a" by="art"><article><studio-field name="titel"></studio-field></article></studio-repeat>',
    'page.html',
  );
  assert.match(html, /\{<article \[attr\.data-row\]="studioRow\.art">/u);
  assert.doesNotMatch(html, /<span|display: contents/u);
  const loose = expandStudioMedia(
    '<studio-repeat set="a" by="art"><studio-field name="titel"></studio-field></studio-repeat>',
    'page.html',
  );
  assert.match(loose.html, /\{<span \[attr\.data-row\]="studioRow\.art">\{\{ studioRow\.titel \}\}<\/span>\}/u);
});
