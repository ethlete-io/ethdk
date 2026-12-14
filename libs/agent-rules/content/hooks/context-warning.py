#!/usr/bin/env python3
"""Context-budget hook: keep the agent aware of how much context it may still spend.

Reads the hook input JSON from stdin, estimates the current context size from
the session transcript, and injects a one-line warning for the agent when it crosses
a threshold. The number for the human is shown by a Claude Code mod, not by this hook.
Recommends the handoff skill so work can continue in a fresh session.

Registered on five events, because a warning the agent cannot see while it works
is not a warning:

  * SessionStart - states the budget and how to scope work to it, before the
    first request. Nothing else tells the model what its budget is.
  * UserPromptSubmit - the tiered warning, once per tier.
  * PostToolBatch - the same tiered warning, delivered mid-run. This is the only
    event that fires between an agent's own model requests, so without it a long
    autonomous run never learns its token count until the user types something.
  * Stop - fires as the agent tries to end its turn. Its additionalContext is
    delivered to the model and the conversation continues, so the decision to
    finish or hand off happens without the user having to ask for it.

Inside a Claude sub-agent, PostToolBatch fires with `agent_id` set and the parent's
`transcript_path`, so the sub-agent's own transcript is read instead and it gets the
same tiers. Its end of turn arrives as SubagentStop, whose block `reason` becomes its
next instruction: at the critical tier, hand back a report with the exact remaining
steps, which is the only handoff a sub-agent has. A sub-agent hands back at 150k (or 85% of
a smaller budget) and is warned at 120k.

Runs under both Claude Code and Codex, selected by `--agent` on the command
line rather than sniffed from the payload - the generator writes the flag, so
the two never have to be told apart at runtime. Codex has only UserPromptSubmit;
the other three events are registered for Claude alone. The two differ in three
ways that matter here, all captured in AGENT_PROFILES:

  * Transcript format. Claude writes one JSON object per message with
    `message.usage`; Codex writes a rollout stream whose `token_count` events
    carry a TokenUsageInfo. Codex's rollout format is explicitly not a stable
    interface, so the parser searches each line for the usage object instead of
    walking a fixed path.
  * Sub-agents. Codex gives each sub-agent its own rollout and thread id while
    retaining the root session id. Warnings identify that thread explicitly and
    tell it to report back to its parent instead of making the main agent hand
    off its session.
  * Context budget. Claude's budget is capped at its 200k long-context pricing
    boundary. Codex uses the model-specific pricing boundary where OpenAI
    documents one, and the reported window otherwise. Crossing either boundary
    costs far more than handing off into a fresh session ever would.
  * How a handoff is invoked. Claude has a slash command and /clear; Codex has
    neither and reads the skill from disk. The skill's own name differs per repo
    (`ethlete-handoff` where the generator installed it, `handoff` where the repo
    ships its own copy), so it is resolved at runtime - see handoff_skill().

At the critical tier, if the session's permission_mode is "auto", the
instruction escalates from "recommend" to "just do it": auto mode already
means the user wants the agent acting without stopping to ask, so it saves the
handoff file itself immediately rather than waiting for a natural stopping
point. In an agent-sessions tmux pane the agent also clears and resumes itself
with the `restart` command; elsewhere that last step stays with the user. Codex's permission_mode value set is undocumented, so its profile lists
no auto modes and the escalation stays off there.

Neither the critical tier nor the Stop event forces a handoff. A session is
often a step or two from done when they fire, and some sessions hold reasoning
that no handoff file survives - crossing the boundary is then the cheaper
choice. So the Stop event offers three options and demands the agent name the
one it took: finish, hand off, or continue past the boundary for a reason it
states in one sentence. A third tier at 95% withdraws only the "finish" option,
because a budget that small covers no task.

Goes quiet while a handoff is being saved: from a prompt that requests save mode, or the
auto-mode save this hook ordered, until the next prompt; and for the rest of a turn in
which the agent invoked the handoff skill or wrote a handoff file. A save that is told to
choose between finishing and handing off again never ends. `resume` is not a save.

Warns once per tier per session (state kept in a temp file); re-arms itself
if the context shrinks again (e.g. after a compaction). The Stop event keeps its
own per-tier counter, so crossing a tier mid-run costs at most one notice while
working and one demand at the end of the turn. Prompts between tiers get nothing.

Can be disabled per machine via a gitignored ethlete-agents.config.local.json
at the repo root: {"disableHooks": true} or {"disableHooks": ["context-warning"]}.
To keep the tiered warnings but drop just the auto-mode auto-save escalation,
use {"disableAutoHandoffSave": true} instead - the critical tier then falls
back to recommending a handoff, same as non-auto mode.

Fail-safe: any error exits 0 with no output - the hook must never block a prompt,
a tool batch or the end of a turn.
"""

