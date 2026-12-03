import { describe, expect, it } from 'vitest';
import { DayRows } from '../rows/build-rows';
import { CALL_LANE_KEY } from '../rows/lane';
import { breaksBetweenRows } from '../stream/breaks';
import { WorkGroup } from '../rows/merge';
import { Confidence, Evidence } from '../model/evidence';
import { WorklogProposal } from '../model/proposal';
import { UnnamedProposal, unnamedRowId } from '../rows/propose';
import {
  ManualRow,
  addManualRow,
  hideRow,
  isManualRow,
  mergeRows,
  moveRowBoundary,
  resetRow,
  setRowDescription,
  setRowDuration,
  removeManualRow,
  setRowRange,
  setRowIssue,
  setRowStandIn,
  setRowState,
  showRow,
  splitRow,
} from './edits';
import { AttributionRule } from '../model/attribution';
import { StandIn, openStandIn } from '../model/stand-in';
import { DayReview, DayReviewEdits, EMPTY_DAY_REVIEW_EDITS, isNamedRow } from './model';
import { reviewDay } from './review-day';
import { planTempoSync } from '../tempo/diff';

const MINUTE = 60_000;
const at = (time: string) => new Date(`2026-08-11T${time}:00Z`);

const evidence = (options: { time: string; detail: string }): Evidence => ({
  kind: 'commit',
  at: at(options.time),
  detail: options.detail,
});

const proposal = (options: {
  issueKey: string;
  from: string;
  to: string;
  minutes?: number;
  confidence?: Confidence;
  evidence?: Evidence[];
}): WorklogProposal => {
  const observedMs = (options.minutes ?? 60) * MINUTE;

  return {
    id: `${options.issueKey}@${at(options.from).toISOString()}`,
    issueKey: options.issueKey,
    from: at(options.from),
    to: at(options.to),
    durationMs: observedMs,
    observedMs,
    description: `work on ${options.issueKey}`,
    confidence: options.confidence ?? 'certain',
    evidence: options.evidence ?? [],
    state: 'suggested',
  };
};

const dayRows = (options: {
  proposals: WorklogProposal[];
  unattributed?: WorkGroup[];
  unnamed?: UnnamedProposal[];
}): DayRows => ({
  proposals: options.proposals,
  unattributed: options.unattributed ?? [],
  unnamed: options.unnamed ?? [],
  unobserved: [],
  calls: [],
  timers: [],
  behind: [],
  filledMs: 0,
  private: [],
  privateMs: 0,
});

const rowFor = (review: DayReview, issueKey: string) => {
  const row = review.rows.find((candidate) => candidate.issueKey === issueKey);

  if (!row) throw new Error(`no row for ${issueKey}`);

  return row;
};

