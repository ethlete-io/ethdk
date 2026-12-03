import { spawnSync } from 'child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const script = join(__dirname, '..', '..', 'content', 'skills', 'verify-on-apple-devices', 'apple-remote.sh');

const OLD_UDID = '00000000-0000-0000-0000-0000000000A1';
const NEW_UDID = '00000000-0000-0000-0000-0000000000A2';
const OTHER_UDID = '00000000-0000-0000-0000-0000000000A3';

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
printf '@@ %s\n' "${'$'}{!#}" >> "$TMPDIR/ssh.log"
case "${'$'}{!#}" in
  *'grep -qF'*) exit 1 ;;
  *'list devices booted'*) printf '%s\\n' '00000000-0000-0000-0000-00000000000B' '00000000-0000-0000-0000-00000000000C' ;;
  *'list devices available -j'*) cat "$TMPDIR/devices.json" ;;
  *'list devicetypes -j'*) cat "$TMPDIR/devicetypes.json" ;;
  *'simctl create '*) printf '%s\\n' '00000000-0000-0000-0000-0000000000A4' ;;
  'xcrun simctl openurl '*)
    if [[ -n $FAIL_FIRST_OPENURL && ! -e "$TMPDIR/openurl-failed" ]]; then
      touch "$TMPDIR/openurl-failed"
      echo 'NSPOSIXErrorDomain code=60 Operation timed out' >&2
      exit 60
    fi
    xcrun() { printf '%s' "$4" > "$TMPDIR/opened-url"; printf '%s' "$3" > "$TMPDIR/opened-udid"; }
    eval "${'$'}{!#}" ;;
  *'curl '*) printf '200' ;;
  *'PopoverDismissRegion'*) [[ -n $TIP_PRESENT ]] || exit 1 ;;
  *'StopButton'*) [[ -n $FAIL_LOAD ]] && exit 3 ;;
  *'screenshot -') printf 'simulator screenshot' ;;