import json
import os
import re
import subprocess
import sys
import tempfile

HOOK_NAME = "context-warning"
LOCAL_CONFIG_FILE = "ethlete-agents.config.local.json"

# Warn / critical / final fire at these fractions of the token budget.
WARN_FRACTION = 0.70
CRITICAL_FRACTION = 0.85
FINAL_FRACTION = 0.95

# A sub-agent cannot hand off to a new session, so it hands a report back to its parent. It is
# told to at SUBAGENT_HAND_BACK_TOKENS (or 85% of a smaller budget), warned early at SUBAGENT_WARN_TOKENS.
SUBAGENT_WARN_TOKENS = 120_000
SUBAGENT_HAND_BACK_TOKENS = 150_000

# On models with a window larger than this, tokens beyond it bill the whole
# context at the long-context premium rate - so the budget never exceeds it.
PREMIUM_BOUNDARY = 200_000

# Codex models whose long-context pricing starts above 272k input tokens. Models
# without that pricing rule use their reported context window instead.
CODEX_PREMIUM_BOUNDARIES = (
    ("gpt-6.1", 500_000),
    ("gpt-5.6", 272_000),
    ("gpt-5.5", 272_000),
    ("gpt-5.4-mini", None),
    ("gpt-5.4", 272_000),
)

# Context window (tokens) per model, matched by substring against the model id
# from the transcript - first match wins. Edit these as model windows change;
# anything unmatched falls back to DEFAULT_WINDOW.
CONTEXT_WINDOWS = (
    ("opus-5", 1_000_000),
    ("opus-4-8", 1_000_000),
    ("sonnet-4-5", 1_000_000),
    ("sonnet-5", 1_000_000),
    ("fable-5", 1_000_000),
    # Generic fallbacks - keep these last: the first substring match wins, so a bare
    # "opus"/"sonnet" entry placed above would shadow every versioned entry below it.
    ("opus", 200_000),
    ("sonnet", 200_000),
    ("haiku", 200_000),
)
DEFAULT_WINDOW = 200_000

# Bytes read from the end of a Claude transcript to find the newest usage report. Read on
# every tool batch, so a full parse of a multi-megabyte transcript would add latency to
# every model request. Grows by GROWTH_FACTOR until a usage report is found.
TAIL_BYTES = 256 * 1024
MAX_TAIL_BYTES = 16 * 1024 * 1024
GROWTH_FACTOR = 8

AGENT_PROFILES = {
    "claude": {
        "premium_boundary": PREMIUM_BOUNDARY,
        "premium_boundaries": (),
        # Claude's transcript reports no window, so it is resolved from the model id.
        "default_window": None,
        "auto_modes": ("auto",),
        "tell_user": "",
        "hand_off": "hand off with /{handoff}",
        "save_now": "run /{handoff} save mode now",
    },
    "codex": {
        "premium_boundary": None,
        "premium_boundaries": CODEX_PREMIUM_BOUNDARIES,
        # Only reached if a rollout omits model_context_window; the CONTEXT_WINDOWS table
        # holds Claude model ids and would never match a Codex one.
        "default_window": 272_000,
        # Codex's permission_mode values are undocumented; until one is confirmed to mean
        # "never ask", no value enables the auto-save escalation.
        "auto_modes": (),
        # Only hookSpecificOutput.additionalContext is documented for Codex, so the
        # user-facing sentence is folded into the model-facing line.
        "tell_user": "Tell the user: ",
        "hand_off": "save a handoff per .agents/skills/{handoff}/SKILL.md for a fresh session",
        "save_now": "save a handoff per .agents/skills/{handoff}/SKILL.md now",
    },
}


