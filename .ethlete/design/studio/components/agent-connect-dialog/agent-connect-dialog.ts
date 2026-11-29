import { definePart, drawing, html } from '@design-system';
import { copyButton, copyButtonStyles } from '@ethlete/components/design/copy-button';
import { dialog, dialogStyles, overlayBackdrop } from '@ethlete/components/design/dialog';
import styles from './agent-connect-dialog.css?inline';
import {
  type DesignMcpLine,
  designMcpLines,
} from '../../../../../apps/ethlete-studio/src/app/agent-mcp/design-mcp-lines';
import { AGENT_MCP_DIALOG_LABELS } from '../../../../../apps/ethlete-studio/src/app/i18n/shell-labels';

type Interaction = 'hover' | 'active' | 'focus-visible';

type Props = { checkout: string | null; copied?: number; copy?: Interaction };

const ENTRY = '/opt/ethlete-studio/design/cli.mjs';

const copy = (index: number, copied?: number, force?: Interaction) =>
  copyButton({
    kind: 'icon',
    variant: 'tonal',
    size: 'sm',
    outcome: copied === index ? 'copied' : undefined,
    attributes: `data-et-control="copy" data-et-action="emit:copy" data-can-animate${index === 0 && force ? ` data-et-force="${force}"` : ''}`,
  }).replace('aria-label="Copy the install command"', `aria-label="${AGENT_MCP_DIALOG_LABELS.copy}"`);

const section = ({ client, command }: DesignMcpLine, index: number, copied?: number, force?: Interaction) =>
  html`<section class="flex flex-col overflow-hidden rounded-control-md bg-et-surface-tint/6">
    <div class="flex items-center justify-between gap-space-2 py-space-1 pr-space-1 pl-space-3">
      <div class="flex min-w-0 flex-col">
        <span class="font-ui-strong text-ui-sm text-et-surface-text">${client}</span>
        ${client === 'Cursor' ? `<span class="text-ui-xs text-et-surface-text-muted">${AGENT_MCP_DIALOG_LABELS.cursor}</span>` : ''}
      </div>
      ${copy(index, copied, force)}
    </div>
    <pre
      class="m-0 box-border w-full overflow-auto border-t border-et-surface-tint/8 p-space-3 font-code text-ui-xs break-all whitespace-pre-wrap text-et-surface-text"
    >
${command}</pre>
  </section>`;

const content = ({ checkout, copied, copy: force }: Props) => {
  if (!checkout) return `<p class="m-0 text-ui-sm text-et-surface-text-muted">${AGENT_MCP_DIALOG_LABELS.missing}</p>`;

  const project = checkout.split('/').filter(Boolean).pop() ?? checkout;

  return html`<div class="flex flex-col gap-space-3">
    <p class="m-0 text-ui-sm text-et-surface-text-muted">${AGENT_MCP_DIALOG_LABELS.intro(project)}</p>
    ${designMcpLines({ entry: ENTRY, checkout })
      .map((line, index) => section(line, index, copied, force))
      .join('')}
  </div>`;
};

const OPEN = { checkout: '/home/dev/acme-app' };

const grid = {
  columns: ['rest', 'hover', 'active', 'focus-visible'],
  rows: { copy: { rest: 'open', hover: 'copy-hover', active: 'copy-active', 'focus-visible': 'copy-focus-visible' } },
} as const;

export default definePart({
  implements: 'apps/ethlete-studio/src/app/design-parts/agent-connect-dialog/agent-connect-dialog.component.ts',
  note: 'Agent verbinden aus dem Studio-Menü: ein SDK-Dialog mit Titel und Schließen-Knopf, ein Satz zum Projekt und je Agent (Claude Code, Codex, Cursor) ein Code-Block mit einer Kopfzeile: Name des Agents links, Kopieren-Knopf rechts, darunter die Zeile. Ohne Design-Tool im Build nur ein Hinweis.',
  madeBy: ['claude-opus-5-5'],
  widths: [800],
  states: {
    open: OPEN,
    'copy-hover': { ...OPEN, copy: 'hover' },
    'copy-active': { ...OPEN, copy: 'active' },
    'copy-focus-visible': { ...OPEN, copy: 'focus-visible' },
    copied: { checkout: '/home/dev/acme-app', copied: 1 },
    'long-path': { checkout: '/home/dev/projekte/kunden/ein-sehr-langer-ordnername-ohne-leerzeichen-2026/acme-app' },
    missing: { checkout: null },
  },
  describe: {
    open: 'Agent verbinden offen; check Titel, Satz mit dem Projektnamen und drei Abschnitte mit Code-Block und Kopieren-Knopf.',
    copied: 'Codex gerade kopiert; check the check icon on its copy button only.',
    'long-path': 'Ein langer Pfad; check that every command wraps inside its block and nothing overflows.',
    missing: 'Ein Build ohne Design-Tool; check only the hint under the title.',
    'copy-hover': 'Kopieren-Knopf von Claude Code hovered; check its hover fill and that the block does not move.',
    'copy-active': 'Kopieren-Knopf von Claude Code pressed; check its press fill.',
    'copy-focus-visible':
      'Kopieren-Knopf von Claude Code per Tastatur fokussiert; check the ring is not clipped by the block.',
  },
  grid,
  motions: {
    'copy-hover-in': { from: 'open', to: 'copy-hover' },
    'copy-hover-out': { from: 'copy-hover', to: 'open' },
    'copy-press': { from: 'copy-hover', to: 'copy-active' },
    'copy-release': { from: 'copy-active', to: 'copy-hover' },
  },
  controls: {
    close: { kind: 'button', input: ['pointer', 'keyboard'] },
    copy: { kind: 'button', input: ['pointer', 'keyboard'] },
  },
  frame: (body) => `<div class="acd-frame overflow-hidden bg-et-surface-background text-et-surface-text">${body}</div>`,
  render: (props: Props) =>
    drawing({
      body: overlayBackdrop(
        dialog({
          id: 'agent-connect',
          title: AGENT_MCP_DIALOG_LABELS.title,
          body: content(props),
          close: `aria-label="${AGENT_MCP_DIALOG_LABELS.close}" data-et-control="close" data-et-action="emit:close" data-can-animate`,
          attributes: 'data-et-surface-fill',
        }),
      ),
      styles: [dialogStyles, copyButtonStyles, styles].join('\n'),
    }),
});
