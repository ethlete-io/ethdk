import { tmpdir } from 'node:os';
import { format, resolveConfig } from 'prettier';
import { join } from 'node:path';
import { commandParts, sedPartWrites } from './sed-guard.mjs';

export const PROMPT_COUNT = 3;
export const NO_PROGRESS_TURNS = 3;

/** What a rehearsal needs merged before it is through, each with the part that holds it. */
export const REQUIRED_FOUNDATIONS = [
  ['colours', 'foundations/colors'],
  ['font', 'foundations/typography'],
  ['spacing', 'foundations/spacing'],
  ['radius', 'foundations/radius'],
  ['logo', 'foundations/logo'],
];

/** The start prompts of rehearsal.md, by section letter: `{ A: [...], B: [...] }`. */
export const promptsOfSpec = (markdown) => {
  const prompts = {};
  let section = null;
  for (const line of markdown.split('\n')) {
    const heading = /^### ([A-Z]) /u.exec(line);
    if (heading) section = heading[1];
    else if (/^## /u.test(line)) section = null;
    else if (section && line.startsWith('   > ')) (prompts[section] ??= []).push(line.slice(5));
  }
  return prompts;
};

/** The number of the next run of `product` and its prompt, from the report file names already archived. */
export const nextRunOf = (reportNames, product) => {
  const own = reportNames.filter((name) => new RegExp(`^\\d{4}-\\d{2}-\\d{2}-${product}-\\d+\\.md$`, 'u').test(name));
  const n = own.length + 1;
  return { n, prompt: ((n - 1) % PROMPT_COUNT) + 1 };
};

export const reportNameOf = (date, product, n) => `${date}-${product}-${n}.md`;

/** The change requests the stand-in logged that no later merge of their part closed, each `{ part, text, at }`. */
export const openRequestsOf = (actions = []) =>
  actions
    .filter((action) => action.ok && action.command === 'request')
    .map(({ args = [], at }) => ({ part: args[0], text: normal(args[1]), at }))
    .filter(
      ({ part, at }) =>
        !actions.some(
          (action) => action.ok && action.command === 'merge' && partOfTarget(action.target) === part && action.at > at,
        ),
    );

/** How far a product got: what is merged, what is missing, which requests are open, and whether the rehearsal is through. */
export const throughOf = (merged, pagesNeeded = 2, actions = []) => {
  const parts = Object.keys(merged ?? {});
  const pages = parts.filter((part) => part.startsWith('pages/'));
  const missing = REQUIRED_FOUNDATIONS.filter(([, part]) => !parts.includes(part)).map(([label]) => label);
  if (pages.length < pagesNeeded) missing.push(`${pagesNeeded - pages.length} of ${pagesNeeded} pages`);
  const openRequests = openRequestsOf(actions);
  return { parts, pages, missing, openRequests, through: missing.length === 0 && openRequests.length === 0 };
};

const normal = (text) =>
  String(text ?? '')
    .replace(/\s+/gu, ' ')
    .trim();

const partOfTarget = (target) => String(target ?? '').split('@')[0];

/**
 * The stalls of a run, each `{ kind, at, command, output }`:
 * a refused tool, a failed turn, a Studio action that was refused, designer turns without progress,
 * a note nobody in Tom's role wrote that reopens a part right after its merge, a change request no merge closed,
 * and a run that ran out of time.
 */
export const stallsOf = ({ turns = [], actions = [], comments = [], endedBy = 'through' }) => {
  const stalls = [];

  for (const turn of turns) {
    for (const denial of turn.denials ?? [])
      stalls.push({
        kind: 'refused-tool',
        at: turn.endedAt,
        command: `${turn.who}: ${denial.tool_name} ${JSON.stringify(denial.tool_input ?? {})}`,
        output: 'refused by the allow list (--permission-mode dontAsk)',
      });
    if (turn.isError || (turn.exitCode ?? 0) !== 0)
      stalls.push({
        kind: 'turn-failed',
        at: turn.endedAt,
        command: `${turn.who} turn ${turn.index}`,
        output: normal(turn.error ?? turn.text).slice(0, 600) || `exit ${turn.exitCode}`,
      });
  }

  for (const action of actions)
    if (!action.ok)
      stalls.push({
        kind: 'studio-refused',
        at: action.at,
        command: `stand-in ${action.command} ${(action.args ?? []).join(' ')}`.trim(),
        output: normal(action.reason ?? action.response),
      });

  const designerTurns = turns.filter((turn) => turn.who === 'designer');
  let still = 0;
  for (let index = 1; index < designerTurns.length; index++) {
    const turn = designerTurns[index];
    const previous = designerTurns[index - 1];
    const acted = actions.some((action) => action.ok && action.at > previous.endedAt && action.at <= turn.endedAt);
    still = turn.fingerprint === previous.fingerprint && !acted ? still + 1 : 0;
    if (still === NO_PROGRESS_TURNS - 1)
      stalls.push({
        kind: 'no-progress',
        at: turn.endedAt,
        command: `designer turns ${turn.index - NO_PROGRESS_TURNS + 1}-${turn.index}`,
        output: `the design did not change in ${NO_PROGRESS_TURNS} designer turns; last message: ${normal(turn.text).slice(0, 400)}`,
      });
  }

  const ownNotes = new Set(
    actions
      .filter((action) => ['note', 'part-note'].includes(action.command))
      .map((action) => normal(action.args?.at(-1))),
  );
  const merges = actions.filter((action) => action.ok && action.command === 'merge' && action.target);
  for (const comment of comments) {
    if (!comment.part || ownNotes.has(normal(comment.text))) continue;
    const merge = merges.find((entry) => partOfTarget(entry.target) === comment.part && entry.at <= comment.createdAt);
    if (merge)
      stalls.push({
        kind: 'note-after-merge',
        at: comment.createdAt,
        command: `stand-in merge ${merge.args?.[0] ?? ''} (${comment.part}, ${merge.at})`,
        output: `a note Tom did not write reopened ${comment.part} after its merge (comments/${comment.id}.json): ${normal(comment.text)}`,
      });
  }

  for (const request of openRequestsOf(actions))
    stalls.push({
      kind: 'open-request',
      at: request.at,
      command: `stand-in request ${request.part}`,
      output: `no merge of ${request.part} followed the stand-in's change request: ${request.text}`,
    });

  if (endedBy === 'budget')
    stalls.push({
      kind: 'budget',
      at: turns.at(-1)?.endedAt ?? '',
      command: 'rehearse --budget',
      output: 'the run ran out of time before it was through',
    });
  if (endedBy === 'no-progress')
    stalls.push({
      kind: 'stopped',
      at: turns.at(-1)?.endedAt ?? '',
      command: 'rehearse',
      output: 'stopped after the no-progress stall',
    });

  return stalls.sort((first, second) => String(first.at).localeCompare(String(second.at)));
};

const USAGE_KEYS = ['input_tokens', 'output_tokens', 'cache_read_input_tokens', 'cache_creation_input_tokens'];

/** The tokens and cost of the run, per role and in total. */
export const tokensOf = (turns) => {
  const empty = () => ({ ...Object.fromEntries(USAGE_KEYS.map((key) => [key, 0])), cost_usd: 0, turns: 0 });
  const totals = { designer: empty(), 'stand-in': empty(), total: empty() };
  for (const turn of turns)
    for (const bucket of [totals[turn.who], totals.total]) {
      if (!bucket) continue;
      for (const key of USAGE_KEYS) bucket[key] += turn.usage?.[key] ?? 0;
      bucket.cost_usd += turn.costUsd ?? 0;
      bucket.turns += 1;
    }
  return totals;
};

const quote = (text) =>
  normal(text) === ''
    ? '> (empty)'
    : String(text)
        .trim()
        .split('\n')
        .map((line) => `> ${line}`.trimEnd())
        .join('\n');

const fence = (text) => `\`\`\`\n${String(text).replace(/```/gu, "'''")}\n\`\`\``;

