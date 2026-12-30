/** Nest's default JSON limit applies to the whole UTF-8 request, not each individual field. */
export function exceedsRequestSize(body: unknown) {
  return new TextEncoder().encode(JSON.stringify(body)).length > 100 * 1024
}
