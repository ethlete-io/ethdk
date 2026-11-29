import { control } from '@ethlete/components/design/control';
import { forceInteraction, interactionRows } from '@design-system';
import { type Agent, agentLogo } from '@system/foundations/agent-logos';
import { icon } from '@system/foundations/icons';

type PinInteraction = 'hover' | 'focus-visible' | 'active';

export type Props = {
  author: string;
  initials?: string;
  agent?: Agent;
  count?: number;
  selected?: boolean;
  resolved?: boolean;
  interaction?: PinInteraction;
};

const label = ({ author, count, resolved }: Props) =>
  `Comment by ${author}${count && count > 1 ? `, ${count} messages` : ''}${resolved ? ', resolved' : ''}`;

const shape = 'rounded-[50%_50%_50%_0]';

const pinBase = `group/pin relative inline-flex size-5.5 cursor-pointer items-center justify-center ${shape} border-0 p-0 text-ui-xs font-ui-strong leading-none focus-visible:outline-2 focus-visible:outline-focus-ring`;

const resolvedClass = ({ selected }: Pick<Props, 'selected'>) =>
  `${pinBase} bg-et-surface-background text-text-muted hover:text-text active:text-text ${selected ? 'ring-2 ring-text-muted focus-visible:outline-offset-[5px]' : 'ring-1 ring-et-surface-border hover:ring-text-muted focus-visible:outline-offset-2'}`;

const pinClass = ({ agent, selected, resolved }: Props) => {
  if (resolved) return resolvedClass({ selected });

  if (!selected) {
    return `${pinBase} bg-et-surface-background text-text-muted ring-1 ring-et-surface-border hover:text-text hover:ring-text-muted active:text-text focus-visible:outline-offset-2`;
  }

  const rings =
    'ring-2 shadow-[0_0_0_4px_color-mix(in_srgb,var(--et-tone-fill)_20%,transparent)] text-et-tone-on-fill focus-visible:outline-offset-[5px]';

  return agent
    ? `${pinBase} bg-et-surface-background ring-et-tone-fill ${rings}`
    : `${pinBase} bg-et-tone-fill ring-et-surface-background ${rings} hover:bg-et-tone-fill-hover active:bg-et-tone-fill-active`;
};

const faceClass = ({ agent, selected, resolved }: Props) =>
  `flex size-full items-center justify-center ${shape}${selected && !agent && !resolved ? '' : ` ${selected ? 'group-hover/pin:bg-state-hover-selected' : 'group-hover/pin:bg-state-hover'} group-active/pin:bg-state-press`}`;

const mark = (p: Props) => {
  if (p.resolved) return icon('check', { size: 12 });

  return p.agent ? agentLogo(p.agent, 'size-3') : (p.initials ?? '');
};

const face = (p: Props) => `<span class="${faceClass(p)}">${mark(p)}</span>`;

const countBadge = ({ count, resolved }: Props) =>
  !resolved && count && count > 1
    ? `<span aria-hidden="true" class="pointer-events-none absolute -top-1.5 left-4.5 box-border flex h-4 min-w-4 items-center justify-center rounded-pill bg-et-tone-fill px-1 text-ui-xs font-ui-strong leading-none text-et-tone-on-fill tabular-nums ring-2 ring-et-surface-background">${count}</span>`
    : '';

export const pin = (p: Props) => {
  const badge = countBadge(p);
  const markup = `<button
        type="button"
        class="${pinClass(p)}"
        ${p.selected && !p.agent && !p.resolved ? '' : 'data-et-auto-surface'}
        data-et-action="emit:pinToggle"
        aria-label="${label(p)}"
        ${p.selected ? 'aria-pressed="true"' : ''}
      >${face(p)}</button>`;
  const marked = control(markup, 'pin');
  const button = p.interaction ? forceInteraction(marked, p.interaction) : marked;

  return !badge ? button : `<span class="relative inline-flex">${button}${badge}</span>`;
};

const human: Props = { author: 'human', initials: 'H' };
const claude: Props = { author: 'Claude', agent: 'claude' };
const selectedHuman: Props = { ...human, selected: true };
const selectedClaude: Props = { ...claude, selected: true };

export const { states, grid } = interactionRows(
  {
    initials: human,
    logo: claude,
    selected: selectedHuman,
    'selected-logo': selectedClaude,
    count: { ...human, count: 3 },
    'logo-count': { ...claude, count: 3 },
    'selected-count': { ...selectedHuman, count: 3 },
    'selected-logo-count': { ...selectedClaude, count: 3 },
    'count-12': { ...human, count: 12 },
    'selected-logo-count-12': { ...selectedClaude, count: 12 },
    resolved: { ...human, count: 3, resolved: true },
    'selected-resolved': { ...selectedHuman, count: 3, resolved: true },
  },
  {
    interactions: ['hover', 'active', 'focus-visible'],
    force: (props, interaction) => ({ ...props, interaction }),
    restOnly: ['logo'],
  },
);
