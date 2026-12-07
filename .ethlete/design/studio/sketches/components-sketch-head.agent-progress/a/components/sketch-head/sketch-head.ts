import { control } from '@ethlete/components/design/control';
import { definePart, drawing, html, withAction } from '@design-system';
import { iconButton, iconButtonStyles } from '@ethlete/components/design/button';
import { loaderStyles, progressBar } from '@ethlete/components/design/loader';
import menu from '@system/components/menu';
import { icon } from '@system/foundations/icons';
import { type SketchBadgeStatus, sketchStatusBadge } from '@system/components/sketch-status-badge';
import { AGENT_REPORT, AGENT_REPORT_LONG } from '@system/fixtures';
import { HOLD } from './sketch-status';

export { AGENT_RUNS, type AgentProgress, type AgentRun, modelName, OPUS, SOL } from './sketch-status';
import { SKETCHES_LABELS } from '../../../../../../../../apps/ethlete-studio/src/app/i18n/sketches-labels';
import {
  BUILD_READY_LABELS,
  SYSTEM_LABELS,
} from '../../../../../../../../apps/ethlete-studio/src/app/i18n/system-labels';

export type SketchHeadStatus = SketchBadgeStatus;

export type SketchHeadRound = { value: string; label: string };

export type SketchHeadHold = { until: string; since: string };

export type SketchHead = {
  round: string;
  rounds?: SketchHeadRound[];
  roundsOpen?: boolean;
  status?: SketchHeadStatus;
  hold?: SketchHeadHold;
  autoMerge?: boolean;
  discardable?: boolean;
  error?: string;
  retry?: boolean;
  comment?: { on: boolean; action?: string };
  discardDialog?: string;
  report?: string;
  class?: string;
};

const ROUND = 'Runde 1 · Reset control: SDK button or own part';
const SECOND_ROUND = 'Runde 2 · Port nach dem Merge';

const statusMarkup = async (status: SketchHeadStatus, hold: SketchHeadHold) => {
  const tag = await sketchStatusBadge(status, false, {
    note: status === 'paused' ? `${SKETCHES_LABELS.holdUntil(hold.until)} · ${hold.since}` : undefined,
  });
  return { styles: tag.styles, body: html`<span class="flex items-center gap-space-2">${tag.body}</span>` };
};

const trayClass =
  'rounded-control-md border border-(--et-overlay-surface-border-color,var(--et-surface-border)) bg-et-surface-background shadow-(--et-anchored-panel-shadow,0_10px_24px_color-mix(in_srgb,var(--et-shadow-color,rgb(0_0_0))_16%,transparent))';

const roundMenu = async (rounds: SketchHeadRound[], open: boolean) => {
  const trigger = iconButton({
    icon: icon('history', { cls: 'et-icon' }),
    ariaLabel: SKETCHES_LABELS.roundSelect,
    size: 'sm',
    variant: 'transparent',
    color: 'surface',
  });
  const panel = open
    ? await menu.render({
        rows: [
          {
            kind: 'radio-group',
            label: SKETCHES_LABELS.roundSelect,
            items: rounds.map(({ label }, index) => ({
              kind: 'radio',
              label,
              checked: index === 0,
              attributes: `data-et-action="${index === 0 ? 'emit:roundsOpenChange' : 'emit:roundChange'}"`,
            })),
          },
        ],
      })
    : undefined;
  return {
    body: html`<div class="relative flex" data-sk-round>
      ${withAction(control(trigger.replace('<button ', `<button aria-expanded="${open}" `), 'round'), 'emit:roundsOpenChange')}
      ${
        panel
          ? html`<div class="absolute bottom-full left-1/2 mb-space-2 w-80 -translate-x-1/2" data-sk-round-menu>
              ${panel.body}
            </div>`
          : ''
      }
    </div>`,
    styles: panel?.styles ?? '',
  };
};

export const sketchHead = async ({
  round,
  rounds = [{ value: round, label: round }],
  roundsOpen = false,
  status = 'waiting',
  hold = HOLD,
  autoMerge = false,
  discardable = true,
  error,
  retry = false,
  comment,
  discardDialog = '',
  report,
  class: hostClass = '',
}: SketchHead) => {
  const state = await statusMarkup(autoMerge && ['drawing', 'waiting'].includes(status) ? 'autoMerge' : status, hold);
  const discard = iconButton({
    icon: icon('trash', { cls: 'et-icon' }),
    ariaLabel: SKETCHES_LABELS.discard,
    size: 'sm',
    variant: 'transparent',
    color: 'danger',
  });
  const commentToggle = comment
    ? iconButton({
        icon: icon('comment', { cls: 'et-icon' }),
        ariaLabel: SYSTEM_LABELS.comment,
        size: 'sm',
        variant: 'transparent',
        color: 'surface',
        pressed: comment.on,
      }).replace('<button ', '<button data-sk-comment ')
    : '';
  const reload = iconButton({
    icon: icon('refresh', { cls: 'et-icon' }),
    ariaLabel: SKETCHES_LABELS.reload,
    size: 'sm',
    variant: 'transparent',
    color: 'surface',
  });
  const picker = rounds.length > 1 ? await roundMenu(rounds, roundsOpen) : { body: '', styles: '' };
  const working = status === 'drawing';
  const body = html`<div class="flex flex-col items-center gap-space-2 ${hostClass}" data-et-surface-auto>
    ${
      error
        ? html`<p
            class="m-0 max-w-5xl px-space-3 py-space-2 text-ui-xs text-et-tone-text ${trayClass}"
            data-et-semantic-color="error"
            role="alert"
            data-sk-head-error
          >
            ${error}
          </p>`
        : ''
    }
    <div class="flex max-w-full flex-col font-ui ${trayClass}" data-sk-head-tray>
      <div
        class="flex max-w-full items-center gap-space-2 py-space-1 ps-space-1 pe-space-1"
        role="toolbar"
        aria-label="${SKETCHES_LABELS.toolbar}"
        data-sk-toolbar
      >
        ${state.body}
        <span class="mx-space-1 h-5 w-px flex-none bg-et-surface-border" aria-hidden="true"></span>
        ${picker.body}
        ${discardable && comment ? withAction(control(commentToggle, 'comment'), comment.action ?? 'emit:commentModeChange') : ''}
        ${discardable && retry ? withAction(control(reload, 'retry'), 'emit:retry') : ''}
        ${
          discardable
            ? html`<span class="relative flex" data-sk-discard
                >${withAction(control(discard, 'discard'), 'emit:discard')}${discardDialog}</span
              >`
            : ''
        }
      </div>
      ${
        working
          ? html`<div class="flex flex-col gap-space-1 px-space-2 pb-space-2" data-sk-agent-progress>
              <span class="flex text-(--et-tone-fill)">${progressBar()}</span>
              ${
                report
                  ? html`<p
                      class="m-0 max-w-2xl truncate text-ui-xs text-et-surface-text-muted"
                      title="${report}"
                      data-sk-agent-report
                      data-et-skip="TRUNCATED"
                    >
                      ${report}
                    </p>`
                  : ''
              }
            </div>`
          : ''
      }
    </div>
  </div>`;
  return {
    body,
    styles: state.styles + iconButtonStyles + picker.styles + (working ? loaderStyles : ''),
  };
};

