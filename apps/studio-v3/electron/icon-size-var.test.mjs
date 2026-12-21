import { compile } from '@tailwindcss/node';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const source = readFileSync(new URL('../src/app/free-section.component.ts', import.meta.url), 'utf8');
const prompt = readFileSync(new URL('./agent-prompt.md', import.meta.url), 'utf8');

const iconClassOf = () => {
  const span = /@case \('icon'\) \{\s*<span([^>]*)>/u.exec(source)?.[1] ?? '';

  return /\sclass="([^"]+)"/u.exec(span)?.[1] ?? '';
};

const sizesOf = async (rowCss) => {
  const classes = iconClassOf();
  const tailwind = await compile('@import "tailwindcss/utilities.css";', {
    base: fileURLToPath(new URL('.', import.meta.url)),
    onDependency: () => undefined,
  });
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.setContent(
      `<style>${tailwind.build(classes.split(/\s+/u))} body { font-size: 20px } ${rowCss}</style>` +
        `<nav class="reihe"><span id="in-row" class="${classes}"></span></nav>` +
        `<p><span id="alone" class="${classes}"></span></p>`,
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

const directionSource = readFileSync(new URL('../src/app/direction-site.component.ts', import.meta.url), 'utf8');

test('the direction site sizes every icon by --studio-icon-size, like a page icon', async () => {
  const classes = [...directionSource.matchAll(/<span\s+\[style\]="icon"\s+class="([^"]+)"/gu)].map(
    (match) => match[1],
  );
  assert.equal(classes.length, 2);
  const tailwind = await compile('@import "tailwindcss/utilities.css";', {
    base: fileURLToPath(new URL('.', import.meta.url)),
    onDependency: () => undefined,
  });
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    for (const cls of classes) {
      await page.setContent(
        `<style>${tailwind.build(cls.split(/\s+/u))} body { font-size: 20px } span { display: inline-block } .reihe { --studio-icon-size: 32px }</style>` +
          `<nav class="reihe"><span id="in-row" class="${cls}"></span></nav><p><span id="alone" class="${cls}"></span></p>`,
      );
      const width = (id) => page.evaluate((i) => document.getElementById(i).getBoundingClientRect().width, id);
      assert.equal(await width('in-row'), 32);
      assert.equal(await width('alone'), 24);
    }
  } finally {
    await browser.close();
  }
});
