import assert from 'node:assert/strict';
import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { agentOf } from './agent-process.mjs';
import { agentStatusOf } from './agent-status.mjs';
import { codexArgsOf, codexParserOf } from './codex-json.mjs';
import { designRefusalsOf } from './design-refusals.mjs';
import { SECTIONS_OF_STEP } from './prompt-sections.mjs';
import { SDK_DOCS_RULE } from './sdk-docs.mjs';

const SAVED = '/home/x/.claude/projects/p/s/tool-results/webfetch-1-a.jpg';

/** Runs `claudeAgentOf` against a fake CLI that looks something up; gives its arguments and the statuses the chat shows. */
const runOf = async (t, options = {}) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-agent-web-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const use = (id, name, input) => ({
    type: 'assistant',
    message: { id: 'm', content: [{ type: 'tool_use', id, name, input }] },
  });
  const lines = [
    use('1', 'WebSearch', { query: 'x' }),
    use('2', 'WebFetch', { url: 'https://www.example.org/a.jpg' }),
    { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: '2', content: `[saved to ${SAVED}]` }] } },
    use('3', 'Read', { file_path: SAVED }),
    { type: 'result', is_error: false, result: '' },
  ];
  const bin = join(dir, 'claude');
  await writeFile(
    bin,
    `#!${process.execPath}
require('node:fs').writeFileSync(${JSON.stringify(join(dir, 'args.json'))}, JSON.stringify(process.argv.slice(2)));
process.stdout.write(${JSON.stringify(lines.map((line) => `${JSON.stringify(line)}\n`).join(''))});
setInterval(() => undefined, 1000);
`,
  );
  await chmod(bin, 0o755);
  const path = process.env.PATH;
  process.env.PATH = [dir, path].join(delimiter);
  const events = [];
  let agent;
  try {
    await new Promise((resolve, reject) => {
      agent = agentOf({
        cwd: dir,
        settings: { cli: 'claude' },
        sessionId: 's',
        resume: false,
        instructions: 'x',
        ...options,
        onEvent: (event) => {
          events.push(event);
          if (event.type === 'turn-end') resolve();
          if (event.type === 'exit') reject(new Error(event.error));
        },
      });
    });
  } finally {
    process.env.PATH = path;
    agent?.stop();
  }
  const args = JSON.parse(await readFile(join(dir, 'args.json'), 'utf8'));

  return {
    after: (flag) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : null),
    statuses: events.map((event) => agentStatusOf(event, dir)).filter(Boolean),
  };
};

test('the chat agent may use the web without a permission stop and says what it looks at', async (t) => {
  const { after, statuses } = await runOf(t);
  assert.equal(after('--tools'), 'Read,Glob,Grep,Write,Edit,WebSearch,WebFetch');
  assert.equal(after('--allowedTools'), `${SDK_DOCS_RULE},WebSearch,WebFetch`);
  assert.deepEqual(statuses, ['Sucht nach „x“', 'Sieht sich example.org an', 'Sieht sich example.org an']);
});

test('an agent with tools of its own gets no web', async (t) => {
  for (const [tools, allowed] of [
    ['Read,Write,Edit,Glob,Grep', SDK_DOCS_RULE],
    ['', null],
  ]) {
    const { after } = await runOf(t, { tools });
    assert.equal(after('--tools'), tools);
    assert.equal(after('--allowedTools'), allowed);
  }
});

test('Codex searches with its own tool, shows the same line and keeps its sandbox without network', () => {
  const [event] = codexParserOf()('{"type":"item.started","item":{"id":"i","type":"web_search","query":"x"}}');
  assert.equal(agentStatusOf(event, '/p'), 'Sucht nach „x“');
  assert.doesNotMatch(codexArgsOf({ cwd: '/p', launchArgs: [] }).join(' '), /network_access/u);
});

test('every step with a chat knows how to look at a named example, a page or names session does not', () => {
  const steps = Object.keys(SECTIONS_OF_STEP).filter((step) => SECTIONS_OF_STEP[step].includes('## A named example'));
  assert.deepEqual(steps, ['fragen', 'logo', 'farben', 'schrift', 'abstaende', 'icons', 'startseite']);
});

test('a picture from the web is refused in a design, a link to the web is not', () => {
  const refusalsOf = (html) => designRefusalsOf(`<section data-section="a">${html}</section>`, 'v.html');
  for (const html of [
    '<img src="https://example.org/a.jpg" />',
    '<img src="//example.org/a.jpg" />',
    '<img srcset="assets/images/a.jpg 1x, https://example.org/a.jpg 2x" />',
    '<div style="background: url(https://example.org/a.jpg)"></div>',
    '<svg viewBox="0 0 1 1"><image href="https://example.org/a.jpg" /></svg>',
  ])
    assert.match(refusalsOf(html).join(), /ein Bild aus dem Netz kommt nicht ins Produkt/u, html);
  assert.deepEqual(refusalsOf('<a href="https://example.org">x</a><img src="assets/images/a.jpg" />'), []);
});
