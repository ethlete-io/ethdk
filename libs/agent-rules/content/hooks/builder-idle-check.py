#!/usr/bin/env python3
"""Stop hook: keep a builder session working while the queue has rows for it.

A builder session (one that ran the `builder-agent` skill, or `/handoff resume
builder-...`) must not end a turn with free slots. When a turn ends with fewer
subagents and background commands running than the slot limit - a CI watcher or a
dev server does not count - and the queue (`plans/QUEUE.md`, rows owned by `Builder`) has open
rows without a wait reason, the stop is blocked and the reason names those rows, so
the turn goes on. The slot limit is `builderSlots` in the local config (default 2:
one Claude subagent and one Codex agent).

Agents started before a `/clear` are read from the meta files in the session's `subagents/`
directory (an unfinished meta whose launch is not in the transcript counts as running; a finished one too while
its last notification says it is waiting on its own background work - a /clear starts a new
transcript file, so that notification is also looked up in the project's transcripts of the last day).

Running work comes from the transcript: every background Bash, Monitor and
async Agent start, minus every task-notification and every TaskStop for it. A
notification that says the agent "is waiting on its own background work" does not end it: the
agent has not handed back yet and notifies again when it does.

A row waits when its `Stand` cell (a checkbox row: its whole line) contains one of the wait
patterns, "wartet auf" or "Offen nur:" by default (case-insensitive). Table rows owned by anyone
else are skipped. A session counts as a builder when it ran the `builder-agent` skill or
`/handoff resume <role>-...` for a role in `roles` (default builder and coordinator).

A tmux agent session with a live Codex pane in this checkout counts as one slot, including
while Codex waits at its prompt. A builder starts these sessions outside the transcript.
Live codex-agent.mjs runs in the checkout count through their run indexes, which survive /clear.
While the newest Codex rate-limit sample (as `codex-limit` reads it from `$CODEX_HOME/sessions`) shows
20% or less of the 5h window left, or an exhausted week, the builder builds one slice at a time: the
slot limit is 1. A row counts as taken when a running task's description or command names its ID.

Fires at most once per idle stop chain: a stop that a Stop hook already
continued (`stop_hook_active`) passes.

Per-machine settings come from a gitignored ethlete-agents.config.local.json at
the repo root: {"disableHooks": true} or {"disableHooks": ["builder-idle-check"]}
disables the hook, {"builderSlots": 2} sets the slot limit. {"builderIdle": {...}} adapts the
queue for a consumer repo: "queues" is a list of {"path", "format"} (path relative to the repo
root, "../" allowed; format "table" for a QUEUE.md table or "checkbox" for `- [ ]` lines),
"waitPatterns" replaces the wait phrases, "roles" the session roles that count.

Fail-safe: any error exits 0 with no output.
"""

import glob
import json
import os
import time
import re
import subprocess
import sys
import tempfile
from datetime import datetime

HOOK_NAME = "builder-idle-check"
LOCAL_CONFIG_FILE = "ethlete-agents.config.local.json"
DEFAULT_QUEUES = [{"path": os.path.join("plans", "QUEUE.md"), "format": "table"}]
QUEUE_OWNER = "Builder"
DEFAULT_SLOTS = 2
CODEX_LOW_LEFT_PERCENT = 20
CODEX_SCAN_FILES = 12
EARLIER_TRANSCRIPT_WINDOW = 24 * 3600
DEFAULT_WAIT_PATTERNS = ("wartet auf", "Offen nur:")
DEFAULT_ROLES = ("builder", "coordinator")
CHECKBOX_ROW = re.compile(r"^\s*[-*]\s+\[ \]\s+(.*)$")
ROW_ID = re.compile(r"^\*\*([^*]+)\*\*\s*(.*)$")