describe('reviewDay', () => {
  it('ends a displayed break at the first confirmed quarter of resumed work', () => {
    const call = {
      ...proposal({ issueKey: 'ABC-2', from: '09:45', to: '12:45', minutes: 180 }),
      laneKey: CALL_LANE_KEY,
    };
    const resumed = (from: string, to: string) => ({
      ...proposal({ issueKey: 'ABC-1', from, to, minutes: 15 }),
      laneKey: 'repo:/app-a',
      afterBreak: true,
    });
    const review = reviewDay({
      rows: dayRows({
        proposals: [call, resumed('13:00', '13:15'), resumed('13:15', '13:30')],
        unnamed: [
          {
            id: 'unnamed:repo:/app-b',
            from: at('12:45'),
            to: at('13:00'),
            durationMs: 15 * MINUTE,
            observedMs: 15 * MINUTE,
            laneKey: 'repo:/app-b',
            description: 'unattended agent activity',
            confidence: 'likely',
            evidence: [],
            state: 'suggested',
            unattended: true,
          },
        ],
      }),
    });
    const drawn = breaksBetweenRows({
      breaks: [{ from: at('12:45'), to: at('13:11'), locked: false }],
      rows: review.rows,
      presence: [{ from: at('09:49'), to: at('12:40') }],
    });
    const plan = planTempoSync({
      proposals: review.rows.filter(isNamedRow),
      ledger: [],
      remote: [],
      issueIdsByKey: new Map([
        ['ABC-1', '10001'],
        ['ABC-2', '10002'],
      ]),
    });

    expect(plan.creates.map(({ proposal: row }) => [row.issueKey, row.from, row.to, row.durationMs / MINUTE])).toEqual([
      ['ABC-2', at('09:45'), at('12:45'), 180],
      ['ABC-1', at('13:00'), at('13:30'), 30],
    ]);
    expect(drawn).toEqual([{ from: at('12:45'), to: at('13:00'), locked: false }]);
  });

  it('accepts a well-evidenced row on sight and leaves a weak one awaiting review', () => {
    const review = reviewDay({
      rows: dayRows({
        proposals: [
          proposal({ issueKey: 'ABC-1', from: '08:00', to: '09:00' }),
          proposal({ issueKey: 'ABC-2', from: '09:00', to: '10:00', confidence: 'weak' }),
        ],
      }),
    });

    expect(review.rows.map((row) => row.state)).toEqual(['accepted', 'suggested']);
    expect(review.rows.every((row) => !row.edited)).toBe(true);
  });

  it('counts only what a sync would write towards the proposed total', () => {
    const review = reviewDay({
      rows: dayRows({
        proposals: [
          proposal({ issueKey: 'ABC-1', from: '08:00', to: '09:00' }),
          proposal({ issueKey: 'ABC-2', from: '09:00', to: '10:00', confidence: 'weak' }),
        ],
      }),
    });

    expect(review.check.proposedMs).toBe(60 * MINUTE);
  });

  it('applies a field override and marks the row edited without losing what was proposed', () => {
    const base = dayRows({ proposals: [proposal({ issueKey: 'ABC-1', from: '08:00', to: '09:00' })] });
    const edits = setRowDescription({
      edits: EMPTY_DAY_REVIEW_EDITS,
      row: reviewDay({ rows: base }).rows[0]!,
      description: 'pairing on the importer',
    });

    const row = reviewDay({ rows: base, edits }).rows[0]!;

    expect(row.description).toBe('pairing on the importer');
    expect(row.state).toBe('edited');
    expect(row.edited).toBe(true);
    expect(row.proposed?.description).toBe('work on ABC-1');
  });

  it('keeps a rejected row out of the total even after the reviewer retypes it', () => {
    const base = dayRows({ proposals: [proposal({ issueKey: 'ABC-1', from: '08:00', to: '09:00' })] });
    const first = reviewDay({ rows: base }).rows[0]!;
    const edits = setRowState({
      edits: setRowDescription({ edits: EMPTY_DAY_REVIEW_EDITS, row: first, description: 'not billable' }),
      row: first,
      state: 'rejected',
    });

    const review = reviewDay({ rows: base, edits });

    expect(review.hidden[0]!.state).toBe('rejected');
    expect(review.hidden[0]!.edited).toBe(true);
    expect(review.check.proposedMs).toBe(0);
  });

  it('takes a rejected row off the timeline and puts it back when it is accepted', () => {
    const base = dayRows({ proposals: [proposal({ issueKey: 'ABC-1', from: '08:00', to: '09:00' })] });
    const row = reviewDay({ rows: base }).rows[0]!;
    const rejected = setRowState({ edits: EMPTY_DAY_REVIEW_EDITS, row, state: 'rejected' });

    expect(reviewDay({ rows: base, edits: rejected }).rows).toEqual([]);

    const accepted = setRowState({
      edits: rejected,
      row: reviewDay({ rows: base, edits: rejected }).hidden[0]!,
      state: 'accepted',
    });

    expect(reviewDay({ rows: base, edits: accepted }).rows.map((entry) => entry.issueKey)).toEqual(['ABC-1']);
  });

  it('accepts a weak row the reviewer checked, so it starts syncing', () => {
    const base = dayRows({
      proposals: [proposal({ issueKey: 'ABC-1', from: '08:00', to: '09:00', confidence: 'weak' })],
    });
    const edits = setRowState({
      edits: EMPTY_DAY_REVIEW_EDITS,
      row: reviewDay({ rows: base }).rows[0]!,
      state: 'accepted',
    });

    expect(reviewDay({ rows: base, edits }).check.proposedMs).toBe(60 * MINUTE);
  });

  it('keeps the answer on a weak row whose start moved to an earlier boundary', () => {
    const answered = dayRows({
      proposals: [proposal({ issueKey: 'ABC-1', from: '10:00', to: '10:15', minutes: 15, confidence: 'weak' })],
    });
    const edits = setRowState({
      edits: EMPTY_DAY_REVIEW_EDITS,
      row: reviewDay({ rows: answered }).rows[0]!,
      state: 'accepted',
    });
    const moved = dayRows({
      proposals: [proposal({ issueKey: 'ABC-1', from: '09:45', to: '10:15', minutes: 30, confidence: 'weak' })],
    });

    expect(reviewDay({ rows: moved, edits }).rows.map((row) => [row.from, row.state])).toEqual([
      [at('09:45'), 'accepted'],
    ]);
  });

  it('drops the proposal a split consumed instead of showing it beside the halves', () => {
    const base = dayRows({
      proposals: [proposal({ issueKey: 'ABC-1', from: '08:00', to: '10:00', minutes: 120 })],
    });
    const edits = splitRow({
      edits: EMPTY_DAY_REVIEW_EDITS,
      row: reviewDay({ rows: base }).rows[0]!,
      at: at('09:00'),
    });

    const review = reviewDay({ rows: base, edits });

    expect(review.rows).toHaveLength(2);
    expect(review.rows.map((row) => row.durationMs / MINUTE)).toEqual([60, 60]);
    expect(review.check.proposedMs).toBe(120 * MINUTE);
    expect(review.unreconciledMs).toBe(0);
  });

  it('reports new evidence that landed under an edited row rather than folding it in', () => {
    const before = dayRows({
      proposals: [proposal({ issueKey: 'ABC-1', from: '08:00', to: '10:00', minutes: 120 })],
    });
    const edits = splitRow({
      edits: EMPTY_DAY_REVIEW_EDITS,
      row: reviewDay({ rows: before }).rows[0]!,
      at: at('09:00'),
    });

    const after = dayRows({
      proposals: [proposal({ issueKey: 'ABC-1', from: '08:00', to: '11:00', minutes: 180 })],
    });
    const review = reviewDay({ rows: after, edits });

    expect(review.rows.map((row) => row.durationMs / MINUTE)).toEqual([60, 60]);
    expect(review.unreconciledMs).toBe(60 * MINUTE);
    expect(review.check.warnings.map((warning) => warning.kind)).toContain('edited-row-drift');
  });

  it('reports an edited row whose proposals the engine no longer builds', () => {
    const before = dayRows({
      proposals: [
        proposal({ issueKey: 'ABC-1', from: '08:00', to: '09:00' }),
        proposal({ issueKey: 'ABC-2', from: '09:00', to: '10:00' }),
      ],
    });
    const edits = mergeRows({ edits: EMPTY_DAY_REVIEW_EDITS, rows: reviewDay({ rows: before }).rows });

    const after = dayRows({
      proposals: [proposal({ issueKey: 'ABC-3', from: '08:00', to: '10:00', minutes: 120 })],
    });
    const review = reviewDay({ rows: after, edits });

    expect(review.check.warnings.map((warning) => warning.kind)).toContain('stale-edit');
  });

  it('keeps the machine a person was at on a band nobody was at here, and on each piece of a split', () => {
    const band: UnnamedProposal = {
      id: `unnamed@${at('08:00').toISOString()}`,
      from: at('08:00'),
      to: at('10:00'),
      durationMs: 120 * MINUTE,
      observedMs: 120 * MINUTE,
      laneKey: 'repo:/home/human/dev/example',
      description: 'unattributed activity',
      confidence: 'weak',
      evidence: [],
      state: 'suggested',
      unattended: true,
      workedOn: 'MacBook',
    };
    const rows = dayRows({ proposals: [], unnamed: [band] });
    const edits = splitRow({ edits: EMPTY_DAY_REVIEW_EDITS, row: reviewDay({ rows }).rows[0]!, at: at('09:00') });

    expect(reviewDay({ rows }).rows.map((row) => row.workedOn)).toEqual(['MacBook']);
    expect(reviewDay({ rows, edits }).rows.map((row) => [row.unattended, row.workedOn])).toEqual([
      [true, 'MacBook'],
      [true, 'MacBook'],
    ]);
  });

  it('draws one band where an edited row lost every source to a change of the id scheme', () => {
    const laneKey = 'repo:/home/human/dev/example';
    const band = (id: string): UnnamedProposal => ({
      id,
      from: at('08:00'),
      to: at('10:00'),
      durationMs: 120 * MINUTE,
      observedMs: 120 * MINUTE,
      laneKey,
      description: 'unattributed activity',
      confidence: 'weak',
      evidence: [],
      state: 'suggested',
    });
    const before = dayRows({ proposals: [], unnamed: [band(`unnamed@${at('08:00').toISOString()}`)] });
    const edits = setRowRange({
      edits: EMPTY_DAY_REVIEW_EDITS,
      row: reviewDay({ rows: before }).rows[0]!,
      from: at('08:15'),
      to: at('09:45'),
    });
    const after = dayRows({ proposals: [], unnamed: [band(`unnamed:${laneKey}@${at('08:00').toISOString()}`)] });

    const review = reviewDay({ rows: after, edits });

    expect(review.rows.filter((row) => row.edited)).toHaveLength(1);
    expect(review.rows.find((row) => row.edited)?.durationMs).toBe(90 * MINUTE);
    expect(review.check.warnings.map((warning) => warning.kind)).not.toContain('stale-edit');
  });

  it('keeps the part of the band a row the reviewer added in the same lane does not cover', () => {
    const laneKey = 'repo:/home/human/dev/example';
    const base = dayRows({
      proposals: [],
      unnamed: [
        {
          id: `unnamed:${laneKey}@${at('08:00').toISOString()}`,
          from: at('08:00'),
          to: at('10:00'),
          durationMs: 120 * MINUTE,
          observedMs: 120 * MINUTE,
          laneKey,
          description: 'unattributed activity',
          confidence: 'weak',
          evidence: [],
          state: 'suggested',
        },
      ],
    });
    const edits = addManualRow({
      edits: EMPTY_DAY_REVIEW_EDITS,
      row: { issueKey: 'ABC-9', from: at('08:30'), to: at('09:30'), laneKey, description: 'by hand' },
    });

    const rows = [...reviewDay({ rows: base, edits }).rows].sort((a, b) => a.from.getTime() - b.from.getTime());

    expect(rows.map((row) => [row.issueKey, row.from, row.to])).toEqual([
      [undefined, at('08:00'), at('08:30')],
      ['ABC-9', at('08:30'), at('09:30')],
      [undefined, at('09:30'), at('10:00')],
    ]);
  });

  it('leaves an edited row alone while one of its proposals survives', () => {
    const before = dayRows({
      proposals: [
        proposal({ issueKey: 'ABC-1', from: '08:00', to: '09:00' }),
        proposal({ issueKey: 'ABC-2', from: '09:00', to: '10:00' }),
      ],
    });
    const edits = mergeRows({ edits: EMPTY_DAY_REVIEW_EDITS, rows: reviewDay({ rows: before }).rows });

    const review = reviewDay({ rows: before, edits });

    expect(review.check.warnings.map((warning) => warning.kind)).not.toContain('stale-edit');
  });

  it('reports drift under an edited row while an edited band beside it holds time of its own', () => {
    const laneKey = 'repo:/home/human/dev/example';
    const band: UnnamedProposal = {
      id: `unnamed:${laneKey}@${at('11:00').toISOString()}`,
      from: at('11:00'),
      to: at('13:00'),
      durationMs: 120 * MINUTE,
      observedMs: 120 * MINUTE,
      laneKey,
      description: 'unattributed activity',
      confidence: 'weak',
      evidence: [],
      state: 'suggested',
    };
    const before = dayRows({
      proposals: [proposal({ issueKey: 'ABC-1', from: '08:00', to: '10:00', minutes: 120 })],
      unnamed: [band],
    });
    const first = reviewDay({ rows: before });
    const split = splitRow({ edits: EMPTY_DAY_REVIEW_EDITS, row: rowFor(first, 'ABC-1'), at: at('09:00') });
    const edits = setRowRange({
      edits: split,
      row: first.rows.find((row) => row.id === band.id)!,
      from: at('11:15'),
      to: at('12:45'),
    });
    const after = dayRows({
      proposals: [proposal({ issueKey: 'ABC-1', from: '08:00', to: '11:00', minutes: 180 })],
      unnamed: [band],
    });

    expect(reviewDay({ rows: after, edits }).unreconciledMs).toBe(60 * MINUTE);
  });

  it('keeps a later proposal that starts where a split put the cut', () => {
    const before = dayRows({
      proposals: [proposal({ issueKey: 'ABC-1', from: '08:00', to: '10:00', minutes: 120 })],
    });
    const edits = splitRow({
      edits: EMPTY_DAY_REVIEW_EDITS,
      row: reviewDay({ rows: before }).rows[0]!,
      at: at('09:00'),
    });
    const later = proposal({ issueKey: 'ABC-1', from: '09:00', to: '11:00', minutes: 120 });
    const after = dayRows({
      proposals: [proposal({ issueKey: 'ABC-1', from: '08:00', to: '10:00', minutes: 120 }), later],
    });

    expect(reviewDay({ rows: after, edits }).rows.some((row) => row.to >= at('11:00'))).toBe(true);
  });

  it('leaves drift below the tolerance unreported', () => {
    const before = dayRows({
      proposals: [proposal({ issueKey: 'ABC-1', from: '08:00', to: '10:00', minutes: 120 })],
    });
    const edits = splitRow({
      edits: EMPTY_DAY_REVIEW_EDITS,
      row: reviewDay({ rows: before }).rows[0]!,
      at: at('09:00'),
    });
    const after = dayRows({
      proposals: [proposal({ issueKey: 'ABC-1', from: '08:00', to: '10:05', minutes: 125 })],
    });

    const review = reviewDay({ rows: after, edits });

    expect(review.unreconciledMs).toBe(5 * MINUTE);
    expect(review.check.warnings.map((warning) => warning.kind)).not.toContain('edited-row-drift');
  });

  it('orders edited rows into the day by their clock time', () => {
    const base = dayRows({
      proposals: [
        proposal({ issueKey: 'ABC-1', from: '08:00', to: '09:00' }),
        proposal({ issueKey: 'ABC-2', from: '11:00', to: '12:00' }),
      ],
    });
    const edits = splitRow({
      edits: EMPTY_DAY_REVIEW_EDITS,
      row: rowFor(reviewDay({ rows: base }), 'ABC-1'),
      at: at('08:30'),
    });

    expect(reviewDay({ rows: base, edits }).rows.map((row) => row.from.getUTCHours())).toEqual([8, 8, 11]);
  });

  it('still reports the day against its target after edits', () => {
    const base = dayRows({ proposals: [proposal({ issueKey: 'ABC-1', from: '08:00', to: '09:00' })] });
    const edits = setRowDuration({
      edits: EMPTY_DAY_REVIEW_EDITS,
      row: reviewDay({ rows: base }).rows[0]!,
      durationMs: 30 * MINUTE,
    });

    const review = reviewDay({ rows: base, edits, check: { targetMs: 120 * MINUTE } });

    expect(review.check.deltaMs).toBe(-90 * MINUTE);
    expect(review.check.warnings.map((warning) => warning.kind)).toContain('under-target');
  });

  it.each([
    { rival: 'an issue', dispute: { disputedIssueKey: 'ABC-2' } },
    { rival: 'a stand-in', dispute: { disputedStandInId: 'stand-in-1' } },
  ])('settles a band disputed by $rival once the user pins the key it books', ({ dispute }) => {
    const base = dayRows({
      proposals: [{ ...proposal({ issueKey: 'ABC-1', from: '08:00', to: '09:00' }), ...dispute }],
    });
    const disputed = reviewDay({ rows: base });

    expect(disputed.check.warnings.map((warning) => warning.kind)).toContain('naming-disagreement');

    const edits = setRowIssue({ edits: EMPTY_DAY_REVIEW_EDITS, row: disputed.rows[0]!, issueKey: 'ABC-1' });
    const review = reviewDay({ rows: base, edits });
    const row = review.rows[0]!;

    expect(row).toMatchObject({ issueKey: 'ABC-1', state: 'edited', sources: { issue: 'human' } });
    expect(row.disputedIssueKey).toBeUndefined();
    expect(row.disputedStandInId).toBeUndefined();
    expect(review.check.warnings.map((warning) => warning.kind)).not.toContain('naming-disagreement');
  });

  it('keeps the dispute on a band auto mode named', () => {
    const base = dayRows({
      proposals: [{ ...proposal({ issueKey: 'ABC-1', from: '08:00', to: '09:00' }), disputedIssueKey: 'ABC-2' }],
    });
    const edits = setRowIssue({
      edits: EMPTY_DAY_REVIEW_EDITS,
      row: reviewDay({ rows: base }).rows[0]!,
      issueKey: 'ABC-1',
      source: 'auto',
    });

    expect(reviewDay({ rows: base, edits }).rows[0]!.disputedIssueKey).toBe('ABC-2');
  });
});

describe('splitRow', () => {
  const base = dayRows({
    proposals: [
      proposal({
        issueKey: 'ABC-1',
        from: '08:00',
        to: '10:00',
        minutes: 120,
        evidence: [
          evidence({ time: '08:10', detail: 'early commit' }),
          evidence({ time: '09:40', detail: 'late commit' }),
        ],
      }),
    ],
  });
  const row = reviewDay({ rows: base }).rows[0]!;

  it('gives each half the evidence observed inside it', () => {
    const edits = splitRow({ edits: EMPTY_DAY_REVIEW_EDITS, row, at: at('09:00') });
    const rows = reviewDay({ rows: base, edits }).rows;

    expect(rows.map((entry) => entry.evidence.map((item) => item.detail))).toEqual([['early commit'], ['late commit']]);
  });

  it('preserves the pair total on an uneven cut and lands both sides on whole increments', () => {
    const edits = splitRow({ edits: EMPTY_DAY_REVIEW_EDITS, row, at: at('08:20') });
    const rows = reviewDay({ rows: base, edits }).rows;

    expect(rows.map((entry) => entry.durationMs / MINUTE)).toEqual([30, 90]);
    expect(rows.reduce((sum, entry) => sum + entry.durationMs, 0)).toBe(120 * MINUTE);
  });

  it('keeps a rejected row rejected on both sides of the cut', () => {
    const rejected = setRowState({ edits: EMPTY_DAY_REVIEW_EDITS, row, state: 'rejected' });
    const edits = splitRow({
      edits: rejected,
      row: reviewDay({ rows: base, edits: rejected }).hidden[0]!,
      at: at('09:00'),
    });

    const review = reviewDay({ rows: base, edits });

    expect(review.hidden.map((entry) => entry.state)).toEqual(['rejected', 'rejected']);
    expect(review.check.proposedMs).toBe(0);
  });

  it('refuses a cut outside the row', () => {
    expect(splitRow({ edits: EMPTY_DAY_REVIEW_EDITS, row, at: at('11:00') })).toBe(EMPTY_DAY_REVIEW_EDITS);
    expect(splitRow({ edits: EMPTY_DAY_REVIEW_EDITS, row, at: at('08:00') })).toBe(EMPTY_DAY_REVIEW_EDITS);
  });

  it('splits a row that was already split, and both parts still replace the original proposal', () => {
    const once = splitRow({ edits: EMPTY_DAY_REVIEW_EDITS, row, at: at('09:00') });
    const twice = splitRow({
      edits: once,
      row: reviewDay({ rows: base, edits: once }).rows[0]!,
      at: at('08:30'),
    });

    const review = reviewDay({ rows: base, edits: twice });

    expect(review.rows).toHaveLength(3);
    expect(review.rows.map((entry) => entry.durationMs / MINUTE)).toEqual([30, 30, 60]);
    expect(twice.pinned.every((pinned) => pinned.replaces.includes('ABC-1@2026-08-11T08:00:00.000Z'))).toBe(true);
  });

  it('undoes the whole split when either half is reset', () => {
    const once = splitRow({ edits: EMPTY_DAY_REVIEW_EDITS, row, at: at('09:00') });
    const reset = resetRow({ edits: once, row: reviewDay({ rows: base, edits: once }).rows[1]! });

    const review = reviewDay({ rows: base, edits: reset });

    expect(review.rows).toHaveLength(1);
    expect(review.rows[0]!.edited).toBe(false);
    expect(review.rows[0]!.durationMs).toBe(120 * MINUTE);
    expect(review.unreconciledMs).toBe(0);
  });
});

