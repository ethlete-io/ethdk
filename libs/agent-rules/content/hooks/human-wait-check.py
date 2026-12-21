#!/usr/bin/env python3
"""Stop hook: a coordinator that asks the human starts the next independent slice first.

When a builder or coordinator session ends a turn with a question to the human (a line
ending in "?") or a `! <command>` for the human to run, while fewer subagents and background
commands run than the slot limit and free work is listed, the stop is blocked once. The
reason names the free work, so the turn goes on with a slice that does not need the answer.

Free work comes from two places, both read at runtime:
- the queues of the `builder-idle-check` hook (`builderIdle.queues` in the local config,
  default `plans/QUEUE.md`): open rows without a wait pattern;
- the `## Next steps` list of the handoff the session resumed (`/handoff resume <name>` reads
  `.claude/handoffs/<name>.md`).
With neither, the stop passes.

Independent of role and free work: when the turn's last message holds a grilling question
(`❓ **Q`) and the turn - everything since the last human or automated prompt - made no
PushNotification call, the stop is blocked once to send the push. It passes headless runs
(transcript `entrypoint` `sdk-*`), subagents, and sessions whose transcript shows no
PushNotification tool (neither announced as a deferred tool nor ever called). It also passes when the human's last typed
or queued message (not a peer, task notification or timer prompt) is at most 5 minutes older than the newest line of the
transcript.

Session roles, the slot limit, wait patterns and running work are read exactly as the
`builder-idle-check` hook reads them; this script imports that file from its own directory.
Per-machine: {"disableHooks": ["human-wait-check"]} in ethlete-agents.config.local.json.

Fires at most once per stop chain: a stop that a Stop hook already continued
(`stop_hook_active`) passes. Fail-safe: any error exits 0 with no output.
"""

import importlib.util
import json
import os
import re
import sys
from datetime import datetime, timedelta

HOOK_NAME = "human-wait-check"
HANDOFF_DIR = os.path.join(".claude", "handoffs")
RESUME_ARGS = re.compile(r"<command-args>\s*resume\s+([\w.@-]+)")
NEXT_STEPS = re.compile(r"^#{2,3}\s+(?:next steps|nächste schritte)\b", re.I)
LIST_ITEM = re.compile(r"^(?:\d+[.)]|[-*])\s+(.*)$")
FENCE = re.compile(r"^\s*(?:```|~~~)")
HUMAN_COMMAND_LINE = re.compile(r"^\s*!\s+\S")
HUMAN_COMMAND_INLINE = re.compile(r"`!\s+[^`]+`")
TRAILING_MARKUP = " \t*_~`)\"'»“”]"
GRILL_QUESTION = "❓ **Q"
PUSH_TOOL = "PushNotification"
PUSH_MARK = f"without a {PUSH_TOOL}"
STOP_FEEDBACK = "Stop hook feedback:"
HUMAN_PRESENT = timedelta(minutes=5)