BUILDER_SKILL_LAUNCH = re.compile(
    r"Base directory for this skill: \S*/skills/builder-agent\b"
    r"|<command-name>/builder-agent</command-name>"
)
OTHER_ROLE_LAUNCH = re.compile(
    r"Base directory for this skill: \S*/skills/doc-agent\b"
    r"|<command-name>/doc-agent</command-name>"
    r"|<command-args>\s*resume\s+doc\b"
)
WATCHER_COMMAND = re.compile(
    r"\bgh\s+run\s+watch\b"
    r"|\bgh\s+pr\s+checks\b[^\n]*--watch\b"
    r"|\bglab\s+ci\s+(?:status|view)\b[^\n]*--live\b"
)
SERVER_COMMAND = re.compile(
    r"\b(?:npm|yarn)\s+(?:run\s+)?(?:storybook|serve|start|dev)\b"
    r"|\bnx\s+(?:serve\b|run\s+\S+:(?:serve|storybook)\b)"
    r"|\bstorybook\s+dev\b"
)
CI_POLL = re.compile(r"\b(?:gh\s+run\s+(?:view|list)|glab\s+ci\s+(?:status|list|get))\b")
CODEX_WRAPPER = re.compile(r"""^\s*(?:\S+/)?node\s+["']?(?:[^\s"']*/)?codex-agent\.mjs["']?(?:\s|$)""")
LOOP = re.compile(r"\b(?:while|until|for)\b")
NOTIFICATION = re.compile(r"<task-notification>(.*?)</task-notification>", re.S)
WAITING_SUMMARY = re.compile(r"<summary>[^<]*is waiting on its own background work")
NOTIFICATION_IDS = re.compile(r"<(?:task-id|tool-use-id)>([^<]+)</(?:task-id|tool-use-id)>")
LINE_HINTS = ("tool_use", "task-notification", "builder", "doc-agent", "resume")


def repo_root(data):
    value = os.environ.get("CLAUDE_PROJECT_DIR")
    if value:
        return value
    cwd = data.get("cwd")
    return cwd if isinstance(cwd, str) and cwd else os.getcwd()


def read_local_config(root):
    try:
        with open(os.path.join(root, LOCAL_CONFIG_FILE), encoding="utf-8") as f:
            config = json.load(f)
    except (OSError, ValueError):
        return {}
    return config if isinstance(config, dict) else {}


def disabled_locally(config):
    disabled = config.get("disableHooks")
    return disabled is True or (isinstance(disabled, list) and HOOK_NAME in disabled)


def slot_limit(config):
    slots = config.get("builderSlots")
    if isinstance(slots, int) and not isinstance(slots, bool) and slots >= 1:
        return slots
    return DEFAULT_SLOTS


def codex_sample():
    sessions = os.path.join(os.environ.get("CODEX_HOME") or os.path.expanduser("~/.codex"), "sessions")
    files = sorted(glob.glob(os.path.join(sessions, "**", "*.jsonl"), recursive=True), key=os.path.getmtime, reverse=True)
    latest = None
    for path in files[:CODEX_SCAN_FILES]:
        with open(path, encoding="utf-8") as f:
            for raw in f:
                if '"rate_limits"' not in raw:
                    continue
                try:
                    event = json.loads(raw)
                except ValueError:
                    continue
                limits = (event.get("payload") or {}).get("rate_limits") or {}
                at = parse_time(event.get("timestamp"))
                if limits.get("limit_id") == "codex" and limits.get("primary") and at and (not latest or at >= latest[0]):
                    latest = (at, limits)
    return latest[1] if latest else None


def used_percent(window, now):
    if not isinstance(window, dict) or window.get("resets_at", 0) <= now:
        return 0
    return window.get("used_percent", 0)


def codex_low(now):
    limits = codex_sample()
    if not limits:
        return False
    return (
        100 - used_percent(limits["primary"], now) <= CODEX_LOW_LEFT_PERCENT
        or used_percent(limits.get("secondary"), now) >= 100
    )


def builder_idle_config(config):
    value = config.get("builderIdle")
    return value if isinstance(value, dict) else {}


def string_list(value, default):
    if isinstance(value, list) and value and all(isinstance(item, str) and item for item in value):
        return tuple(value)
    return default


def queue_sources(settings):
    queues = settings.get("queues")
    if not isinstance(queues, list):
        return DEFAULT_QUEUES
    sources = [
        {"path": queue["path"], "format": "checkbox" if queue.get("format") == "checkbox" else "table"}
        for queue in queues
        if isinstance(queue, dict) and isinstance(queue.get("path"), str) and queue["path"]
    ]
    return sources or DEFAULT_QUEUES


def role_launch(roles):
    names = "|".join(re.escape(role) for role in roles)
    return re.compile(BUILDER_SKILL_LAUNCH.pattern + rf"|<command-args>\s*resume\s+(?:{names})\b")


def is_watcher(command):
    if WATCHER_COMMAND.search(command) or SERVER_COMMAND.search(command):
        return True
    return bool(CI_POLL.search(command) and LOOP.search(command) and "sleep" in command)


