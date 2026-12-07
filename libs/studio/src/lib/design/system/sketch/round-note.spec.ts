import { describe, expect, it } from 'vitest';
import { agentNoteProblemOf } from './round-note';

describe('agentNoteProblemOf (B1259)', () => {
  it('refuses the real call4 note that reports a refusal and a call number to agents', () => {
    expect(
      agentNoteProblemOf(
        'Call 3 abgelehnt: handgezeichnete Schalter, Fülltext im Spaltenkopf; Call 4 baut alles aus dem Button-Part.',
      ),
    ).not.toBeNull();
  });

  it('accepts a note that says what the round shows to the user', () => {
    expect(agentNoteProblemOf('Sketch-Ansicht mit echten Buttons in der Werkzeugleiste')).toBeNull();
  });
});
