import assert from 'node:assert/strict';
import { test } from 'node:test';
import { instructionsOf, pageInstructionsOf } from './agent-process.mjs';

test('every session that writes a page holds the rule on copy for the visitor once', () => {
  const sessions = { instructionsOf, pageInstructionsOf };
  for (const [name, promptOf] of Object.entries(sessions))
    for (const sdkBase of [false, true]) {
      const prompt = promptOf(sdkBase).replace(/\s+/gu, ' ');
      assert.equal(prompt.split('The brief is information for you, never copy').length, 2, `${name}(${sdkBase})`);
    }
});
