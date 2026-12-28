import { take, tap } from 'rxjs';
import { OverlayRef } from '../../../../overlay/overlay-ref';
import { RichTextEditorDirective } from '../rich-text-editor.directive';
import { applySavedSelection, SavedSelection } from './rich-text-editor-dom-core';

/** Focuses the text again with `saved` selected, unless the user is already back in it. */
export const returnToText = (editor: RichTextEditorDirective, saved: SavedSelection | null) =>
  queueMicrotask(() => {
    const root = editor.editorDom.root();

    if (!root || root.ownerDocument.activeElement === root) return;

    editor.activate();

    if (!saved || !root.contains(saved.range.commonAncestorContainer)) return;

    applySavedSelection(root.ownerDocument.getSelection(), saved);
  });

/**
 * Whether the popover closed back to the text: by Escape, or by a press on its backdrop. A press
 * outside a popover without a backdrop is aimed at something else and keeps its focus there.
 */
export const trackPopoverReturn = <T extends object>(ref: OverlayRef<T, unknown>) => {
  let returns = false;

  ref
    .beforeClosedEvent()
    .pipe(
      take(1),
      tap(({ source }) => {
        returns = source === 'escape' || (source === 'outside-pointer' && !!ref.elements?.backdropElement());
      }),
    )
    .subscribe();

  return () => returns;
};