describe('describing a row the reviewer built', () => {
  const commit = (time: string, summary: string): Evidence => ({
    kind: 'commit',
    at: at(time),
    detail: summary,
    summary,
  });
  const base = dayRows({
    proposals: [
      {
        ...proposal({
          issueKey: 'ABC-1',
          from: '07:15',
          to: '10:15',
          minutes: 180,
          evidence: [
            commit('07:40', 'feat(match-overlay): Journey'),
            commit('08:30', 'fix(competition): Standings'),
            commit('09:50', 'fix(competition): Groups'),
          ],
        }),
        description: 'feat(match-overlay): Journey; fix(competition): Standings; fix(competition): Groups',
        laneKey: 'repo:/home/human/dev/sdk',
      },
    ],
  });
  const row = reviewDay({ rows: base }).rows[0]!;
  const split = splitRow({ edits: EMPTY_DAY_REVIEW_EDITS, row, at: at('08:00') });

  it('describes each half of a split by the commits inside it', () => {
    const [left, right] = reviewDay({ rows: base, edits: split }).rows;

    expect(left!.description).toBe('feat(match-overlay): Journey');
    expect(right!.description).toBe('fix(competition): Standings; fix(competition): Groups');
  });

  it('keeps a description the reviewer typed on both halves', () => {
    const typed = setRowDescription({ edits: EMPTY_DAY_REVIEW_EDITS, row, description: 'Competition work' });
    const edits = splitRow({ edits: typed, row: reviewDay({ rows: base, edits: typed }).rows[0]!, at: at('08:00') });

    expect(reviewDay({ rows: base, edits }).rows.map((entry) => entry.description)).toEqual([
      'Competition work',
      'Competition work',
    ]);
  });

  it('still describes a row whose ticket and times the reviewer changed by hand', () => {
    const [left] = reviewDay({ rows: base, edits: split }).rows;
    const renamed = setRowIssue({ edits: split, row: left!, issueKey: 'ABC-2' });
    const edits = moveRowBoundary({
      edits: renamed,
      before: rowFor(reviewDay({ rows: base, edits: renamed }), 'ABC-2'),
      after: rowFor(reviewDay({ rows: base, edits: renamed }), 'ABC-1'),
      at: at('08:45'),
    });
    const review = reviewDay({ rows: base, edits });

    expect(rowFor(review, 'ABC-2').sources?.description).toBe('observed');
    expect(rowFor(review, 'ABC-2').description).toBe('feat(match-overlay): Journey; fix(competition): Standings');
    expect(rowFor(review, 'ABC-1').description).toBe('fix(competition): Groups');
  });

  it('keeps only the evidence inside the end a tracking row holds itself', () => {
    const edits = setRowRange({ edits: EMPTY_DAY_REVIEW_EDITS, row, from: at('08:45'), to: row.to });
    const [tracked] = reviewDay({ rows: base, edits }).rows.filter((entry) => entry.issueKey);

    expect(tracked!.evidence.map((entry) => entry.summary)).toEqual(['fix(competition): Groups']);
    expect(tracked!.description).toBe('fix(competition): Groups');
  });

  it('keeps the stored text where the span holds nothing that describes work', () => {
    const edits = setRowRange({ edits: EMPTY_DAY_REVIEW_EDITS, row, from: at('08:45'), to: at('09:30') });

    expect(reviewDay({ rows: base, edits }).rows[0]!.description).toBe(row.description);
  });

  it('plans each half into Tempo with its own text', () => {
    const plan = planTempoSync({
      proposals: reviewDay({ rows: base, edits: split }).rows.filter(isNamedRow),
      ledger: [],
      remote: [],
      issueIdsByKey: new Map([['ABC-1', '10001']]),
    });

    expect(plan.creates.map((create) => create.proposal.description)).toEqual([
      'feat(match-overlay): Journey',
      'fix(competition): Standings; fix(competition): Groups',
    ]);
  });
});

describe('mergeRows', () => {
  const base = dayRows({
    proposals: [
      proposal({
        issueKey: 'ABC-1',
        from: '08:00',
        to: '09:00',
        evidence: [evidence({ time: '08:30', detail: 'a commit' })],
      }),
      proposal({
        issueKey: 'ABC-2',
        from: '10:00',
        to: '11:00',
        confidence: 'weak',
        evidence: [evidence({ time: '10:30', detail: 'a window title' })],
      }),
    ],
  });

  const merge = (edits?: DayReviewEdits) => {
    const review = reviewDay({ rows: base, edits });

    return mergeRows({
      edits: edits ?? EMPTY_DAY_REVIEW_EDITS,
      rows: [...review.rows, ...review.hidden].sort((a, b) => a.from.getTime() - b.from.getTime()),
    });
  };

  it("replaces both rows with one spanning them, on the first row's issue", () => {
    const review = reviewDay({ rows: base, edits: merge() });

    expect(review.rows).toHaveLength(1);
    expect(review.rows[0]!.issueKey).toBe('ABC-1');
    expect(review.rows[0]!.description).toBe('work on ABC-1');
    expect(review.rows[0]!.from).toEqual(at('08:00'));
    expect(review.rows[0]!.to).toEqual(at('11:00'));
  });

  it('logs the whole span it now covers and keeps the evidence chain in order', () => {
    const row = reviewDay({ rows: base, edits: merge() }).rows[0]!;

    expect(row.durationMs).toBe(180 * MINUTE);
    expect(row.observedMs).toBe(120 * MINUTE);
    expect(row.evidence.map((entry) => entry.detail)).toEqual(['a commit', 'a window title']);
  });

  it('takes the confidence of the tier holding most of the merged time', () => {
    expect(reviewDay({ rows: base, edits: merge() }).rows[0]!.confidence).toBe('weak');
  });

  it("keeps the first row's lane, so a merge leaves the column it was drawn in", () => {
    const laned = dayRows({
      proposals: [
        { ...proposal({ issueKey: 'ABC-1', from: '08:00', to: '09:00' }), laneKey: 'repo:/home/human/dev/sdk' },
        { ...proposal({ issueKey: 'ABC-2', from: '10:00', to: '11:00' }), laneKey: 'repo:/home/human/dev/other' },
      ],
    });
    const edits = mergeRows({ edits: EMPTY_DAY_REVIEW_EDITS, rows: reviewDay({ rows: laned }).rows });

    expect(reviewDay({ rows: laned, edits }).rows[0]!.laneKey).toBe('repo:/home/human/dev/sdk');
  });

  it('drops the overrides of the rows it consumed', () => {
    const withOverride = setRowDescription({
      edits: EMPTY_DAY_REVIEW_EDITS,
      row: rowFor(reviewDay({ rows: base }), 'ABC-2'),
      description: 'gone',
    });

    expect(merge(withOverride).overrides).toEqual({});
  });

  it('keeps time a merge absorbed, even when one side had been rejected', () => {
    const rejected = setRowState({
      edits: EMPTY_DAY_REVIEW_EDITS,
      row: rowFor(reviewDay({ rows: base }), 'ABC-2'),
      state: 'rejected',
    });
    const review = reviewDay({ rows: base, edits: merge(rejected) });

    expect(review.rows[0]!.state).toBe('edited');
    expect(review.check.proposedMs).toBe(180 * MINUTE);
  });

  it('stays rejected when every row it merged was rejected', () => {
    const first = reviewDay({ rows: base });
    const rejected = setRowState({
      edits: setRowState({ edits: EMPTY_DAY_REVIEW_EDITS, row: first.rows[0]!, state: 'rejected' }),
      row: first.rows[1]!,
      state: 'rejected',
    });
    const merged = reviewDay({ rows: base, edits: merge(rejected) });

    expect([...merged.rows, ...merged.hidden].map((row) => row.state)).toEqual(['rejected']);
  });

  it('leaves a single row alone', () => {
    const single = reviewDay({ rows: base }).rows.slice(0, 1);

    expect(mergeRows({ edits: EMPTY_DAY_REVIEW_EDITS, rows: single })).toBe(EMPTY_DAY_REVIEW_EDITS);
  });
});

describe('moveRowBoundary', () => {
  const base = dayRows({
    proposals: [
      proposal({
        issueKey: 'ABC-1',
        from: '08:00',
        to: '10:00',
        minutes: 120,
        evidence: [evidence({ time: '08:10', detail: 'early commit' })],
      }),
      proposal({
        issueKey: 'ABC-2',
        from: '10:00',
        to: '12:00',
        minutes: 120,
        confidence: 'weak',
        evidence: [evidence({ time: '10:30', detail: 'a window title' })],
      }),
    ],
  });

  const moved = (time: string, edits?: DayReviewEdits) => {
    const review = reviewDay({ rows: base, edits });
    const rows = [...review.rows, ...review.hidden].sort((a, b) => a.from.getTime() - b.from.getTime());

    return moveRowBoundary({ edits: edits ?? EMPTY_DAY_REVIEW_EDITS, before: rows[0]!, after: rows[1]!, at: at(time) });
  };

  it('moves the shared instant and leaves the pair spanning the same clock', () => {
    const rows = reviewDay({ rows: base, edits: moved('11:00') }).rows;

    expect(rows.map((row) => [row.from, row.to])).toEqual([
      [at('08:00'), at('11:00')],
      [at('11:00'), at('12:00')],
    ]);
  });

  it('keeps each row on its own issue and description', () => {
    const rows = reviewDay({ rows: base, edits: moved('11:00') }).rows;

    expect(rows.map((row) => row.issueKey)).toEqual(['ABC-1', 'ABC-2']);
    expect(rows.map((row) => row.description)).toEqual(['work on ABC-1', 'work on ABC-2']);
  });

  it('moves the slice at the density of the row it came from, preserving both totals', () => {
    const rows = reviewDay({ rows: base, edits: moved('11:00') }).rows;

    expect(rows.map((row) => row.observedMs / MINUTE)).toEqual([180, 60]);
    expect(rows.map((row) => row.durationMs / MINUTE)).toEqual([180, 60]);
    expect(rows.reduce((sum, row) => sum + row.durationMs, 0)).toBe(240 * MINUTE);
  });

  it('hands the evidence to whichever side the instant now puts it on', () => {
    const rows = reviewDay({ rows: base, edits: moved('09:00') }).rows;

    expect(rows.map((row) => row.evidence.map((entry) => entry.detail))).toEqual([
      ['early commit'],
      ['a window title'],
    ]);
    expect(reviewDay({ rows: base, edits: moved('08:05') }).rows[1]!.evidence).toHaveLength(2);
  });

  it('reports no drift, because the pair still accounts for what the proposals observed', () => {
    expect(reviewDay({ rows: base, edits: moved('11:00') }).unreconciledMs).toBe(0);
  });

  it('refuses a boundary the rows do not share, and an instant outside the pair', () => {
    const rows = reviewDay({ rows: base }).rows;
    const apart = moveRowBoundary({
      edits: EMPTY_DAY_REVIEW_EDITS,
      before: rows[1]!,
      after: rows[0]!,
      at: at('09:00'),
    });

    expect(apart).toBe(EMPTY_DAY_REVIEW_EDITS);
    expect(moved('08:00')).toBe(EMPTY_DAY_REVIEW_EDITS);
    expect(moved('12:00')).toBe(EMPTY_DAY_REVIEW_EDITS);
    expect(moved('10:00')).toBe(EMPTY_DAY_REVIEW_EDITS);
  });

  it('keeps a rejected row rejected while the row beside it stays accepted', () => {
    const rejected = setRowState({
      edits: EMPTY_DAY_REVIEW_EDITS,
      row: reviewDay({ rows: base }).rows[1]!,
      state: 'rejected',
    });

    const review = reviewDay({ rows: base, edits: moved('11:00', rejected) });

    expect(review.rows.map((row) => row.state)).toEqual(['edited']);
    expect(review.hidden.map((row) => row.state)).toEqual(['rejected']);
  });

  it('places the cut of an earlier split exactly, and each side still replaces the proposal', () => {
    const halved = splitRow({
      edits: EMPTY_DAY_REVIEW_EDITS,
      row: reviewDay({ rows: base }).rows[0]!,
      at: at('09:00'),
    });
    const halves = reviewDay({ rows: base, edits: halved }).rows;
    const placed = moveRowBoundary({ edits: halved, before: halves[0]!, after: halves[1]!, at: at('08:30') });
    const rows = reviewDay({ rows: base, edits: placed }).rows;

    expect(rows.slice(0, 2).map((row) => row.durationMs / MINUTE)).toEqual([30, 90]);
    expect(placed.pinned.every((pinned) => pinned.replaces.includes('ABC-1@2026-08-11T08:00:00.000Z'))).toBe(true);
  });
});

