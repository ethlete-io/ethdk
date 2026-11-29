# Updating the SDK

`et update` moves a repo's `@ethlete/*` dependencies to a newer version and runs the migrations those versions ship. It replaces the two things a developer had to do by hand: find out which version is current, and remember which codemod belongs to which release.

```bash
yarn et update
```

Never bump an `@ethlete/*` range by hand. The version that lands is what selects the migrations, so a hand-written bump skips every one of them without saying so.

## What one run does

1. Reads every `@ethlete/*` dependency of every `package.json` in the repo, in `dependencies`, `devDependencies` and `peerDependencies`.
2. Asks the registry which version each dist tag points at, and picks one target per package. A failed lookup does not stop the others: they are updated, then `et update` exits `1` with a `Not updated` list naming each package left behind and why.
3. Prints the plan, one line per package.
4. Writes the new ranges into every manifest that declares the package, keeping the `^` or `~` each range was written with.
5. Records the plan in `.ethlete/update/pending.json`, so an interrupted run can be continued.
6. Runs the install with the package manager the repo already uses.
7. Reads the migration manifest out of every **freshly installed** package, and selects the `required` migrations the update crossed.
8. Runs `ethlete-agents sync` when the update moved `@ethlete/agent-rules` and the repo has an `ethlete-agents.config.json`, so the rules and skills match the tasks the update writes.
9. Runs each codemod, oldest version first.
10. Writes everything that needs a decision to `.ethlete/update`.

The sync comes before the codemods because the tasks, and an agent that works them, follow the guidance of the new version.

Step 7 is why the install comes first: the migrations of a version ship inside that version.

When the update moves `@ethlete/cli` itself, steps 7 to 10 run in the freshly installed `et`, through `et update --continue`. The old CLI lacks the steps a newer one added, for example the agent rules sync. A CLI older than `2.1.0-next.13` has no such hand-over. After an update from one, run `ethlete-agents sync` yourself.

## Migration levels

Each migration has a level. `et update` runs only the `required` ones.

| Level         | Meaning                                                               | `et update`                 |
| ------------- | --------------------------------------------------------------------- | --------------------------- |
| `required`    | Without it the app does not build or run on the new version.          | Runs it.                    |
| `recommended` | The old API still works, but is deprecated and goes in a later major. | Counts it in its last line. |
| `optional`    | A move to a newer system. The old one stays supported.                | Counts it in its last line. |

A `recommended` or `optional` migration is available once the installed version of its package is at or above the migration's `version`, until it has run. The app decides when. List them, then run one:

```bash
yarn et migrations                                # recommended first: level, kind, description, docs link
yarn et migrations run query:to-query-v3          # run one; the package may be named short or in full
```

