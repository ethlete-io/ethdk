import { spawnSync } from 'child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const script = join(__dirname, '..', '..', 'content', 'skills', 'verify-on-apple-devices', 'apple-remote.sh');

describe('apple-remote', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'apple-remote-'));
    writeFileSync(
      join(dir, 'ssh'),
      `#!/bin/bash
if [[ $1 = -G ]]; then
  echo 'hostname 192.0.2.2'
  exit
fi
printf '%s\n' "${'$'}{!#}" >> "$TMPDIR/ssh.log"
case "${'$'}{!#}" in
  *'list devices booted'*) echo '00000000-0000-0000-0000-000000000001' ;;
  'xcrun simctl openurl '*)
    xcrun() { printf '%s' "$4" > "$TMPDIR/opened-url"; }
    eval "${'$'}{!#}" ;;
  *'curl '*) printf '200' ;;
  *'screenshot -') printf 'simulator screenshot' ;;
esac
`,
      { mode: 0o755 },
    );
    writeFileSync(join(dir, 'ip'), '#!/bin/sh\necho "192.0.2.2 dev eth0 src 192.0.2.1"\n', { mode: 0o755 });
  });

  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const run = (args: string[], storybookUrl = '') =>
    spawnSync('bash', [script, ...args], {
      cwd: dir,
      encoding: 'utf8',
      env: { ...process.env, PATH: `${dir}:${process.env['PATH']}`, TMPDIR: dir, ETHLETE_STORYBOOK_URL: storybookUrl },
    });

  const remoteCommands = () => readFileSync(join(dir, 'ssh.log'), 'utf8');

  it('detects Apple devices without probing an unconfigured Storybook', () => {
    const result = run(['detect']);

    expect(result.status).toBe(0);
    expect(result.stdout).not.toContain('storybook from mac:');
    expect(remoteCommands()).not.toContain('curl');
  });

  it.each([
    { args: ['detect', '--storybook', 'https://stories.example.com'], configuredUrl: '' },
    { args: ['detect'], configuredUrl: 'https://stories.example.com' },
  ])('probes Storybook when requested or configured ($args)', ({ args, configuredUrl }) => {
    const result = run(args, configuredUrl);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain('storybook from mac: 200');
    expect(remoteCommands()).toContain('https://stories.example.com');
  });

  it('passes a full URL unchanged through the remote shell', () => {
    const url = "https://example.com/?q=O'Reilly&sort=asc#section";
    const result = run(['sim-open', url]);

    expect(result.status).toBe(0);
    expect(readFileSync(join(dir, 'opened-url'), 'utf8')).toBe(url);
  });

  it('still opens a Storybook story ID using the local LAN address', () => {
    const result = run(['sim-open', 'button--default']);

    expect(result.status).toBe(0);
    expect(readFileSync(join(dir, 'opened-url'), 'utf8')).toBe(
      'http://192.0.2.1:4400/iframe.html?id=button--default&viewMode=story',
    );
  });

  it('defaults the screenshot output when no filename is passed', () => {
    expect(run(['sim-shot']).status).toBe(0);
    expect(readFileSync(join(dir, 'sim.png'), 'utf8')).toBe('simulator screenshot');
  });

  it('supports edge-back and the original coordinate swipe', () => {
    expect(run(['sim-swipe', 'edge-back']).status).toBe(0);
    expect(run(['sim-swipe', '5', '20', '200', '30', '0.5']).status).toBe(0);
    expect(remoteCommands()).toContain('ui swipe --duration 0.3 0 400 200 400');
    expect(remoteCommands()).toContain('ui swipe --duration 0.5 5 20 200 30');
  });
});