describe('addManualRow', () => {
  const base = dayRows({ proposals: [proposal({ issueKey: 'ABC-1', from: '08:00', to: '10:00', minutes: 120 })] });

  const added = (row: Partial<ManualRow> = {}) =>
    addManualRow({
      edits: EMPTY_DAY_REVIEW_EDITS,
      row: { issueKey: 'ABC-9', description: 'standup', from: at('11:00'), to: at('11:30'), ...row },
    });

  it('adds a row nothing observed, certain because a person wrote it', () => {
    const row = rowFor(reviewDay({ rows: base, edits: added() }), 'ABC-9');

    expect(row).toMatchObject({ durationMs: 30 * MINUTE, observedMs: 0, confidence: 'certain', state: 'edited' });
    expect(isManualRow(row)).toBe(true);
  });

  it('logs a whole increment, never zero', () => {
    expect(rowFor(reviewDay({ rows: base, edits: added({ to: at('11:05') }) }), 'ABC-9').durationMs).toBe(15 * MINUTE);
  });

  it('leaves the machine-proposed rows alone and reports no drift for a row that replaced nothing', () => {
    const review = reviewDay({ rows: base, edits: added() });

    expect(review.rows.map((row) => row.issueKey)).toEqual(['ABC-1', 'ABC-9']);
    expect(review.unreconciledMs).toBe(0);
  });

  it('refuses a row naming no issue, or covering no time', () => {
    expect(added({ issueKey: ' ' })).toBe(EMPTY_DAY_REVIEW_EDITS);
    expect(added({ to: at('11:00') })).toBe(EMPTY_DAY_REVIEW_EDITS);
  });

  it('upper-cases the key it is given, so a typed key reads like every other row', () => {
    expect(added({ issueKey: 'abc-9' }).pinned[0]?.issueKey).toBe('ABC-9');
  });

  it('keeps the row in the lane it was drawn in', () => {
    const review = reviewDay({ rows: base, edits: added({ laneKey: 'repo:/home/human/dev/thing' }) });

    expect(rowFor(review, 'ABC-9').laneKey).toBe('repo:/home/human/dev/thing');
  });

  it('leaves a row drawn with no lane without one, so it stays beside the work nothing placed', () => {
    expect(rowFor(reviewDay({ rows: base, edits: added() }), 'ABC-9').laneKey).toBeUndefined();
  });
});

describe('setRowRange', () => {
  const base = dayRows({ proposals: [proposal({ issueKey: 'ABC-1', from: '08:00', to: '10:00', minutes: 120 })] });
  const first = () => reviewDay({ rows: base }).rows[0]!;

  it('keeps the duration and the observed time when the row only moves', () => {
    const edits = setRowRange({ edits: EMPTY_DAY_REVIEW_EDITS, row: first(), from: at('13:00'), to: at('15:00') });
    const row = rowFor(reviewDay({ rows: base, edits }), 'ABC-1');

    expect(row).toMatchObject({
      from: at('13:00'),
      to: at('15:00'),
      durationMs: 120 * MINUTE,
      observedMs: 120 * MINUTE,
    });
  });

  it('reads a row pinned in the old meeting lane back into the call lane', () => {
    const laned = dayRows({
      proposals: [{ ...proposal({ issueKey: 'ABC-1', from: '08:00', to: '09:00' }), laneKey: 'lane:meeting' }],
    });
    const edits = setRowRange({
      edits: EMPTY_DAY_REVIEW_EDITS,
      row: rowFor(reviewDay({ rows: laned }), 'ABC-1'),
      from: at('08:00'),
      to: at('08:30'),
    });

    expect(reviewDay({ rows: laned, edits }).rows[0]!.laneKey).toBe('lane:call');
  });

  it('re-reads the duration off the span when one end is dragged', () => {
    const edits = setRowRange({ edits: EMPTY_DAY_REVIEW_EDITS, row: first(), from: at('08:00'), to: at('09:00') });

    expect(rowFor(reviewDay({ rows: base, edits }), 'ABC-1').durationMs).toBe(60 * MINUTE);
  });

  it('replaces the proposal it came from, so a re-correlation does not put it back beside itself', () => {
    const edits = setRowRange({ edits: EMPTY_DAY_REVIEW_EDITS, row: first(), from: at('13:00'), to: at('15:00') });

    expect(reviewDay({ rows: base, edits }).rows).toHaveLength(1);
    expect(edits.pinned[0]?.replaces).toEqual(['ABC-1@2026-08-11T08:00:00.000Z']);
  });

  it('keeps one id across repeated drags', () => {
    const once = setRowRange({ edits: EMPTY_DAY_REVIEW_EDITS, row: first(), from: at('13:00'), to: at('15:00') });
    const moved = rowFor(reviewDay({ rows: base, edits: once }), 'ABC-1');
    const twice = setRowRange({ edits: once, row: moved, from: at('14:00'), to: at('16:00') });

    expect(twice.pinned).toHaveLength(1);
    expect(twice.pinned[0]?.id).toBe(once.pinned[0]?.id);
  });

  const LANE = 'repo:/home/work';
  const laned = (options: { from: string; to: string; minutes: number }) =>
    dayRows({ proposals: [{ ...proposal({ issueKey: 'ABC-1', ...options }), laneKey: LANE }] });
  const dragged = (options: { day: DayRows; from: string; to: string }) =>
    setRowRange({
      edits: EMPTY_DAY_REVIEW_EDITS,
      row: rowFor(reviewDay({ rows: options.day }), 'ABC-1'),
      from: at(options.from),
      to: at(options.to),
    });

  it('lets the end follow a day that grew, when only the start was dragged', () => {
    const edits = dragged({ day: laned({ from: '09:00', to: '12:00', minutes: 180 }), from: '08:45', to: '12:00' });
    const review = reviewDay({ rows: laned({ from: '09:30', to: '14:00', minutes: 240 }), edits });

    expect(review.rows).toHaveLength(1);
    expect(rowFor(review, 'ABC-1')).toMatchObject({ from: at('08:45'), to: at('14:00') });
    expect(review.check.warnings.map((warning) => warning.kind)).not.toContain('stale-edit');
  });

  it('holds an end the reviewer dragged while the day grows past it', () => {
    const edits = dragged({ day: laned({ from: '09:00', to: '12:00', minutes: 180 }), from: '09:00', to: '11:00' });
    const review = reviewDay({ rows: laned({ from: '09:30', to: '14:00', minutes: 240 }), edits });

    expect(rowFor(review, 'ABC-1')).toMatchObject({ from: at('09:30'), to: at('11:00') });
  });

  it('draws what the day grew past a held end as a band nothing names yet, and not what the drag cut off', () => {
    const edits = dragged({ day: laned({ from: '09:00', to: '12:00', minutes: 180 }), from: '09:00', to: '11:00' });
    const review = reviewDay({ rows: laned({ from: '09:30', to: '14:00', minutes: 240 }), edits });

    expect(review.rows.filter((row) => !row.issueKey).map((row) => [row.from, row.to])).toEqual([
      [at('12:00'), at('14:00')],
    ]);
  });

  it('holds an end that did not move when asked to, and lets the start follow the day', () => {
    const day = laned({ from: '09:00', to: '12:00', minutes: 180 });
    const edits = setRowRange({
      edits: EMPTY_DAY_REVIEW_EDITS,
      row: rowFor(reviewDay({ rows: day }), 'ABC-1'),
      from: at('09:00'),
      to: at('12:00'),
      pinsTo: true,
    });
    const review = reviewDay({ rows: laned({ from: '09:30', to: '14:00', minutes: 240 }), edits });

    expect(rowFor(review, 'ABC-1')).toMatchObject({ from: at('09:30'), to: at('12:00') });
  });

  it('keeps the end a first drag set while a second drag moves the start', () => {
    const day = laned({ from: '09:00', to: '12:00', minutes: 180 });
    const grown = setRowRange({
      edits: EMPTY_DAY_REVIEW_EDITS,
      row: rowFor(reviewDay({ rows: day }), 'ABC-1'),
      from: at('09:00'),
      to: at('13:00'),
    });
    const edits = setRowRange({
      edits: grown,
      row: rowFor(reviewDay({ rows: day, edits: grown }), 'ABC-1'),
      from: at('08:00'),
      to: at('13:00'),
    });
    const review = reviewDay({ rows: laned({ from: '09:30', to: '14:00', minutes: 240 }), edits });

    expect(rowFor(review, 'ABC-1')).toMatchObject({ from: at('08:00'), to: at('13:00') });
  });

  it('keeps the start a first drag set while a second drag moves the end', () => {
    const day = laned({ from: '09:00', to: '12:00', minutes: 180 });
    const grown = setRowRange({
      edits: EMPTY_DAY_REVIEW_EDITS,
      row: rowFor(reviewDay({ rows: day }), 'ABC-1'),
      from: at('08:00'),
      to: at('12:00'),
    });
    const edits = setRowRange({
      edits: grown,
      row: rowFor(reviewDay({ rows: day, edits: grown }), 'ABC-1'),
      from: at('08:00'),
      to: at('13:00'),
    });
    const review = reviewDay({ rows: laned({ from: '09:30', to: '14:00', minutes: 240 }), edits });

    expect(rowFor(review, 'ABC-1')).toMatchObject({ from: at('08:00'), to: at('13:00') });
  });

  const editedSpans = (review: DayReview) => review.rows.filter((row) => row.edited).map((row) => [row.from, row.to]);

  it('holds both ends of a row that was moved rather than resized', () => {
    const edits = dragged({ day: laned({ from: '09:00', to: '12:00', minutes: 180 }), from: '13:00', to: '16:00' });
    const review = reviewDay({ rows: laned({ from: '09:30', to: '14:00', minutes: 240 }), edits });

    expect(editedSpans(review)).toEqual([[at('13:00'), at('16:00')]]);
  });

  it('holds the end of a row that was moved, even after its start is dragged', () => {
    const day = laned({ from: '09:00', to: '12:00', minutes: 180 });
    const moved = setRowRange({
      edits: EMPTY_DAY_REVIEW_EDITS,
      row: rowFor(reviewDay({ rows: day }), 'ABC-1'),
      from: at('13:00'),
      to: at('16:00'),
    });
    const edits = setRowRange({
      edits: moved,
      row: rowFor(reviewDay({ rows: day, edits: moved }), 'ABC-1'),
      from: at('12:45'),
      to: at('16:00'),
    });
    const review = reviewDay({ rows: laned({ from: '09:30', to: '14:00', minutes: 240 }), edits });

    expect(editedSpans(review)).toEqual([[at('12:45'), at('16:00')]]);
  });

  it('holds a typed duration against a day that grew, because a duration is a span', () => {
    const edits = setRowDuration({
      edits: EMPTY_DAY_REVIEW_EDITS,
      row: rowFor(reviewDay({ rows: laned({ from: '09:00', to: '12:00', minutes: 180 }) }), 'ABC-1'),
      durationMs: 120 * MINUTE,
    });
    const review = reviewDay({ rows: laned({ from: '09:30', to: '14:00', minutes: 240 }), edits });

    expect(editedSpans(review)).toEqual([[at('09:00'), at('11:00')]]);
  });

  it('never grows the halves of a split onto the band they were cut from', () => {
    const day = laned({ from: '09:00', to: '12:00', minutes: 180 });
    const edits = splitRow({ edits: EMPTY_DAY_REVIEW_EDITS, row: reviewDay({ rows: day }).rows[0]!, at: at('10:00') });
    const review = reviewDay({ rows: laned({ from: '09:30', to: '14:00', minutes: 240 }), edits });

    expect(editedSpans(review)).toEqual([
      [at('09:00'), at('10:00')],
      [at('10:00'), at('12:00')],
    ]);
  });

  it('returns the edits unchanged for a range that did not move, or one with no time in it', () => {
    expect(setRowRange({ edits: EMPTY_DAY_REVIEW_EDITS, row: first(), from: at('08:00'), to: at('10:00') })).toBe(
      EMPTY_DAY_REVIEW_EDITS,
    );
    expect(setRowRange({ edits: EMPTY_DAY_REVIEW_EDITS, row: first(), from: at('10:00'), to: at('08:00') })).toBe(
      EMPTY_DAY_REVIEW_EDITS,
    );
  });
});

