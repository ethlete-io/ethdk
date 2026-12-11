import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gpuSwitchesOf } from './gpu-switches.mjs';

test('a Wayland session turns Vulkan off', () => {
  assert.deepEqual(gpuSwitchesOf({ WAYLAND_DISPLAY: 'wayland-1' }, []), [['disable-features', 'Vulkan']]);
});

test('forced X11 and a session without Wayland change nothing', () => {
  assert.deepEqual(gpuSwitchesOf({}, ['--ozone-platform=x11']), []);
  assert.deepEqual(gpuSwitchesOf({ WAYLAND_DISPLAY: 'wayland-1' }, ['--ozone-platform=x11']), []);
  assert.deepEqual(gpuSwitchesOf({}, []), []);
});