def handoff_skill(root):
    """Name of the handoff skill installed in this repo.

    The generator prefixes every skill it writes, so the command is /ethlete-handoff in a
    consumer repo - but a repo that excludes the generated copy and ships its own (the SDK
    itself) has a plain /handoff instead. Naming the wrong one sends the user to a slash
    command that does not exist, so it is read off disk rather than assumed.
    """
    for name in ("ethlete-handoff", "handoff"):
        for skills_dir in (".claude/skills", ".agents/skills"):
            if os.path.isdir(os.path.join(root or ".", skills_dir, name)):
                return name
    return "ethlete-handoff"


SELF_RESTART = (
    "save the handoff, run `node {script} restart {name} \"/{handoff} resume <slug>\"` yourself, "
    "never ask the user to clear"
)
USER_DIRECTED_KEYS = ("hand_off", "save_now")


def self_restart_target(root):
    """The agent-sessions script path and own session name, or None outside a tmux session `restart` can drive."""
    pane = os.environ.get("TMUX_PANE")
    if not pane or not root:
        return None
    script = next(
        (
            path
            for path in (
                os.path.join(skills_dir, name, "agent-sessions.mjs")
                for skills_dir in (".agents/skills", ".claude/skills")
                for name in ("ethlete-agent-sessions", "agent-sessions")
            )
            if os.path.isfile(os.path.join(root, path))
        ),
        None,
    )
    if not script:
        return None
    try:
        session = subprocess.run(
            ["tmux", "display-message", "-p", "-t", pane, "#{session_name}"],
            capture_output=True,
            text=True,
            timeout=2,
        ).stdout.strip()
    except (OSError, subprocess.SubprocessError):
        return None
    if not session:
        return None
    slug = re.sub(r"[.:]", "-", os.path.basename(os.path.normpath(root)))
    return {"script": script, "name": session.removesuffix("@" + slug)}


def resolve_profile(profile, skill, self_restart=None):
    """Fills the installed handoff skill's name into a profile's message fragments."""
    resolved = profile
    if self_restart:
        resolved = {
            **profile,
            **{key: SELF_RESTART for key in USER_DIRECTED_KEYS},
        }
    values = {"handoff": skill, **(self_restart or {})}
    return {
        key: re.sub(r"\{(handoff|script|name)\}", lambda m: values.get(m.group(1), m.group(0)), value)
        if isinstance(value, str)
        else value
        for key, value in resolved.items()
    }


def agent_name(argv):
    """The --agent value, defaulting to claude - older registrations pass no flag."""
    for index, arg in enumerate(argv):
        if arg == "--agent" and index + 1 < len(argv):
            return argv[index + 1]
        if arg.startswith("--agent="):
            return arg.split("=", 1)[1]
    return "claude"


def repo_root(data):
    """Repo root: the env var the agent sets, else derived from this script's own location.

    The script always lives at <root>/.<agent>/hooks/ethlete/context-warning.py, so walking
    four levels up works for any agent that has no project-dir variable of its own.
    """
    for variable in ("CLAUDE_PROJECT_DIR", "CODEX_PROJECT_DIR"):
        value = os.environ.get(variable)
        if value:
            return value
    here = os.path.abspath(__file__)
    derived = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(here))))
    if os.path.isfile(os.path.join(derived, LOCAL_CONFIG_FILE)):
        return derived
    cwd = data.get("cwd")
    return cwd if isinstance(cwd, str) and cwd else derived


def load_local_config(root):
    """Parsed ethlete-agents.config.local.json at the repo root, or {} if missing/unreadable."""
    if not root:
        return {}
    try:
        with open(os.path.join(root, LOCAL_CONFIG_FILE), encoding="utf-8") as f:
            config = json.load(f)
    except (OSError, ValueError, AttributeError):
        return {}
    return config if isinstance(config, dict) else {}


def disabled_locally(config):
    """True when the local config disables this hook (or all hooks) on this machine."""
    disabled = config.get("disableHooks")
    return disabled is True or (isinstance(disabled, list) and HOOK_NAME in disabled)


def auto_handoff_save_disabled(config):
    """True when the local config opts out of the auto-mode critical-tier auto-save."""
    return config.get("disableAutoHandoffSave") is True