type Props = Omit<SketchHead, 'round' | 'comment' | 'retry' | 'class'> & {
  round?: string;
  commentable?: boolean;
  listError?: boolean;
};

const MERGE_ERROR = 'components/zoom-chip hat sich seit dem Sketch geändert. Lass deinen Agent den Sketch rebasen.';

export default definePart({
  implements: 'apps/ethlete-studio/src/app/design-parts/sketch-head/sketch-head.component.ts',
  note: 'The floating toolbar at the bottom of the Sketches canvas shows the status, round menu, Kommentar and Verwerfen.',
  madeBy: ['claude-opus-5-5', 'gpt-6.2-sol'],
  widths: [1200],
  states: {
    plain: {},
    agent: { round: SECOND_ROUND, status: 'drawing' },
    'agent-progress': { round: SECOND_ROUND, status: 'drawing', report: AGENT_REPORT },
    'agent-progress-long': { round: SECOND_ROUND, status: 'drawing', report: AGENT_REPORT_LONG },
    edit: { discardable: false, autoMerge: true, round: BUILD_READY_LABELS.groups['direct-edit'] },
    error: { error: MERGE_ERROR },
    'comments-retry': { commentable: true, listError: true },
    paused: { status: 'paused', hold: HOLD },
    rounds: {
      round: ROUND,
      rounds: [ROUND, SECOND_ROUND].map((label) => ({ value: label, label })),
      roundsOpen: true,
    },
  },
  groups: [
    { label: 'Runde', states: ['plain', 'edit', 'rounds'] },
    { label: 'Status', states: ['paused'] },
    { label: 'Agent', states: ['agent', 'agent-progress', 'agent-progress-long'] },
    { label: 'Aktionen', states: ['comments-retry'] },
    { label: 'Fehler', states: ['error'] },
  ],
  describe: {
    plain: 'One round with the status and the Verwerfen icon button in the floating toolbar.',
    rounds: 'Two rounds, the menu open; check the et-menu above the history button with the shown round checked.',
    agent:
      'An agent drawing the round before its first report; check the zeichnet badge and the small indeterminate SDK progress bar under the toolbar row, with no status line yet.',
    'agent-progress':
      "An agent drawing, also once its first frames show; check the progress bar under the toolbar row and one muted line with the agent's latest report, both inside the head.",
    'agent-progress-long':
      'A report longer than the head; check it stays on one line, cut with an ellipsis, the head no wider than its cap.',
    edit: 'A direct edit; check Automatisch as the only status, and no Verwerfen.',
    error: 'A merge that failed outside the rows; check the server reason in the error colour before Verwerfen.',
    'comments-retry':
      'A commentable sketch whose listing failed; check the Kommentar icon, then Erneut laden, then the Verwerfen icon.',
    paused: 'A paused sketch; check the Pausiert badge, which opens the hold reason on click.',
  },
  motions: {
    agent: { from: 'agent', to: 'agent' },
    'agent-progress': { from: 'agent-progress', to: 'agent-progress' },
    'agent-progress-long': { from: 'agent-progress-long', to: 'agent-progress-long' },
  },
  instant:
    'Der Status-Badge, der Fortschrittsbalken und die Meldungszeile erscheinen und wechseln sofort; nur Zeichnen pulsiert per Deckkraft, und der Balken läuft in Schleife.',
  controls: {
    status: { kind: 'button', part: 'components/sketch-status-badge' },
    comment: { kind: 'button', part: 'components/button' },
    retry: { kind: 'button', part: 'components/button' },
    discard: { kind: 'button', part: 'components/button' },
    round: { kind: 'button', part: 'components/button' },
  },
  render: async ({ round = ROUND, commentable = false, listError = false, ...head }: Props) => {
    const { body, styles } = await sketchHead({
      round,
      comment: commentable ? { on: false } : undefined,
      retry: listError,
      ...head,
    });
    return drawing({
      body: head.roundsOpen ? html`<div class="pt-40">${body}</div>` : body,
      styles,
    });
  },
});
