const utc = new Intl.DateTimeFormat("en-US-u-ca-persian-nu-latn", {
  year: "numeric",
  month: "numeric",
  day: "numeric",
  timeZone: "UTC",
});
export const months =
  "فروردین اردیبهشت خرداد تیر مرداد شهریور مهر آبان آذر دی بهمن اسفند".split(
    " ",
  );
export const fa = (n) => BigInt(n).toLocaleString("fa-IR");
export const digits = (s) =>
  String(s)
    .replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 1776))
    .replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 1632));
export function parts(date, fmt = utc) {
  const obj = Object.fromEntries(
    fmt.formatToParts(date).map((p) => [p.type, +p.value]),
  );
  return [obj.year, obj.month, obj.day];
}
export const today = () =>
  parts(
    new Date(),
    new Intl.DateTimeFormat("en-US-u-ca-persian-nu-latn", {
      year: "numeric",
      month: "numeric",
      day: "numeric",
      timeZone: "Asia/Tehran",
    }),
  );
const starts = new Map(),
  dayMs = 86400000;
function start(y) {
  if (!starts.has(y)) {
    const guess = Date.UTC(y + 621, 2, 23),
      [, , day] = parts(guess);
    starts.set(y, guess - (day - 1) * dayMs);
  }
  return starts.get(y);
}
export const length = (y, m) =>
  m < 7 ? 31 : m < 12 ? 30 : (start(y + 1) - start(y)) / dayMs - 336;
export const key = ([y, m, d]) =>
  [y, String(m).padStart(2, "0"), String(d).padStart(2, "0")].join("/");
export function due(plan, i) {
  const [y, m, d] = plan.first.split("/").map(Number),
    idx = m - 1 + i * plan.interval;
  const year = y + Math.floor(idx / 12),
    month = (idx % 12) + 1;
  return [year, month, Math.min(d, length(year, month))];
}
export function greg([y, m, d]) {
  const days = m <= 7 ? (m - 1) * 31 : 186 + (m - 7) * 30;
  return new Date(start(y) + (days + d - 1) * dayMs).toISOString().slice(0, 10);
}