describe('removeManualRow', () => {
  const base = dayRows({ proposals: [proposal({ issueKey: 'ABC-1', from: '08:00', to: '10:00', minutes: 120 })] });

  it('takes a hand-written row off the day', () => {
    const added = addManualRow({
      edits: EMPTY_DAY_REVIEW_EDITS,
      row: { issueKey: 'ABC-9', description: '', from: at('11:00'), to: at('11:30') },
    });
    const row = rowFor(reviewDay({ rows: base, edits: added }), 'ABC-9');

    expect(removeManualRow({ edits: added, row }).pinned).toEqual([]);
  });

  it('refuses to remove a row the engine proposed', () => {
    const row = reviewDay({ rows: base }).rows[0]!;
    const pinned = setRowRange({ edits: EMPTY_DAY_REVIEW_EDITS, row, from: at('13:00'), to: at('15:00') });

    expect(removeManualRow({ edits: EMPTY_DAY_REVIEW_EDITS, row })).toBe(EMPTY_DAY_REVIEW_EDITS);
    expect(removeManualRow({ edits: pinned, row: rowFor(reviewDay({ rows: base, edits: pinned }), 'ABC-1') })).toBe(
      pinned,
    );
  });
});

describe('reviewDay, a band nothing named', () => {
  const band = (options: { from: string; to: string; minutes: number }): UnnamedProposal => ({
    id: `unnamed:app:firefox@${at(options.from).toISOString()}`,
    from: at(options.from),
    to: at(options.to),
    durationMs: options.minutes * MINUTE,
    observedMs: options.minutes * MINUTE,
    description: 'unattributed activity',
    confidence: 'weak',
    evidence: [],
    state: 'suggested',
  });

  const day = dayRows({ proposals: [], unnamed: [band({ from: '08:00', to: '09:00', minutes: 60 })] });

  it('shows it as a row', () => {
    const review = reviewDay({ rows: day });

    expect(review.rows).toHaveLength(1);
    expect(review.rows[0]?.issueKey).toBeUndefined();
  });

  it('books none of its time', () => {
    expect(reviewDay({ rows: day }).check.proposedMs).toBe(0);
  });

  it('cuts into two halves that are both still unnamed', () => {
    const edits = splitRow({
      edits: EMPTY_DAY_REVIEW_EDITS,
      row: reviewDay({ rows: day }).rows[0]!,
      at: at('08:30'),
    });
    const review = reviewDay({ rows: day, edits });

    expect(review.rows).toHaveLength(2);
    expect(review.rows.map((row) => row.issueKey)).toEqual([undefined, undefined]);
    expect(review.rows.map((row) => row.durationMs / MINUTE)).toEqual([30, 30]);
  });

  it('reads a weak row as certain once the user names its issue by hand', () => {
    const base = dayRows({
      proposals: [proposal({ issueKey: 'ABC-1', from: '08:00', to: '09:00', confidence: 'weak' })],
    });
    const edits = setRowIssue({
      edits: EMPTY_DAY_REVIEW_EDITS,
      row: reviewDay({ rows: base }).rows[0]!,
      issueKey: 'ABC-9',
    });

    expect(reviewDay({ rows: base, edits }).rows[0]).toMatchObject({ issueKey: 'ABC-9', confidence: 'certain' });
  });

  it('becomes a bookable row once it is named', () => {
    const edits = setRowIssue({
      edits: EMPTY_DAY_REVIEW_EDITS,
      row: reviewDay({ rows: day }).rows[0]!,
      issueKey: 'ABC-9',
    });
    const review = reviewDay({ rows: day, edits });

    expect(review.rows[0]?.issueKey).toBe('ABC-9');
    expect(review.check.proposedMs).toBe(60 * MINUTE);
  });

  it('logs the whole band, so the time it reads is the time it covers', () => {
    const odd = dayRows({ proposals: [], unnamed: [band({ from: '08:00', to: '09:00', minutes: 47 })] });

    expect(reviewDay({ rows: odd }).rows[0]?.durationMs).toBe(60 * MINUTE);
  });

  it('books a whole increment once it is named', () => {
    const odd = dayRows({ proposals: [], unnamed: [band({ from: '08:00', to: '09:00', minutes: 47 })] });
    const edits = setRowIssue({
      edits: EMPTY_DAY_REVIEW_EDITS,
      row: reviewDay({ rows: odd }).rows[0]!,
      issueKey: 'ABC-9',
    });

    expect(reviewDay({ rows: odd, edits }).rows[0]?.durationMs).toBe(60 * MINUTE);
  });

  it("moves the band's end to the duration typed by hand", () => {
    const odd = dayRows({ proposals: [], unnamed: [band({ from: '08:00', to: '09:00', minutes: 47 })] });
    const named = setRowIssue({
      edits: EMPTY_DAY_REVIEW_EDITS,
      row: reviewDay({ rows: odd }).rows[0]!,
      issueKey: 'ABC-9',
    });
    const edits = setRowDuration({
      edits: named,
      row: reviewDay({ rows: odd, edits: named }).rows[0]!,
      durationMs: 20 * MINUTE,
    });
    const row = reviewDay({ rows: odd, edits }).rows[0];

    expect(row?.durationMs).toBe(30 * MINUTE);
    expect(row?.to).toEqual(at('08:30'));
  });

  it('leaves a whole proposal beside it untouched', () => {
    const mixed = dayRows({
      proposals: [proposal({ issueKey: 'ABC-1', from: '09:00', to: '10:00', minutes: 60 })],
      unnamed: [band({ from: '08:00', to: '09:00', minutes: 47 })],
    });
    const edits = setRowIssue({
      edits: EMPTY_DAY_REVIEW_EDITS,
      row: reviewDay({ rows: mixed }).rows[0]!,
      issueKey: 'ABC-9',
    });
    const review = reviewDay({ rows: mixed, edits });

    expect(rowFor(review, 'ABC-1').durationMs).toBe(60 * MINUTE);
    expect(rowFor(review, 'ABC-9').durationMs).toBe(60 * MINUTE);
  });
});

describe('hideRow and showRow', () => {
  const day = () =>
    dayRows({
      proposals: [
        proposal({ issueKey: 'ABC-1', from: '08:00', to: '09:00' }),
        proposal({ issueKey: 'ABC-2', from: '09:00', to: '10:00' }),
      ],
    });

  const hiddenReview = () => {
    const first = reviewDay({ rows: day() });
    const edits = hideRow({ edits: EMPTY_DAY_REVIEW_EDITS, row: rowFor(first, 'ABC-1') });

    return { edits, review: reviewDay({ rows: day(), edits }) };
  };

  it('takes the row off the timeline', () => {
    const { review } = hiddenReview();

    expect(review.rows.map((row) => row.issueKey)).toEqual(['ABC-2']);
  });

  it('holds the row it took off, so nothing has to look for it', () => {
    const { review } = hiddenReview();

    expect(review.hidden.map((row) => row.issueKey)).toEqual(['ABC-1']);
  });

  it('writes none of the hidden row, so the day proposes only what is left', () => {
    const { review } = hiddenReview();

    expect(review.check.proposedMs).toBe(60 * MINUTE);
  });

  it('leaves the row unedited, so hiding is not a change to what it says', () => {
    const { review } = hiddenReview();

    expect(review.hidden[0]!.edited).toBe(false);
    expect(review.hidden[0]!.hidden).toBe(true);
  });

  it('puts the row back where it was', () => {
    const { edits, review } = hiddenReview();
    const shown = reviewDay({ rows: day(), edits: showRow({ edits, row: review.hidden[0]! }) });

    expect(shown.rows.map((row) => row.issueKey)).toEqual(['ABC-1', 'ABC-2']);
    expect(shown.hidden).toEqual([]);
  });

  it('keeps every other edit the row carries while it is hidden', () => {
    const first = reviewDay({ rows: day() });
    const named = setRowIssue({ edits: EMPTY_DAY_REVIEW_EDITS, row: rowFor(first, 'ABC-1'), issueKey: 'ABC-9' });
    const hiddenEdits = hideRow({ edits: named, row: rowFor(reviewDay({ rows: day(), edits: named }), 'ABC-9') });
    const review = reviewDay({ rows: day(), edits: hiddenEdits });
    const shown = reviewDay({ rows: day(), edits: showRow({ edits: hiddenEdits, row: review.hidden[0]! }) });

    expect(rowFor(shown, 'ABC-9').edited).toBe(true);
  });

  it('leaves nothing behind in the edits once a row is shown again', () => {
    const { edits, review } = hiddenReview();

    expect(showRow({ edits, row: review.hidden[0]! })).toEqual(EMPTY_DAY_REVIEW_EDITS);
  });

  it('hides a row the reviewer built by hand as readily as one the engine proposed', () => {
    const first = reviewDay({ rows: day() });
    const split = splitRow({ edits: EMPTY_DAY_REVIEW_EDITS, row: rowFor(first, 'ABC-1'), at: at('08:30') });
    const halves = reviewDay({ rows: day(), edits: split }).rows.filter((row) => row.from < at('09:00'));
    const hiddenEdits = hideRow({ edits: split, row: halves[0]! });
    const review = reviewDay({ rows: day(), edits: hiddenEdits });

    expect(review.hidden).toHaveLength(1);
    expect(review.rows).toHaveLength(2);
  });

  it('puts a hand-built row back too', () => {
    const first = reviewDay({ rows: day() });
    const split = splitRow({ edits: EMPTY_DAY_REVIEW_EDITS, row: rowFor(first, 'ABC-1'), at: at('08:30') });
    const halves = reviewDay({ rows: day(), edits: split }).rows.filter((row) => row.from < at('09:00'));
    const hiddenEdits = hideRow({ edits: split, row: halves[0]! });
    const review = reviewDay({ rows: day(), edits: hiddenEdits });
    const shown = reviewDay({ rows: day(), edits: showRow({ edits: hiddenEdits, row: review.hidden[0]! }) });

    expect(shown.hidden).toEqual([]);
    expect(shown.rows).toHaveLength(3);
  });
});

