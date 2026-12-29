import { KbdPlatform, matchesKbdChord } from '@ethlete/components';
import { StepDirection } from './studio-state';

export const STEP_CHORDS: Record<StepDirection, string> = { undo: 'mod+z', redo: 'mod+shift+z' };

const FIELDS =
  'textarea, select, input:not([type="button"], [type="checkbox"], [type="color"], [type="radio"], [type="range"], [type="reset"], [type="submit"])';

export const stepOfKeys = (event: KeyboardEvent, platform: KbdPlatform): StepDirection | null => {
  const [target] = event.composedPath();
  const isField = target instanceof HTMLElement && (target.isContentEditable || target.matches(FIELDS));
  if (event.defaultPrevented || isField) return null;
  if (matchesKbdChord(event, { keys: STEP_CHORDS.undo, platform })) return 'undo';

  return matchesKbdChord(event, { keys: STEP_CHORDS.redo, platform }) ? 'redo' : null;
};