def parse_time(value):
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00")).timestamp()
    except (AttributeError, ValueError):
        return None


def texts_of(content):
    if isinstance(content, str):
        return [content]
    if isinstance(content, list):
        return [item.get("text", "") for item in content if isinstance(item, dict) and item.get("type") == "text"]
    return []


def read_transcript(path, launch):
    state = {"launch": launch, "builder": False, "tool_uses": {}, "tasks": {}, "done": set(), "waiting": set(), "now": None}
    with open(path, encoding="utf-8") as f:
        for raw in f:
            if not any(hint in raw for hint in LINE_HINTS):
                continue
            for chunk in NOTIFICATION.findall(raw.replace("\\n", "\n")):
                ids = set(NOTIFICATION_IDS.findall(chunk))
                if WAITING_SUMMARY.search(chunk):
                    state["waiting"] |= ids
                else:
                    state["done"] |= ids
                    state["waiting"] -= ids
            try:
                line = json.loads(raw)
            except ValueError:
                continue
            if not isinstance(line, dict) or line.get("isSidechain") or line.get("type") not in ("user", "assistant"):
                continue
            state["now"] = parse_time(line.get("timestamp")) or state["now"]
            message = line.get("message") or {}
            content = message.get("content")
            if line["type"] == "user":
                read_user_line(state, line, content)
            else:
                read_assistant_line(state, content)
    return state


def read_user_line(state, line, content):
    for text in texts_of(content):
        if state["launch"].search(text):
            state["builder"] = True
        elif OTHER_ROLE_LAUNCH.search(text):
            state["builder"] = False
    if not isinstance(content, list):
        return
    result = line.get("toolUseResult")
    if not isinstance(result, dict):
        return
    for item in content:
        if not isinstance(item, dict) or item.get("type") != "tool_result":
            continue
        use = state["tool_uses"].get(item.get("tool_use_id"))
        if not use:
            continue
        name, tool_input = use
        task_id = result.get("backgroundTaskId") or result.get("taskId")
        if task_id and name in ("Bash", "Monitor"):
            started = parse_time(line.get("timestamp"))
            timeout = result.get("timeoutMs")
            state["tasks"][task_id] = {
                "kind": "command",
                "tool_use_id": item.get("tool_use_id"),
                "label": tool_input.get("description") or tool_input.get("command", "")[:80],
                "command": tool_input.get("command", ""),
                "watcher": is_watcher(tool_input.get("command", "")),
                "ends": started + timeout / 1000 if started and isinstance(timeout, (int, float)) else None,
            }
        elif result.get("agentId") and (
            result.get("isAsync") or result.get("status") in ("async_launched", "running", "in_process")
        ):
            state["tasks"][result["agentId"]] = {
                "kind": "agent",
                "tool_use_id": item.get("tool_use_id"),
                "label": tool_input.get("description", ""),
                "watcher": False,
                "ends": None,
            }


def read_assistant_line(state, content):
    if not isinstance(content, list):
        return
    for item in content:
        if not isinstance(item, dict) or item.get("type") != "tool_use":
            continue
        tool_input = item.get("input") if isinstance(item.get("input"), dict) else {}
        state["tool_uses"][item.get("id")] = (item.get("name"), tool_input)
        if item.get("name") == "Skill" and tool_input.get("skill") == "builder-agent":
            state["builder"] = True
        elif item.get("name") == "Skill" and tool_input.get("skill") == "doc-agent":
            state["builder"] = False
        elif item.get("name") == "TaskStop":
            state["done"].update(str(tool_input.get(key)) for key in ("task_id", "shell_id") if tool_input.get(key))


def waiting_in_earlier_transcripts(transcript_path, agent_ids):
    """A /clear starts a new transcript file but keeps the subagents dir, so an agent's last notice can sit in an older one."""
    directory = os.path.dirname(transcript_path)
    try:
        current_mtime = os.path.getmtime(transcript_path)
        candidates = [
            os.path.join(directory, name)
            for name in os.listdir(directory)
            if name.endswith(".jsonl") and os.path.join(directory, name) != transcript_path
        ]
    except OSError:
        return set()
    earlier = []
    for path in candidates:
        try:
            mtime = os.path.getmtime(path)
        except OSError:
            continue
        if current_mtime - EARLIER_TRANSCRIPT_WINDOW <= mtime <= current_mtime:
            earlier.append((mtime, path))
    waiting = set()
    for _, path in sorted(earlier):
        try:
            with open(path, encoding="utf-8") as f:
                for raw in f:
                    if "task-notification" not in raw or not any(agent_id in raw for agent_id in agent_ids):
                        continue
                    for chunk in NOTIFICATION.findall(raw.replace("\\n", "\n")):
                        ids = set(NOTIFICATION_IDS.findall(chunk)) & agent_ids
                        if WAITING_SUMMARY.search(chunk):
                            waiting |= ids
                        else:
                            waiting -= ids
        except OSError:
            continue
    return waiting


