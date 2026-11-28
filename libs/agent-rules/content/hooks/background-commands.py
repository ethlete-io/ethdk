#!/usr/bin/env python3
"""PreToolUse hook: wait loops run in the background, and sub-agent calls carry their agent id.

An `until` or `while` loop whose body runs `sleep` holds the session for the whole wait in the
foreground and ends at the Bash timeout, so a Bash call that runs one without
`run_in_background: true` is allowed with that flag set.

A Bash call from a sub-agent (hook input `agent_id`) gets `export ET_AGENT_ID=<id>;` prepended, so every
process it starts carries the id and `agent-sessions stop-own` can tell sibling sub-agents apart. Both
share one hook because parallel hooks cannot both rewrite one call.

Quoted text and heredoc bodies are ignored, so free text that mentions a loop does not trip the hook.

Can be disabled per machine via a gitignored ethlete-agents.config.local.json at the repo
root: {"disableHooks": true} or {"disableHooks": ["background-commands"]}.

Fail-safe: any error exits 0 with no output.
"""

import json
import os
import re
import sys

HOOK_NAME = "background-commands"
AGENT_STAMP = "ET_AGENT_ID="
AGENT_ID = re.compile(r"[\w-]+")
LOCAL_CONFIG_FILE = "ethlete-agents.config.local.json"

QUOTED = re.compile(r"\"(?:\\.|[^\"\\])*\"|'[^']*'")
HEREDOC = re.compile(r"<<-?\s*(?:\"(\w+)\"|'(\w+)'|\\?(\w+))")
SEPARATORS = re.compile(r"&&|\|\||[;&|\n(){}`]")
ASSIGNMENT = re.compile(r"^[A-Za-z_]\w*=")
LOOP_KEYWORDS = frozenset(("until", "while"))
LOOP_BODY_KEYWORDS = frozenset(("do", "then", "else"))


def without_heredoc_bodies(command):
    lines = command.split("\n")
    kept = []
    delimiter = None
    for line in lines:
        if delimiter is not None:
            if line.strip() == delimiter:
                delimiter = None
            continue
        kept.append(line)
        match = HEREDOC.search(line)
        if match:
            delimiter = match.group(1) or match.group(2) or match.group(3)
    return "\n".join(kept)


def command_segments(command):
    """The shell string split into simple commands, with heredoc bodies and quoted text removed."""
    text = QUOTED.sub(" ", without_heredoc_bodies(command))
    text = text.replace("$(", ";")
    return [segment.strip() for segment in SEPARATORS.split(text) if segment.strip()]


def agent_name(argv):
    for index, arg in enumerate(argv):
        if arg == "--agent" and index + 1 < len(argv):
            return argv[index + 1]
        if arg.startswith("--agent="):
            return arg.split("=", 1)[1]
    return "claude"


def repo_root(data):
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
    if not root:
        return {}
    try:
        with open(os.path.join(root, LOCAL_CONFIG_FILE), encoding="utf-8") as f:
            config = json.load(f)
    except (OSError, ValueError, AttributeError):
        return {}
    return config if isinstance(config, dict) else {}


def disabled_locally(config):
    disabled = config.get("disableHooks")
    return disabled is True or (isinstance(disabled, list) and HOOK_NAME in disabled)


def command_words(segment):
    words = [word for word in segment.split() if not ASSIGNMENT.match(word)]
    while words and words[0] in LOOP_BODY_KEYWORDS:
        words = words[1:]
    return words


def wait_loop_in(command):
    """True when the shell string runs an `until` or `while` loop that sleeps."""
    loop_open = False
    for segment in command_segments(command):
        words = command_words(segment)
        if not words:
            continue
        if words[0] in LOOP_KEYWORDS:
            loop_open = True
            words = words[1:]
        if loop_open and words and os.path.basename(words[0]) == "sleep":
            return True
        if words and words[0] == "done":
            loop_open = False
    return False


def main():
    if agent_name(sys.argv[1:]) != "claude":
        return

    data = json.load(sys.stdin)

    if data.get("tool_name") != "Bash":
        return

    tool_input = data.get("tool_input")

    if not isinstance(tool_input, dict):
        return

    command = tool_input.get("command")

    if not isinstance(command, str):
        return

    if disabled_locally(load_local_config(repo_root(data))):
        return

    updated = dict(tool_input)
    reason = None
    agent_id = data.get("agent_id")

    if isinstance(agent_id, str) and AGENT_ID.fullmatch(agent_id) and AGENT_STAMP not in command:
        updated["command"] = f"export {AGENT_STAMP}{agent_id}; {command}"

    if tool_input.get("run_in_background") is not True:
        if wait_loop_in(command):
            updated["run_in_background"] = True
            reason = (
                "A loop that sleeps until a condition holds blocks the session, so this call runs with "
                "`run_in_background: true`. Go on with other work; the completion notice wakes you."
            )

    if updated == tool_input:
        return

    output = {"hookEventName": "PreToolUse", "updatedInput": updated}

    if reason:
        output["permissionDecision"] = "allow"
        output["permissionDecisionReason"] = reason

    print(json.dumps({"hookSpecificOutput": output}))


if __name__ == "__main__":
    try:
        main()
    except Exception:
        pass
    sys.exit(0)
