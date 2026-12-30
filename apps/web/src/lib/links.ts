/** Lists of links typed in a form: a name and an address each (public page, songs). */
export interface NamedLink {
  label: string
  url: string
}

/** Links carry a local key while edited, so a field keeps its focus when rows move. */
export type LinkDraft = NamedLink & { key: string }
export const newLink = (link: NamedLink = { label: '', url: '' }): LinkDraft => ({ ...link, key: crypto.randomUUID() })

/** What is sent to the API: texts trimmed, rows left entirely empty dropped. */
export const cleanLinks = (links: NamedLink[]): NamedLink[] => links.map(({ label, url }) => ({ label: label.trim(), url: url.trim() })).filter((l) => l.label || l.url)

/** Explains a problem before saving; the API checks it too. */
export function linkError({ label, url }: NamedLink, httpsOnly: boolean): string | undefined {
  if (!label.trim() && !url.trim()) return undefined
  const address = url.trim().replace(httpsOnly ? /^https:/i : /^https?:/i, '')
  if (!/^\/\/[^\s/@]+\.[^\s@/]+(?:[/?#]\S*)?$/.test(address)) return `Le lien doit être une adresse ${httpsOnly ? 'https://' : 'http:// ou https://'}`
  if (!label.trim()) return 'Donnez un nom à ce lien.'
}

/** The list with the item at `index` moved one step up (-1) or down (1). */
export function moveItem<T>(items: T[], index: number, direction: -1 | 1): T[] {
  const next = [...items]
  const [moved] = next.splice(index, 1)
  next.splice(index + direction, 0, moved)
  return next
}
