export const WINDOWS = [8, 13, 19] as const;
export type WindowStat = { hour: number; wins: number; losses: number };
function parts(date: Date, timeZone: string) {
  const values = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(date)
      .map((p) => [p.type, p.value]),
  );
  return {
    year: Number(values.year),
    month: Number(values.month),
    day: Number(values.day),
    hour: Number(values.hour),
    minute: Number(values.minute),
  };
}
export function localDate(date: Date, timezone: string) {
  const p = parts(date, timezone);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}
function localHourUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  timezone: string,
) {
  const target = Date.UTC(year, month - 1, day, hour);
  let guess = target;
  for (let i = 0; i < 4; i++) {
    const p = parts(new Date(guess), timezone);
    const represented = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
    guess += target - represented;
  }
  const p = parts(new Date(guess), timezone);
  return p.year === year &&
    p.month === month &&
    p.day === day &&
    p.hour === hour
    ? new Date(guess)
    : null;
}
export function nextSlot(
  timezone: string,
  hour: number,
  now = new Date(),
  leadMinutes = 60,
) {
  const p = parts(now, timezone);
  for (let i = 0; i < 4; i++) {
    const day = new Date(Date.UTC(p.year, p.month - 1, p.day + i));
    const candidate = localHourUtc(
      day.getUTCFullYear(),
      day.getUTCMonth() + 1,
      day.getUTCDate(),
      hour,
      timezone,
    );
    if (candidate && candidate.getTime() > now.getTime() + leadMinutes * 60000)
      return candidate;
  }
  throw new Error("Could not find a valid future audience-local slot");
}
export function observedWindow(date: Date, timezone: string) {
  const local = parts(date, timezone),
    minutes = local.hour * 60 + local.minute;
  const nearest = [...WINDOWS].sort(
    (a, b) => Math.abs(minutes - a * 60) - Math.abs(minutes - b * 60),
  )[0];
  return Math.abs(minutes - nearest * 60) <= 90 ? nearest : null;
}
function gamma(k: number): number {
  if (k < 1) return gamma(k + 1) * Math.pow(Math.random(), 1 / k);
  const d = k - 1 / 3,
    c = 1 / Math.sqrt(9 * d);
  for (;;) {
    const u = Math.max(Number.MIN_VALUE, Math.random()),
      v = Math.random(),
      x = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v),
      base = 1 + c * x;
    if (base <= 0) continue;
    const y = base ** 3,
      r = Math.random();
    if (
      r < 1 - 0.0331 * x ** 4 ||
      Math.log(Math.max(r, Number.MIN_VALUE)) <
        0.5 * x * x + d * (1 - y + Math.log(y))
    )
      return d * y;
  }
}
export function beta(wins: number, losses: number) {
  const a = gamma(2 + wins),
    b = gamma(2 + losses);
  return a / (a + b);
}
export function recommendWindow(
  stats: WindowStat[],
  maturePosts: number,
  ordinal: number,
) {
  if (
    maturePosts < 20 ||
    stats.reduce((sum, s) => sum + s.wins + s.losses, 0) < 9
  )
    return {
      hour: WINDOWS[ordinal % WINDOWS.length],
      reason: "Cold-start balanced rotation",
      exploration: true,
      confidence: "Insufficient mature account data",
    };
  if (Math.random() < 0.2)
    return {
      hour: WINDOWS[Math.floor(Math.random() * WINDOWS.length)],
      reason: "Exploration slot",
      exploration: true,
      confidence: "Exploratory assignment",
    };
  const winner = WINDOWS.map((hour) => {
    const s = stats.find((x) => x.hour === hour);
    return { hour, score: beta(s?.wins ?? 0, s?.losses ?? 0) };
  }).sort((a, b) => b.score - a.score)[0];
  return {
    hour: winner.hour,
    reason: "Account-relative Thompson sampling; pooled time windows",
    exploration: false,
    confidence: "Observational evidence; not a causal timing guarantee",
  };
}
