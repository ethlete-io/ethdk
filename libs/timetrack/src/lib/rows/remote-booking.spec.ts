import { describe, expect, it } from 'vitest';
import { bookedSpanMs, remoteBookingOnGrid, unbookedRemoteByRow } from './remote-booking';

const MINUTE = 60_000;
const at = (minute: number) => new Date(2026, 8, 24, 0, minute);
const span = (from: number, to: number) => ({ from: at(from), to: at(to) });
const row = (id: string, from: number, to: number, extra: { laneKey?: string; issueKey?: string } = {}) => ({
  id,
  ...span(from, to),
  ...extra,
});

const REMOTE = { drawn: [span(600, 780)], booked: [{ ...span(600, 660), laneKey: 'repo:/phone' }] };

const bookedMs = (rows: ReturnType<typeof row>[], remote = REMOTE) => {
  const unbooked = unbookedRemoteByRow({ rows, remote });

  return rows.map((entry, index) => bookedSpanMs(entry, unbooked[index]) / MINUTE);
};

describe('unbookedRemoteByRow', () => {
  it('books the allowance only on the row in the lane of the prompt that bought it', () => {
    const rows = [
      row('desk', 600, 780, { laneKey: 'repo:/desk', issueKey: 'ET-1' }),
      row('phone', 600, 780, { laneKey: 'repo:/phone', issueKey: 'ET-2' }),
    ];

    expect(bookedMs(rows)).toEqual([0, 60]);
  });

  it('clips a booked part to its lane row when it overlaps only part of the window', () => {
    const rows = [
      row('desk', 600, 780, { laneKey: 'repo:/desk', issueKey: 'ET-1' }),
      row('phone', 630, 780, { laneKey: 'repo:/phone', issueKey: 'ET-2' }),
    ];

    expect(bookedMs(rows)).toEqual([0, 30]);
  });

  it('books it on one row when no row is in that lane: a named one, then the lowest lane key', () => {
    const rows = [
      row('unnamed', 600, 780, { laneKey: 'repo:/a' }),
      row('later-lane', 600, 780, { laneKey: 'repo:/c', issueKey: 'ET-3' }),
      row('first-lane', 600, 780, { laneKey: 'repo:/b', issueKey: 'ET-4' }),
    ];
    const remote = { ...REMOTE, booked: [{ ...span(600, 660), laneKey: 'repo:/gone' }] };

    expect(bookedMs(rows, remote)).toEqual([0, 0, 60]);
  });

  it('keeps the first phone quarter on its lane and falls back separately for the next two', () => {
    const rows = [
      row('owner', 795, 810, { laneKey: 'repo:/app-a', issueKey: 'ABC-1' }),
      row('short', 810, 825, { laneKey: 'repo:/app-b', issueKey: 'ABC-2' }),
      row('long', 810, 840, { laneKey: 'repo:/app-b' }),
    ];
    const remote = {
      drawn: [span(795, 840)],
      booked: [span(795, 810), span(810, 825), span(825, 840)].map((slot) => ({
        ...slot,
        laneKey: 'repo:/app-a',
      })),
    };

    expect(unbookedRemoteByRow({ rows, remote })).toEqual([[], [], [span(810, 825)]]);
    expect(bookedMs(rows, remote)).toEqual([15, 15, 15]);
  });

  it('falls back at 20:00 when the phone lane ends at the quarter boundary', () => {
    const rows = [
      row('owner', 1185, 1200, { laneKey: 'repo:/app-a', issueKey: 'ABC-1' }),
      row('next', 1200, 1215, { laneKey: 'repo:/app-b', issueKey: 'ABC-2' }),
    ];
    const remote = {
      drawn: [span(1185, 1215)],
      booked: [span(1185, 1200), span(1200, 1215)].map((slot) => ({ ...slot, laneKey: 'repo:/app-a' })),
    };

    expect(unbookedRemoteByRow({ rows, remote })).toEqual([[], []]);
    expect(bookedMs(rows, remote)).toEqual([15, 15]);
  });

  it('books it on every session row of one ticket in that lane, which share it out later', () => {
    const rows = [
      row('session-a', 600, 660, { laneKey: 'repo:/phone', issueKey: 'ET-2' }),
      row('session-b', 600, 660, { laneKey: 'repo:/phone', issueKey: 'ET-2' }),
      row('other-ticket', 600, 660, { laneKey: 'repo:/phone', issueKey: 'ET-3' }),
    ];

    expect(bookedMs(rows)).toEqual([60, 60, 0]);
  });
});

describe('remoteBookingOnGrid', () => {
  it('books the whole drawn stretch once both are on the grid', () => {
    const remote = remoteBookingOnGrid({
      drawn: [span(607, 637)],
      booked: [span(607, 622), span(622, 637)],
    });

    expect(remote.drawn).toEqual([span(600, 630)]);
    expect(remote.booked).toEqual([span(600, 615), span(615, 630)]);
  });
});