describe('reviewDay, a band the reviewer has answered', () => {
  const group = (options: { from: string; to: string; minutes: number }): WorkGroup => ({
    from: at(options.from),
    to: at(options.to),
    observedMs: options.minutes * MINUTE,
    confidence: 'weak',
    evidence: [],
    blocks: [
      {
        from: at(options.from),
        to: at(options.to),
        context: { repoPath: '/w/app' },
        evidence: [],
      },
    ],
    laneKey: 'repo:/w/app',
  });

  const day = () => {
    const band = group({ from: '08:00', to: '09:00', minutes: 60 });

    return dayRows({
      proposals: [],
      unattributed: [band],
      unnamed: [
        {
          id: unnamedRowId(band),
          from: band.from,
          to: band.to,
          durationMs: 60 * MINUTE,
          observedMs: 60 * MINUTE,
          laneKey: band.laneKey,
          description: 'work on /w/app',
          confidence: 'weak',
          evidence: [],
          state: 'suggested',
        },
      ],
    });
  };

  it('counts it as time nothing named while it is still unanswered', () => {
    const check = reviewDay({ rows: day() }).check;

    expect(check.unattributedMs).toBe(60 * MINUTE);
    expect(check.warnings.map((warning) => warning.kind)).toContain('unattributed-time');
  });

  it('stops counting it once the reviewer names it', () => {
    const rows = day();
    const edits = setRowIssue({
      edits: EMPTY_DAY_REVIEW_EDITS,
      row: reviewDay({ rows }).rows[0]!,
      issueKey: 'ABC-9',
    });
    const check = reviewDay({ rows, edits }).check;

    expect(check.proposedMs).toBe(60 * MINUTE);
    expect(check.unattributedMs).toBe(0);
    expect(check.warnings.map((warning) => warning.kind)).not.toContain('unattributed-time');
  });

  it('stops counting it once the reviewer hides it', () => {
    const rows = day();
    const edits = hideRow({ edits: EMPTY_DAY_REVIEW_EDITS, row: reviewDay({ rows }).rows[0]! });

    expect(reviewDay({ rows, edits }).check.unattributedMs).toBe(0);
  });

  const rowEndingAt = (review: DayReview, time: string) => {
    const row = review.rows.find((entry) => entry.to.getTime() === at(time).getTime());

    if (!row) throw new Error(`no row ends at ${time}`);

    return row;
  };

  it('stops counting it once the reviewer says not to log it', () => {
    const rows = day();
    const edits = setRowState({
      edits: EMPTY_DAY_REVIEW_EDITS,
      row: rowEndingAt(reviewDay({ rows }), '09:00'),
      state: 'rejected',
    });
    const check = reviewDay({ rows, edits }).check;

    expect(check.unattributedMs).toBe(0);
    expect(check.warnings.map((warning) => warning.kind)).not.toContain('unattributed-time');
  });

  it('stops counting the part the reviewer cut off a band they named', () => {
    const rows = day();
    const shortened = setRowRange({
      edits: EMPTY_DAY_REVIEW_EDITS,
      row: reviewDay({ rows }).rows[0]!,
      from: at('08:00'),
      to: at('08:30'),
    });
    const kept = reviewDay({ rows, edits: shortened }).rows.find((row) => row.to.getTime() === at('08:30').getTime());
    const edits = setRowIssue({ edits: shortened, row: kept!, issueKey: 'ABC-9' });
    const review = reviewDay({ rows, edits });

    expect(review.rows.map((row) => [row.issueKey ?? '', row.to.toISOString()])).toEqual([
      ['ABC-9', at('08:30').toISOString()],
    ]);
    expect(review.check.unattributedMs).toBe(0);
  });
});

describe('reviewDay over a background project', () => {
  const meeting = proposal({ issueKey: 'FIFAGG-12652', from: '13:00', to: '13:30', minutes: 30 });
  const behind = proposal({ issueKey: 'ET-772', from: '13:30', to: '15:30', minutes: 120 });
  const day = dayRows({
    proposals: [
      { ...meeting, laneKey: 'call' },
      { ...behind, laneKey: 'repo:/dev/sdk' },
    ],
  });

  const reviewed = (edits: DayReviewEdits) => reviewDay({ rows: day, edits, cut: { backgroundProjects: ['ET'] } });

  it('leaves the day alone while nothing overlaps', () => {
    const review = reviewed(EMPTY_DAY_REVIEW_EDITS);

    expect(rowFor(review, 'ET-772').from).toEqual(at('13:30'));
    expect(review.behind).toEqual([]);
  });

  it('shrinks the background row when the reviewer grows a meeting over it', () => {
    const grown = setRowRange({
      edits: EMPTY_DAY_REVIEW_EDITS,
      row: rowFor(reviewed(EMPTY_DAY_REVIEW_EDITS), 'FIFAGG-12652'),
      from: at('13:00'),
      to: at('14:15'),
    });
    const review = reviewed(grown);

    expect(rowFor(review, 'ET-772').from).toEqual(at('14:15'));
    expect(rowFor(review, 'ET-772').durationMs).toBe(75 * MINUTE);
  });

  it('gives the minutes it took to the band drawn behind the row', () => {
    const grown = setRowRange({
      edits: EMPTY_DAY_REVIEW_EDITS,
      row: rowFor(reviewed(EMPTY_DAY_REVIEW_EDITS), 'FIFAGG-12652'),
      from: at('13:00'),
      to: at('14:15'),
    });
    const review = reviewed(grown);

    expect(review.behind.map((stretch) => [stretch.from, stretch.to])).toEqual([[at('13:30'), at('14:15')]]);
    expect(review.behind[0]?.issueKey).toBe('ET-772');
  });
});

describe('reviewDay over two rows claiming the same minutes', () => {
  const day = dayRows({
    proposals: [
      proposal({ issueKey: 'ABC-1', from: '08:00', to: '10:00', minutes: 120 }),
      proposal({ issueKey: 'DEF-2', from: '10:00', to: '12:00', minutes: 120 }),
    ],
  });

  const warnings = (edits: DayReviewEdits) =>
    reviewDay({ rows: day, edits }).check.warnings.filter((warning) => warning.kind === 'rows-overlap');

  it('says nothing while the day is the one the machine cut', () => {
    expect(warnings(EMPTY_DAY_REVIEW_EDITS)).toEqual([]);
  });

  it('warns once a reviewer grows one row over another, naming both and when', () => {
    const grown = setRowRange({
      edits: EMPTY_DAY_REVIEW_EDITS,
      row: rowFor(reviewDay({ rows: day }), 'ABC-1'),
      from: at('08:00'),
      to: at('11:00'),
    });

    expect(warnings(grown)[0]?.detail).toContain('1h 0m');
    expect(warnings(grown)[0]?.detail).toContain('under both ABC-1 and DEF-2');
  });

  it('stays quiet while the overlap is under the tolerance the day was checked with', () => {
    const grown = setRowRange({
      edits: EMPTY_DAY_REVIEW_EDITS,
      row: rowFor(reviewDay({ rows: day }), 'ABC-1'),
      from: at('08:00'),
      to: at('11:00'),
    });
    const review = reviewDay({ rows: day, edits: grown, check: { toleranceMs: 120 * MINUTE } });

    expect(review.check.warnings.map((warning) => warning.kind)).not.toContain('rows-overlap');
  });

  it('stays quiet where the row the overlap runs under would not sync', () => {
    const grown = setRowRange({
      edits: EMPTY_DAY_REVIEW_EDITS,
      row: rowFor(reviewDay({ rows: day }), 'ABC-1'),
      from: at('08:00'),
      to: at('11:00'),
    });
    const rejected = setRowState({
      edits: grown,
      row: rowFor(reviewDay({ rows: day, edits: grown }), 'DEF-2'),
      state: 'rejected',
    });

    expect(warnings(rejected)).toEqual([]);
  });

  it('stays quiet where one of the two rows is a call, which the sync books apart from code rows', () => {
    const withCall = dayRows({
      proposals: [
        { ...proposal({ issueKey: 'ABC-1', from: '08:00', to: '10:00', minutes: 120 }), laneKey: CALL_LANE_KEY },
        { ...proposal({ issueKey: 'DEF-2', from: '10:00', to: '12:00', minutes: 120 }), laneKey: 'repo:/dev/sdk' },
      ],
    });
    const grown = setRowRange({
      edits: EMPTY_DAY_REVIEW_EDITS,
      row: rowFor(reviewDay({ rows: withCall }), 'ABC-1'),
      from: at('08:00'),
      to: at('11:00'),
    });
    const review = reviewDay({ rows: withCall, edits: grown });

    expect(review.check.warnings.map((warning) => warning.kind)).not.toContain('rows-overlap');
  });
});

describe('reviewDay over a meeting inside a background row', () => {
  const day = dayRows({
    proposals: [
      { ...proposal({ issueKey: 'FIFAGG-12652', from: '14:00', to: '15:00', minutes: 60 }), laneKey: 'call' },
      { ...proposal({ issueKey: 'ET-772', from: '13:00', to: '16:00', minutes: 180 }), laneKey: 'repo:/dev/sdk' },
    ],
  });

  const reviewed = (edits: DayReviewEdits) => reviewDay({ rows: day, edits, cut: { backgroundProjects: ['ET'] } });
  const pieces = (review: DayReview) => review.rows.filter((row) => row.issueKey === 'ET-772');

  it('cuts the background row in two, so the day books three hours and not four', () => {
    const review = reviewed(EMPTY_DAY_REVIEW_EDITS);

    expect(pieces(review).map((row) => [row.from, row.to])).toEqual([
      [at('13:00'), at('14:00')],
      [at('15:00'), at('16:00')],
    ]);
    expect(review.check.proposedMs).toBe(180 * MINUTE);
  });

  it('draws the hour the meeting took as a band behind the row it was cut out of', () => {
    const review = reviewed(EMPTY_DAY_REVIEW_EDITS);

    expect(review.behind.map((stretch) => [stretch.from, stretch.to])).toEqual([[at('14:00'), at('15:00')]]);
    expect(review.behind[0]?.laneKey).toBe('repo:/dev/sdk');
  });

  it('writes an edit on the second piece against the row, so both pieces take it', () => {
    const tail = pieces(reviewed(EMPTY_DAY_REVIEW_EDITS))[1]!;
    const edits = setRowDescription({ edits: EMPTY_DAY_REVIEW_EDITS, row: tail, description: 'paired work' });

    expect(pieces(reviewed(edits)).map((row) => row.description)).toEqual(['paired work', 'paired work']);
  });

  it('takes a drag of the second piece as a drag of the row, and never calls the edit stale', () => {
    const tail = pieces(reviewed(EMPTY_DAY_REVIEW_EDITS))[1]!;
    const edits = setRowRange({ edits: EMPTY_DAY_REVIEW_EDITS, row: tail, from: tail.from, to: at('15:45') });
    const review = reviewed(edits);

    expect(pieces(review).map((row) => [row.from, row.to])).toEqual([
      [at('13:00'), at('14:00')],
      [at('15:00'), at('15:45')],
    ]);
    expect(review.check.warnings.map((warning) => warning.kind)).not.toContain('stale-edit');
  });
});

describe('reviewDay over a row written by hand on a background project', () => {
  const SDK = 'repo:/dev/sdk';
  const day = dayRows({
    proposals: [{ ...proposal({ issueKey: 'ET-772', from: '17:00', to: '18:00', minutes: 60 }), laneKey: SDK }],
    unnamed: [
      {
        id: `unnamed:${SDK}@${at('11:00').toISOString()}`,
        from: at('11:00'),
        to: at('17:00'),
        durationMs: 360 * MINUTE,
        observedMs: 360 * MINUTE,
        laneKey: SDK,
        description: 'unattributed activity',
        confidence: 'weak',
        evidence: [],
        state: 'suggested',
      },
    ],
  });

  const reviewed = (edits: DayReviewEdits) => reviewDay({ rows: day, edits, cut: { backgroundProjects: ['ET'] } });
  const logged = (row: ManualRow) => addManualRow({ edits: EMPTY_DAY_REVIEW_EDITS, row });

  it('keeps the whole row over an observed band', () => {
    const review = reviewed(
      logged({ issueKey: 'ET-772', description: 'review', from: at('12:00'), to: at('15:15'), laneKey: SDK }),
    );
    const manual = review.rows.filter((row) => row.issueKey === 'ET-772' && row.observedMs === 0);

    expect(manual.map((row) => [row.from, row.to, row.durationMs])).toEqual([[at('12:00'), at('15:15'), 195 * MINUTE]]);
  });

  it('still cuts an observed background row the hand-written row covers', () => {
    const review = reviewed(
      logged({ issueKey: 'FIFAGG-1', description: 'call', from: at('17:00'), to: at('17:30'), laneKey: 'call' }),
    );

    expect(review.rows.filter((row) => row.issueKey === 'ET-772').map((row) => [row.from, row.to])).toEqual([
      [at('17:30'), at('18:00')],
    ]);
  });
});

