import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { CLUB, openProduct, SHOP } from './fixtures/split-canvas.mjs';

const WORD = 'Lieferantenverzeichnis'.repeat(6);
const RAW = 'API Error: 529 {"type":"error","error":{"type":"overloaded_error","message":"Overloaded"}}';

const FAKE = `#!${process.execPath}
const line = (entry) => process.stdout.write(JSON.stringify(entry) + '\\n');
process.stdin.setEncoding('utf8').on('data', (text) => {
  const fails = text.includes('Noch einmal');
  const said = fails ? ${JSON.stringify(RAW)} : ${JSON.stringify(WORD)};
  line({ type: 'assistant', ...(fails && { error: 'overloaded' }), message: { id: String(Date.now()), content: [{ type: 'text', text: said }] } });
  line({ type: 'result', subtype: 'success', is_error: fails, duration_ms: 1, result: said });
});
setInterval(() => undefined, 1000);
`;

for (const [name, files] of Object.entries({ shop: SHOP, club: CLUB }))
  test(
    `${name}: a long word breaks in its chat box, a failed turn is a plain sentence`,
    { timeout: 300_000 },
    async (t) => {
      const bin = await mkdtemp(join(tmpdir(), 'studio-long-word-'));
      const before = process.env.PATH;
      await writeFile(join(bin, 'claude'), FAKE, { mode: 0o755 });
      process.env.PATH = [bin, before].join(delimiter);
      t.after(async () => {
        process.env.PATH = before;
        await rm(bin, { recursive: true, force: true });
      });
      const { page, shot } = await openProduct(t, files);
      const chat = page.locator('et-chat-panel');
      const send = async (text) => {
        await page.getByLabel('Nachricht an den Agent').fill(text);
        await page.getByRole('button', { name: 'Senden', exact: true }).click();
      };
      await send(WORD);
      await chat.getByText(WORD, { exact: true }).nth(1).waitFor({ timeout: 60_000 });
      await send('Noch einmal');
      await chat.getByText('Der Agent ist gerade überlastet.').waitFor({ timeout: 60_000 });
      await page.getByRole('button', { name: 'Stoppen', exact: true }).waitFor({ state: 'detached', timeout: 30_000 });
      await shot(`chat-long-word-${name}`);
      assert.doesNotMatch(await chat.innerText(), /API Error|overloaded_error/u);
      const wide = await chat
        .locator('.overflow-auto')
        .first()
        .evaluate(
          (list) =>
            [list, ...list.querySelectorAll('div')].filter((box) => box.scrollWidth > box.clientWidth + 1).length,
        );
      assert.equal(wide, 0);
    },
  );
