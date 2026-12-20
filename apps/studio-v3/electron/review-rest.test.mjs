import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { adoptReplyRepeatsEventOf } from './quiet-turns.mjs';
import { adoptOption } from './adopt.mjs';
import { revealShiftOf } from '../src/app/canvas-layout.ts';
import { askAbout } from './fixtures/ask.mjs';
import { copySectionRound } from './fixtures/section-round.mjs';

const project = mkdtempSync(join(tmpdir(), 'studio-v3-rest-'));
after(() => rmSync(project, { recursive: true, force: true }));

test('an adopt reply that only repeats the event line is hidden', () => {
  assert.equal(adoptReplyRepeatsEventOf({ partId: 'primary-button' }), true);
  assert.equal(adoptReplyRepeatsEventOf({ section: 'hero' }), true);
  assert.equal(adoptReplyRepeatsEventOf({}), false);
});
test('every section adopt hides the reply that only repeats the event line', async () => {
  const folder = join(project, 'last-section');
  const pageDir = join(folder, 'pages', 'start');
  mkdirSync(pageDir, { recursive: true });
  const fixture = (name) => new URL(`./fixtures/${name}`, import.meta.url);
  copyFileSync(fixture('page.json'), join(pageDir, 'page.json'));
  copySectionRound('header-round-1', join(pageDir, 'header-round-1'));
  askAbout(folder, ['header']);
  const first = await adoptOption(folder, { step: 'startseite', section: 'header', round: 1, id: 'a' });
  copySectionRound('header-round-1', join(pageDir, 'header-round-2'));
  askAbout(folder, ['header']);
  const change = await adoptOption(folder, { step: 'startseite', section: 'header', round: 2, id: 'b' });

  assert.equal(first.replyRepeatsEvent, true);
  assert.equal(change.replyRepeatsEvent, true);
});
test('the jump to a section prefers the box that is visible over a wider one above the viewport', () => {
  const viewport = { left: 0, right: 1000, top: 500, bottom: 900 };
  const desktopAbove = { left: 0, right: 1000, top: 0, bottom: 300 };
  const mobileVisible = { left: 100, right: 300, top: 600, bottom: 800 };

  assert.deepEqual(revealShiftOf({ viewport, boxes: [desktopAbove, mobileVisible], padding: 72 }), { dx: 0, dy: -28 });
});
