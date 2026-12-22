import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { templateImportsOf } from './design-component.mjs';
import { splitFilesOf } from './split-page.mjs';
import { expandStudioMedia } from './studio-media-markup.mjs';

const expand = (html) => expandStudioMedia(html, 'page.html').html;

test('a video becomes a placeholder on its own tag, with class, data-only and the given ratio', () => {
  const { html, media } = expandStudioMedia(
    '<studio-media kind="video" label="Probe" class="clip" data-only="phone" aspect="21:9"></studio-media>',
    'page.html',
  );

  assert.equal(media, true);
  assert.match(html, /<studio-media class="clip" data-only="phone" data-media="video" /u);
  assert.match(html, / aria-label="Probe" title="Probe" style="--studio-media-ratio: 21 \/ 9" /u);
  assert.match(html, /"" \| studioMedia: \{ label: "Probe", aspect: "21:9" \}/u);
  assert.match(html, /\[style\.background-image\]="[^"]*studioImage\.url/u);
});

test('a video without a valid ratio leaves the ratio to the 16:9 default, never a blank', () => {
  for (const aspect of ['', ' aspect="wide"', ' aspect="0:9"']) {
    const html = expand(`<studio-media kind="video" label="Probe"${aspect}></studio-media>`);
    assert.match(html, /data-media="video"/u, aspect);
    assert.match(html, /aspect: "16:9"/u, aspect);
    assert.doesNotMatch(html, /style="--studio-media-ratio/u, aspect);
  }
});

test('a video with a bound label and a video in a repeat are placeholders too', () => {
  const bound = expand('<studio-media kind="video" [label]="titel()"></studio-media>');
  assert.match(bound, /label: \(titel\(\)\) \?\? ''/u);
  assert.match(bound, /\[attr\.aria-label\]="\(titel\(\)\) \|\| null"/u);

  const row = expand(
    '<studio-repeat set="clips" by="art" studio-rows="items"><studio-media kind="video" label="Probe"></studio-media></studio-repeat>',
  );
  assert.match(row, /<studio-media \[attr\.data-row\]="studioRow\.art" data-media="video"/u);
});

test('the placeholder is no unknown element of the template', () => {
  const read = templateImportsOf('<studio-media kind="video" label="Probe"></studio-media>', 'page.html');

  assert.deepEqual(read.unknownElements, []);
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
