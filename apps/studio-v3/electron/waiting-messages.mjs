import { join, relative } from 'node:path';
import { withShownContextOf } from './agent-session.mjs';
import { messageWithFilesOf } from './chat-files.mjs';
import { messageWithHeldOf, messageWithPastedOf, messageWithPicturesOf } from './chat-pictures.mjs';
import { messageWithCommentsOf } from './comments.mjs';
import { linesOf } from '../src/app/chat-lines.ts';

/** What the agent reads of one message; `pasted` are the paths of its pasted pictures, `root` is the product folder as seen from where the agent runs. */
export const agentTextOf = ({
  text,
  lead = null,
  comments = [],
  pictures = [],
  pasted = [],
  root = '',
  context = null,
  openRound = null,
  section = null,
  component = null,
  element = null,
  errors = [],
}) =>
  withShownContextOf(
    messageWithPastedOf(
      messageWithPicturesOf(
        messageWithFilesOf(
          messageWithHeldOf(messageWithCommentsOf(lead ? `${lead} ${text}` : text, comments), pictures),
          pictures.filter(({ heldAt }) => !heldAt),
          root,
        ),
        pictures.filter((picture) => !picture.pasted && !picture.isText && !picture.heldAt),
        root,
      ),
      pasted,
    ),
    context,
    { section, component, element, openRound, errors },
  );

/**
 * The messages in `items` a Studio that closed or an agent that died left undelivered, for the agent that runs in `cwd`:
 * every waiting one but those still on their way (`known`) and those the person wrote before a message that did arrive.
 */
export const leftMessagesOf = (items, { known, folder, cwd }) => {
  const arrived = items.findLastIndex(({ kind, waits }) => kind === 'user' && !waits);

  return items
    .filter(
      ({ kind, id, waits, left }, index) => waits && !left && !known.has(id) && (kind !== 'user' || index > arrived),
    )
    .map(
      ({
        id,
        set,
        answered,
        text = linesOf(set.questions, answered).join('\n'),
        comments,
        pictures = [],
        forAgent,
      }) => {
        const pasted = pictures.filter((picture) => picture.pasted).map(({ file }) => join(folder, file));

        return {
          id,
          pasted,
          text: [
            agentTextOf({ ...forAgent, text, comments, pictures, pasted, root: relative(cwd, folder) }),
            forAgent?.instruction,
          ]
            .filter(Boolean)
            .join('\n\n'),
        };
      },
    );
};