/** The markdown report of one run. */
export const reportOf = (run) => {
  const { through, parts, missing, openRequests } = throughOf(run.merged, run.pagesNeeded, run.actions);
  const notThrough = [
    ...(missing.length ? [`missing: ${missing.join(', ')}`] : []),
    ...(openRequests.length ? [`open requests: ${openRequests.map(({ part }) => part).join(', ')}`] : []),
  ];
  const stalls = stallsOf(run);
  const tokens = tokensOf(run.turns);
  const lines = [
    `# Rehearsal ${run.label} ${run.n} (${run.date})`,
    '',
    `- Commit: ${run.commit}`,
    `- Product: ${run.product}, prompt ${run.prompt}`,
    `- Run folder: ${run.runDir} (transcripts in transcripts/, Studio log in studio.log)`,
    `- Models: designer ${run.model ?? 'CLI default'}, stand-in ${run.standInModel}; budget ${run.budgetMinutes} min; ran ${run.minutes} min`,
    `- Ended: ${through ? `${run.endedBy}; through` : `${run.endedBy === 'through' ? '' : `${run.endedBy}; `}not through, ${notThrough.join('; ')}`}`,
    `- Stalls: ${stalls.length}`,
    '',
    '## Prompt',
    '',
    quote(run.promptText),
    '',
    '## Merged',
    '',
    ...(parts.length
      ? parts.map((part) => `- ${part} (${run.merged[part]?.variant ?? '?'}, ${run.merged[part]?.at ?? ''})`)
      : ['None.']),
    '',
    '## Stalls',
    '',
    ...(stalls.length
      ? stalls.flatMap((stall, index) => [
          `### S${index + 1} ${stall.kind} (${stall.at})`,
          '',
          `Command: \`${stall.command.replace(/`/gu, "'")}\``,
          '',
          fence(stall.output),
          '',
        ])
      : ['None.', '']),
    '## Designer and stand-in',
    '',
  ];
  let exchange = 0;
  for (const turn of run.turns) {
    if (turn.who !== 'designer') continue;
    const reply = run.turns.find((next) => next.who === 'stand-in' && next.index === turn.index);
    exchange++;
    lines.push(`### ${exchange}. Designer (${turn.endedAt})`, '', quote(turn.text), '');
    if (reply) {
      const own = (run.actions ?? []).filter((action) => action.at > reply.startedAt && action.at <= reply.endedAt);
      lines.push(`Stand-in (${reply.endedAt}):`, '', quote(reply.text), '');
      if (own.length)
        lines.push(
          ...own.map(
            (action) =>
              `- \`${action.command} ${(action.args ?? []).join(' ').replace(/`/gu, "'")}\`: ${action.ok ? 'ok' : `refused: ${normal(action.reason)}`}`,
          ),
          '',
        );
    }
  }
  lines.push(
    '## Tokens',
    '',
    '| role | turns | input | output | cache read | cache write | cost (USD) |',
    '|---|---|---|---|---|---|---|',
  );
  for (const [role, bucket] of Object.entries(tokens))
    lines.push(
      `| ${role} | ${bucket.turns} | ${bucket.input_tokens} | ${bucket.output_tokens} | ${bucket.cache_read_input_tokens} | ${bucket.cache_creation_input_tokens} | ${bucket.cost_usd.toFixed(2)} |`,
    );
  lines.push('');
  return lines.join('\n');
};

