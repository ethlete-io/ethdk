import assert from 'node:assert/strict';
import { test } from 'node:test';
import { namesId, queueRemovalCheck, removedIds } from './check-queue-removals.mjs';

const SWAP = `diff --git a/plans/QUEUE.md b/plans/QUEUE.md
--- a/plans/QUEUE.md
+++ b/plans/QUEUE.md
@@ -20 +20 @@
-| B1241 | Server stürzt am eigenen Lock ab | Hält ein Design-Server | Tom | Builder |
+| B1244 | Motion-Tool wieder mit UI in Studio | Studio zeigt | Tom | Builder |
`;

const PARKED = `--- a/plans/QUEUE.md
+++ b/plans/QUEUE.md
@@ -17 +16,0 @@
-Geparkt: B1236 e2e flakt (06.12.): Suspect: transposed()
`;

const MOVED = `--- a/plans/QUEUE.md
+++ b/plans/QUEUE.md
@@ -17 +16,0 @@
-Geparkt: B1236 e2e flakt (06.12.)
@@ -30,0 +30 @@
+Geparkt: B1236 e2e flakt (06.12.)
`;

test('finds removed open and parked IDs', () => {
  assert.deepEqual(removedIds(SWAP), ['B1241']);
  assert.deepEqual(removedIds(PARKED), ['B1236']);
});

test('a moved row is no removal', () => {
  assert.deepEqual(removedIds(MOVED), []);
});

test('a removal needs its ID in the message', () => {
  assert.deepEqual(queueRemovalCheck('feat(repo): B1244 Motion tool', SWAP), { ok: false, unnamed: ['B1241'] });
  assert.equal(queueRemovalCheck('feat(repo): B1244 B1241 Motion tool', SWAP).ok, true);
  assert.equal(queueRemovalCheck('fix: x', MOVED).ok, true);
});

test('a letter suffix and a longer ID do not match', () => {
  assert.equal(namesId('fix B1241a', 'B1241'), true);
  assert.equal(namesId('fix B12410', 'B1241'), false);
});
