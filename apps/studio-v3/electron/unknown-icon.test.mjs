import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { startStateOf } from './product-state.mjs';
import { roundFindingsOf } from './round-check.mjs';

const fixture = fileURLToPath(new URL('./fixtures/b1979-test-8/.ethlete/design/tomflix', import.meta.url));

const findingsWith = async (t, icons) => {
  const folder = await mkdtemp(join(tmpdir(), 'studio-unknown-icon-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  await cp(fixture, folder, { recursive: true });
  const file = join(folder, 'pages', 'start', 'layouts-round-2', 'stoebern.html');
  const html = await readFile(file, 'utf8');
  const bar = `<nav class="leiste">${icons.map((name) => `<studio-icon name="${name}">`).join('')}</nav>`;
  await writeFile(file, html.replace('</header>', `</header>\n${bar}`));

  return roundFindingsOf({ state: await startStateOf(folder), knownEtVars: null }).filter(
    (finding) => finding.rule === 'unknown-icon',
  );
};

test('a round variant naming an icon the set lacks gets a repair line with the nearest known names', async (t) => {
  const findings = await findingsWith(t, ['home', 'hearts', 'arrow-left']);

  assert.deepEqual(
    findings.map((finding) => [finding.round, finding.variant]),
    [
      ['layout:2', 'Stöbern'],
      ['layout:2', 'Stöbern'],
    ],
  );
  assert.match(findings[0].text, /^pages\/start\/layouts-round-2\/stoebern\.html, Variante „Stöbern“: /u);
  assert.match(findings[0].text, /<studio-icon name="hearts"> gibt es im Iconset nicht; nächste Namen: heart, /u);
  assert.match(findings[1].text, /<studio-icon name="arrow-left"> .*nächste Namen: arrow-right, /u);
  assert.match(findings[1].text, /zeichne assets\/icons\/arrow-left\.svg/u);
});

test('icons the adopted set holds give no finding', async (t) => {
  assert.deepEqual(await findingsWith(t, ['home', 'star', 'user']), []);
});