const SETTLE_PASSES = 5;

/** The report of one run as the repo's prettier writes it: formatted until a pass changes nothing, so `prettier --check` passes at once. */
export const formattedReportOf = async (
  run,
  file = join(import.meta.dirname, '../../../plans/rehearsals/report.md'),
) => {
  const options = { ...(await resolveConfig(file)), filepath: file };
  let text = reportOf(run);
  for (let pass = 0; pass < SETTLE_PASSES; pass++) {
    const next = await format(text, options);
    if (next === text) return text;
    text = next;
  }
  throw new Error(`the report does not settle under prettier after ${SETTLE_PASSES} passes`);
};

const READ_ONLY_BASH = ['sed -n', 'grep', 'rg', 'git grep', 'head', 'tail', 'cat', 'wc', 'ls', 'find'];
const WRITING_BASH = ['sed *-i*', 'sed *--in-place*', 'find *-exec*', 'find *-ok*', 'find *-delete*', 'find *-fprint*'];

/** The designer's permission rules: the sketch agent and the read-only shell commands; the writing forms of sed and find stay denied. */
export const designerPermissions = (agent) => ({
  allow: [
    'Read',
    'Edit',
    'Write',
    'Glob',
    'Grep',
    'TodoWrite',
    `Bash(${agent}:*)`,
    ...READ_ONLY_BASH.map((c) => `Bash(${c}:*)`),
  ],
  deny: ['WebFetch', 'WebSearch', ...WRITING_BASH.map((c) => `Bash(${c})`)],
  additionalDirectories: [join(tmpdir(), 'studio-v2-pictures')],
});

const ruleMatches = (rule, part) => {
  const body = /^Bash\((.*)\)$/u.exec(rule)?.[1];
  if (body === undefined) return false;
  if (body.endsWith(':*')) {
    const prefix = body.slice(0, -2);
    return part === prefix || part.startsWith(`${prefix} `);
  }
  const pattern = body
    .split('*')
    .map((s) => s.replace(/[.+?^${}()|[\]\\]/gu, '\\$&'))
    .join('.*');
  return new RegExp(`^${pattern}$`, 'u').test(part);
};

/** Whether a Bash command runs without a prompt under `permissions` and the sed guard: every `&&`, `;` or `|` part must match an allow rule and no deny rule, a sed part must not write, and a redirect into a file is refused. */
export const bashAllowed = (command, permissions) => {
  const stripped = command.replace(/\d?>&\d|\d?>\s*\/dev\/null/gu, '');
  if (/>/u.test(stripped.replace(/(['"]).*?\1/gu, ''))) return false;
  return commandParts(command).every(
    (p) =>
      !sedPartWrites(p) &&
      !permissions.deny.some((rule) => ruleMatches(rule, p)) &&
      permissions.allow.some((rule) => ruleMatches(rule, p)),
  );
};

/** The designer's settings file: its permissions and the sed guard as a Bash PreToolUse hook. */
export const designerSettings = (agent, guard) => ({
  permissions: designerPermissions(agent),
  hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: `node ${guard}` }] }] },
});
