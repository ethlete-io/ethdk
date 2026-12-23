#!/usr/bin/env python3
"""Puts a topic page into a session that loads one of the page's skills.

A command hook, not part of the hooks module: in an organisation account the built-in
security mod skips a user mod's `skill.prompt`, `prompt.context` and `classic.*` hooks.
"""

import json
import os
import sys

CONFIG_FILE = os.path.join(".claude", "topic-pages.json")


def read_pages(root):
    path = os.path.join(root, CONFIG_FILE)
    if not os.path.isfile(path):
        return []
    with open(path, encoding="utf-8") as f:
        return [p for p in json.load(f).get("pages", []) if p.get("page") and p.get("skills")]


def loaded_skills(transcript):
    """Skills this session loaded, typed as /name or through the Skill tool."""
    skills = set()
    if not transcript or not os.path.isfile(transcript):
        return skills
    with open(transcript, encoding="utf-8") as f:
        for line in f:
            if "<command-name>" not in line and '"Skill"' not in line:
                continue
            entry = json.loads(line)
            content = (entry.get("message") or {}).get("content")
            if entry.get("type") == "user" and isinstance(content, str) and content.startswith("<command-"):
                name = content.partition("<command-name>")[2].partition("</command-name>")[0]
                skills.add(name.lstrip("/"))
            elif entry.get("type") == "assistant" and isinstance(content, list):
                skills.update(
                    str(block.get("input", {}).get("skill", ""))
                    for block in content
                    if block.get("type") == "tool_use" and block.get("name") == "Skill"
                )
    return skills


def framed(root, path):
    try:
        with open(os.path.join(root, path), encoding="utf-8") as f:
            text = f.read().strip()
    except OSError:
        return None, f"topic-pages: cannot read {path}, going on without it"
    return f"This repository gives this page to everyone who works on its topic ({path}):\n\n{text}", None


def context_for(data, root):
    """The (context for the model, lines for the person) this event needs."""
    event = data.get("hook_event_name")
    pages = read_pages(root)
    notes = []

    if event == "SessionStart" and data.get("source") == "clear":
        return [f"Before work under the {', '.join(p['skills'])} skill, read {p['page']}." for p in pages], notes

    if event == "SessionStart":
        skills = loaded_skills(data.get("transcript_path"))
    elif event == "PostToolUse":
        skills = {str((data.get("tool_input") or {}).get("skill", ""))}
    else:
        prompt = str(data.get("prompt") or "")
        skills = {prompt[1:].split()[0]} if prompt.startswith("/") and prompt[1:].split() else set()

    context = []
    for page in pages:
        if skills.intersection(page["skills"]):
            text, note = framed(root, page["page"])
            (context if text else notes).append(text or note)
    return context, notes


def main():
    data = json.load(sys.stdin)
    root = os.environ.get("CLAUDE_PROJECT_DIR") or data.get("cwd") or os.getcwd()
    context, notes = context_for(data, root)
    output = {}
    if context:
        output["hookSpecificOutput"] = {
            "hookEventName": data["hook_event_name"],
            "additionalContext": "\n\n".join(context),
        }
    if notes:
        output["systemMessage"] = "\n".join(notes)
    if output:
        print(json.dumps(output))


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print(json.dumps({"systemMessage": f"topic-pages: skipped: {error}"}))
    sys.exit(0)
