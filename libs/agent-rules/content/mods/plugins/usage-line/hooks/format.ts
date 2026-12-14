type RateLimit = { kind: string; percentUsed: number; resetsAt?: string };

const pad = (value: number) => String(value).padStart(2, '0');

function clock(iso: string | undefined) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return ` bis ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

const percent = (limit: RateLimit | undefined) => (limit ? String(limit.percentUsed) : '?');

const CONTEXT_BUDGET_CAP = 200_000;

export function formatContext(context: { tokens?: number; window: number }) {
  if (context.tokens === undefined) return undefined;
  const budget = Math.min(context.window, CONTEXT_BUDGET_CAP);
  const percent = Math.round((context.tokens / budget) * 100);
  const mark = percent >= 95 ? '🔴' : percent >= 85 ? '🟠' : percent >= 70 ? '🟡' : '🟢';
  return `${mark} context ${Math.round(context.tokens / 1000)}k/${Math.round(budget / 1000)}k (${percent}%)`;
}

export function formatUsage(limits: RateLimit[]) {
  const fiveHour = limits.find((limit) => limit.kind === 'five_hour');
  const sevenDay = limits.find((limit) => limit.kind === 'seven_day');
  if (!fiveHour && !sevenDay) return undefined;
  return `5h ${percent(fiveHour)}%${clock(fiveHour?.resetsAt)} · Woche ${percent(sevenDay)}%`;
}

export function statusTextOf(commandText: string | null, usage: string | null) {
  if (!usage) return commandText;
  return commandText ? `${commandText} · ${usage}` : usage;
}
