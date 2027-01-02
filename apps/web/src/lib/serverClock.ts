/** The server's clock, learnt from the Date header of its answers: a phone may be minutes off. */
let offset = 0

export function noteServerDate(header: string | null | undefined, received = Date.now()) {
  const sent = header ? Date.parse(header) : NaN
  // The header has no fraction of a second: half of one, on average.
  if (!Number.isNaN(sent)) offset = sent + 500 - received
}

export const serverNow = (local = Date.now()) => local + offset