A migration that ships a [scan](#scan) shows how many files it would touch, for example `optional  @ethlete/query:report-legacy-query-apis (auto) - 12 affected files`. A scan that finds zero files shows `done` and `0 affected files`, with no run command, and does not count towards the available migrations. This does not write a migration record: a later scan can find new work. A migration without a scan shows no count. A scan that fails, or a repo without Nx, shows `affected files unknown` with the reason and the failed command’s output; the list itself does not fail. For example, the legacy color theme scan needs the optional `ts-morph` peer dependency installed in the consuming repo.

A run follows the flow of `et update`: a clean working tree unless `--force`, a commit of its own unless `--no-commit`, and a task in `.ethlete/update` for a `manual` or `assisted` migration. Hand an assisted task to an agent with `et update --continue --ai`. It does not run while an update is unfinished.

Each run that does not fail is recorded in `.ethlete/migrations.json`, keyed by `<package>:<name>`, with the installed version and the time. Commit that file: it is how the next run knows the migration is done, so it is not ignored like `.ethlete/update/`. A `required` migration cannot run this way - `et update` runs it.

## Every manifest, not only the root

An Nx repo keeps a `package.json` per buildable library, and Nx syncs the `@ethlete/*` versions a library imports into it. Those manifests are part of the update: one target is picked per package, then written into every manifest and field that declares it. `node_modules`, `dist`, `coverage`, `tmp` and dot directories are skipped.

The count of manifests that were read is printed above the plan, and the count that changed after they are written.

## Which version it picks

The target follows the dist tag the installed version belongs to. A repo on `5.0.0-next.40` follows `next` and lands on the newest `next`; a repo on `4.9.0` follows `latest`. A package that has only prereleases is an exception: changesets publishes it to `latest` and leaves `next` behind, so the update follows whichever tag holds the newest `next` version. The tag is printed, so the choice is never silent.

A dist tag can point backwards. If the tag this command picks by itself is older than the version the repo is on, the tag is stale and the package is reported instead of downgraded. An explicit `--tag` or `--to` is taken as asked, so `--tag latest` still moves a repo off the prerelease line.

Following `latest` never crosses into a new major that is still on `next`. When another dist tag holds a higher major than the target, the plan says so per package (`a newer major is on "next": 5.0.0-next.61 - run et update --tag next`), also when the repo is up to date. A repo on the v4 line moves in a fixed order; follow [Migrating from the v4 line](/migrating-from-v4) before passing `--tag next`.

```bash
yarn et update --check                    # what would change, writes nothing, exits 1 while pending
yarn et update core                       # only @ethlete/core
yarn et update core query                 # two of them
yarn et update --tag latest               # leave the prerelease line
yarn et update core --to 5.0.0-next.55    # an exact version, for the one package you name
```

A package may be named short (`core`) or in full (`@ethlete/core`).

A range no single version can be written into - `workspace:*`, `>=5 <6` - is reported and left alone, together with the version it would have moved to.

## Flags

| Flag             | Effect                                                                                                        |
| ---------------- | ------------------------------------------------------------------------------------------------------------- |
| `--check`        | Print the plan and exit 1 while an update is pending or unfinished. Writes nothing, so CI can run it.         |
| `--dry-run`      | Print the plan, plus the migrations the **installed** versions know about. The target may ship more.          |
| `--tag <tag>`    | The dist tag to update to, instead of the one the installed version is on.                                    |
| `--to <version>` | An exact version. Name exactly one package with it.                                                           |
| `--from <p@ver>` | The version a package migrates from, when the installed one is already newer than what the migrations expect. |
| `--no-install`   | Write `package.json` and stop. Install yourself, then run `--continue`.                                       |
| `--continue`     | Run the migrations of an update that was written but never finished.                                          |
| `--ai`           | Hand every open agent-assisted task to the command in [`updateAgentCommand`](/cli/config).                    |
| `--force`        | Update even when the working tree has uncommitted changes.                                                    |
| `--help`, `-h`   | Print the usage and run nothing. An unknown flag is rejected the same way.                                    |
| `--no-commit`    | Leave every change uncommitted. By default each step is [committed by itself](#commits).                      |

The working tree must be clean, because the codemods rewrite files and you need a diff you can read. `--force` skips that check.

## Commits

Each step of a run is committed by itself, so the history shows which change came from where:

| Step                                  | Commit message                                                                   |
| ------------------------------------- | -------------------------------------------------------------------------------- |
| The version bump, lockfile included   | `chore(deps): Update the ethlete SDK`, with one `@ethlete/x from → to` body line |
| A package the codemods require        | `chore(deps): Add <package>@<range> for the ethlete codemods`                    |
| Each codemod that changed files       | `chore(deps): Apply the <package> <migration name> migration`                    |
| The agent rules sync                  | `chore(deps): Sync the ethlete agent rules`                                      |
| Each `--ai` agent task that ends done | `chore(deps): Apply the <package> <migration name> migration`                    |

A commit takes only the paths its step changed. The files that were dirty before the run - with `--force` - are never committed: a step that touched one of them is left uncommitted, and the run names the files that blocked it. An agent task that stays open or fails is not committed either, and the prompt tells the agent not to commit.

Commits go through your hooks. When one fails, the run prints git's reason, leaves the changes in the working tree, and goes on. `--dry-run`, `--no-commit` and a repo that is not a git checkout commit nothing; `--continue` keeps the choice of the run it continues. What you change between a stopped run and its `--continue`, such as a package you installed to fix a failed codemod, counts as your own work too and stays out of the update's commits.

## When something fails

An install, a codemod or the agent rules sync that fails stops the run and leaves `.ethlete/update/pending.json` behind. Fix the cause, then continue:

```bash
yarn et update --continue
```

A failed codemod stops the codemods after it, because they would run on code it left half done. The output names the failed step and each `file:line` the generator reported. `pending.json` records every codemod that already applied and the `--from` versions you passed, so `--continue` resumes at the failed codemod, from the same versions. The report still lists the codemods the earlier run applied. While the file is there, every run other than `--continue` exits 1 and points to it.

Do not start over. `package.json` already holds the new versions, so a fresh run finds nothing pending and skips every migration the interrupted run had not reached yet.

## The task list

A codemod cannot make a decision about your product, and some changes have no codemod at all. Those land in `.ethlete/update`:

| File                       | What it holds                                                          |
| -------------------------- | ---------------------------------------------------------------------- |
| `tasks.md`                 | The report: what moved, which codemods applied, what is left.          |
| `tasks.json`               | The same tasks as data, for an agent or a script.                      |
| `<package>-<migration>.md` | One task in full: what moved, plus the instructions the package ships. |
| `pending.json`             | Only while a run is unfinished.                                        |

The list is yours, not the repo's: `et update` adds `.ethlete/update/` to the root `.gitignore` unless git already ignores it, so the next run still finds a clean tree. Commit that `.gitignore` line with the update. A later run keeps the tasks an earlier one left: delete a task file once the task is done, and the next run drops it from the list - also a run that finds nothing to update.

Each task links the docs of the release line the package moved to: `https://ethlete-sdk-docs-next.web.app` for a prerelease, `https://ethlete-sdk-docs.web.app` for a release.

Each task carries a kind:

- **`auto`** never appears here - it ran.
- **`manual`** is a recommendation. It needs a decision, or a command with answers only you have.
- **`assisted`** is written as a prompt: one change to apply across the repo, of the kind no codemod can make.
- **`unsupported`** is a codemod that could not run, because the repo has no Nx. The task carries the exact command.

## Agent-assisted tasks

An `assisted` task file states one change and how to apply it. Hand it to an agent yourself, or let `et update --ai` do it. The command comes from `updateAgentCommand` in [`ethlete.config.local.json`](/cli/config):

```json
{
  "updateAgentCommand": "claude --permission-mode auto"
}
```

Without the key, `et update --ai` lists the agent CLIs it finds on `PATH` - Claude Code, Codex, Gemini CLI, GitHub Copilot CLI and Cursor Agent - and saves the command you pick, or one you type. It adds the file to `.gitignore` when git does not ignore it yet. Without a terminal it only prints the commands and stops.

Each CLI is offered twice:

- **Interactive** opens a normal agent session with the prompt. You see its progress, and it can ask you when a task needs a decision. When the agent is finished and you have no more questions, it writes `.ethlete/update/<task>.finished` (the path is also in `ETHLETE_UPDATE_FINISHED_FILE`). `et update` then ends the session, commits the task and starts the next one. Type `/exit` to end a session sooner.
- **Headless** runs to the end with no question and prints only its final answer. A task that needs a decision stays open.

Pick the interactive command for a large migration. Either way the agent has to be allowed to edit files without asking: a plain `claude -p` can read the task but not apply it. The Claude Code commands use auto mode, so the agent can also run its checks. If your account has no auto mode, type `claude --permission-mode acceptEdits` instead.

`et update --ai` runs the command once per assisted task, in order, so each run has one change to make. Each run gets a prompt that names the task file and asks the agent to delete it once the change is complete. The prompt is appended to the command, or replaces `<prompt>` in it; `<file>` is replaced by the path of the task file alone, for a command that brings its own prompt. Both reach the shell as the quoted variables `ETHLETE_UPDATE_PROMPT` and `ETHLETE_UPDATE_TASK_FILE`, so a repo path with shell characters is passed as it is.

Each task is reported as its run ends: **done** when the agent deleted the task file, **still open** when it exited `0` but left the file, and **failed** when it exited with another code. Nothing runs between two tasks - no build, no lint - so review each commit before you push it. A failed run makes `et update` exit `1`.

`--ai` also works when there is nothing to update: `et update --ai`, or `et update --continue --ai` with no unfinished run, hands the tasks still open in `.ethlete/update/tasks.json` to the agent. Run it again to retry the ones that are left.

Nothing runs an agent unless `--ai` is passed, and nothing is saved until you pick a command.

Repos that use `@ethlete/agent-rules` also get the `sdk-update` skill, which teaches an agent how to work the whole list on its own. The skill is only written while `@ethlete/cli` is installed, so install both.

`@ethlete/agent-rules` ships migrations of its own. When a guidance fix means code written under the old guidance should change, the release carries an `assisted` task that tells an agent how to find that code and when to leave it alone.

## Requirements

- A `package.json` at the repo root. Library manifests deeper in the repo are found from there, leaving out what git ignores.
- Network access to the registry the repo installs from: the `@ethlete` scope or the registry of `.yarnrc.yml` (yarn 2+), `.yarnrc` and `.npmrc` (yarn 1), or `.npmrc` (npm, pnpm, bun), then the user's `~/.npmrc`, then `npm_config_registry`, then the public registry. A `//host/path/:_authToken` or `:_auth` entry for that registry in either `.npmrc`, with `${VAR}` expanded, is sent with the lookup. A `401` or `403` names the `.npmrc` the refused token came from, or says that neither holds one.
  The install reads the same files: yarn 1 exports its default registry to `yarn et update` as `npm_config_registry`, and `et update` drops that variable before it installs.
- Nx, for the codemods. The migrations ship as Nx generators, so a repo without Nx gets each one reported as a command instead. Everything else works.
- Some codemods import an optional peer dependency, such as `ts-morph`. Before it runs one, `et update` adds a missing one as a dev dependency with the repo's package manager, at the range the migrating package's `peerDependencies` names. When that add fails, the codemod fails with the package to add by hand.
- A codemod can also rewrite imports to a package the repo may lack, and its migration lists that package in `adds`, or in `addsWhenFound` when only some repos need it. `et update` adds a missing one as a dev dependency before the codemod, at the dist tag of the migrating package for an `@ethlete/*` name (`@ethlete/query-devtools@next` for `@ethlete/query` on `next`). When that add fails, `et update` names the package to add by hand and the codemod still runs.

## Authoring a migration

A package declares its migrations in `migrations.json` at its own root, and points at it from `package.json`:

```json
{
  "ethlete": { "migrations": "./migrations.json" }
}
```

```json
{
  "migrations": [
    {
      "name": "surface-interaction-swatch",
      "version": "5.0.0-next.46",
      "kind": "auto",
      "description": "Rewrite surface theme interactionColor maps into the swatch shape.",
      "generator": "@ethlete/core:migrate-surface-interaction-swatch",
      "docs": "/core/theming"
    },
    {
      "name": "seo-directive-removed",
      "version": "5.0.0-next.41",
      "kind": "assisted",
      "description": "SeoDirective is gone. Every call site moves to the apply*Binding function for its key.",
      "instructions": "./migrations/seo-directive-removed.md",
      "docs": "/core/seo"
    }
  ]
}
```

| Field           | Meaning                                                                                                  |
| --------------- | -------------------------------------------------------------------------------------------------------- |
| `name`          | Unique inside the package, and stable: it names the migration in every report.                           |
| `version`       | The version the change landed in. The migration is pending for an update that crosses it.                |
| `kind`          | `auto`, `manual` or `assisted`.                                                                          |
| `level`         | `required`, `recommended` or `optional`. A missing level is `required`. See [levels](#migration-levels). |
| `description`   | One line. It is the summary a developer reads first.                                                     |
| `generator`     | `auto` only: the Nx generator that rewrites the code.                                                    |
| `options`       | `auto` only: flags handed to the generator, for example `{ "skipFormat": true }`.                        |
| `requires`      | `auto` only: packages the generator imports that a consumer may lack, for example `["ts-morph"]`.        |
| `adds`          | `auto` only: packages the generator's output imports, for example `["@ethlete/query-devtools"]`.         |
| `addsWhenFound` | `auto` only: like `adds`, per package, but only when a `.ts` file contains one of the listed names.      |
| `scan`          | An Nx generator that finds the affected files and changes none. See [scan](#scan).                       |
| `instructions`  | A markdown file next to the manifest: the recommendation for `manual`, the prompt for `assisted`.        |
| `docs`          | A path on this site, for example `/components/button`.                                                   |

A `required` migration is selected when `installed < version <= target`. Two rules follow from that:

- Set `version` to the version the change **shipped** in, not the one being developed.
- Never change the `version` of a published entry. A repo that already passed it would run it again.

The instruction files must ship with the package. In an Angular library that means an entry in `ng-package.json`:

```json
{
  "assets": ["migrations.json", { "glob": "**/*.md", "input": "migrations", "output": "./migrations" }]
}
```

### Scan

`et migrations` runs the `scan` generator with `--dry-run`, the entry's `options`, and the environment variable `ETHLETE_SCAN_FILE` set to a path. The generator writes a JSON array of the affected workspace-relative paths to that file and changes nothing. A scan may name the migration's own generator, if that generator writes the file and returns early when the variable is set - `@ethlete/query:report-legacy-query-apis` does.