describe('reviewDay over a row named to a stand-in', () => {
  const day = dayRows({ proposals: [proposal({ issueKey: 'ABC-1', from: '08:00', to: '10:00', minutes: 120 })] });
  const standIn = openStandIn({ name: 'the invite flow', day: '2026-08-11', now: at('07:00') });
  const named = setRowStandIn({
    edits: EMPTY_DAY_REVIEW_EDITS,
    row: reviewDay({ rows: day }).rows[0]!,
    standInId: standIn.id,
  });
  const reviewed = (standIns: StandIn[]) => reviewDay({ rows: day, edits: named, standIns }).rows[0]!;

  it('leaves the row on the stand-in while it still waits for an issue, and on no issue key', () => {
    expect(reviewed([standIn])).toMatchObject({ standInId: standIn.id, issueKey: undefined });
  });

  it('reads the issue a resolved stand-in was answered with, which no stored day holds', () => {
    const resolved: StandIn = { ...standIn, state: 'resolved', issueKey: 'ABC-42' };

    expect(reviewed([resolved])).toMatchObject({ issueKey: 'ABC-42', standInId: undefined });
  });

  it('reads the stand-in it was merged into, and the issue once that one resolves', () => {
    const into: StandIn = { ...standIn, id: 'stand-in:kept', mergedIds: [standIn.id] };

    expect(reviewed([into])).toMatchObject({ standInId: 'stand-in:kept' });
    expect(reviewed([{ ...into, state: 'resolved', issueKey: 'ABC-42' }])).toMatchObject({
      issueKey: 'ABC-42',
      standInId: undefined,
    });
  });

  it('reads as unnamed again once the stand-in it points at is gone', () => {
    const row = reviewed([]);

    expect(row.standInId).toBeUndefined();
    expect(isNamedRow(row)).toBe(false);
  });
});

describe('reviewDay over a row written by hand beside a stand-in', () => {
  const APP = 'repo:/dev/app';
  const SDK = 'repo:/dev/sdk';
  const standIn = openStandIn({ name: 'bracket challenge', day: '2026-08-11', now: at('07:00') });
  const day = dayRows({
    proposals: [{ ...proposal({ issueKey: 'ET-1', from: '09:00', to: '12:00', minutes: 180 }), laneKey: SDK }],
    unnamed: [
      {
        id: `unnamed:${APP}@${at('09:00').toISOString()}`,
        from: at('09:00'),
        to: at('13:00'),
        durationMs: 240 * MINUTE,
        observedMs: 240 * MINUTE,
        laneKey: APP,
        description: 'unattributed activity',
        confidence: 'weak',
        evidence: [],
        state: 'suggested',
      },
    ],
  });
  const band = reviewDay({ rows: day }).rows.find((row) => row.laneKey === APP);

  if (!band) throw new Error('the day draws no band in the app lane');

  const named = setRowStandIn({ edits: EMPTY_DAY_REVIEW_EDITS, row: band, standInId: standIn.id });
  const logged = (edits: DayReviewEdits, from: string, to: string) =>
    addManualRow({ edits, row: { issueKey: 'FIFAGG-1', description: 'bracket', from: at(from), to: at(to) } });
  const reviewed = (edits: DayReviewEdits) => reviewDay({ rows: day, edits, standIns: [standIn] });
  const spans = (review: DayReview, lane: string) =>
    review.rows.filter((row) => row.laneKey === lane).map((row) => [row.from, row.to]);

  it('gives the stand-in row up where the hand-written rows cover it', () => {
    const review = reviewed(logged(logged(named, '09:00', '10:00'), '11:00', '12:00'));

    expect(spans(review, APP)).toEqual([
      [at('10:00'), at('11:00')],
      [at('12:00'), at('13:00')],
    ]);
    expect(review.rows.filter((row) => row.laneKey === APP).every((row) => row.standInId === standIn.id)).toBe(true);
  });

  it('gives an unnamed row up the same way', () => {
    expect(spans(reviewed(logged(EMPTY_DAY_REVIEW_EDITS, '09:00', '12:30')), APP)).toEqual([
      [at('12:30'), at('13:00')],
    ]);
  });

  it('keeps a named row of a parallel lane whole', () => {
    expect(spans(reviewed(logged(named, '09:00', '13:00')), SDK)).toEqual([[at('09:00'), at('12:00')]]);
    expect(spans(reviewed(logged(named, '09:00', '13:00')), APP)).toEqual([]);
  });

  it('cuts a row of another lane that books the same issue', () => {
    const edits = addManualRow({
      edits: EMPTY_DAY_REVIEW_EDITS,
      row: { issueKey: 'ET-1', description: 'sdk', from: at('11:00'), to: at('12:30') },
    });

    expect(spans(reviewed(edits), SDK)).toEqual([[at('09:00'), at('11:00')]]);
  });

  it('cuts a stand-in row that resolved to the issue the hand-written rows book', () => {
    const resolved: StandIn = { ...standIn, state: 'resolved', issueKey: 'FIFAGG-1' };
    const review = reviewDay({
      rows: day,
      edits: logged(logged(named, '09:00', '10:00'), '11:00', '12:00'),
      standIns: [resolved],
    });

    expect(spans(review, APP)).toEqual([
      [at('10:00'), at('11:00')],
      [at('12:00'), at('13:00')],
    ]);
    expect(review.rows.filter((row) => row.laneKey === APP).every((row) => row.issueKey === 'FIFAGG-1')).toBe(true);
  });

  it('keeps a stand-in row that resolved to another issue whole, and warns', () => {
    const resolved: StandIn = { ...standIn, state: 'resolved', issueKey: 'FIFAGG-2' };
    const review = reviewDay({ rows: day, edits: logged(named, '09:00', '13:00'), standIns: [resolved] });

    expect(spans(review, APP)).toEqual([[at('09:00'), at('13:00')]]);
    expect(review.check.warnings.map((warning) => warning.kind)).toContain('rows-overlap');
  });
});

describe('reviewDay over a row written by hand at the start of an observed row on its issue', () => {
  const day = dayRows({ proposals: [proposal({ issueKey: 'KEY-1', from: '09:00', to: '11:00', minutes: 120 })] });
  const edits = addManualRow({
    edits: EMPTY_DAY_REVIEW_EDITS,
    row: { issueKey: 'KEY-1', description: 'by hand', from: at('09:00'), to: at('10:00') },
  });
  const review = reviewDay({ rows: day, edits });

  it('keeps the observed row beside it, cut to the minutes the hand-written row leaves', () => {
    const rows = [...review.rows].sort((a, b) => a.from.getTime() - b.from.getTime());

    expect(rows.map((row) => [isManualRow(row), row.from, row.to])).toEqual([
      [true, at('09:00'), at('10:00')],
      [false, at('10:00'), at('11:00')],
    ]);
  });

  it('gives the two rows distinct ids', () => {
    expect(new Set(review.rows.map((row) => row.id)).size).toBe(2);
  });
});

describe('reviewDay over a row the reviewer built in a checkout a stand-in covers', () => {
  const REPO = '/home/human/dev/app';
  const standIn = openStandIn({ name: 'the competition journey', day: '2026-08-11', now: at('07:00') });
  const rule = (target: AttributionRule['target'], extra?: Partial<AttributionRule>): AttributionRule => ({
    id: 'rule-1',
    repoPath: REPO,
    target,
    author: 'app',
    createdAt: at('07:00'),
    ...extra,
  });
  const band: UnnamedProposal = {
    id: `unnamed:repo:${REPO}@${at('08:00').toISOString()}`,
    from: at('08:00'),
    to: at('10:00'),
    durationMs: 120 * MINUTE,
    observedMs: 120 * MINUTE,
    laneKey: `repo:${REPO}`,
    description: 'unattributed activity',
    confidence: 'weak',
    evidence: [],
    state: 'suggested',
  };
  const day = dayRows({ proposals: [], unnamed: [band] });
  const pinned = setRowRange({
    edits: EMPTY_DAY_REVIEW_EDITS,
    row: reviewDay({ rows: day }).rows[0]!,
    from: at('08:00'),
    to: at('09:45'),
  });
  const reviewed = (options: { rules?: AttributionRule[]; standIns?: StandIn[]; edits?: DayReviewEdits }) =>
    reviewDay({
      rows: day,
      edits: options.edits ?? pinned,
      rules: options.rules ?? [],
      standIns: options.standIns ?? [standIn],
    }).rows[0]!;

  it('takes the stand-in the checkout rule names', () => {
    expect(reviewed({ rules: [rule({ kind: 'stand-in', standInId: standIn.id })] }).standInId).toBe(standIn.id);
  });

  it('stays unnamed while no rule covers the checkout', () => {
    expect(reviewed({}).standInId).toBeUndefined();
  });

  it('is not reached by a rule naming one branch, which the lane it sits in does not hold', () => {
    const branchRule = rule({ kind: 'stand-in', standInId: standIn.id }, { branch: 'next' });

    expect(reviewed({ rules: [branchRule] }).standInId).toBeUndefined();
  });

  it('takes no key from a resolved stand-in, so a row nobody reviewed never books time', () => {
    const resolved: StandIn = { ...standIn, state: 'resolved', issueKey: 'ABC-42' };
    const row = reviewed({ rules: [rule({ kind: 'stand-in', standInId: standIn.id })], standIns: [resolved] });

    expect(row).toMatchObject({ standInId: undefined, issueKey: undefined });
  });

  it('leaves a row the reviewer already named alone', () => {
    const named = setRowIssue({
      edits: pinned,
      row: reviewDay({ rows: day, edits: pinned }).rows[0]!,
      issueKey: 'ABC-7',
    });
    const row = reviewed({ rules: [rule({ kind: 'stand-in', standInId: standIn.id })], edits: named });

    expect(row).toMatchObject({ issueKey: 'ABC-7', standInId: undefined });
  });

  it('takes no stand-in from a rule that names an issue instead', () => {
    expect(reviewed({ rules: [rule({ kind: 'issue', issueKey: 'ABC-9' })] }).standInId).toBeUndefined();
  });

  it('leaves a row the reviewer cleared the name of unnamed', () => {
    const cleared = setRowIssue({ edits: pinned, row: reviewDay({ rows: day, edits: pinned }).rows[0]!, issueKey: '' });
    const row = reviewed({ rules: [rule({ kind: 'stand-in', standInId: standIn.id })], edits: cleared });

    expect(row).toMatchObject({ issueKey: '', standInId: undefined });
  });
});

