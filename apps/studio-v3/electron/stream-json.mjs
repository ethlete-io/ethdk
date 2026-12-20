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

const FILE_PATH = /"file_path"\s*:\s*"((?:[^"\\]|\\.)*)"/;

const parsed = (line) => {
  try {
    return JSON.parse(line);
  } catch {
    return null;
  }
};

/** Turns `claude --output-format stream-json` lines into chat events; one parser per process. `notLoggedIn` is the error an authentication failure ends the turn with. */
export function chatParserOf({ notLoggedIn = notLoggedInOf({ cli: 'claude' }) } = {}) {
  const texts = new Map();
  const toolBlocks = new Map();
  const shownTools = new Set();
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

  const toolOf = (block, path) => {
    shownTools.add(block.id);

    return [{ type: 'tool', id: block.id, name: block.name, path }];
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
    if (!['Read', 'Write', 'Edit'].includes(block.name)) return toolOf(block, null);
    toolBlocks.set(event.index, { block, json: '' });

    return [];
  };

  const toolInputOf = (index, partial) => {
    const pending = toolBlocks.get(index);
    if (!pending) return [];
    pending.json += partial;
    const match = FILE_PATH.exec(pending.json);
    if (!match) return [];
    toolBlocks.delete(index);

    return toolOf(pending.block, parsed(`"${match[1]}"`));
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
      }
      if (event.type === 'content_block_start') return blockStartOf(event);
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
        return [...toolInputOf(event.index, partial), ...tokensOf()];
      }
      if (event.type !== 'content_block_delta' || event.delta?.type !== 'text_delta' || !messageId) return [];

      pending += Math.ceil((event.delta.text ?? '').length / 4);
      const text = (texts.get(messageId) ?? '') + event.delta.text;
      texts.set(messageId, text);

      return [{ type: 'text', id: messageId, text }, ...tokensOf()];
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
        .map((block) => ({ type: 'tool', id: block.id, name: block.name, path: block.input?.file_path ?? null }));
      const blockText = content
        .filter((block) => block.type === 'text')
        .map((block) => block.text)
        .join('\n\n');
      if (id && blockText) {
        const streamed = texts.get(id);
        const text = streamed && !streamed.endsWith(blockText) ? `${streamed}\n\n${blockText}` : streamed || blockText;
        texts.set(id, text);
        events.push({ type: 'text', id, text });
      }

      return events;
    }

    if (entry.type === 'user') {
      const content = Array.isArray(entry.message?.content) ? entry.message.content : [];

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

      return [{ type: 'turn-end', error, durationMs, result, tokens }];
    }

    return [];
  };
}
