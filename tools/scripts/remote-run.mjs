import { spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import {
  createWriteStream,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnWithParent } from './kill-with-parent.mjs';
import { holdAwake, wakeAndWait } from './rack-wake.mjs';
import { registerRun } from './run-registry.mjs';

export const HOSTS = {
  rack: {
    ssh: 'trbor@192.168.1.115',
    shell: '& "C:\\Program Files\\Git\\bin\\bash.exe" -l -s; exit $LASTEXITCODE',
    wake: { mac: '58:47:CA:75:FE:EF', broadcast: '192.168.1.255' },
  },
  mac: {
    ssh: 'ethlete-mac',
    shell: 'bash -l -s',
  },
};

/** The exit code of a run whose suite never reported an exit code: ssh, mirror, install, WSL or Docker failed. */
export const NO_VERDICT_EXIT = 199;

const SUITE_EXIT = /^\[(remote-run|rack-linux)\] suite exit \d+/m;

const stagedName = (base, content) => `${base}-${createHash('sha256').update(content).digest('hex').slice(0, 12)}.sh`;

/** The Colima profile on the Mac that holds the Linux runs: apart from the user's own default profile. */
export const MAC_VM = { profile: 'rr', cpus: 10, memory: 14, rootDisk: 80, disk: 30 };

const STAGE_FUNCTION = `rr_stage() {
  local target=$1 tmp
  if [ -f "$target" ]; then cat >/dev/null; return 0; fi
  tmp=$(mktemp "$1.XXXXXX") || return 1
  cat > "$tmp" || { rm -f "$tmp"; return 1; }
  mv -n "$tmp" "$target" 2>/dev/null
  rm -f "$tmp"
  [ -f "$target" ]
}`;

const RACK_HELPER = join(dirname(fileURLToPath(import.meta.url)), 'rack-docker-run.sh');
const GUARD = join(dirname(fileURLToPath(import.meta.url)), 'remote-guard.sh');

const PICTURE_SUITE = /--project[= ]visual\b|\bvisual\b|screenshot|golden|baseline|--update-snapshots/i;

const USAGE =
  'usage: remote-run.mjs --host rack|mac [--linux] [--ref <sha>] [--slot <name>] [--log <file>] [--fetch <path>]...' +
  ' [--env <name>]... [--forward <port>]... [--yarn-cache] [--cpus <n>] [--electron] -- <suite command>';

export const parseArgs = (argv) => {
  const split = argv.indexOf('--');
  const own = split === -1 ? argv : argv.slice(0, split);
  const suite = split === -1 ? '' : argv.slice(split + 1).join(' ');
  const opts = { host: undefined, ref: 'HEAD', slot: 'w1', log: undefined, fetch: [], env: [], forward: [], suite };

  for (let i = 0; i < own.length; i++) {
    const flag = { '--linux': 'linux', '--yarn-cache': 'yarnCache', '--electron': 'electron' }[own[i]];
    if (flag) {
      opts[flag] = true;
      continue;
    }
    const key = own[i].replace(/^--/, '');
    if (!['host', 'ref', 'slot', 'log', 'fetch', 'env', 'forward', 'cpus'].includes(key) || own[i + 1] === undefined) {
      throw new Error(`unknown or incomplete option ${own[i]}\n${USAGE}`);
    }
    if (key === 'fetch') {
      const path = own[++i];
      if (path.startsWith('/') || /^[A-Za-z]:/.test(path) || path.split(/[\\/]/).includes('..')) {
        throw new Error(`--fetch needs a path inside the repo, got ${path}`);
      }
      opts.fetch.push(path);
      continue;
    }
    if (key === 'env') {
      const name = own[++i];
      if (!/^[A-Za-z_]\w*$/.test(name)) throw new Error(`--env needs a variable name, got ${name}`);
      opts.env.push(name);
      continue;
    }
    if (key === 'cpus') {
      const cpus = own[++i];
      if (!/^\d+(\.\d+)?$/.test(cpus) || Number(cpus) <= 0)
        throw new Error(`--cpus needs a positive number, got ${cpus}`);
      opts.cpus = cpus;
      continue;
    }
    if (key === 'forward') {
      const port = Number(own[++i]);
      if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error(`--forward needs a port, got ${own[i]}`);
      opts.forward.push(port);
      continue;
    }
    opts[key] = own[++i];
  }

  if (!HOSTS[opts.host]) throw new Error(`--host must be one of ${Object.keys(HOSTS).join(', ')}\n${USAGE}`);
  if (!opts.suite.trim()) throw new Error(`missing suite command after --\n${USAGE}`);
  if (!opts.linux && PICTURE_SUITE.test(opts.suite)) {
    throw new Error(`picture-comparing suites need Linux baselines: add --linux or run them on tank`);
  }
  if (!/^[\w.-]+$/.test(opts.slot)) throw new Error(`--slot must match [\\w.-]+`);
  if (opts.yarnCache && !(opts.linux && opts.host === 'rack')) {
    throw new Error('--yarn-cache seeds the rack Linux container only: use it with --host rack --linux');
  }
  if (opts.cpus && !(opts.linux && opts.host === 'rack')) {
    throw new Error('--cpus limits the rack Linux container only: use it with --host rack --linux');
  }
  if (opts.electron && !opts.linux) {
    throw new Error('--electron opens the sandbox of the Linux container: use it with --linux');
  }
  return opts;
};

const shellQuote = (value) => `'${value.replaceAll("'", `'\\''`)}'`;

const fetchArgs = (fetch) => fetch.map(shellQuote).join(' ');

const FORWARD_PROXY =
  'const n=require(`net`),[ps,h]=process.argv.slice(1),q=ps.split(`,`);let w=0;for(const p of q)n.createServer(c=>{' +
  'const u=n.connect(+p,h);c.pipe(u).pipe(c);u.on(`error`,()=>c.destroy());c.on(`error`,()=>u.destroy())' +
  '}).listen(+p,`127.0.0.1`,()=>++w===q.length&&console.log(`ready`))';

/**
 * The suite behind a TCP proxy from 127.0.0.1:<port> on the remote side to the same port on the caller, so the suite
 * reaches a server that runs only on the calling machine. One line: the rack passes it through wsl.exe argv.
 */
export const withForward = (suite, ports, caller) =>
  ports.length
    ? `exec 9< <(sh -c 'echo $$; exec "$@"' sh node -e ${shellQuote(FORWARD_PROXY)} ${ports.join(',')} ${shellQuote(caller)}); ` +
      `read -r -u 9 rr_fwd; read -r -u 9 _ || echo '[remote-run] --forward did not start' >&2; (${suite})` +
      `; rr_code=$?; kill $rr_fwd 2>/dev/null; (exit $rr_code)`
    : suite;

// The values travel in the ssh script on stdin, never in an argv the remote process list shows. On the rack
// they cross into WSL as RR_ENV_<name>: Git Bash drops TZ from the environment of a native program like wsl.exe.
const envExports = (env, rackLinux, prefix = '') =>
  (rackLinux && env.length
    ? [
        ...env.map(([name, value]) => `export RR_ENV_${name}=${shellQuote(value)}`),
        `export RR_ENV=${shellQuote(env.map(([name]) => name).join(' '))}`,
        `export WSLENV="${[...env.map(([name]) => `RR_ENV_${name}/u`), 'RR_ENV/u'].join(':')}\${WSLENV:+:$WSLENV}"`,
      ]
    : env.map(([name, value]) => `export ${prefix}${name}=${shellQuote(value)}`)
  ).join('\n  ') || ':';

const cpuExports = (cpus) =>
  cpus ? `export RR_CPUS=${shellQuote(cpus)}\n  export WSLENV="RR_CPUS/u\${WSLENV:+:$WSLENV}"` : ':';

const electronExports = (electron) =>
  electron ? `export RR_ELECTRON=1\n  export WSLENV="RR_ELECTRON/u\${WSLENV:+:$WSLENV}"` : ':';

const outTar = (runId) => `ethlete-rr/out-${runId}.tar`;

export const nodePin = (prefix, fail) => `pin=$(tr -d 'v \\r\\n' < .node-version) || ${fail}
export PATH=${prefix}/bin:${prefix}/node_modules/node/bin:$PATH
[ "$(node --version 2>/dev/null)" = "v$pin" ] || npm install --global --silent --prefix ${prefix} node@$pin >/dev/null || { echo "[remote-run] cannot install node $pin" >&2; ${fail}; }
[ ! -f ${prefix}/node_modules/node/bin/node.exe ] || { printf '#!/bin/sh\\nexec "%s" "$@"\\n' ${prefix}/node_modules/node/bin/node.exe > ${prefix}/node_modules/node/bin/node && chmod +x ${prefix}/node_modules/node/bin/node; }
[ "$(node --version)" = "v$pin" ] || { echo "[remote-run] node $(node --version) is not the pinned v$pin" >&2; ${fail}; }`;

const nativeRun = (
  suite,
  fetch,
  runId,
  host,
) => `  export PATH="$HOME/.local/node/bin:$HOME/.local/bin:$PATH${host === 'mac' ? ':$HOME/.cargo/bin' : ''}" COREPACK_ENABLE_DOWNLOAD_PROMPT=0 NX_NO_CLOUD=true NX_DAEMON=false
  cd "$work" || return 1
  ${nodePin('"$HOME/.local/node-pin"', 'return 1')}
  local started=$SECONDS
  yarn install --immutable > "$work/.remote-run-install.log" 2>&1 || { tail -40 "$work/.remote-run-install.log"; return 1; }
  echo "[remote-run] install $((SECONDS - started))s"
  started=$SECONDS
  eval ${shellQuote(suite)}
  local code=$?
  echo "[remote-run] suite exit $code after $((SECONDS - started))s"${
    fetch.length ? `\n  rr_fetch "$work" "$HOME/${outTar(runId)}" ${fetchArgs(fetch)}` : ''
  }
  return $code`;

const rackLinuxRun = (
  suite,
  slot,
  helper,
  fetch,
  runId,
  guardName,
) => `  rr_stage "$HOME/ethlete-rr/${stagedName('rack-docker-run', helper)}" <<'REMOTE_RUN_HELPER'
${helper}REMOTE_RUN_HELPER
  MSYS_NO_PATHCONV=1 wsl.exe -d ethlete --exec bash /mnt/c/Users/trbor/ethlete-rr/${guardName} ${shellQuote(slot)} -- \\
    env RR_GUARD=/mnt/c/Users/trbor/ethlete-rr/${guardName} bash /mnt/c/Users/trbor/ethlete-rr/${stagedName('rack-docker-run', helper)} "$sha" ${shellQuote(slot)} -- ${shellQuote(suite)}
  local code=$?${
    fetch.length
      ? `
  MSYS_NO_PATHCONV=1 wsl.exe -d ethlete --exec bash -c '. /mnt/c/Users/trbor/ethlete-rr/${guardName}; rr_fetch "$HOME/rack-linux/${slot}" "/mnt/c/Users/trbor/${outTar(runId)}" "$@"' _ ${fetchArgs(fetch)}`
      : ''
  }
  return $code`;

const MAC_SSH = `ssh -F "$HOME/.colima/_lima/colima-${MAC_VM.profile}/ssh.config" lima-colima-${MAC_VM.profile}`;

const startMacVm = `rr_vm_up() { ${MAC_SSH} docker info >/dev/null 2>&1; }
  rr_vm_start() {
    rr_vm_up || colima start --profile ${MAC_VM.profile} --activate=false --ssh-config=false --cpus ${MAC_VM.cpus} --memory ${MAC_VM.memory} \\
      --root-disk ${MAC_VM.rootDisk} --disk ${MAC_VM.disk} --mount "$HOME/ethlete-mirror.git" --mount "$HOME/ethlete-rr:w" >"$HOME/ethlete-rr/colima.log" 2>&1 9>&-
    rr_vm_up
  }
  rr_vm_up || { (rr_lock colima && { rr_vm_start; code=$?; rr_unlock; exit $code; }) || { tail -20 "$HOME/ethlete-rr/colima.log"; return 1; }; }`;

// The exports travel in the script on stdin, so no value shows in a process list of the Mac or the VM.
const macLinuxRun = (suite, slot, helper, fetch, runId, guardName, { env, electron }) => {
  const helperName = stagedName('rack-docker-run', helper);
  return `  export PATH="/usr/local/bin:$PATH"
  rr_stage "$HOME/ethlete-rr/${helperName}" <<'REMOTE_RUN_HELPER'
${helper}REMOTE_RUN_HELPER
  . "$HOME/ethlete-rr/${guardName}"
  ${startMacVm}
  { printf 'rr_home=%q sha=%q\n' "$HOME/ethlete-rr" "$sha"; cat <<'REMOTE_RUN_VM'
main() {
  ${envExports(env, false, 'RR_ENV_')}
  export RR_ENV=${shellQuote(env.map(([name]) => name).join(' '))} RR_ELECTRON=${electron ? 1 : ''}
  export RR_GUARD="$rr_home/${guardName}" RACK_MIRROR="\${rr_home%/*}/ethlete-mirror.git"
  bash "$RR_GUARD" ${shellQuote(slot)} -- bash "$rr_home/${helperName}" "$sha" ${shellQuote(slot)} -- ${shellQuote(suite)}
  local code=$?${
    fetch.length
      ? `\n  (. "$RR_GUARD"; rr_fetch "$HOME/rack-linux/${slot}" "\${rr_home%/*}/${outTar(runId)}" ${fetchArgs(fetch)})`
      : ''
  }
  return $code
}
main </dev/null
REMOTE_RUN_VM
  } | ${MAC_SSH} -S none bash -s`;
};

export const remoteScript = ({
  sha,
  slot,
  suite,
  bundle,
  host,
  linux,
  rackHelper,
  fetch = [],
  runId = 'run',
  env = [],
  forward = [],
  cpus,
  electron,
  caller,
  lfsList,
  guard = readFileSync(GUARD, 'utf8'),
}) => {
  const wrapped = withForward(suite, forward, caller);
  const rackLinux = linux && host === 'rack';
  const guardName = stagedName('remote-guard', guard);
  const run = !linux
    ? nativeRun(wrapped, fetch, runId, host)
    : rackLinux
      ? rackLinuxRun(wrapped, slot, rackHelper, fetch, runId, guardName)
      : macLinuxRun(wrapped, slot, rackHelper, fetch, runId, guardName, { env, electron });
  return `suite_run() {
${run}
}
${
  linux
    ? ''
    : `checkout_and_run() {
  if [ -e "$work/.git" ]; then
    git -C "$work" checkout --quiet --force --detach "$sha" || return 1
    git -C "$work" clean -ffdxq -e node_modules -e .yarn/install-state.gz -e .nx || return 1
  else
    git -C "$mirror" worktree prune
    git -C "$mirror" -c core.longpaths=true worktree add --quiet --detach "$work" "$sha" || return 1
  fi
  if [ -f "$HOME/ethlete-rr/lfs-lists/$sha" ]; then
    rr_lfs "$work" "$HOME/ethlete-rr/lfs" "$HOME/ethlete-rr/lfs-lists/$sha"
  fi
  echo "[remote-run] $(hostname) $work at $(git -C "$work" rev-parse --short HEAD)"
  suite_run
}
`
}${STAGE_FUNCTION}
main() {
  local mirror="$HOME/ethlete-mirror.git" work="$HOME/ethlete-rr/${slot}" sha=${shellQuote(sha)}
  ${linux && !rackLinux ? ':' : envExports(env, rackLinux)}
  ${rackLinux ? cpuExports(cpus) : ':'}
  ${rackLinux ? electronExports(electron) : ':'}
  ${
    bundle
      ? `git -C "$mirror" fetch --quiet --no-write-fetch-head "$HOME/${bundle}" "refs/remote-run/$sha-${runId}:refs/heads/remote-run-$sha-${runId}" || return 1
  rm -f "$HOME/${bundle}"`
      : ':'
  }
  mkdir -p "$HOME/ethlete-rr"
  rr_stage "$HOME/ethlete-rr/${guardName}" <<'REMOTE_RUN_GUARD'
${guard}REMOTE_RUN_GUARD
  ${
    lfsList
      ? `mkdir -p "$HOME/ethlete-rr/lfs-lists"
  rr_stage "$HOME/ethlete-rr/lfs-lists/$sha" <<'REMOTE_RUN_LFS'
${lfsList}REMOTE_RUN_LFS`
      : ':'
  }
  ${
    linux
      ? `echo "[remote-run] $(hostname) ${rackLinux ? 'WSL ethlete' : 'Colima'} container run"\n  suite_run`
      : `. "$HOME/ethlete-rr/${guardName}"
  rr_guard ${shellQuote(slot)} checkout_and_run`
  }
}
main </dev/null
`;
};

const STALE_MIN = 60;
const LOOSE_REFS_MAX = 64;

export const initScript = () => `main() {
  local mirror="$HOME/ethlete-mirror.git"
  [ -d "$mirror" ] || git init --quiet --bare "$mirror" || return 1
  git -C "$mirror" config core.autocrlf false
  git -C "$mirror" config core.longpaths true
  git -C "$mirror" config gc.auto 0
  find "$HOME" -maxdepth 1 -name 'ethlete-rr-*.bundle' -mmin +${STALE_MIN} -delete 2>/dev/null
  find "$HOME/ethlete-rr" -maxdepth 1 \\( -name 'yarn-*.tar' -o -name 'lfs-*.tar' -o -name 'out-*.tar' \\) -mmin +${STALE_MIN} -delete 2>/dev/null
  [ "$(ls "$mirror/refs/heads" | wc -l)" -lt ${LOOSE_REFS_MAX} ] || git -C "$mirror" pack-refs --all --prune 2>/dev/null
  git -C "$mirror" for-each-ref --format='have %(objectname)'
  mkdir -p "$HOME/ethlete-rr/lfs" && ls "$HOME/ethlete-rr/lfs" | sed 's/^/lfs /'
  echo "client \${SSH_CLIENT%% *}"
}
main </dev/null
`;

const SSH_OPTIONS = ['-o', 'BatchMode=yes', '-o', 'ServerAliveInterval=30', '-o', 'ServerAliveCountMax=4'];

const withoutHeartbeat = (chunk) => (chunk.includes(0) ? chunk.filter((byte) => byte !== 0) : chunk);

const MISSING_BINARY_EXIT = 127;

const git = (args, options = {}) => spawnSync('git', args, { encoding: 'utf8', ...options });

const runSsh = (host, script, { onData } = {}) =>
  new Promise((resolve) => {
    const child = spawnWithParent('ssh', [...SSH_OPTIONS, host.ssh, host.shell], { stdio: ['pipe', 'pipe', 'pipe'] });
    let sawOutput = false;
    child.stdout.on('data', (chunk) => {
      sawOutput = true;
      onData?.(withoutHeartbeat(chunk), process.stdout);
    });
    child.stderr.on('data', (chunk) => onData?.(chunk, process.stderr));
    child.on('error', (error) => {
      process.stderr.write(`[remote-run] ssh failed: ${error.message}\n`);
      resolve(255);
    });
    child.on('close', (code, signal) => {
      const missing = code === MISSING_BINARY_EXIT && !sawOutput;
      if (missing) process.stderr.write('[remote-run] ssh failed: command not found\n');
      resolve(missing ? 255 : (code ?? (signal ? 255 : 1)));
    });
    child.stdin.end(script);
  });

const commitsHere = (shas) =>
  shas.length
    ? [
        ...git(['cat-file', '--batch-check=%(objectname) %(objecttype)'], {
          input: `${shas.join('\n')}\n`,
        }).stdout.matchAll(/^([0-9a-f]{40}) commit$/gm),
      ].map((m) => m[1])
    : [];

const isReachable = (sha, bases) => {
  if (bases.includes(sha)) return true;
  if (!bases.length) return false;
  const ahead = git(['rev-list', '--max-count=1', '--stdin'], {
    input: `${[sha, ...bases.map((base) => `^${base}`)].join('\n')}\n`,
  });
  return ahead.status === 0 && ahead.stdout.trim() === '';
};

const removeStaleBundles = (dir) => {
  for (const name of readdirSync(dir)) {
    if (!/^ethlete-rr-[0-9a-f]+(?:-[0-9a-f-]+)?\.bundle$/.test(name)) continue;
    const file = join(dir, name);
    const stat = statSync(file, { throwIfNoEntry: false });
    if (stat && Date.now() - stat.mtimeMs > STALE_MIN * 60_000) rmSync(file, { force: true });
  }
};

const runScp = (args) =>
  new Promise((resolve) => {
    const child = spawnWithParent('scp', ['-q', ...SSH_OPTIONS, ...args], { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', (chunk) => (stderr += chunk));
    child.on('error', (error) => resolve({ status: 255, stderr: error.message }));
    child.on('close', (code, signal) =>
      resolve(
        code === MISSING_BINARY_EXIT
          ? { status: 255, stderr: 'command not found' }
          : { status: code ?? (signal ? 255 : 1), stderr },
      ),
    );
  });

export const remoteRun = async (opts) => {
  const host = HOSTS[opts.host];
  const resolved = git(['rev-parse', '--verify', `${opts.ref}^{commit}`]);
  if (resolved.status !== 0) {
    process.stderr.write(`[remote-run] cannot resolve ${opts.ref}\n`);
    return 2;
  }
  const sha = resolved.stdout.trim();
  const unset = (opts.env ?? []).filter((name) => process.env[name] === undefined);
  if (unset.length) {
    process.stderr.write(`[remote-run] --env ${unset.join(', ')} is not set here\n`);
    return 2;
  }
  const runId = randomUUID();
  const log = opts.log ?? join(tmpdir(), 'remote-run', `${opts.host}-${sha.slice(0, 12)}-${runId}.log`);
  mkdirSync(dirname(log), { recursive: true });
  removeStaleBundles(dirname(log));
  const file = createWriteStream(log);
  const entry = process.env['REMOTE_RUN_NO_REGISTRY']
    ? { finish: () => undefined }
    : registerRun({ machine: opts.host, label: `remote-run ${opts.suite}`, command: opts.suite, log });
  let hold;
  const end = (code, reason) => {
    hold?.release();
    entry.finish(code);
    return finish(file, code, reason);
  };
  const noVerdict = (code, reason) => {
    process.stderr.write(`[remote-run] ${reason} (exit ${code}), no verdict\n`);
    return end(NO_VERDICT_EXIT);
  };
  const tee = (chunk, stream) => {
    stream.write(chunk);
    file.write(chunk);
  };

  tee(`[remote-run] ${opts.host} ${sha} slot ${opts.slot}, log ${log}\n`, process.stdout);
  if (host.wake && process.env['REMOTE_RUN_WAKE'] !== 'off') {
    const wake = await wakeAndWait(host);
    if (wake.woken)
      tee(`[remote-run] ${opts.host} ${wake.awake ? 'woke' : 'did not wake'} in ${wake.ms} ms\n`, process.stderr);
    if (!wake.awake) return noVerdict(255, `${opts.host} is asleep`);
    hold = holdAwake(host);
  }
  let haves = '';
  const init = await runSsh(host, initScript(), {
    onData: (chunk, stream) => (stream === process.stdout ? (haves += chunk) : tee(chunk, stream)),
  });
  if (init !== 0) return noVerdict(init, 'mirror init failed');

  const caller = haves.match(/^client (\S+)\s*$/m)?.[1];
  if (opts.forward?.length && !caller) return end(1, '--forward: the remote side does not report the caller address');
  const known = [...haves.matchAll(/^have ([0-9a-f]{40})\s*$/gm)].map((m) => m[1]);
  const bases = commitsHere(known);
  let bundle;
  if (!isReachable(sha, bases)) {
    bundle = `ethlete-rr-${sha.slice(0, 12)}-${runId}.bundle`;
    const local = join(dirname(log), bundle);
    const ref = `refs/remote-run/${sha}-${runId}`;
    const updated = git(['update-ref', ref, sha]);
    if (updated.status !== 0) return noVerdict(1, `bundle ref failed: ${updated.stderr.trim()}`);
    const created = git(['bundle', 'create', '--quiet', local, ref, ...bases.map((have) => `^${have}`)]);
    git(['update-ref', '-d', ref]);
    if (created.status !== 0) return noVerdict(1, `bundle failed: ${created.stderr.trim()}`);
    const copy = await runScp([local, `${host.ssh}:${bundle}`]);
    rmSync(local, { force: true });
    if (copy.status !== 0) return noVerdict(copy.status, `scp failed: ${copy.stderr.trim()}`);
  }

  if (opts.yarnCache) {
    const seeded = await seedYarnCache(host, opts.slot, runId, tee);
    if (seeded !== 0) return noVerdict(seeded, 'yarn cache seed failed');
  }
  const storedLfs = new Set([...haves.matchAll(/^lfs ([0-9a-f]{64})\s*$/gm)].map((m) => m[1]));
  const lfs = await seedLfs(host, sha, runId, tee, storedLfs);
  if (lfs.code !== 0) return noVerdict(lfs.code, 'lfs seed failed');
  let tail = '';
  let verdict = false;
  const code = await runSsh(
    host,
    remoteScript({
      lfsList: lfs.list,
      fetch: opts.fetch,
      env: (opts.env ?? []).map((name) => [name, process.env[name]]),
      forward: opts.forward ?? [],
      cpus: opts.cpus,
      electron: opts.electron,
      caller,
      runId,
      sha,
      slot: opts.slot,
      suite: opts.suite,
      bundle,
      host: opts.host,
      linux: opts.linux,
      rackHelper: opts.linux ? readFileSync(RACK_HELPER, 'utf8') : undefined,
    }),
    {
      onData: (chunk, stream) => {
        tee(chunk, stream);
        if (verdict || stream !== process.stdout) return;
        tail = (tail + chunk.toString()).slice(-4096);
        verdict = SUITE_EXIT.test(tail);
        tail = tail.slice(tail.lastIndexOf('\n') + 1);
      },
    },
  );
  if (opts.fetch?.length) await fetchOutputs(host, runId, tee);
  return verdict ? end(code) : noVerdict(code, 'the suite reported no exit code');
};

/** The yarn cache files the repo's lockfile needs, from `yarn info -A -R --cache --json` output, that exist here. */
export const neededCacheFiles = (infoJson, exists = existsSync) =>
  infoJson
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line).children?.Cache?.Path)
    .filter((path) => path && exists(path));

const RACK_YARN_CACHE = (slot) => `$HOME/rack-linux/.cache/yarn-${slot}/cache`;

const wslScript = (body, ...args) =>
  `MSYS_NO_PATHCONV=1 wsl.exe -d ethlete --exec bash -c ${shellQuote(body)} _ ${args.map(shellQuote).join(' ')} </dev/null\n`;

/**
 * Copies the yarn cache files of this repo that the rack slot's container cache lacks, so `yarn install` there
 * needs no access to private git hosts or registries that only this machine can reach.
 */
const seedYarnCache = async (host, slot, runId, tee) => {
  const info = spawnSync('yarn', ['info', '-A', '-R', '--cache', '--json'], { encoding: 'utf8', maxBuffer: 1 << 28 });
  if (info.status !== 0) {
    tee(`[remote-run] yarn-cache: yarn info failed: ${info.stderr.trim()}\n`, process.stderr);
    return 1;
  }
  const needed = neededCacheFiles(info.stdout);
  let listing = '';
  const listed = await runSsh(host, wslScript(`ls "${RACK_YARN_CACHE('$1')}" 2>/dev/null; exit 0`, slot), {
    onData: (chunk, stream) => (stream === process.stdout ? (listing += chunk) : tee(chunk, stream)),
  });
  if (listed !== 0) return listed;
  const have = new Set(listing.split(/\r?\n/));
  const missing = needed.filter((path) => !have.has(basename(path)));
  tee(`[remote-run] yarn-cache: ${needed.length} needed, ${missing.length} to copy\n`, process.stdout);
  if (!missing.length) return 0;
  const remoteTar = `ethlete-rr/yarn-${runId}.tar`;
  const sent = await sendTar(
    host,
    ['-C', dirname(missing[0]), ...missing.map((p) => basename(p))],
    remoteTar,
    'yarn-cache',
    tee,
  );
  if (sent !== 0) return sent;
  return runSsh(
    host,
    wslScript(
      `mkdir -p "${RACK_YARN_CACHE('$1')}" && tar -C "${RACK_YARN_CACHE('$1')}" -xf "$2"; c=$?; rm -f "$2"; exit $c`,
      slot,
      `/mnt/c/Users/trbor/${remoteTar}`,
    ),
    { onData: tee },
  );
};

const sendTar = async (host, tarArgs, remoteTar, label, tee) => {
  const dir = mkdtempSync(join(tmpdir(), 'remote-run-tar-'));
  const tar = join(dir, 'send.tar');
  try {
    const packed = spawnSync('tar', ['-cf', tar, ...tarArgs], { encoding: 'utf8' });
    if (packed.status !== 0) {
      tee(`[remote-run] ${label}: tar failed: ${packed.stderr.trim()}\n`, process.stderr);
      return 1;
    }
    const copy = await runScp([tar, `${host.ssh}:${remoteTar}`]);
    if (copy.status !== 0) {
      tee(`[remote-run] ${label}: scp failed: ${copy.stderr.trim()}\n`, process.stderr);
      return copy.status ?? 1;
    }
    return 0;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

/** The Git LFS files of a commit from `git lfs ls-files --long <sha>` output, with their object file here. */
export const lfsFiles = (lsFiles, objectsDir) =>
  lsFiles
    .split('\n')
    .map((line) => line.match(/^([0-9a-f]{64}) [*-] (.+)$/))
    .filter(Boolean)
    .map(([, oid, path]) => ({ oid, path, file: join(objectsDir, oid.slice(0, 2), oid.slice(2, 4), oid) }));

/**
 * Copies the Git LFS objects of the commit that the remote store lacks and returns the "<oid> <path>" list the
 * remote side uses to replace the pointer files of its checkout; a git bundle carries no LFS objects.
 */
const seedLfs = async (host, sha, runId, tee, have) => {
  const listed = git(['lfs', 'ls-files', '--long', sha], { maxBuffer: 1 << 28 });
  if (listed.status !== 0 || !listed.stdout.trim()) return { code: 0 };
  const gitDir = git(['rev-parse', '--path-format=absolute', '--git-common-dir']).stdout.trim();
  const objectsDir = join(gitDir, 'lfs', 'objects');
  const files = lfsFiles(listed.stdout, objectsDir);
  const here = files.filter(({ file }) => existsSync(file));
  if (here.length < files.length) {
    tee(`[remote-run] lfs: ${files.length - here.length} objects are not fetched here\n`, process.stderr);
  }
  const missing = [
    ...new Set(here.filter(({ oid }) => !have.has(oid)).map(({ file }) => file.slice(objectsDir.length + 1))),
  ];
  tee(`[remote-run] lfs: ${here.length} files, ${missing.length} objects to copy\n`, process.stdout);
  if (missing.length) {
    const dir = mkdtempSync(join(tmpdir(), 'remote-run-lfs-'));
    const names = join(dir, 'names');
    writeFileSync(names, `${missing.join('\n')}\n`);
    const remoteTar = `ethlete-rr/lfs-${runId}.tar`;
    try {
      const sent = await sendTar(
        host,
        ['-C', objectsDir, '--transform', 's,.*/,,', '-T', names],
        remoteTar,
        'lfs',
        tee,
      );
      if (sent !== 0) return { code: sent };
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
    const unpacked = await runSsh(
      host,
      `tar -C "$HOME/ethlete-rr/lfs" -xf "$HOME/${remoteTar}"; c=$?; rm -f "$HOME/${remoteTar}"; exit $c\n`,
      { onData: tee },
    );
    if (unpacked !== 0) return { code: unpacked };
  }
  return { code: 0, list: here.map(({ oid, path }) => `${oid} ${path}\n`).join('') };
};

const fetchOutputs = async (host, runId, tee) => {
  const dir = mkdtempSync(join(tmpdir(), 'remote-run-out-'));
  const local = join(dir, 'out.tar');
  const copy = await runScp([`${host.ssh}:${outTar(runId)}`, local]);
  if (copy.status !== 0 || !existsSync(local)) {
    tee('[remote-run] fetch: nothing came back\n', process.stderr);
  } else {
    const top = git(['rev-parse', '--show-toplevel']).stdout.trim() || process.cwd();
    const unpacked = spawnSync('tar', ['-xf', local, '-C', top], { encoding: 'utf8' });
    tee(
      unpacked.status === 0
        ? `[remote-run] fetch: unpacked into ${top}\n`
        : `[remote-run] fetch: tar -x failed: ${unpacked.stderr.trim()}\n`,
      process.stderr,
    );
  }
  rmSync(dir, { recursive: true, force: true });
  await runSsh(host, `rm -f "$HOME/${outTar(runId)}"\n`);
};

const finish = (file, code, reason) =>
  new Promise((resolve) => {
    if (reason) file.write(`[remote-run] ${reason}\n`);
    file.end(() => resolve(code));
  });

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exit(2);
  }
  process.exitCode = await remoteRun(opts);
}
