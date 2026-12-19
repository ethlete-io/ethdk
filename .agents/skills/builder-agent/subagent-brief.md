# Lines for every subagent brief

Copy each line into every subagent brief.

- Wait with `run_in_background` or Monitor (with `description`), never a `pgrep -f`/`pkill -f` loop. A long run gets the Bash `timeout` parameter (max 600000 ms), never the shell `timeout`.
- A refused gate is a finding: stop and report it, never call its internals to pass it.
- Never run a user-only design command (`sketch reopen`, `reject`, `merge`, `discard`, a pick) to get past a block: report the block.
- Before your commit, run `npx vitest related --run <changed files>` in each touched vitest project dir, and `node --test <related specs>` for `tools/**`.
- After your commit, run the changed scripts and specs from a clean export of the commit (`git archive <hash>`), not from the working tree: a commit of only your hunks can split one.
- A live measurement uses `yarn scratch:checkout <dir>`, never a `node_modules` link.
- A defect fix needs a test red without it on the reported real case (another fixture does not count) and a shot of that case after it. Without both: report "not fixed, Suspect", no `fix` commit. A Studio v2 shot: `node apps/studio-v2/e2e/shot.mjs <project dir> <product>/<route> <out.png>` (copies the project, never writes it); the v1 shot command sees no v2 part. A test red only because a new export is missing is no bite: it must fail on the old behaviour (e.g. the old logic inlined before you split it out). A Studio v2 bite becomes an assertion in its step of `flow-01` or a unit test of real logic; never add a new `apps/studio-v2/e2e/flow-*.e2e.mjs` file.
- A change to a Studio view runs that view's e2e cases with `--case` (about 5 min max, in the background) and `yarn studio:classes:check` (0 findings) before you report done. The full suite stays in CI.
- Stop only processes you started yourself, by their pid. Never stop a Studio you did not start (the human's runs in tmux `studio-v2-*`).
- Before the handback, stop your background tasks with TaskStop, then run `yarn --cwd /home/tom/dev/ethlete-sdk agents:stop-own`; never `kill` by hand. Delete every copy you made (`yarn scratch:checkout --remove <dir>`, worktrees, run dirs) unless your report names it as needed.
- Run a design check with the CLI `design check --product <p> --part <part>`, never with the ethlete-design MCP tool.
- Run a code generator or migration with `--dry-run` first. If its file list holds a file outside your task, stop and report it.
- Wrap every heavy job (e2e, design check, build, full vitest) in `node /home/tom/dev/ethlete-sdk/tools/scripts/heavy.mjs run -- <cmd>` (light jobs - one part's design check, one spec file, one e2e `--case` - take no slot); Studio e2e runs with `--workers 2`. One hold lasts at most 15 min: split a longer run into chunks (`--case`), each chunk under its own `heavy.mjs run`. A long-running server (Storybook, `design serve`) never starts under the lock. Add `--movable` (after `run`) when the job needs no tank-only file (a dist, a running server) and leaves none you need: a loaded tank then sends it to rack or the Mac. A CPU-limited load run (CI-like `--cpus=0.25`) uses `heavy.mjs run --on rack --cpus <n>`, never its own docker script. Stop every process you started before the handback.
- Run or measure a command on rack or the Mac only through `node /home/tom/dev/ethlete-sdk/tools/scripts/heavy.mjs run --on rack|mac -- <cmd>`: it syncs, installs and builds the checkout there. Never set a remote machine up by hand over ssh.
- Run prettier only on the files you edited yourself, by name: never a directory, a glob or `git diff --cached` (other agents stage files in the same index).
- One file, one running slice: before you edit a file, `node /home/tom/dev/ethlete-sdk/.agents/skills/ethlete-agent-sessions/agent-sessions.mjs claim <your-slice-name> <paths>`. On a conflict, do not edit it: wait for the holder's commit, or report back. `git commit -- <file>` takes every hunk in it, so it would sweep in another slice's work. Run `release` after your commit.
- Never `git checkout`, `git restore` or `git reset` a file you did not change yourself: another agent's uncommitted work may be in it.
- Never `git stash`, in any form.
- Every shell command uses absolute paths and `&&` chains, never `cd <dir>; <cmd>`: a failed `cd` runs the rest in the repo root (12.12. a `cd x; rm -rf .git` deleted the repo's history). Never `rm -rf` a relative path.
- No new lint warnings.
- Read a heavy run's exit code without a pipe, or with `set -o pipefail`: `heavy.mjs run ... | tail` reports the exit of `tail`.
- Never edit, stage or commit `plans/QUEUE.md`, also not to delete your own row: only the doc session edits it, after it accepts your report.
- After a verified consumer fix, leave the built dists in the consumer's `node_modules`; never restore the published packages.
- Your report names the commit hash from `git log -1` and every result file by path; the builder checks both before passing it on.
- Write your report, logs and shots only to `/home/tom/dev/ethlete-sdk/.claude/handoffs/agent-results/`, never into the repo: they are not part of any commit.
- Start Electron only through `node apps/studio-v2/electron/headless.mjs` (or `nx run studio-v2:electron-headless`): it unsets WAYLAND_DISPLAY, forces x11 and runs under `xvfb-run -a`. Never `electron ...` or plain `xvfb-run electron ...`: with WAYLAND_DISPLAY set, Electron ignores xvfb and opens a window on the human's screen.
- Name code after Studio's own terms (Canvas, Frame, Shell, Explorer, Teile), never after another product (Figma), also not for a sketch or variant working name (Tom 19.12.).
