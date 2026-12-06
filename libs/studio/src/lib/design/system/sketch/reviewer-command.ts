import { spawn } from 'child_process';
import { ReviewerCommand } from './fresh-review';

/**
 * Runs `claude -p` as the fresh reviewer: in the shot folder, with only the Read tool, no user or MCP settings and no
 * saved session, so it sees the shots and the prompt and nothing the drawing agent wrote.
 */
export const claudeReviewer: ReviewerCommand = ({ dir, prompt, schema, model, timeoutMs }) =>
  new Promise((done, failed) => {
    const child = spawn(
      'claude',
      [
        '-p',
        '--model',
        model,
        '--output-format',
        'json',
        '--json-schema',
        schema,
        '--tools',
        'Read',
        '--setting-sources',
        'project',
        '--strict-mcp-config',
        '--no-session-persistence',
        '--permission-mode',
        'default',
      ],
      { cwd: dir, stdio: ['pipe', 'pipe', 'pipe'], timeout: timeoutMs, killSignal: 'SIGTERM' },
    );
    let stdout = '';
    let stderr = '';

    child.stdout.on('data', (chunk: Buffer) => (stdout += chunk.toString()));
    child.stderr.on('data', (chunk: Buffer) => (stderr += chunk.toString()));
    child.on('error', failed);
    child.on('close', (code, signal) =>
      done({ code, stdout, stderr, timedOut: code === null && signal === 'SIGTERM' }),
    );
    child.stdin.end(prompt);
  });
