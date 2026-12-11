# Repo notes

Sections moved out of `AGENTS.md` to keep its preload small; `AGENTS.md` points here.

## Agent file layout

`AGENTS.md` is canonical; `CLAUDE.md` only imports it. Edit and create skills under `.agents/skills/<name>/`
(`.claude/skills/` holds symlinks to them; add one for a new skill). The marker block at the end of this file
is generated - never edit it by hand. Rules and skills for other repos live in `libs/agent-rules/content/`:
format, then `yarn agents:sync` (`libs/agent-rules/AGENTS.md` has the pitfalls).

## query-devtools: why three entry points

`/toggle` must **never** import the other two entry points, so the `@defer` in `/lazy` emits a real
`import(...)`. `libs/query-devtools/AGENTS.md` has the reason and the bundle-size goldens.

## UI work: components vs cdk

- **`components` is the active UI library.** All new UI features go here.
- **`cdk` is in maintenance mode.** Bug fixes only, no new features. When a fix also applies to
  `components`, apply it there too (the code almost always lives there, often more evolved).
- Both libs have near-identical paths (`libs/cdk/.../overlay` vs `libs/components/src/lib/overlay`):
  confirm which lib you are in before editing.

## Styling

The generated **Component styling** block below has the lib CSS rules. Repo specifics:

- **The apps differ:** `apps/ethlete-studio` and `apps/timetrack` style with Tailwind utilities in their
  templates, add no per-component `.css` files, and use SDK components for controls (every button is an `et-button`).
- Tailwind in the libs is allowed **only in story files** (`*.stories.ts`, `stories/`). Storybook's Tailwind theme
  is trimmed and an unknown utility fails silently: read the **`storybook-styling`** skill before styling a story.
- The canonical CSS pattern is `libs/components/src/lib/button/*.component.css`. A sheet past a few hundred
  lines can be split into styles-only components (`libs/components/AGENTS.md`).
- Read the **`theming`** skill before touching any color, background, border, or interaction-state styling.

## Dependencies

This is a **Yarn 4 workspaces** monorepo. After any dependency change - adding/removing a package, or an `nx`
task auto-syncing a lib's `package.json` `dependencies` (it prunes deps you stop importing) - you **must**:

1. Run `yarn install` and commit `yarn.lock` with the `package.json` change. A stale lockfile breaks CI.
2. Re-run lint on the affected libs: the `@nx/dependency-checks` rule fails when declared `dependencies`
   differ from what the source imports.

## Nx Cloud is temporarily off

Every workflow sets `NX_NO_CLOUD: 'true'`, and the root `.env` sets it for every local `nx` call. To re-enable,
delete the `env:` block from `.github/workflows/*.yml` and the line from `.env` (`neverConnectToCloud` does **not** work here).

## Releasing

Every change to a workspace package needs a changeset: every `@ethlete/*` lib, and the private
`timetrack-app`, `ethlete-studio` and `@ethlete/timetrack`. A test or story change names the package with level
`none`; `yarn lint:changesets` fails the push otherwise. `plans/**` needs none. Use
the **`changeset`** skill and write the file directly, not via the interactive CLI.

Before a publish, run `yarn release:smoke`. `publish.yml`, `release-apps.yml`, the Tauri bundles, signing, the updater key and the
CEF runtime are in the **`app-releases`** skill: read it before touching any of them.

## Documentation

Written docs live in the VitePress site at `apps/docs`, one guide per component domain under
`apps/docs/components/`. Any change to a public API, behavior, or default in `libs/components` must update
the matching guide (or add a page for a new domain) - part of the change, like the changeset. Use the
**`docs`** skill for structure, examples, and verification.

Live demos are `@example <domain>/<name>` lines, each rendering a component from `apps/docs-examples`
(served on `:4403`). Remaining `<StoryEmbed>` pages reference Storybook story ids: when renaming a story title,
grep `apps/docs` for the old id.

## Linting & CI

Lint, Prettier and comment rules are in the generated block below; for judgment calls lint cannot enforce
see the **`styleguide`** skill. To run what CI runs before pushing, use the **`ci-check`** skill. The hooks
run checks on staged files (pre-commit) and on the pushed range (pre-push); fix what they report rather than
skipping them.

## Testing beyond unit specs

jsdom specs catch value logic, not behavior regressions. Further layers:

- Storybook (usually `:4400`) is the ground truth: drive real stories headlessly with the
  **`verify-in-storybook`** skill before calling a component change done.

- `libs/query/src/scenarios` (**`query-scenario-tests`**) and `libs/core/src/scenarios`
  (**`core-scenario-tests`**): real app/client against fakes with leak invariants. Every bug fix in
  `libs/query` or `libs/core` adds one.
- Before a change in `libs/timetrack` or `apps/timetrack` that can change rows, run
  `node libs/timetrack/src/lib/agent-mcp/timetrack-snapshot.mts` from the repo root with the Timetrack app running.
  After the change, run the same command with `--compare <file>` and explain every changed row in the report.
  An unexplained change is a regression. The file holds client names, so it stays outside the repo.
  The commit-msg hook asks for a `Snapshot:` line (the `--compare` result, or `Snapshot: not run (<reason>)`) on
  commits that touch row-changing paths.
- `apps/storybook-e2e` - Playwright against real stories (**`component-behavior-tests`**).
- `nx run storybook:test-storybook` - renders every story in Chromium, fails on a thrown or logged error, and
  reports axe violations without failing: check the a11y panel after a UI change.

A spec for a parser of tool output takes its fixture from a captured real run, not hand-written input.