def read_earlier_agents(state, transcript_path):
    """Agents started before a /clear: their meta files sit in this session's subagents dir."""
    directory = os.path.join(os.path.splitext(transcript_path)[0], "subagents")
    try:
        names = sorted(os.listdir(directory))
    except OSError:
        return
    finished = set()
    for name in names:
        if not (name.startswith("agent-") and name.endswith(".meta.json")):
            continue
        agent_id = name[len("agent-") : -len(".meta.json")]
        if agent_id in state["done"] or agent_id in state["waiting"]:
            continue
        try:
            with open(os.path.join(directory, name), encoding="utf-8") as f:
                meta = json.load(f)
        except (OSError, ValueError):
            continue
        if isinstance(meta, dict) and meta.get("finished"):
            finished.add(agent_id)
    if finished:
        state["waiting"] |= waiting_in_earlier_transcripts(transcript_path, finished)
    for name in names:
        if not (name.startswith("agent-") and name.endswith(".meta.json")):
            continue
        agent_id = name[len("agent-") : -len(".meta.json")]
        try:
            with open(os.path.join(directory, name), encoding="utf-8") as f:
                meta = json.load(f)
        except (OSError, ValueError):
            continue
        tool_use_id = meta.get("toolUseId") if isinstance(meta, dict) else None
        if not tool_use_id or (meta.get("finished") and agent_id not in state["waiting"]) or tool_use_id in state["tool_uses"] or agent_id in state["tasks"]:
            continue
        state["tasks"][agent_id] = {
            "kind": "agent",
            "tool_use_id": tool_use_id,
            "label": meta.get("description", ""),
            "watcher": False,
            "ends": None,
        }


def running_tasks(state):
    now = state["now"]
    return [
        task
        for task_id, task in state["tasks"].items()
        if task_id not in state["done"]
        and task["tool_use_id"] not in state["done"]
        and not (task["ends"] and now and now >= task["ends"])
    ]


def codex_runs(root):
    try:
        panes = subprocess.run(
            [
                "tmux", "list-panes", "-a", "-f", "#{==:#{pane_dead},0}",
                "-F", "#{session_name}|#{pane_current_command}|#{pane_current_path}",
            ],
            capture_output=True, text=True, timeout=5, check=True,
        ).stdout.splitlines()
    except (OSError, subprocess.SubprocessError):
        return []
    suffix = "@" + os.path.basename(os.path.normpath(root))
    checkout = os.path.realpath(root)
    sessions = {}
    for pane in panes:
        fields = pane.split("|", 2)
        if len(fields) != 3:
            continue
        name, command, cwd = fields
        if command != "codex" or not cwd or not name.endswith(suffix):
            continue
        agent = name.removesuffix(suffix)
        if not agent or agent in ("claude", "mailbox-dispatch") or agent.startswith("claude-"):
            continue
        if os.path.commonpath((checkout, os.path.realpath(cwd))) == checkout:
            sessions[name] = None
    return list(sessions)


def codex_wrapper_runs(root):
    checkout = os.path.realpath(root)
    labels = {}
    for path in sorted(glob.glob(os.path.join(tempfile.gettempdir(), "codex-agent", "*.run.json"))):
        try:
            with open(path, encoding="utf-8") as file:
                run = json.load(file)
            if not isinstance(run, dict) or run.get("endedAt") is not None:
                continue
            pid, cwd = run.get("pid"), run.get("cwd")
            if type(pid) is not int or pid <= 0 or pid in labels or not isinstance(cwd, str) or not cwd:
                continue
            if os.path.commonpath((checkout, os.path.realpath(cwd))) != checkout:
                continue
            command = subprocess.run(
                ["ps", "-p", str(pid), "-o", "args="], capture_output=True, text=True, timeout=1, check=True,
            ).stdout
            if CODEX_WRAPPER.match(command):
                prompt = run.get("prompt")
                labels[pid] = prompt if isinstance(prompt, str) and prompt else f"Codex (pid {pid})"
        except (OSError, ValueError, subprocess.SubprocessError):
            continue
    return list(labels.values())


