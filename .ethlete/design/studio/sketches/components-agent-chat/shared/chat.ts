import { control } from '@ethlete/components/design/control';
import { loaderStyles, spinner } from '@ethlete/components/design/loader';
import { html, withAction } from '@design-system';
import button from '@system/components/button';
import textarea from '@system/components/textarea';
import { type Agent, agentLogo } from '@system/foundations/agent-logos';
import { icon } from '@system/foundations/icons';

export type ChatMessage = { from: 'human' | 'agent'; when: string; text: string; variant?: string };

type ChatPhase = 'answering' | 'error';

export type ChatProps = { messages?: ChatMessage[]; text?: string; phase?: ChatPhase };

export const AGENT: { name: string; agent: Agent } = { name: 'Claude', agent: 'claude' };

const SKETCH = 'components/button';

const CONVERSATION: ChatMessage[] = [
  {
    from: 'human',
    when: '14:02',
    text: 'Die Tonal-Fläche wirkt neben filled zu blass. Zeichne mir eine kräftigere.',
  },
  {
    from: 'agent',
    when: '14:04',
    text: 'Ich habe die Tonal-Fläche eine Stufe dunkler gezogen, der Text bleibt wie er ist.',
    variant: 'c',
  },
  { from: 'human', when: '14:09', text: 'Gut. Kann der Hover dazu noch eine Stufe heller werden?' },
  {
    from: 'agent',
    when: '14:11',
    text: 'Erledigt. Der Abstand zu active bleibt zwei Stufen, damit der Druck sichtbar bleibt.',
    variant: 'd',
  },
];

const LONG_MESSAGE =
  'Bitte prüf auch die Größe xs: Dort sitzt das Icon zu nah am Text, und im Fokus berührt der Ring den Nachbarknopf in der Werkzeugleiste. Zeichne beides in einer neuen Variante, die alten bleiben stehen.';

const DRAFT = 'Und wie sieht das im hellen Schema aus?';

export const agentMark = () =>
  html`<span
    class="flex flex-none items-center justify-center size-6 rounded-full bg-et-surface-background text-et-surface-text"
    data-et-auto-surface
    >${agentLogo(AGENT.agent, 'size-3.5')}</span
  >`;

export const variantLink = async (key: string) => {
  const drawn = await button.render({
    label: `Variante ${key} öffnen`,
    icon: icon('chevron-right', { size: 14 }),
    variant: 'outline',
    color: 'surface',
    size: 'xs',
  });
  return { body: control(withAction(drawn.body, 'emit:openVariant'), `variant-${key}`), styles: drawn.styles };
};

export const chatHead = async () => {
  const close = await button.render({
    iconOnly: true,
    icon: icon('close', { size: 14 }),
    ariaLabel: 'Chat schließen',
    variant: 'transparent',
    color: 'surface',
    size: 'xs',
  });
  return {
    body: html`<header class="flex items-center gap-space-2 border-b border-et-surface-border px-space-3 py-space-2">
      ${agentMark()}
      <div class="flex min-w-0 flex-1 flex-col">
        <span class="text-ui-sm font-ui-strong text-et-surface-text">${AGENT.name}</span>
        <span class="font-code text-ui-xs text-et-surface-text-muted wrap-anywhere">Skizze ${SKETCH}</span>
      </div>
      ${control(withAction(close.body, 'emit:closeChat'), 'chat-close')}
    </header>`,
    styles: close.styles,
  };
};

export const chatEmpty = () =>
  html`<div class="flex flex-1 flex-col items-center justify-center gap-space-2 p-space-6 text-center">
    ${icon('comment', { size: 20, cls: 'text-et-surface-text-muted' })}
    <p class="m-0 text-ui-sm font-ui-medium text-et-surface-text">Noch keine Nachrichten</p>
    <p class="m-0 text-ui-xs text-et-surface-text-muted">
      Schreib ${AGENT.name}, was an dieser Skizze anders werden soll. Neue Varianten erscheinen auf der Leinwand.
    </p>
  </div>`;

