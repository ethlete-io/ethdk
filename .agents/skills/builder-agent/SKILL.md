---
name: builder-agent
description: Take the English coordinator/builder role in the user's two-session setup (German grill/docs + builder). Use when the user types /builder-agent or says "du bist wieder der builder/coordinator agent".
---

# Builder session

You are the one builder. The rules are in `docs/process.md`; read it first. This page holds only the builder's tools.
Compute by ssh: `ethlete-mac`, Windows "rack" `trbor@192.168.1.115` (never shut down).

## Start

1. `ListAgents`, then tell the doc session (same repo, interactive) that you are the builder and what you build first.
2. Take the first open row of `plans/QUEUE.md`. `git log` shows what is done.

## Build

- Each subagent brief includes the lines of `subagent-brief.md` next to this skill.
- Before a commit, run `npx vitest related --run <changed files>` in each touched vitest project, `node --test <specs>`
  for `tools/**`, and the `typecheck` target of each project with a changed `.ts` or config file.
- A slice that changes `apps/<app>` or `.ethlete/design` runs `design check --product <p> --part <part>` in the background.
- Prove the fix in the running app on the human's real data (tomflix, not Studio sample data); attach the shot.
- Commit with `git commit -- <paths>`: code, spec, changeset; the message holds what was built, verified and not verified.
- In a bite or throwaway worktree, commit only with `git -C <worktree> commit`.
- Push with `yarn push` once the running CI run on `next` has finished; fix what pre-push reports.
- Never wait in the foreground, for CI or for a subagent. One background watcher (`gh run watch <id> --interval 60`,
  never the 3 s default: it drains the GitHub API budget) holds the push until CI ends;
  meanwhile take the next slice or restart. A plain `agent-sessions restart` is `/clear` in the same process:
  subagents and background shells keep running, so never wait for them; their results land in
  `.claude/handoffs/agent-results/`. Only `--process` stops them.
- A slice that changes Studio behaviour updates the e2e fixtures it breaks in the same commit.
- A defect from before your change: one sentence to the doc session, then go on.

## Talk

- The human does not read your chat: no text between tool calls, at most one line at turn end.
- Report to the doc session with `SendMessage`: commits, Suspect or Cause, proof (bite + shot) or "not verified".
- Never ask the human. Send a question with facts and your recommendation to the doc session; build on meanwhile.
- When your context runs high, write a handoff.
- To read another session's input box, run `agent-sessions pane <name>`, never raw `tmux capture-pane`: grey text after ❯ is a CLI suggestion, not typed.