esac
`,
      { mode: 0o755 },
    );
    writeFileSync(
      join(dir, 'devices.json'),
      JSON.stringify({
        devices: {
          'com.apple.CoreSimulator.SimRuntime.iOS-17-5': [{ name: 'iPhone 16', udid: OLD_UDID, isAvailable: true }],
          'com.apple.CoreSimulator.SimRuntime.iOS-18-2': [
            { name: 'iPhone 16', udid: NEW_UDID, isAvailable: true },
            { name: 'iPad Pro', udid: OTHER_UDID, isAvailable: true },
          ],
        },
      }),
    );
    writeFileSync(
      join(dir, 'devicetypes.json'),
      JSON.stringify({
        devicetypes: [{ name: 'iPhone 16', identifier: 'com.apple.CoreSimulator.SimDeviceType.iPhone-16' }],
      }),
    );
    writeFileSync(join(dir, 'ip'), '#!/bin/sh\necho "192.0.2.2 dev eth0 src 192.0.2.1"\n', { mode: 0o755 });
  });

  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const run = (args: string[], storybookUrl = '', extraEnv: Record<string, string> = {}) =>
    spawnSync('bash', [script, ...args], {
      cwd: dir,
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${dir}:${process.env['PATH']}`,
        TMPDIR: dir,
        ETHLETE_STORYBOOK_URL: storybookUrl,
        SIM_TIP_WAIT: '0',
        ...extraEnv,
      },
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
    run(['sim-open', 'https://example.com']);
    expect(run(['sim-shot']).status).toBe(0);
    expect(readFileSync(join(dir, 'sim.png'), 'utf8')).toBe('simulator screenshot');
  });

  it('supports edge-back and the original coordinate swipe', () => {
    expect(run(['sim-open', 'https://example.com']).status).toBe(0);
    expect(run(['sim-swipe', 'edge-back']).status).toBe(0);
    expect(run(['sim-swipe', '5', '20', '200', '30', '0.5']).status).toBe(0);
    expect(remoteCommands()).toContain('xcrun clang -x objective-c');
    expect(remoteCommands()).not.toContain('ui swipe --duration 0.3 0 400 200 400');
    expect(remoteCommands()).toContain('ui swipe --duration 0.5 5 20 200 30');
  });

  it('targets the requested device by UDID while other simulators are booted', () => {
    const result = run(['sim-open', 'https://example.com', 'iPhone 16']);

    expect(result.status).toBe(0);
    expect(remoteCommands()).not.toMatch(/simctl (shutdown|bootstatus|spawn|openurl|io) booted/);
    expect(remoteCommands()).toContain(`xcrun simctl boot ${NEW_UDID}`);
    expect(readFileSync(join(dir, 'opened-udid'), 'utf8')).toBe(NEW_UDID);
  });

  it('waits for SpringBoard in the launchd list and opens Simulator.app on the requested device', () => {
    run(['sim-open', 'https://example.com', 'iPhone 16']);

    expect(remoteCommands()).toContain(`xcrun simctl spawn ${NEW_UDID} launchctl list`);
    expect(remoteCommands()).not.toContain('launchctl print system');
    expect(remoteCommands()).toContain(`--args -CurrentDeviceUDID ${NEW_UDID}`);
  });

  it('boots the device before Simulator.app opens it, so the app never boots a booted device', () => {
    run(['sim-open', 'https://example.com', 'iPhone 16']);

    const log = remoteCommands();
    expect(log.indexOf(`xcrun simctl boot ${NEW_UDID}`)).toBeGreaterThan(-1);
    expect(log.indexOf(`xcrun simctl boot ${NEW_UDID}`)).toBeLessThan(log.indexOf('Simulator.app'));
  });

  it('waits until Safari runs before it judges the page loaded', () => {
    run(['sim-open', 'https://example.com']);
    run(['sim-shot']);

    const log = remoteCommands();
    expect(log).toContain('com.apple.mobilesafari');
    expect(log.indexOf('com.apple.mobilesafari')).toBeLessThan(log.indexOf('StopButton'));
  });

  it('taps the close button of a Safari first-run tip before sim-open returns', () => {
    run(['sim-open', 'https://example.com'], '', { TIP_PRESENT: '1' });

    expect(remoteCommands()).toContain('xmark.circle.fill');
    expect(remoteCommands()).toContain('ui tap');
  });

  it('does not tap anything when no tip is open', () => {
    run(['sim-open', 'https://example.com']);

    expect(remoteCommands()).not.toContain('xmark.circle.fill');
  });

  it('fails sim-shot loudly while a tip popover is in the accessibility tree', () => {
    run(['sim-open', 'https://example.com']);
    const result = run(['sim-shot'], '', { TIP_PRESENT: '1' });

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('tip popover');
    expect(() => readFileSync(join(dir, 'sim.png'))).toThrow();
  });

  it('never shuts down a simulator it did not ask for', () => {
    run(['sim-open', 'https://example.com']);
    run(['sim-shot']);
    run(['sim-stop']);

    expect(remoteCommands()).not.toMatch(/shutdown booted/);
    expect(remoteCommands()).toContain(`xcrun simctl shutdown ${NEW_UDID}`);
    expect(remoteCommands()).toContain(`xcrun simctl io ${NEW_UDID} screenshot`);
  });

  it('retries a timed-out openurl once', () => {
    const result = run(['sim-open', 'https://example.com'], '', { FAIL_FIRST_OPENURL: '1' });

    expect(result.status).toBe(0);
    expect(remoteCommands().match(/simctl openurl/g)).toHaveLength(2);
    expect(readFileSync(join(dir, 'opened-url'), 'utf8')).toBe('https://example.com');
  });

  it('never kills Simulator.app while another device is booted', () => {
    run(['sim-open', 'https://example.com']);
    const keyboard = run(['sim-keyboard', 'on']);
    const reset = run(['sim-keyboard-reset']);

    expect(keyboard.status).toBe(0);
    expect(reset.status).toBe(0);
    expect(remoteCommands()).not.toContain('killall Simulator');
    expect(keyboard.stderr).toContain('not restarting Simulator.app');
    expect(remoteCommands()).toContain(`xcrun simctl shutdown ${NEW_UDID}`);
  });

  it('waits for Safari to finish loading before the screenshot', () => {
    run(['sim-open', 'https://example.com']);
    const shot = run(['sim-shot']);

    expect(shot.status).toBe(0);
    const log = remoteCommands();
    expect(log).toContain('StopButton');
    expect(log.indexOf('StopButton')).toBeLessThan(log.indexOf('screenshot'));
  });

  it('says so when the page is still loading at the time limit', () => {
    run(['sim-open', 'https://example.com']);
    const shot = run(['sim-shot'], '', { FAIL_LOAD: '1', SIM_LOAD_TIMEOUT: '3' });

    expect(shot.status).toBe(0);
    expect(shot.stderr).toContain('page still loading after 3s');
  });

  it('passes the chosen Xcode to every remote call', () => {
    const developerDir = '/Applications/Xcode-26.3.0.app/Contents/Developer';
    run(['sim-open', 'https://example.com'], '', { SIM_DEVELOPER_DIR: developerDir });
    run(['sim-shot'], '', { SIM_DEVELOPER_DIR: developerDir });
    run(['sim-stop'], '', { SIM_DEVELOPER_DIR: developerDir });

    const lines = remoteCommands().split('@@ ').filter(Boolean);
    expect(lines.length).toBeGreaterThan(5);
    for (const line of lines) {
      expect(line).toContain(`export DEVELOPER_DIR='${developerDir}'; `);
    }
    expect(remoteCommands()).toContain('xcrun simctl openurl');
  });

  it('keeps the remote calls unprefixed without an Xcode choice', () => {
    run(['sim-open', 'https://example.com']);

    expect(remoteCommands()).not.toContain('DEVELOPER_DIR');
  });

  it('picks the device on the requested runtime', () => {
    const result = run(['sim-open', 'https://example.com'], '', { SIM_RUNTIME: 'iOS-17-5' });

    expect(result.status).toBe(0);
    expect(remoteCommands()).toContain(`xcrun simctl boot ${OLD_UDID}`);
    expect(remoteCommands()).not.toContain('simctl create');
  });

  it('creates the device when the runtime has none', () => {
    const result = run(['sim-open', 'https://example.com'], '', { SIM_RUNTIME: 'iOS-26-3' });

    expect(result.status).toBe(0);
    expect(result.stderr).toContain("no 'iPhone 16' on com.apple.CoreSimulator.SimRuntime.iOS-26-3: creating one");
    expect(remoteCommands()).toContain(
      "xcrun simctl create 'iPhone 16' com.apple.CoreSimulator.SimDeviceType.iPhone-16 com.apple.CoreSimulator.SimRuntime.iOS-26-3",
    );
    expect(remoteCommands()).toContain('xcrun simctl boot 00000000-0000-0000-0000-0000000000A4');
  });
});
