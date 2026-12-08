# s5sel

Fix: `startRound` (server/sketch-actions.mts) renames the piece selector in every `.ts` of the copied direction and
all its uses (board template tag), not just the `selector:` line. `round` prints `Direction <key> folder <path>`
per new direction; `open`/`wait --once` Note lines carry `folder <path>` (a round note lists its round's directions).

Bite: flow-01 farn case gets a board (piece et-variant-plant-card-a, board template uses it); asserts the copy d
uses `<et-variant-plant-card-d />`. Red on HEAD sketch-actions (FAIL line), green with fix. Round/open folder lines
asserted in flow-01 (checkRoundNote, playCase). Agent unit tests updated to the folder format.
Real case: tomflix-flow has no elements-header sketch, so agent-results/s5sel.log is a CLI run on a copy of its
.ethlete with a board sketch built to the flow-71 shape (b board template `<et-bridge-header-b>` pattern: here d).
Gates: node --test agent+server 62/62, lint 0 warnings, typecheck ok, flow-01 and flow-02 passed.
