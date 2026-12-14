import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// @ts-expect-error TS7016: the skill script is plain .mjs shipped without declarations
import { formatStatus, limitStatus, parseRateLimitLine } from '../../content/skills/codex-subagent/codex-limit.mjs';

const line =
  '{"timestamp":"2026-11-26T23:05:10.437Z","ordinal":140,"type":"event_msg","payload":{"type":"token_count","info":null,"rate_limits":{"limit_id":"codex","limit_name":null,"primary":{"used_percent":100.0,"window_minutes":300,"resets_at":1795744510},"secondary":{"used_percent":28.0,"window_minutes":10080,"resets_at":1795843256},"credits":{"has_credits":false,"unlimited":false,"balance":null},"plan_type":"team"}}}';
const beforeReset = Date.parse('2026-11-27T00:35:00.000Z');
const afterReset = 1_795_744_511_000;

describe('codex-limit', () => {
  it('reads the windows out of a real rollout token_count line', () => {
    const sample = parseRateLimitLine(line);
    expect(sample?.primary.used_percent).toBe(100);
    expect(sample?.secondary.resets_at).toBe(1795843256);
  });

  it('ignores lines without codex rate limits', () => {
    expect(parseRateLimitLine('{"type":"event_msg"}')).toBeUndefined();
    expect(parseRateLimitLine('{"rate_limits": broken')).toBeUndefined();
    expect(parseRateLimitLine(line.replace('"limit_id":"codex"', '"limit_id":"other"'))).toBeUndefined();
  });

  it('is exhausted while the 5h window is full, with the week left', () => {
    const status = limitStatus(parseRateLimitLine(line), beforeReset);
    expect(status?.exhausted).toBe(true);
    expect(status?.fiveHour?.leftPercent).toBe(0);
    expect(status?.week?.leftPercent).toBe(72);
    expect(formatStatus(status as never, beforeReset)).toContain('verdict: exhausted');
  });

  it('counts a window past its reset as full again', () => {
    const status = limitStatus(parseRateLimitLine(line), afterReset);
    expect(status?.exhausted).toBe(false);
    expect(status?.fiveHour?.leftPercent).toBe(100);
    expect(formatStatus(status as never, afterReset)).toContain('verdict: ok');
  });

  it('reports the B1110 preflight as exhausted with 5% of the 5h window left', () => {
    const preflightLine = readFileSync(join(__dirname, 'codex-limit-b1110.jsonl'), 'utf8');
    const preflightAt = Date.parse('2026-12-01T23:14:06.993Z');
    const status = limitStatus(parseRateLimitLine(preflightLine), preflightAt);

    expect(status?.fiveHour?.leftPercent).toBe(5);
    expect(status?.week?.leftPercent).toBe(85);
    expect(status?.exhausted).toBe(true);
    expect(formatStatus(status as never, preflightAt)).toContain('verdict: exhausted');
  });

  // B1695: the week window was reset early on 14.12.; the last sample before it still said 100 % used.
  it('treats the B1695 sample from 11.12. as unknown on 15.12., not exhausted', () => {
    const staleLine = readFileSync(join(__dirname, 'codex-limit-b1695.jsonl'), 'utf8');
    const checkedAt = Date.parse('2026-12-14T23:09:00.000Z');
    const status = limitStatus(parseRateLimitLine(staleLine), checkedAt);

    expect(status?.week?.leftPercent).toBe(0);
    expect(status?.stale).toBe(true);
    expect(status?.exhausted).toBe(false);
    expect(formatStatus(status as never, checkedAt)).toContain('treat Codex as available');
  });
});