export const answering = () =>
  html`<li class="flex items-center gap-space-2 text-ui-xs text-et-surface-text-muted" role="status">
    ${spinner({ diameter: 14, strokeWidth: 2 })}<span>${AGENT.name} antwortet …</span>
  </li>`;

const problem = (text: string) =>
  html`<p
    class="m-0 flex items-center gap-space-1 text-et-tone-text text-ui-xs"
    data-et-semantic-color="error"
    role="alert"
  >
    ${icon('error', { size: 14, cls: 'flex-none text-et-tone-fill' })}<span>${text}</span>
  </p>`;

export const chatComposer = async ({ text = '', phase }: { text?: string; phase?: ChatPhase }) => {
  const busy = phase === 'answering';
  const field = await textarea.render({
    field: {
      id: 'agent-chat-message',
      placeholder: `Nachricht an ${AGENT.name}`,
      rows: 2,
      ariaLabel: 'Nachricht',
      ...(text ? { value: text } : {}),
    },
  });
  const send = busy
    ? await button.render({ label: 'Stoppen', variant: 'outline', color: 'surface', size: 'xs' })
    : await button.render({ label: phase === 'error' ? 'Erneut senden' : 'Senden', variant: 'filled', size: 'xs' });
  const sendMarkup = withAction(send.body, busy ? 'emit:stopAnswer' : 'emit:sendMessage');
  return {
    body: html`<div class="flex flex-col gap-space-2 border-t border-et-surface-border p-space-3">
      ${field.body}${phase === 'error' ? problem(`Nachricht nicht gesendet: ${AGENT.name} ist nicht erreichbar.`) : ''}
      <div class="flex items-center justify-between gap-space-2">
        <span class="text-ui-xs text-et-surface-text-muted">Enter sendet, Umschalt+Enter neue Zeile</span>
        ${control(sendMarkup, 'chat-send')}
      </div>
    </div>`,
    styles: field.styles + send.styles + loaderStyles,
  };
};

export const chatPanel = (head: string, list: string, composer: string) =>
  html`<section
    class="flex h-150 w-xl flex-col border-l border-et-surface-border bg-(--et-surface-background)"
    data-et-auto-surface
    aria-label="Chat mit ${AGENT.name}"
  >
    ${head}${list}${composer}
  </section>`;

export const chatStates = {
  conversation: { messages: CONVERSATION },
  empty: {},
  'long-message': { messages: [{ from: 'human', when: '14:20', text: LONG_MESSAGE }, ...CONVERSATION.slice(1, 2)] },
  answering: { messages: CONVERSATION.slice(0, 3), phase: 'answering' },
  error: { messages: CONVERSATION, text: DRAFT, phase: 'error' },
} satisfies Record<string, ChatProps>;

export const chatControls = {
  'chat-close': { kind: 'button', part: 'components/button' },
  'chat-send': { kind: 'button', part: 'components/button' },
  'variant-c': { kind: 'button', part: 'components/button' },
  'variant-d': { kind: 'button', part: 'components/button' },
} as const;

export const chatDescribe: Record<keyof typeof chatStates, string> = {
  empty:
    'Der Chat vor der ersten Nachricht: prüf den Kopf mit Claude und der Skizze, den Hinweis in der Mitte und das leere Feld mit Senden.',
  conversation:
    'Ein Verlauf mit zwei Fragen und zwei Antworten: prüf, dass Nutzer und Agent klar getrennt sind und jede Antwort ihre Variante zum Öffnen nennt.',
  'long-message': 'Die längste Nachricht: prüf, dass der Text im Panel umbricht und nichts seitlich überläuft.',
  answering:
    'Der Agent antwortet: prüf die Zeile mit Spinner unter der letzten Frage und dass Stoppen an der Stelle von Senden steht, das Feld aber offen bleibt.',
  error: 'Eine Nachricht kam nicht an: prüf die Fehlerzeile unter dem Feld, den behaltenen Text und Erneut senden.',
};