def load_idle_check():
    sys.dont_write_bytecode = True
    path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "builder-idle-check.py")
    spec = importlib.util.spec_from_file_location("ethlete_builder_idle_check", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def last_assistant_text(path):
    text = None
    resumed = None
    with open(path, encoding="utf-8") as f:
        for raw in f:
            try:
                line = json.loads(raw)
            except ValueError:
                continue
            if not isinstance(line, dict) or line.get("isSidechain"):
                continue
            content = (line.get("message") or {}).get("content")
            if line.get("type") == "user":
                for chunk in content if isinstance(content, list) else [content]:
                    value = chunk.get("text") if isinstance(chunk, dict) else chunk
                    match = RESUME_ARGS.search(value) if isinstance(value, str) else None
                    if match:
                        resumed = match.group(1)
            elif line.get("type") == "assistant" and isinstance(content, list):
                texts = [item.get("text", "") for item in content if isinstance(item, dict) and item.get("type") == "text"]
                if any(part.strip() for part in texts):
                    text = "\n".join(texts)
                elif any(isinstance(item, dict) and item.get("type") == "tool_use" for item in content):
                    text = None
    return text, resumed


def asks_human(text):
    in_fence = False
    for line in text.splitlines():
        if FENCE.match(line):
            in_fence = not in_fence
            continue
        if HUMAN_COMMAND_LINE.match(line):
            return True
        if in_fence:
            continue
        if HUMAN_COMMAND_INLINE.search(line) or line.rstrip(TRAILING_MARKUP).endswith("?"):
            return True
    return False


def is_prompt(line, content):
    if line.get("type") == "attachment":
        attachment = line.get("attachment") or {}
        return attachment.get("type") == "queued_command" and (attachment.get("origin") or {}).get("kind") == "human"
    if line.get("type") != "user" or line.get("isCompactSummary"):
        return False
    if isinstance(content, list) and any(isinstance(item, dict) and item.get("type") == "tool_result" for item in content):
        return False
    return bool(line.get("turnOrigin") or line.get("origin") or not line.get("isMeta"))


def stop_feedback(line, content):
    attachment = line.get("attachment") or {}
    if attachment.get("type") == "hook_blocking_error" and attachment.get("hookEvent") == "Stop":
        return json.dumps(attachment)
    if line.get("type") != "user" or not line.get("isMeta"):
        return None
    for chunk in content if isinstance(content, list) else [content]:
        value = chunk.get("text") if isinstance(chunk, dict) else chunk
        if isinstance(value, str) and value.startswith(STOP_FEEDBACK):
            return value
    return None


def time_of(line):
    value = line.get("timestamp")
    return datetime.fromisoformat(value.replace("Z", "+00:00")) if isinstance(value, str) else None


def is_human(line):
    source = line.get("attachment") if line.get("type") == "attachment" else line
    return ((source or {}).get("origin") or {}).get("kind") == "human"


def read_turn(path):
    turn = {"text": None, "pushed": False, "feedback": [], "headless": False, "has_push": False, "deferred": False, "typed_at": None, "now": None}
    with open(path, encoding="utf-8") as f:
        for raw in f:
            try:
                line = json.loads(raw)
            except ValueError:
                continue
            if not isinstance(line, dict) or line.get("isSidechain"):
                continue
            stamp = time_of(line)
            if stamp and (not turn["now"] or stamp > turn["now"]):
                turn["now"] = stamp
            entrypoint = line.get("entrypoint")
            if isinstance(entrypoint, str):
                turn["headless"] = entrypoint.startswith("sdk")
            content = (line.get("message") or {}).get("content")
            attachment = line.get("attachment") or {}
            if attachment.get("type") == "deferred_tools_delta":
                if PUSH_TOOL in (attachment.get("addedNames") or []):
                    turn["has_push"] = turn["deferred"] = True
                if PUSH_TOOL in (attachment.get("removedNames") or []):
                    turn["has_push"] = turn["deferred"] = False
            feedback = stop_feedback(line, content)
            if feedback:
                turn["feedback"].append(feedback)
            elif is_prompt(line, content):
                turn.update(text=None, pushed=False, feedback=[])
                if is_human(line):
                    turn["typed_at"] = stamp
            elif line.get("type") == "assistant" and isinstance(content, list):
                uses = [item.get("name") for item in content if isinstance(item, dict) and item.get("type") == "tool_use"]
                texts = [item.get("text", "") for item in content if isinstance(item, dict) and item.get("type") == "text"]
                if PUSH_TOOL in uses:
                    turn["pushed"] = turn["has_push"] = True
                if any(part.strip() for part in texts):
                    turn["text"] = "\n".join(texts)
                elif uses:
                    turn["text"] = None
    return turn


def asks_grill_question(text):
    in_fence = False
    for line in text.splitlines():
        if FENCE.match(line):
            in_fence = not in_fence
        elif not in_fence and GRILL_QUESTION in line:
            return True
    return False


def push_reason(data, transcript_path):
    turn = read_turn(transcript_path)
    if turn["headless"] or not turn["has_push"] or turn["pushed"]:
        return None
    if turn["typed_at"] and turn["now"] - turn["typed_at"] <= HUMAN_PRESENT:
        return None
    last = data.get("last_assistant_message")
    text = last if isinstance(last, str) else turn["text"]
    if not text or not asks_grill_question(text):
        return None
    # After another Stop hook's block, block only while its feedback is readable and ours is not in it: never loop.
    if data.get("stop_hook_active") and (
        not turn["feedback"] or any(PUSH_MARK in feedback for feedback in turn["feedback"])
    ):
        return None
    load = f' (deferred: load it with ToolSearch "select:{PUSH_TOOL}" if needed)' if turn["deferred"] else ""
    return f"[{HOOK_NAME} hook] A question to the human {PUSH_MARK}: send the push now{load}, then stop."


def next_steps(root, resumed):
    if not resumed:
        return []
    try:
        with open(os.path.join(root, HANDOFF_DIR, f"{resumed}.md"), encoding="utf-8") as f:
            lines = f.read().splitlines()
    except OSError:
        return []
    steps = []
    inside = False
    for line in lines:
        if line.startswith("#"):
            inside = bool(NEXT_STEPS.match(line))
            continue
        match = LIST_ITEM.match(line) if inside else None
        if match:
            steps.append(match.group(1).strip()[:80])
    return steps


def reason_for(rows, steps, working, slots, resumed):
    work = []
    if rows:
        work.append(f"open queue rows: {', '.join(rows)}")
    if steps:
        listed = "; ".join(f"{index}. {step}" for index, step in enumerate(steps, 1))
        work.append(f"Next steps in {HANDOFF_DIR}/{resumed}.md: {listed}")
    return (
        f"[{HOOK_NAME} hook] This turn ends with a question or a `!` command for the human while {working} of {slots} "
        f"slots are in use and free work is listed - {' | '.join(work)}. "
        "Do not wait idle on the human: start the next slice that does not need the answer now (or a subagent on it), "
        "then end the turn with the question again. If every listed item needs the answer, say which item waits on what. "
        "If the human has allowed this action before, propose a permission rule for it in the settings (only the human "
        "edits settings) instead of asking again. This hook fires once per stop."
    )


def free_work_reason(idle, root, config, transcript_path):
    text, resumed = last_assistant_text(transcript_path)
    if not text or not asks_human(text):
        return None
    settings = idle.builder_idle_config(config)
    roles = idle.string_list(settings.get("roles"), idle.DEFAULT_ROLES)
    state = idle.read_transcript(transcript_path, idle.role_launch(roles))
    if not state["builder"]:
        return None
    idle.read_earlier_agents(state, transcript_path)
    working = sum(1 for task in idle.running_tasks(state) if not task["watcher"]) + len(idle.codex_runs(root))
    slots = idle.slot_limit(config)
    if working >= slots:
        return None
    patterns = idle.string_list(settings.get("waitPatterns"), idle.DEFAULT_WAIT_PATTERNS)
    rows = idle.open_builder_rows(root, idle.queue_sources(settings), patterns)
    steps = next_steps(root, resumed)
    if not rows and not steps:
        return None
    return reason_for(rows, steps, working, slots, resumed)


def main():
    try:
        data = json.load(sys.stdin)
        if not isinstance(data, dict) or data.get("agent_id"):
            return
        transcript_path = data.get("transcript_path")
        if not isinstance(transcript_path, str):
            return
        idle = load_idle_check()
        root = idle.repo_root(data)
        config = idle.read_local_config(root)
        disabled = config.get("disableHooks")
        if disabled is True or (isinstance(disabled, list) and HOOK_NAME in disabled):
            return
        reasons = [push_reason(data, transcript_path)]
        if not data.get("stop_hook_active"):
            reasons.append(free_work_reason(idle, root, config, transcript_path))
        reason = "\n".join(part for part in reasons if part)
        if reason:
            print(json.dumps({"decision": "block", "reason": reason}))
    except Exception:
        return


if __name__ == "__main__":
    main()