def window_for(model):
    """Context window for a model id, by first substring match; DEFAULT_WINDOW otherwise."""
    if model:
        for needle, window in CONTEXT_WINDOWS:
            if needle in model:
                return window
    return DEFAULT_WINDOW


def premium_boundary_for(profile, model):
    """Model-specific pricing boundary, falling back to the agent-wide value."""
    if model:
        for needle, boundary in profile["premium_boundaries"]:
            if needle in model:
                return boundary
    return profile["premium_boundary"]


def tail_lines(path, limit):
    """(lines newest-first, whole file read) for the last `limit` bytes of a file.

    A partial first line is dropped, so every returned line is complete.
    """
    size = os.path.getsize(path)
    start = max(size - limit, 0)
    with open(path, "rb") as f:
        f.seek(start)
        chunk = f.read()
    if start > 0:
        newline = chunk.find(b"\n")
        chunk = chunk[newline + 1 :] if newline != -1 else b""
    return list(reversed(chunk.split(b"\n"))), start == 0


def claude_usage_in(lines, sidechain=False):
    """(usage, model) from the newest assistant message of the chain in `lines`, or (None, None).

    A sub-agent's own transcript marks every entry `isSidechain`, so reading one needs `sidechain`.
    """
    for line in lines:
        if not line.strip():
            continue
        try:
            obj = json.loads(line)
        except (json.JSONDecodeError, UnicodeDecodeError):
            continue
        if obj.get("type") != "assistant" or bool(obj.get("isSidechain")) != sidechain:
            continue
        message = obj.get("message") or {}
        usage = message.get("usage")
        if usage:
            return usage, message.get("model")
    return None, None


def claude_context_state(transcript_path, sidechain=False):
    """(tokens, model, window, thread id, is sub-agent) from the main-chain assistant message.

    tokens is its total input tokens (fresh + cache read + cache creation). Claude reports no
    window in the transcript, so it is resolved from the model id by the caller. Only the tail
    of the transcript is read, growing until a usage report is found - this runs on every tool
    batch, and a transcript reaches tens of megabytes.
    """
    limit = TAIL_BYTES
    while True:
        lines, complete = tail_lines(transcript_path, limit)
        usage, model = claude_usage_in(lines, sidechain)
        if usage:
            tokens = (
                usage.get("input_tokens", 0)
                + usage.get("cache_read_input_tokens", 0)
                + usage.get("cache_creation_input_tokens", 0)
            )
            return tokens, model, None, None, sidechain
        if complete or limit >= MAX_TAIL_BYTES:
            return 0, None, None, None, sidechain
        limit *= GROWTH_FACTOR


def find_token_usage_info(node):
    """The deepest TokenUsageInfo-shaped dict in a parsed rollout line, or None.

    Codex documents its rollout format as unstable, so this searches for the shape
    (a dict carrying `last_token_usage`) rather than walking a fixed key path.
    """
    if isinstance(node, dict):
        if isinstance(node.get("last_token_usage"), dict):
            return node
        for value in node.values():
            found = find_token_usage_info(value)
            if found:
                return found
    elif isinstance(node, list):
        for value in node:
            found = find_token_usage_info(value)
            if found:
                return found
    return None


def codex_context_state(transcript_path):
    """(tokens, model, window, thread id, is sub-agent) from a Codex rollout.

    tokens is the last request's `total_tokens` - Codex's own `tokens_in_context_window()`
    is exactly that field, and `last_token_usage` is replaced per request while
    `total_token_usage` accumulates across the whole session.
    """
    last_info = None
    last_model = None
    thread_id = None
    is_subagent = False
    with open(transcript_path, encoding="utf-8") as f:
        for line in f:
            try:
                obj = json.loads(line)
            except json.JSONDecodeError:
                continue
            if obj.get("type") == "session_meta":
                payload = obj.get("payload") or {}
                source = payload.get("source")
                thread_id = payload.get("id") or thread_id
                is_subagent = payload.get("thread_source") == "subagent" or (
                    isinstance(source, dict) and isinstance(source.get("subagent"), dict)
                )
            model = (obj.get("payload") or {}).get("model") if isinstance(obj.get("payload"), dict) else None
            if isinstance(model, str) and model:
                last_model = model
            info = find_token_usage_info(obj)
            if info:
                last_info = info
    if not last_info:
        return 0, last_model, None, thread_id, is_subagent
    usage = last_info.get("last_token_usage") or {}
    window = last_info.get("model_context_window")
    return (
        usage.get("total_tokens", 0),
        last_model,
        window if isinstance(window, int) else None,
        thread_id,
        is_subagent,
    )