def waits(text, patterns):
    lowered = text.lower()
    return any(pattern.lower() in lowered for pattern in patterns)


def open_table_rows(queue_text, patterns):
    rows = []
    stand_index = None
    for raw in queue_text.splitlines():
        if not raw.startswith("|"):
            continue
        cells = [cell.strip() for cell in raw.strip().strip("|").split("|")]
        if cells and cells[0] == "ID":
            stand_index = cells.index("Stand") if "Stand" in cells else None
            continue
        if stand_index is None or len(cells) <= stand_index or not re.fullmatch(r"[A-Z]+\d+", cells[0]):
            continue
        if cells[-1] == QUEUE_OWNER and not waits(cells[stand_index], patterns):
            rows.append(f"{cells[0]} ({cells[1]})")
    return rows


def open_checkbox_rows(queue_text, patterns):
    rows = []
    for raw in queue_text.splitlines():
        match = CHECKBOX_ROW.match(raw)
        if not match or waits(raw, patterns):
            continue
        text = match.group(1).strip()
        titled = ROW_ID.match(text)
        rows.append(f"{titled.group(1)} ({titled.group(2)[:60].strip()})" if titled else f"({text[:60].strip()})")
    return rows


def open_builder_rows(root, sources, patterns):
    rows = []
    for source in sources:
        try:
            with open(os.path.join(root, source["path"]), encoding="utf-8") as f:
                text = f.read()
        except OSError:
            continue
        read = open_checkbox_rows if source["format"] == "checkbox" else open_table_rows
        rows.extend(read(text, patterns))
    return rows


def names_row(row, text, flags=0):
    return re.search(rf"(?<![A-Za-z0-9]){re.escape(row.split(' ')[0])}(?![A-Za-z0-9])", text, flags)


def not_taken(rows, labels, commands):
    return [
        row
        for row in rows
        if row.startswith("(")
        or not (
            any(names_row(row, label) for label in labels)
            or any(names_row(row, command, re.I) for command in commands)
        )
    ]


def reason_for(rows, watchers, workers, slots, sources, patterns):
    watching = f" (still watching: {', '.join(watchers)})" if watchers else ""
    working = f" (working: {', '.join(workers)})" if workers else ""
    queues = ", ".join(source["path"] for source in sources)
    waiting = " or ".join(f'"{pattern}"' for pattern in patterns)
    return (
        f"[{HOOK_NAME} hook] This turn ends with {len(workers)} of {slots} slots in use{working}, not counting CI watchers and dev servers{watching}, "
        f"while {queues} has open rows without a wait reason: {', '.join(rows)}. "
        "Do not leave slots idle: take the first of them now, or start a subagent on it. "
        f"A row waits when it contains {waiting}; if a row really waits, "
        "write the reason into the row. This hook fires once per idle stop."
    )


def main():
    try:
        data = json.load(sys.stdin)
        if not isinstance(data, dict) or data.get("stop_hook_active"):
            return
        root = repo_root(data)
        transcript_path = data.get("transcript_path")
        config = read_local_config(root)
        if disabled_locally(config) or not isinstance(transcript_path, str):
            return
        settings = builder_idle_config(config)
        roles = string_list(settings.get("roles"), DEFAULT_ROLES)
        state = read_transcript(transcript_path, role_launch(roles))
        if not state["builder"]:
            return
        read_earlier_agents(state, transcript_path)
        running = running_tasks(state)
        codex = codex_runs(root) + codex_wrapper_runs(root)
        workers = [
            task["label"] for task in running
            if not task["watcher"] and not CODEX_WRAPPER.match(task.get("command", ""))
        ] + codex
        slots = 1 if codex_low(time.time()) else slot_limit(config)
        if len(workers) >= slots:
            return
        sources = queue_sources(settings)
        patterns = string_list(settings.get("waitPatterns"), DEFAULT_WAIT_PATTERNS)
        watchers = [task["label"] for task in running if task["watcher"]]
        labels = [task["label"] for task in running] + codex
        commands = [task.get("command", "") for task in running]
        rows = not_taken(open_builder_rows(root, sources, patterns), labels, commands)
        if not rows:
            return
        print(json.dumps({"decision": "block", "reason": reason_for(rows, watchers, workers, slots, sources, patterns)}))
    except Exception:
        return


if __name__ == "__main__":
    main()
