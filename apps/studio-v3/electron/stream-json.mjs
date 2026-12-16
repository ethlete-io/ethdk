const NOT_LOGGED_IN =
  'Claude ist nicht angemeldet. Starte im Terminal `CLAUDE_CONFIG_DIR=~/.claude-second claude` und melde dich mit /login an.';

export function lineSplitterOf() {
  let rest = '';

  return (chunk) => {
    rest += chunk;
    const lines = rest.split('\n');
    rest = lines.pop() ?? '';

    return lines.filter((line) => line.trim());
  };
}

const parsed = (line) => {
  try {
    return JSON.parse(line);
  } catch {
    return null;
  }
};

/** Turns `claude --output-format stream-json` lines into chat events; one parser per process. */
export function chatParserOf() {
  const texts = new Map();
  let messageId = null;
  let authFailed = false;

  return (line) => {
    const entry = parsed(line);
    if (!entry || typeof entry !== 'object') return [];

    if (entry.type === 'stream_event') {
      const event = entry.event ?? {};
      if (event.type === 'message_start') messageId = event.message?.id ?? null;
      if (event.type !== 'content_block_delta' || event.delta?.type !== 'text_delta' || !messageId) return [];

      const text = (texts.get(messageId) ?? '') + event.delta.text;
      texts.set(messageId, text);

      return [{ type: 'text', id: messageId, text }];
    }

    if (entry.type === 'assistant') {
      if (entry.error) {
        authFailed ||= entry.error === 'authentication_failed';
        return [];
      }

      const id = entry.message?.id;
      const content = entry.message?.content ?? [];
      const events = content
        .filter((block) => block.type === 'tool_use')
        .map((block) => ({ type: 'tool', name: block.name, path: block.input?.file_path ?? null }));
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

    if (entry.type === 'result') {
      const error = entry.is_error ? (authFailed ? NOT_LOGGED_IN : String(entry.result ?? entry.subtype)) : null;

      return [{ type: 'turn-end', error }];
    }

    return [];
  };
}