describe('reviewDay, a band a rule excluded that the reviewer resized', () => {
  const room = (options: { from: string; to: string }): UnnamedProposal => ({
    id: `unnamed:lane:call@${at(options.from).toISOString()}`,
    from: at(options.from),
    to: at(options.to),
    durationMs: at(options.to).getTime() - at(options.from).getTime(),
    observedMs: at(options.to).getTime() - at(options.from).getTime(),
    laneKey: 'lane:call',
    description: 'Open Room #1 | Braune Digital - Discord',
    confidence: 'weak',
    evidence: [],
    state: 'suggested',
    excluded: true,
  });

  const shortened = (options: { room: UnnamedProposal; to: string }) =>
    setRowRange({
      edits: EMPTY_DAY_REVIEW_EDITS,
      row: reviewDay({ rows: dayRows({ proposals: [], unnamed: [options.room] }) }).rows[0]!,
      from: options.room.from,
      to: at(options.to),
    });

  it('keeps the excluded mark on the part that is left', () => {
    const open = room({ from: '08:00', to: '12:00' });
    const edits = shortened({ room: open, to: '10:00' });
    const review = reviewDay({ rows: dayRows({ proposals: [], unnamed: [open] }), edits });

    expect(review.rows[0]?.excluded).toBe(true);
  });

  it('reads the mark off the band for an edit stored before the day carried one', () => {
    const open = room({ from: '08:00', to: '12:00' });
    const edits = shortened({ room: open, to: '10:00' });
    const stale = { ...edits, pinned: edits.pinned.map((row) => ({ ...row, excluded: undefined })) };
    const review = reviewDay({ rows: dayRows({ proposals: [], unnamed: [open] }), edits: stale });

    expect(review.rows[0]?.excluded).toBe(true);
  });

  it('draws no time after the part the reviewer kept until the room grows past it', () => {
    const open = room({ from: '08:00', to: '12:00' });
    const edits = shortened({ room: open, to: '10:00' });
    const review = reviewDay({ rows: dayRows({ proposals: [], unnamed: [open] }), edits });

    expect(review.rows.map((row) => [row.from.toISOString(), row.to.toISOString()])).toEqual([
      [at('08:00').toISOString(), at('10:00').toISOString()],
    ]);
  });

  it('grows the remainder while the room is still open', () => {
    const open = room({ from: '08:00', to: '12:00' });
    const edits = shortened({ room: open, to: '10:00' });
    const later = reviewDay({
      rows: dayRows({ proposals: [], unnamed: [room({ from: '08:00', to: '13:00' })] }),
      edits,
    });

    expect(later.rows[later.rows.length - 1]?.to.toISOString()).toBe(at('13:00').toISOString());
  });
});

describe('reviewDay, a row the reviewer drew over a band a rule excluded', () => {
  const room = (options: { from: string; to: string }): UnnamedProposal => ({
    id: `unnamed:lane:call@${at(options.from).toISOString()}`,
    from: at(options.from),
    to: at(options.to),
    durationMs: at(options.to).getTime() - at(options.from).getTime(),
    observedMs: at(options.to).getTime() - at(options.from).getTime(),
    laneKey: 'lane:call',
    description: 'Open Room #1 | Braune Digital - Discord',
    confidence: 'weak',
    evidence: [],
    state: 'suggested',
    excluded: true,
  });

  const day = (open: UnnamedProposal) => dayRows({ proposals: [], unnamed: [open] });

  const drawn = (options: { over: UnnamedProposal; from: string; to: string; laneKey?: string }) =>
    addManualRow({
      edits: EMPTY_DAY_REVIEW_EDITS,
      row: {
        issueKey: 'ABC-1',
        description: 'the part of the room that was work',
        from: at(options.from),
        to: at(options.to),
        laneKey: 'laneKey' in options ? options.laneKey : 'lane:call',
      },
      over: reviewDay({ rows: day(options.over) }).rows,
    });

  const spans = (review: DayReview) =>
    review.rows.map((row) => [row.from.toISOString(), row.to.toISOString(), row.issueKey]);

  it('cuts the minutes it covers out of the band and leaves the rest of it drawn', () => {
    const open = room({ from: '08:00', to: '12:00' });
    const review = reviewDay({ rows: day(open), edits: drawn({ over: open, from: '09:00', to: '10:00' }) });

    expect(spans(review)).toEqual([
      [at('08:00').toISOString(), at('09:00').toISOString(), undefined],
      [at('09:00').toISOString(), at('10:00').toISOString(), 'ABC-1'],
      [at('10:00').toISOString(), at('12:00').toISOString(), undefined],
    ]);
  });

  it('leaves both parts of the band excluded', () => {
    const open = room({ from: '08:00', to: '12:00' });
    const review = reviewDay({ rows: day(open), edits: drawn({ over: open, from: '09:00', to: '10:00' }) });

    expect(review.rows.filter((row) => row.excluded)).toHaveLength(2);
  });

  it('moves the start of the band when the row was drawn from the start of it', () => {
    const open = room({ from: '08:00', to: '12:00' });
    const review = reviewDay({ rows: day(open), edits: drawn({ over: open, from: '08:00', to: '09:00' }) });

    expect(spans(review)).toEqual([
      [at('08:00').toISOString(), at('09:00').toISOString(), 'ABC-1'],
      [at('09:00').toISOString(), at('12:00').toISOString(), undefined],
    ]);
  });

  it('takes the band off the day when the row covers the whole of it', () => {
    const open = room({ from: '08:00', to: '12:00' });
    const review = reviewDay({ rows: day(open), edits: drawn({ over: open, from: '08:00', to: '12:00' }) });

    expect(spans(review)).toEqual([[at('08:00').toISOString(), at('12:00').toISOString(), 'ABC-1']]);
  });

  it('leaves the band whole for a row written with no column in front of the reviewer', () => {
    const open = room({ from: '08:00', to: '12:00' });
    const review = reviewDay({
      rows: day(open),
      edits: drawn({ over: open, from: '09:00', to: '10:00', laneKey: undefined }),
    });

    expect(spans(review)).toEqual([
      [at('08:00').toISOString(), at('12:00').toISOString(), undefined],
      [at('09:00').toISOString(), at('10:00').toISOString(), 'ABC-1'],
    ]);
  });
});

describe('reviewDay over rows the reviewer pinned before the merge cut the band differently', () => {
  const laneKey = 'repo:/home/human/dev/app-a';
  const band = (options: { from: string; to: string; standInId: string }): UnnamedProposal => {
    const observedMs = at(options.to).getTime() - at(options.from).getTime();

    return {
      id: `unnamed:${laneKey}@${at(options.from).toISOString()}`,
      standInId: options.standInId,
      from: at(options.from),
      to: at(options.to),
      durationMs: observedMs,
      observedMs,
      laneKey,
      description: 'unattributed activity',
      confidence: 'likely',
      evidence: [],
      state: 'suggested',
    };
  };
  const inLane = (row: WorklogProposal): WorklogProposal => ({ ...row, laneKey });

  const before = dayRows({ proposals: [], unnamed: [band({ from: '07:15', to: '10:15', standInId: 'journey' })] });
  const split = splitRow({ edits: EMPTY_DAY_REVIEW_EDITS, row: reviewDay({ rows: before }).rows[0]!, at: at('08:00') });
  const [left, right] = reviewDay({ rows: before, edits: split }).rows;
  const named = setRowIssue({ edits: split, row: left!, issueKey: 'APP-1' });
  const edits = setRowIssue({ edits: named, row: right!, issueKey: 'APP-2' });

  const warningKinds = (review: DayReview) => review.check.warnings.map((warning) => warning.kind);

  it('shows only the pinned rows where a branch switch now cuts a second stand-in band under them', () => {
    const after = dayRows({
      proposals: [],
      unnamed: [
        band({ from: '07:15', to: '07:45', standInId: 'journey' }),
        band({ from: '07:45', to: '09:30', standInId: 'navigation' }),
        band({ from: '09:30', to: '10:15', standInId: 'journey' }),
      ],
    });
    const review = reviewDay({ rows: after, edits });

    expect(review.rows.map((row) => row.issueKey)).toEqual(['APP-1', 'APP-2']);
    expect(warningKinds(review)).not.toContain('edited-row-drift');
    expect(warningKinds(review)).not.toContain('stale-edit');
  });

  it('raises no overlap for a band a rule now names inside the pinned rows', () => {
    const after = dayRows({
      proposals: [inLane(proposal({ issueKey: 'ABC-3', from: '07:45', to: '09:30', minutes: 105 }))],
      unnamed: [
        band({ from: '07:15', to: '07:45', standInId: 'journey' }),
        band({ from: '09:30', to: '10:15', standInId: 'journey' }),
      ],
    });
    const review = reviewDay({ rows: after, edits });

    expect(review.rows.map((row) => row.issueKey)).toEqual(['APP-1', 'APP-2']);
    expect(warningKinds(review)).not.toContain('rows-overlap');
    expect(review.unreconciledMs).toBe(0);
  });

  it('still shows and warns about a band whose evidence runs on past the pinned rows', () => {
    const after = dayRows({
      proposals: [inLane(proposal({ issueKey: 'ABC-3', from: '07:45', to: '11:00', minutes: 195 }))],
      unnamed: [band({ from: '07:15', to: '07:45', standInId: 'journey' })],
    });
    const review = reviewDay({ rows: after, edits });

    expect(review.rows.map((row) => row.issueKey)).toEqual(['APP-1', 'ABC-3', 'APP-2']);
    expect(warningKinds(review)).toContain('rows-overlap');
  });
});

describe('reviewDay, a row the reviewer resized', () => {
  const laned = (options: { issueKey: string; from: string; to: string; minutes?: number }) => ({
    ...proposal(options),
    laneKey: 'lane:a',
  });
  const night = laned({ issueKey: 'ABC-1', from: '01:30', to: '10:45', minutes: 9 * 60 + 15 });
  const spans = (review: DayReview) =>
    review.rows.map((row) => [row.from.toISOString(), row.to.toISOString(), row.issueKey ?? '']);

  it('does not propose the stretch cut off its start again', () => {
    const rows = dayRows({ proposals: [night] });
    const edits = setRowRange({
      edits: EMPTY_DAY_REVIEW_EDITS,
      row: reviewDay({ rows }).rows[0]!,
      from: at('09:30'),
      to: at('10:45'),
    });

    expect(spans(reviewDay({ rows, edits }))).toEqual([
      [at('09:30').toISOString(), at('10:45').toISOString(), 'ABC-1'],
    ]);
  });

  it('does not propose the stretch cut off a start dragged before the cut was stored', () => {
    const rows = dayRows({ proposals: [night] });
    const edits = setRowRange({
      edits: EMPTY_DAY_REVIEW_EDITS,
      row: reviewDay({ rows }).rows[0]!,
      from: at('09:30'),
      to: at('10:45'),
    });
    const stored = { ...edits, pinned: edits.pinned.map(({ cutAwayMs: _cut, ...pin }) => pin) };

    expect(spans(reviewDay({ rows, edits: stored }))).toEqual([
      [at('09:30').toISOString(), at('10:45').toISOString(), 'ABC-1'],
    ]);
  });

  it('does not propose the stretch cut off its end again but draws what the band grew since', () => {
    const edits = setRowRange({
      edits: EMPTY_DAY_REVIEW_EDITS,
      row: reviewDay({ rows: dayRows({ proposals: [night] }) }).rows[0]!,
      from: at('01:30'),
      to: at('09:00'),
    });
    const grown = dayRows({ proposals: [{ ...night, to: at('12:00') }] });

    expect(spans(reviewDay({ rows: dayRows({ proposals: [night] }), edits }))).toEqual([
      [at('01:30').toISOString(), at('09:00').toISOString(), 'ABC-1'],
    ]);
    expect(spans(reviewDay({ rows: grown, edits }))).toEqual([
      [at('01:30').toISOString(), at('09:00').toISOString(), 'ABC-1'],
      [at('10:45').toISOString(), at('12:00').toISOString(), ''],
    ]);
  });

  it('books the span it was given, beside a sibling session on the same ticket', () => {
    const rows = dayRows({
      proposals: [
        laned({ issueKey: 'ABC-1', from: '12:45', to: '14:00', minutes: 60 }),
        laned({ issueKey: 'ABC-1', from: '14:00', to: '15:00', minutes: 15 }),
      ],
    });
    const row = reviewDay({ rows }).rows.find((entry) => entry.from.getTime() === at('12:45').getTime())!;
    const edits = setRowRange({ edits: EMPTY_DAY_REVIEW_EDITS, row, from: at('12:45'), to: at('14:45') });
    const kept = reviewDay({ rows, edits }).rows.find((entry) => entry.from.getTime() === at('12:45').getTime());

    expect(kept?.to.toISOString()).toBe(at('14:45').toISOString());
    expect(kept?.durationMs).toBe(2 * 60 * MINUTE);
  });
});
