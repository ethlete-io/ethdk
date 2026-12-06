import { html } from '@design-system';
import { type TextareaFieldMockOptions, textareaField } from '@ethlete/components/design/textarea';

type Keyframe = { ms: number; progress: number };

type Track = { element: string; label: string; duration: string; easing: string; start: number; end: number };

export type Motion = {
  name: string;
  from: string;
  to: string;
  fromField: TextareaFieldMockOptions;
  toField: TextareaFieldMockOptions;
  end: number;
  keyframes: Keyframe[];
  tracks: Track[];
};

export type RowShape = 'keyframes' | 'loading' | 'error';

export const SPEEDS = [0.1, 0.25, 0.5, 1];

export const PRESETS = ['phone', 'desktop'];

const FIELD = { label: 'Message', placeholder: 'Write something…' } satisfies TextareaFieldMockOptions;

const EASE_KEYFRAMES: Keyframe[] = [
  { ms: 0, progress: 0 },
  { ms: 38, progress: 0.41 },
  { ms: 75, progress: 0.8 },
  { ms: 113, progress: 0.96 },
  { ms: 150, progress: 1 },
];

const frameTracks = (properties: string): Track[] => [
  {
    element: 'div.et-form-field-control-frame',
    label: properties,
    duration: '150 ms',
    easing: 'ease',
    start: 0,
    end: 150,
  },
  {
    element: 'div.et-form-field-label-area',
    label: 'color',
    duration: '150 ms',
    easing: 'ease',
    start: 0,
    end: 150,
  },
];

export const MOTIONS: Motion[] = [
  {
    name: 'hover-in',
    from: 'empty',
    to: 'hover',
    fromField: FIELD,
    toField: { ...FIELD, force: 'hover' },
    end: 150,
    keyframes: EASE_KEYFRAMES,
    tracks: frameTracks('border-color'),
  },
  {
    name: 'hover-out',
    from: 'hover',
    to: 'empty',
    fromField: { ...FIELD, force: 'hover' },
    toField: FIELD,
    end: 150,
    keyframes: EASE_KEYFRAMES,
    tracks: frameTracks('border-color'),
  },
  {
    name: 'disable',
    from: 'empty',
    to: 'disabled',
    fromField: FIELD,
    toField: { ...FIELD, disabled: true },
    end: 150,
    keyframes: EASE_KEYFRAMES,
    tracks: frameTracks('opacity, background-color'),
  },
];

export const ERROR_TEXT = 'Der Zustand disabled zeichnet nicht: keine Antwort nach 30000 ms.';

/** A keyframe picture of the motion: the end state laid over the start state at the eased progress of `ms`. */
export const keyframePicture = (motion: Motion, keyframe: Keyframe, key: string) => {
  const id = `${key}-${motion.name}-${keyframe.ms}`;
  return html`<span class="relative block w-[24rem] p-space-2 bg-et-surface-background" aria-hidden="true">
    <span class="block">${textareaField({ ...motion.fromField, id: `${id}-from` })}</span>
    <span class="absolute inset-0 block p-space-2 bg-et-surface-background" style="opacity: ${keyframe.progress}"
      >${textareaField({ ...motion.toField, id: `${id}-to` })}</span
    >
  </span>`;
};

export const share = (ms: number, end: number) => (end === 0 ? 0 : (ms / end) * 100);
