import { notLoggedInOf } from './agent-settings.mjs';

export function lineSplitterOf() {
  let rest = '';

  return (chunk) => {
    rest += chunk;
    const lines = rest.split('\n');
    rest = lines.pop() ?? '';

    return lines.filter((line) => line.trim());
  };
}

const inputPatternOf = (key) => new RegExp(`"${key}"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"`);
const FILE_PATH = inputPatternOf('file_path');
const WEB_INPUTS = { WebSearch: 'query', WebFetch: 'url' };
const SAVED_FILE = /[^\s"\]]*[\\/]tool-results[\\/]webfetch-[^\s"\]]+/g;

const parsed = (line) => {
  try {
    return JSON.parse(line);
  } catch {
    return null;
  }
};

/** Turns `claude --output-format stream-json` lines into chat events; one parser per process. A turn gives one `text`, its last one, right before `turn-end`: what the agent says between two tools is about its own work. `notLoggedIn` is the error an authentication failure ends the turn with; `onWriting` gets the input of each `Write` as far as it has come, until it returns false, and `onSaid` gets each text as soon as it is whole. */
export function chatParserOf({
  notLoggedIn = notLoggedInOf({ cli: 'claude' }),
  onWriting = null,
  onSaid = () => undefined,
} = {}) {
  const texts = new Map();
  const toolBlocks = new Map();
  const writing = new Map();
  const shownTools = new Set();
  const fetched = new Map();
  const savedFrom = new Map();
  let reply = null;
  let messageId = null;
  let thinkingIndex = null;
  let authFailed = false;
  let committed = 0;
  let pending = 0;
  let thinkingEstimate = 0;
  let shown = 0;

  const tokensOf = () => {
    const total = Math.max(shown, committed + pending);
    if (total === shown) return [];
    shown = total;

    return [{ type: 'tokens', total }];
  };

  const toolOf = (block, value) => {
    shownTools.add(block.id);
    const event = { type: 'tool', id: block.id, name: block.name };
    if (WEB_INPUTS[block.name]) {
      if (block.name === 'WebFetch') fetched.set(block.id, value);

      return [{ ...event, path: null, about: value }];
    }
    const from = savedFrom.get(value);

    return [{ ...event, path: value, ...(from ? { about: from } : {}) }];
  };

  const keepReply = (id, text) => {
    if (text.trim()) reply = { type: 'text', id, text };
  };

  const blockStartOf = (event) => {
    const block = event.content_block ?? {};
    if (block.type === 'thinking') {
      thinkingIndex = event.index;
      return [{ type: 'thinking' }];
    }
    if (block.type === 'text' && messageId && texts.get(messageId)) {
      texts.set(messageId, `${texts.get(messageId)}\n\n`);
      return [];
    }
    if (block.type !== 'tool_use') return [];
    if (!['Read', 'Write', 'Edit', ...Object.keys(WEB_INPUTS)].includes(block.name)) return toolOf(block, null);
    toolBlocks.set(event.index, { block, json: '' });
    if (onWriting && block.name === 'Write') writing.set(event.index, '');

    return [];
  };

  const toolInputOf = (index, partial) => {
    const pending = toolBlocks.get(index);
    if (!pending) return [];
    pending.json += partial;
    const key = WEB_INPUTS[pending.block.name];
    const match = (key ? inputPatternOf(key) : FILE_PATH).exec(pending.json);
    if (!match) return [];
    toolBlocks.delete(index);

    return toolOf(pending.block, parsed(`"${match[1]}"`));
  };

  const wroteOf = (index, partial, isDone = false) => {
    if (!writing.has(index)) return;
    const json = writing.get(index) + partial;
    if (isDone) writing.delete(index);
    else writing.set(index, json);
    if (onWriting({ json, isDone }) === false) writing.delete(index);
  };

  return (line) => {
    const entry = parsed(line);
    if (!entry || typeof entry !== 'object') return [];

    if (entry.type === 'system' && entry.subtype === 'thinking_tokens' && Number.isFinite(entry.estimated_tokens)) {
      pending += Math.max(0, entry.estimated_tokens - thinkingEstimate);
      thinkingEstimate = Math.max(thinkingEstimate, entry.estimated_tokens);
      return [{ type: 'thinking', estimatedTokens: entry.estimated_tokens }, ...tokensOf()];
    }

    if (entry.type === 'stream_event') {
      const event = entry.event ?? {};
      if (event.type === 'message_start') {
        messageId = event.message?.id ?? null;
        committed += pending;
        pending = 0;
        thinkingEstimate = 0;
        thinkingIndex = null;
        toolBlocks.clear();
        writing.clear();
      }
      if (event.type === 'content_block_start') return blockStartOf(event);
      if (event.type === 'content_block_stop') wroteOf(event.index, '', true);
      if (event.type === 'content_block_stop' && event.index === thinkingIndex) {
        thinkingIndex = null;
        return [{ type: 'thinking-end' }];
      }
      if (event.type === 'message_delta' && Number.isFinite(event.usage?.output_tokens)) {
        committed += event.usage.output_tokens;
        pending = 0;
        thinkingEstimate = 0;
        return tokensOf();
      }
      if (event.type === 'content_block_delta' && event.delta?.type === 'input_json_delta') {
        const partial = event.delta.partial_json ?? '';
        pending += Math.ceil(partial.length / 4);
        wroteOf(event.index, partial);
        return [...toolInputOf(event.index, partial), ...tokensOf()];
      }
      if (event.type !== 'content_block_delta' || event.delta?.type !== 'text_delta' || !messageId) return [];

      pending += Math.ceil((event.delta.text ?? '').length / 4);
      const text = (texts.get(messageId) ?? '') + event.delta.text;
      texts.set(messageId, text);

      keepReply(messageId, text);

      return tokensOf();
    }

    if (entry.type === 'assistant') {
      if (entry.error) {
        authFailed ||= entry.error === 'authentication_failed';
        return [];
      }

      const id = entry.message?.id;
      const content = entry.message?.content ?? [];
      const events = content
        .filter((block) => block.type === 'tool_use' && !shownTools.has(block.id))
        .flatMap((block) => toolOf(block, block.input?.[WEB_INPUTS[block.name] ?? 'file_path'] ?? null));
      const blockText = content
        .filter((block) => block.type === 'text')
        .map((block) => block.text)
        .join('\n\n');
      if (id && blockText) {
        const streamed = texts.get(id);
        const text = streamed && !streamed.endsWith(blockText) ? `${streamed}\n\n${blockText}` : streamed || blockText;
        texts.set(id, text);
        keepReply(id, text);
        if (reply?.id === id) onSaid(reply);
      }

      return events;
    }

    if (entry.type === 'user') {
      const content = Array.isArray(entry.message?.content) ? entry.message.content : [];

      for (const block of content) {
        const url = fetched.get(block.tool_use_id);
        if (url)
          for (const [path] of JSON.stringify(block.content ?? '').matchAll(SAVED_FILE)) savedFrom.set(path, url);
      }

      return content
        .filter((block) => block.type === 'tool_result')
        .map((block) => ({ type: 'tool-result', id: block.tool_use_id, error: block.is_error === true }));
    }

    if (entry.type === 'result') {
      thinkingIndex = null;
      const error = entry.is_error ? (authFailed ? notLoggedIn : String(entry.result ?? entry.subtype)) : null;

      const durationMs = Number.isFinite(entry.duration_ms) ? entry.duration_ms : null;

      const result = typeof entry.result === 'string' ? entry.result : null;

      const tokens = committed + pending || null;
      committed = 0;
      pending = 0;
      thinkingEstimate = 0;
      shown = 0;

      const said = reply ? [reply] : [];
      reply = null;

      return [
        ...said,
        { type: 'turn-end', error, durationMs, result, tokens, ...(error && authFailed ? { isLoggedOut: true } : {}) },
      ];
    }

    return [];
  };
}
