import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { quietBrowser } from './headless-electron.mjs';

const canvasCss = readFileSync(new URL('../src/canvas/canvas.css', import.meta.url), 'utf8');
const prompt = readFileSync(new URL('./agent-prompt.md', import.meta.url), 'utf8');

const sizesOf = async (rowCss) => {
  const browser = await chromium.launch(quietBrowser);
  try {
    const page = await browser.newPage();
    await page.setContent(
      `<!doctype html><style>${canvasCss.replaceAll(/^@(?:import|source)[^;]*;$/gmu, '')}</style>` +
        `<style>main { font-size: 20px } ${rowCss}</style>` +
        '<div data-design-host data-free-root><main data-free-body>' +
        '<nav class="reihe"><studio-icon id="in-row" data-free-el></studio-icon></nav>' +
        '<p><studio-icon id="alone" data-free-el></studio-icon></p>' +
        '</main></div>',
    );

    return await page.evaluate(() =>
      Object.fromEntries(
        ['in-row', 'alone'].map((id) => [id, document.getElementById(id).getBoundingClientRect().width]),
      ),
    );
  } finally {
    await browser.close();
  }
};

test('a page icon takes its size from --studio-icon-size set on its row, 1.2em without it', async () => {
  assert.deepEqual(await sizesOf('.reihe { --studio-icon-size: 32px }'), { 'in-row': 32, alone: 24 });
});

test('the agent prompt names the row variable for icon sizes', () => {
  assert.match(prompt, /--studio-icon-size/u);
});
