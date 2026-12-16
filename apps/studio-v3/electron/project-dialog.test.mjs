import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dialogStartOf } from './project-dialog.mjs';

test('the open project wins', () => {
  assert.equal(dialogStartOf({ project: '/p', env: { STUDIO_V3_PROJECT: '/e' }, cwd: '/c' }), '/p');
});

test('without a project the env folder is used', () => {
  assert.equal(dialogStartOf({ project: null, env: { STUDIO_V3_PROJECT: '/e' }, cwd: '/c' }), '/e');
});

test('without both the start folder is used', () => {
  assert.equal(dialogStartOf({ project: null, env: {}, cwd: '/c' }), '/c');
});