CONTEXT_READERS = {"claude": claude_context_state, "codex": codex_context_state}


HANDOFF_SKILLS = ("handoff", "ethlete-handoff")
COMMAND_PATTERN = re.compile(r"<command-name>/?([^<]*)</command-name>")
ARGS_PATTERN = re.compile(r"<command-args>([^<]*)</command-args>")


def is_handoff_save(skill, args):
    return skill in HANDOFF_SKILLS and not (args or "").strip().lower().startswith("resume")


def handoff_save_requested(prompt):
    """True for a prompt that runs the handoff skill in save mode - a slash command or a plain one."""
    if not isinstance(prompt, str):
        return False
    command = COMMAND_PATTERN.search(prompt)
    if command:
        args = ARGS_PATTERN.search(prompt)
        return is_handoff_save(command.group(1).strip(), args.group(1) if args else "")
    words = prompt.strip().split(None, 1)
    return bool(words) and is_handoff_save(words[0].lstrip("/").lower(), words[1] if len(words) > 1 else "")


def is_turn_start(obj):
    if obj.get("type") != "user" or obj.get("isSidechain") or obj.get("isMeta"):
        return False
    origin = obj.get("origin")
    if isinstance(origin, dict):
        return origin.get("kind") == "human"
    content = (obj.get("message") or {}).get("content")
    return isinstance(content, str)


def starts_handoff(block):
    if not isinstance(block, dict) or block.get("type") != "tool_use":
        return False
    tool_input = block.get("input") or {}
    if block.get("name") == "Skill":
        return is_handoff_save(tool_input.get("skill"), tool_input.get("args"))
    path = tool_input.get("file_path")
    return isinstance(path, str) and path.endswith(".md") and "handoffs" in path.replace("\\", "/").split("/")


def subagent_transcript(data):
    """The transcript of the Claude sub-agent a hook fired in, or None when it cannot be found.

    Inside a sub-agent, `transcript_path` is the parent's. Only SubagentStop carries
    `agent_transcript_path`; every other event is resolved through the layout Claude Code writes,
    `<session>.jsonl` next to `<session>/subagents/agent-<agent_id>.jsonl`.
    """
    explicit = data.get("agent_transcript_path")
    if explicit and os.path.isfile(explicit):
        return explicit
    parent = data.get("transcript_path")
    agent_id = str(data.get("agent_id") or "")
    if not parent or not agent_id:
        return None
    session = os.path.splitext(os.path.basename(parent))[0]
    name = agent_id if agent_id.startswith("agent-") else f"agent-{agent_id}"
    path = os.path.join(os.path.dirname(parent), session, "subagents", f"{name}.jsonl")
    return path if os.path.isfile(path) else None


def handoff_under_way_in_turn(transcript_path):
    """True when the current Claude turn requested, invoked or wrote a handoff save."""
    lines, _ = tail_lines(transcript_path, TAIL_BYTES)
    for line in lines:
        if not line.strip():
            continue
        try:
            obj = json.loads(line)
        except (json.JSONDecodeError, UnicodeDecodeError):
            continue
        if obj.get("isSidechain"):
            continue
        content = (obj.get("message") or {}).get("content")
        if is_turn_start(obj):
            return handoff_save_requested(content if isinstance(content, str) else None)
        if obj.get("type") == "assistant" and isinstance(content, list) and any(map(starts_handoff, content)):
            return True
    return False


def limit_name(profile, priced):
    if profile["tell_user"]:
        return " long-context pricing boundary" if priced else " context window"
    return ""


def token_count(tokens):
    """A token count as a short label: 1M rather than 1000k."""
    if tokens >= 1_000_000 and tokens % 1_000_000 == 0:
        return f"{tokens // 1_000_000}M"
    return f"{tokens // 1000}k"


