import './fixtures/agent-free-path.mjs';
import { CssSelector } from '@angular/compiler';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { agentOf, instructionsOf, pageInstructionsOf } from './agent-process.mjs';
import { designSourceRefusalOf } from '../design-source-fence.mts';
import { sdkFunctionsIn } from './sdk-function-list.mjs';
import { sdkClasses, sdkMatcher } from './sdk-hosts.mjs';
import { sdkProgramOf } from './sdk-input-list.mjs';

const PAGE_PATH = /`(\/[^`]*)<part>\.md`/u;

const pagesDirIn = (prompt) => PAGE_PATH.exec(prompt)?.[1] ?? '';

/** The text of each `## ` entry of the page of `part` an agent finds by its prompt, keyed by heading. */
const entriesOf = (prompt, part) => {
  const [, ...entries] = readFileSync(`${pagesDirIn(prompt)}${part}.md`, 'utf8').split(/^## /mu);

  return new Map(entries.map((entry) => [entry.slice(0, entry.indexOf('\n')), entry]));
};

const plainOf = (text) => text.replace(/[\W_]/gu, '');

const inputLineOf = (entry, input) =>
  entry.split('\n').find((line) => line.startsWith(`- \`${input}\``) || line.startsWith(`- \`[(${input})]\``));

test('the prompt names every SDK part and where its page is', () => {
  for (const prompt of [instructionsOf(true), pageInstructionsOf(true)]) {
    assert.doesNotMatch(prompt, /all the docs there are/u);
    for (const part of new Set(sdkClasses().map((one) => one.part))) {
      assert.ok(prompt.includes(`\`${part}\``), part);
      assert.ok(existsSync(`${pagesDirIn(prompt)}${part}.md`), part);
    }
  }
  assert.doesNotMatch(instructionsOf(false), PAGE_PATH);
});

test('the page of a part holds each input the checker accepts, with its values and what it does', () => {
  const prompt = pageInstructionsOf(true);
  let checked = 0;
  for (const { selector } of sdkClasses()) {
    for (const one of CssSelector.parse(selector)) {
      sdkMatcher().match(one, (_, { name, part, selector: written, inputs }) => {
        const entry = entriesOf(prompt, part).get(`\`${written}\``);
        assert.ok(entry, `${name} in ${part}`);
        for (const [input, { values = [], doc = '' }] of Object.entries(inputs)) {
          const line = inputLineOf(entry, input);
          assert.ok(line, `${name}.${input}`);
          for (const value of values) assert.ok(line.includes(`\`${value}\``), `${name}.${input} ${value}`);
          assert.ok(plainOf(line).includes(plainOf(doc)), `${name}.${input}: ${doc}`);
          checked += 1;
        }
      });
    }
  }
  assert.ok(checked > 2000);
});

test('a page tells a two-way input, the default and the content places', () => {
  const prompt = pageInstructionsOf(true);
  assert.match(entriesOf(prompt, 'tabs/tabs').get('`et-tab-group`'), /- `\[\(selectedIndex\)\]`: `number/u);
  assert.match(entriesOf(prompt, 'button').get('`[et-button]`') ?? '', /default `md`/u);
  assert.match(
    entriesOf(prompt, 'empty-state').get('`et-empty-state`'),
    /Takes as content: .*`\[etEmptyStateAction\]`/u,
  );
});

test('every function a class can call stands on a page the prompt names, and Studio takes its import', () => {
  const prompt = pageInstructionsOf(true);
  const pages = [...new Set([...prompt.matchAll(/`([a-z][a-z/-]*)`/gu)].map(([, name]) => name))].filter((name) =>
    existsSync(`${pagesDirIn(prompt)}${name}.md`),
  );
  const shown = pages.map((page) => entriesOf(prompt, page).get('Functions') ?? '').join('\n');
  const all = sdkFunctionsIn(sdkProgramOf());
  const callable = all.filter(({ reason }) => !reason);
  assert.ok(callable.length > 300);
  for (const { name, from, reason } of all) {
    assert.equal(
      new RegExp(`^- \`+ ?${name.replaceAll('$', '\\$')}[<(]`, 'mu').test(shown),
      !reason,
      `${name}: ${reason}`,
    );
    if (reason) continue;
    const source = `import { ${name} } from '${from}';\nexport class Page { value = ${name}; }`;
    assert.equal(designSourceRefusalOf(source, '/p/.ethlete/design/app/pages/start/page.component.ts'), null, name);
  }
});

test('a function tells what it takes, with the fields and defaults, and what it returns', () => {
  const prompt = pageInstructionsOf(true);
  const page = entriesOf(prompt, 'overlay');
  assert.match(page.get('Functions'), /`createOverlayOpener<.*OverlayOpener<.*Only in a field or the constructor\./u);
  assert.match(page.get('Types'), /^- `OverlayConfig`:[\s\S]*?^ {2}- `mode\?`: `modal`, `non-modal`/mu);
  assert.match(page.get('Types'), /`OverlayStrategyBreakpoint`:.*Made by .*\(`overlay\/strategies`\)/u);
  assert.doesNotMatch(page.get('Functions') + page.get('Types'), /import\("|\{@link/u);
});

/** What a fake `cli` gets of a page worker: its arguments and its whole input. */
const workerRunOf = async (t, cli) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-sdk-docs-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const seen = join(dir, 'seen.json');
  await writeFile(
    join(dir, cli),
    `#!${process.execPath}
let input = '';
process.stdin.setEncoding('utf8').on('data', (chunk) => {
  input += chunk;
  require('node:fs').writeFileSync(${JSON.stringify(`${seen}.new`)}, JSON.stringify({ argv: process.argv.slice(2), input }));
  require('node:fs').renameSync(${JSON.stringify(`${seen}.new`)}, ${JSON.stringify(seen)});
});
setInterval(() => undefined, 1000);
`,
  );
  await chmod(join(dir, cli), 0o755);
  const path = process.env.PATH;
  process.env.PATH = [dir, path].join(delimiter);
  const agent = agentOf({
    cwd: dir,
    settings: { cli },
    sessionId: 's',
    resume: false,
    instructions: pageInstructionsOf(true),
    tools: 'Read,Write,Edit,Glob,Grep',
    onEvent: () => undefined,
  });
  try {
    agent.send('Zeichne.');
    while (!existsSync(seen) || !JSON.parse(await readFile(seen, 'utf8')).input.includes('Zeichne.')) await delay(20);
  } finally {
    process.env.PATH = path;
    await agent.stop();
  }

  return JSON.parse(await readFile(seen, 'utf8'));
};

test('a page worker on Claude may read the pages its prompt names, and nothing lets it write there', async (t) => {
  const { argv } = await workerRunOf(t, 'claude');
  const after = (flag) => argv[argv.indexOf(flag) + 1];
  const pages = pagesDirIn(after('--append-system-prompt'));
  assert.ok(existsSync(`${pages}button.md`));
  assert.equal(after('--allowedTools'), `Read(/${pages}**)`);
  assert.ok(!argv.includes('--add-dir'));
});

test('a page worker on Codex gets the same pages in a sandbox that limits only writing', async (t) => {
  const { argv, input } = await workerRunOf(t, 'codex');
  assert.ok(existsSync(`${pagesDirIn(input)}button.md`));
  assert.equal(argv[argv.indexOf('--sandbox') + 1], 'workspace-write');
  assert.ok(argv.includes('approval_policy="never"'));
});
