/** Clean tick step (1, 2 or 5 × 10^k, never under 1) giving about four intervals. */
export function niceStep(max: number) {
  const raw = Math.max(max, 1) / 4
  const pow = 10 ** Math.floor(Math.log10(raw))
  const m = raw / pow
  return Math.max(1, (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * pow)
}

/** Ticks from zero to the first one that is not under `max`. */
export function axisTicks(max: number): number[] {
  const step = niceStep(max)
  return Array.from({ length: Math.ceil(Math.max(max, 1) / step) + 1 }, (_, i) => i * step)
}

/** One label out of how many, to write at most `limit` of them under `count` columns. */
export const labelStep = (count: number, limit: number) => Math.max(1, Math.ceil(count / limit))