def session_start_message(budget):
    """The one line said before the first request, naming the budget."""
    return (
        f"[ctx] Context budget {token_count(budget)} tokens (premium rate or auto-compact past it). Warnings at "
        "70/85/95%. Scope work to it, send bulky output to sub-agents; rules: handoff skill save.md."
    )


def prefix(profile, tokens, budget, priced):
    pct = round(tokens / budget * 100)
    return (
        f"[ctx] {profile['tell_user']}~{tokens // 1000}k/{token_count(budget)}"
        f"{limit_name(profile, priced)} ({pct}%)."
    )


def messages(profile, tier, tokens, budget, priced, auto_mode):
    """The one-line additionalContext for a tier.

    auto_mode: from the critical tier on, escalates from "hand off" to "save it now" -
    see the module docstring for why.
    """
    head = prefix(profile, tokens, budget, priced)
    if tier >= 3:
        if auto_mode:
            return f"{head} Auto mode: finish is withdrawn, {profile['save_now']}."
        return f"{head} Finish is withdrawn: after this tool call, {profile['hand_off']}."
    if tier == 2:
        if auto_mode:
            return f"{head} Auto mode: finish if every step fits, else {profile['save_now']}. Say which."
        return f"{head} Finish if every step fits, else {profile['hand_off']}. Say which."
    return f"{head} Commit in slices; at a natural stop, {profile['hand_off']}."


def stop_messages(profile, tier, tokens, budget, priced):
    """The one-line additionalContext for a turn that is about to end over budget."""
    head = prefix(profile, tokens, budget, priced)
    finish = "" if tier >= 3 else "finish the task, "
    withdrawn = " (finish withdrawn)" if tier >= 3 else ""
    return (
        f"{head} Turn ending{withdrawn}: {finish}{profile['hand_off']}, or cross the limit on purpose; "
        "say which and why."
    )


def subagent_message(tier, tokens, budget, priced):
    pct = round(tokens / budget * 100)
    head = f"[ctx] Sub-agent ~{tokens // 1000}k/{token_count(budget)} ({pct}%)."
    if tier >= 2:
        return (
            f"{head} Hand back now: finish the atomic edit, commit, end with the report to the parent "
            "(done + commit, findings, exact remaining steps)."
        )
    return f"{head} Hand back at ~{SUBAGENT_HAND_BACK_TOKENS // 1000}k: small reads, no detours."


def subagent_stop_message(tier, tokens, budget, priced):
    pct = round(tokens / budget * 100)
    return (
        f"[ctx] Sub-agent ~{tokens // 1000}k/{token_count(budget)} ({pct}%). Hand back: no more task work; "
        "end with the report (done + commit, findings, exact remaining steps), repeating your last "
        "message if it already is that."
    )


def tier_thresholds(budget, is_subagent):
    """(warn, critical, final) token counts; a sub-agent hands back earlier than the main thread."""
    if is_subagent:
        return (
            min(SUBAGENT_WARN_TOKENS, int(budget * WARN_FRACTION)),
            min(SUBAGENT_HAND_BACK_TOKENS, int(budget * CRITICAL_FRACTION)),
            int(budget * FINAL_FRACTION),
        )
    return int(budget * WARN_FRACTION), int(budget * CRITICAL_FRACTION), int(budget * FINAL_FRACTION)


def emit(event, additional_context):
    print(json.dumps({"hookSpecificOutput": {"hookEventName": event, "additionalContext": additional_context}}))


def read_state(path):
    """{"tier": n, "stop_tier": n, "saving": bool} from the state file; zeroes when absent or unreadable."""
    empty = {"tier": 0, "stop_tier": 0, "saving": False}
    try:
        with open(path, encoding="utf-8") as f:
            raw = f.read().strip()
    except OSError:
        return empty
    try:
        state = json.loads(raw)
        if isinstance(state, dict):
            return {
                "tier": int(state.get("tier", 0)),
                "stop_tier": int(state.get("stop_tier", 0)),
                "saving": state.get("saving") is True,
            }
    except (ValueError, TypeError):
        pass
    try:
        return {**empty, "tier": int(raw or 0)}
    except ValueError:
        return empty


def write_state(path, state):
    try:
        with open(path, "w", encoding="utf-8") as f:
            json.dump(state, f)
    except OSError:
        pass


