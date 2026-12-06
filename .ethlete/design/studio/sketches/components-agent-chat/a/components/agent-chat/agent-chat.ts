import { definePart, drawing, html } from '@design-system';
import {
  agentMark,
  answering,
  type ChatMessage,
  type ChatProps,
  chatComposer,
  chatControls,
  chatDescribe,
  chatEmpty,
  chatHead,
  chatPanel,
  chatStates,
  variantLink,
} from '@shared/chat';

const bubble = async (message: ChatMessage) => {
  if (message.from === 'human') {
    return {
      body: html`<li class="flex flex-col items-end gap-0.5">
        <p
          class="m-0 max-w-[85%] rounded-md bg-et-surface-background px-space-3 py-space-2 text-ui-sm text-et-surface-text"
          data-et-auto-surface
        >
          ${message.text}
        </p>
        <span class="text-ui-xs text-et-surface-text-muted">${message.when}</span>
      </li>`,
      styles: '',
    };
  }
  const link = message.variant ? await variantLink(message.variant) : { body: '', styles: '' };
  return {
    body: html`<li class="flex gap-space-2">
      ${agentMark()}
      <div class="flex min-w-0 flex-1 flex-col items-start gap-space-1">
        <p class="m-0 text-ui-sm text-et-surface-text">${message.text}</p>
        ${link.body}
        <span class="text-ui-xs text-et-surface-text-muted">${message.when}</span>
      </div>
    </li>`,
    styles: link.styles,
  };
};

export default definePart({
  note: 'Agent-Chat als Panel neben der Leinwand, Sprechblasen: die Nachrichten des Nutzers rechts in einer erhöhten Fläche, die Antworten des Agenten links mit seinem Logo und einem Knopf zur gezeichneten Variante. Unten das Feld mit Senden und der Fehlerzeile.',
  widths: [360],
  controls: chatControls,
  states: chatStates,
  describe: chatDescribe,
  render: async ({ messages = [], text, phase }: ChatProps) => {
    const head = await chatHead();
    const composer = await chatComposer({ text, phase });
    const drawn = await Promise.all(messages.map(bubble));
    const list = messages.length
      ? html`<ol class="m-0 flex flex-1 list-none flex-col gap-space-4 overflow-auto p-space-3">
          ${drawn.map((d) => d.body).join('')}${phase === 'answering' ? answering() : ''}
        </ol>`
      : chatEmpty();
    return drawing({
      body: chatPanel(head.body, list, composer.body),
      styles: head.styles + composer.styles + drawn.map((d) => d.styles).join(''),
    });
  },
});
