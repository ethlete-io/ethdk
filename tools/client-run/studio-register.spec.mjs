import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { registerInStudio, registrationOutcomeOf } from './studio-register.mjs';

describe('registerInStudio', () => {
  it('asks Studio to open the run checkout from outside the sandbox', () => {
    const calls = [];
    const status = registerInStudio({
      target: '/runs/2026-11-24-1642/tomflix',
      spawn: (command, args, options) => {
        calls.push({ command, args, options });
        return { status: 0 };
      },
    });

    assert.equal(status, 0);
    assert.deepEqual(calls[0].args.slice(1), ['design', 'studio', 'open', '/runs/2026-11-24-1642/tomflix']);
    assert.equal(calls[0].options.env.CLEAN_SLATE_SANDBOX, '');
  });

  it('runs the design tool of the run env, not an installed Studio', () => {
    const calls = [];
    registerInStudio({
      target: '/runs/2026-11-29-0100/tomflix',
      env: { ETHLETE_STUDIO_DESIGN: '/sdk/cli-runtime/src/bin.js' },
      spawn: (command, args, options) => {
        calls.push(options);
        return { status: 0 };
      },
    });

    assert.equal(calls[0].env.ETHLETE_STUDIO_DESIGN, '/sdk/cli-runtime/src/bin.js');
  });

  it('fails the run when Studio did not take it, as in run 2026-11-25-0236', () => {
    const outcome = registrationOutcomeOf(1);

    assert.equal(outcome.exitCode, 1);
    assert.match(outcome.line, /Studio did not take the run \(exit 1\)/);
  });

  it('tells a queued run apart from a registered one and keeps it green', () => {
    const outcome = registrationOutcomeOf(3);

    assert.equal(outcome.exitCode, 0);
    assert.match(outcome.line, /Studio is not running - the run is queued and appears at the next Studio start/);
    assert.notEqual(outcome.line, registrationOutcomeOf(0).line);
  });

  it('keeps the run green when Studio took it', () => {
    assert.equal(registrationOutcomeOf(0).exitCode, 0);
  });
});