def main():
    agent = agent_name(sys.argv[1:])
    profile = AGENT_PROFILES.get(agent)
    if not profile:
        return

    data = json.load(sys.stdin)
    event = data.get("hook_event_name") or "UserPromptSubmit"
    root = repo_root(data)
    local_config = load_local_config(root)
    if disabled_locally(local_config):
        return

    profile = resolve_profile(profile, handoff_skill(root), self_restart=self_restart_target(root))

    claude_subagent = agent == "claude" and bool(data.get("agent_id"))
    if claude_subagent:
        if event not in ("PostToolBatch", "Stop", "SubagentStop"):
            return
        transcript_path = subagent_transcript(data)
        session_id = f"{data.get('session_id', 'unknown')}-{data.get('agent_id')}"
    else:
        if event == "SubagentStop":
            return
        transcript_path = data.get("transcript_path")
        session_id = data.get("session_id", "unknown")
    auto_mode = data.get("permission_mode") in profile["auto_modes"] and not auto_handoff_save_disabled(local_config)
    has_transcript = bool(transcript_path) and os.path.isfile(transcript_path)

    # SessionStart fires before the first request, so it must not need a transcript to exist.
    if not has_transcript and event != "SessionStart":
        return

    if has_transcript:
        if claude_subagent:
            tokens, model, reported_window, thread_id, is_subagent = claude_context_state(transcript_path, True)
        else:
            tokens, model, reported_window, thread_id, is_subagent = CONTEXT_READERS[agent](transcript_path)
    else:
        tokens, model, reported_window, thread_id, is_subagent = 0, None, None, None, False
    window = reported_window or profile["default_window"] or window_for(model)
    boundary = premium_boundary_for(profile, model)
    budget = min(window, boundary) if boundary else window
    priced = budget < window

    if event == "SessionStart":
        emit(event, session_start_message(budget))
        return

    tier = 0
    warn, critical, final = tier_thresholds(budget, claude_subagent or is_subagent)
    for level, threshold in ((3, final), (2, critical), (1, warn)):
        if tokens >= threshold:
            tier = level
            break

    state_id = thread_id or session_id
    safe_state_id = "".join(char for char in str(state_id) if char.isalnum() or char in "-_")[:128]
    state_file = os.path.join(tempfile.gettempdir(), f"{agent}-context-warning-{safe_state_id or 'unknown'}")
    state = read_state(state_file)
    prev_tier = state["tier"]

    if event == "UserPromptSubmit":
        saving = handoff_save_requested(data.get("prompt"))
        if saving != state["saving"]:
            state = {**state, "saving": saving}
            write_state(state_file, state)
        if saving:
            return
    elif tier and (
        state["saving"] or (agent == "claude" and not is_subagent and handoff_under_way_in_turn(transcript_path))
    ):
        return

    if claude_subagent and event in ("Stop", "SubagentStop"):
        # A sub-agent's end of turn ends its run, so the critical tier blocks it once per tier
        # and the reason becomes its next instruction: hand back, do not start new work.
        if tier < 2 or tier <= state["stop_tier"]:
            return
        write_state(state_file, {**state, "stop_tier": tier})
        print(json.dumps({"decision": "block", "reason": subagent_stop_message(tier, tokens, budget, priced)}))
        return

    if event == "Stop":
        # Below the critical tier the mid-run notice is enough; interrupting the end of a turn
        # at 70% costs more than it saves.
        if tier < 2 or tier <= state["stop_tier"] or is_subagent:
            return
        write_state(state_file, {**state, "stop_tier": tier})
        emit(event, stop_messages(profile, tier, tokens, budget, priced))
        return

    orders_save = auto_mode and tier >= 2 and tier > prev_tier and not is_subagent
    if tier != prev_tier or orders_save:
        write_state(
            state_file,
            {**state, "tier": tier, "stop_tier": min(state["stop_tier"], tier), "saving": state["saving"] or orders_save},
        )

    if tier <= prev_tier:
        # Below the first threshold, or the context shrank - the state was re-armed above.
        return

    if is_subagent:
        emit(event, subagent_message(tier, tokens, budget, priced))
        return

    emit(event, messages(profile, tier, tokens, budget, priced, auto_mode))


if __name__ == "__main__":
    try:
        main()
    except Exception:
        pass
    sys.exit(0)
