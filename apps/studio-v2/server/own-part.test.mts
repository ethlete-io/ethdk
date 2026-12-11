import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { type Browser, chromium } from 'playwright';
import { ownPartSelectorOf } from '../src/app/own-part-selector.mts';

globalThis.CSS ??= { escape: (value: string) => value } as typeof CSS;

let browser: Browser;
before(async () => (browser = await chromium.launch()));
after(() => browser.close());

const heroWith = (phone: string) => `
  <a class="pill">${phone} Termin anfragen</a>
  <a class="pill"><i etIcon="sa-chat" class="et-icon et-icon--sa-chat"><svg></svg></i> WhatsApp</a>`;

const croppedOf = async (html: string, icons: string[]) => {
  const page = await browser.newPage();
  await page.setContent(html);
  const text = await page.evaluate(
    (selector) => document.querySelector(selector)?.closest('a')?.textContent?.trim(),
    ownPartSelectorOf([], icons),
  );
  await page.close();

  return text;
};

test('after a rename of an icon, the crop of a foundation user stays on the element that lost it', async () => {
  const resolved = heroWith('<i etIcon="sa-phone" class="et-icon et-icon--sa-phone"><svg></svg></i>');
  const lost = heroWith('<i etIcon="sa-phone" class="et-icon et-icon--sa-phone"></i>');

  assert.equal(await croppedOf(resolved, ['sa-phone', 'sa-chat']), 'Termin anfragen');
  assert.equal(await croppedOf(lost, ['sa-phone-2', 'sa-chat']), 'Termin anfragen');
});

test('a direction without icons owns no unresolved icon of its host', () => {
  assert.equal(ownPartSelectorOf([], []), '');
});
