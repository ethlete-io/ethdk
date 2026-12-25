import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ipcErrorText, unwrapIpcErrors } from '../src/app/ipc-error.ts';

const electronText =
  "Error invoking remote method 'agent-settings:set': Error: Der Konfigurationsordner ist kein Ordner";

test('the Electron prefix is cut from a rejected agent settings call', () => {
  assert.equal(ipcErrorText(electronText), 'Der Konfigurationsordner ist kein Ordner');
});

test('a message without the prefix stays as it is', () => {
  assert.equal(ipcErrorText('Plain: text'), 'Plain: text');
});

test('every rejecting call of the api loses the prefix, other members pass through', async () => {
  const api = unwrapIpcErrors({
    setAgentSettings: () => Promise.reject(new Error(electronText)),
    project: () => Promise.resolve(1),
    onEvent: () => 'off',
  });
  await assert.rejects(api.setAgentSettings(), { message: 'Der Konfigurationsordner ist kein Ordner' });
  assert.equal(await api.project(), 1);
  assert.equal(api.onEvent(), 'off');
});

test('a named error keeps its name, so the window can tell a refused pick from a failure', async () => {
  const rejecting = (text) => unwrapIpcErrors({ adopt: () => Promise.reject(new Error(text)) }).adopt();
  await assert.rejects(rejecting("Error invoking remote method 'option:adopt': PickNotTakenError: Warte."), {
    name: 'PickNotTakenError',
    message: 'Warte.',
  });
  await assert.rejects(rejecting("Error invoking remote method 'option:adopt': Error: Warte."), { name: 'Error' });
});
