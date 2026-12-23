import assert from 'node:assert/strict';
import { test } from 'node:test';
import { freePageErrorsOf, freePageTreeOf } from './page.mjs';

const errorsOf = (html) => freePageErrorsOf(html).join('\n');

test('page markup becomes a tree of elements and Studio references', () => {
  const [nav, button, logo, video] = freePageTreeOf(
    '<nav class="links" aria-label="Haupt"><a href="#">Spiele &amp; Tore</a></nav><button et-button>Los <studio-icon name="arrow-right"></studio-icon></button><studio-logo class="logo"></studio-logo><studio-media kind="video" label="Stream"></studio-media>',
  );

  assert.deepEqual(
    [nav.kind, nav.tag, Object.fromEntries(nav.attributes)],
    ['raw', 'nav', { class: 'links', 'aria-label': 'Haupt' }],
  );
  assert.deepEqual(nav.children[0].children, [{ kind: 'text', text: 'Spiele & Tore' }]);
  assert.deepEqual([button.kind, button.tag], ['raw', 'button']);
  assert.deepEqual(button.children, [
    { kind: 'text', text: 'Los ' },
    { kind: 'icon', name: 'arrow-right', className: '' },
  ]);
  assert.deepEqual(logo, { kind: 'logo', className: 'logo' });
  assert.deepEqual(video, { kind: 'media', media: 'video', label: 'Stream', className: '' });
});

test('a video keeps an optional aspect and refuses a malformed one', () => {
  assert.deepEqual(freePageTreeOf('<studio-media kind="video" label="Stream" aspect="21:9"></studio-media>'), [
    { kind: 'media', media: 'video', label: 'Stream', className: '', aspect: '21:9' },
  ]);
  assert.match(errorsOf('<studio-media kind="video" label="Stream" aspect="wide"></studio-media>'), /aspect "wide"/);
});
