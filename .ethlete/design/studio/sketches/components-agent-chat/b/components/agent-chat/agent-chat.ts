import { definePart, drawing, html } from '@design-system';
import {
  AGENT,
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

const humanMark = () =>
  html`<span
    class="flex flex-none items-center justify-center size-6 rounded-full bg-et-surface-background text-ui-xs font-ui-strong text-et-surface-text"
    data-et-auto-surface
    >H</span
  >`;

const row = async (message: ChatMessage) => {
  const link = message.variant ? await variantLink(message.variant) : { body: '', styles: '' };
  const agent = message.from === 'agent';
  return {
    body: html`<li class="flex gap-space-2">
      ${agent ? agentMark() : humanMark()}
      <div class="flex min-w-0 flex-1 flex-col items-start gap-space-1">
        <div class="flex items-center gap-space-1 text-ui-xs whitespace-nowrap">
          <span class="font-ui-medium text-et-surface-text">${agent ? AGENT.name : 'Du'}</span>
          <span class="text-et-surface-text-muted">${message.when}</span>
        </div>
        <p class="m-0 text-ui-sm text-et-surface-text">${message.text}</p>
        ${link.body}
      </div>
    </li>`,
    styles: link.styles,
  };
};

export default definePart({
  note: 'Agent-Chat als Panel neben der Leinwand, Protokollzeilen wie im Kommentar-Thread: jede Nachricht links mit Zeichen, Name und Uhrzeit, die Antwort des Agenten mit einem Knopf zur gezeichneten Variante. Unten das Feld mit Senden und der Fehlerzeile.',
  widths: [360],
  controls: chatControls,
  states: chatStates,
  describe: chatDescribe,
  render: async ({ messages = [], text, phase }: ChatProps) => {
    const head = await chatHead();
    const composer = await chatComposer({ text, phase });
    const drawn = await Promise.all(messages.map(row));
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
