import { control } from '@ethlete/components/design/control';
import { definePart, drawing, forceInteraction, html, interactionRows } from '@design-system';

type TargetInteraction = 'hover' | 'active' | 'focus-visible';

type Props = { frame: string; action?: string; interaction?: TargetInteraction };

export const commentTarget = ({ frame, action = 'emit:comment', interaction }: Props) => {
  const markup = control(
    html`<div
      class="absolute inset-0 cursor-crosshair outline-none hover:shadow-[inset_0_0_0_1px_var(--et-tone-fill)] active:shadow-[inset_0_0_0_2.5px_var(--et-tone-fill)] [transition:var(--transition-state)] focus-visible:shadow-[inset_0_0_0_1.5px_var(--focus-ring)]"
      aria-label="Kommentar zu ${frame}"
      role="button"
      tabindex="0"
      data-et-action="${action}"
    ></div>`,
    'target',
  );

  return interaction ? forceInteraction(markup, interaction) : markup;
};

const rows = interactionRows<Props, 'rest', TargetInteraction>(
  { rest: { frame: 'button' } },
  { interactions: ['hover', 'active', 'focus-visible'], force: (props, interaction) => ({ ...props, interaction }) },
);

export default definePart({
  note: 'The comment-mode layer over a canvas frame: a transparent layer with a crosshair cursor that covers the frame and leaves its colours untouched; a click or Enter starts a comment draft on that frame. Hover draws a thin inset edge, pressed a thicker one, and focus-visible draws an inset ring along the frame edge. The host makes the frame `relative`.',
  madeBy: ['claude-opus-5-5', 'claude-sonnet-5-5'],
  implements: 'apps/ethlete-studio/src/app/design-parts/comment-target/comment-target.component.ts',
  widths: [320],
  controls: { target: { kind: 'button', input: ['pointer', 'keyboard'] } },
  states: rows.states,
  grid: rows.grid,
  frame: (body) => html`<div class="relative h-30 w-80">${body}</div>`,
  describe: {
    rest: 'The comment-mode layer over a frame; check that the layer shows no tint over the frame and the cursor is a crosshair.',
    'rest-hover': 'The layer hovered; check a thin accent edge along the frame while the frame itself stays untinted.',
    'rest-active': 'The layer pressed; check the accent edge thicker than on hover and the frame still untinted.',
    'rest-focus-visible':
      'The layer focused by keyboard; check the inset focus ring along the frame edge over an untinted frame.',
  },
  render: (props: Props) => drawing({ body: commentTarget(props) }),
});
