import { BadRequestException } from '@nestjs/common'
import { IsUrl, isURL } from 'class-validator'

type Protocol = 'http' | 'https'

/** Only these protocols (no javascript:, no data:), a real host, and no "https://known-site@other-site". */
const options = (protocols: Protocol[]) => ({ protocols, require_protocol: true, require_tld: true, disallow_auth: true })
const message = (protocols: Protocol[]) => `Le lien doit être une adresse ${protocols.map((p) => `${p}://`).join(' ou ')}.`

/** Address of another site, shown as a link. One rule and one message for every such field. */
export const IsWebLink = (...protocols: Protocol[]) => IsUrl(options(protocols), { message: message(protocols) })

/**
 * Same rule, for a field that was free text before: an old value sent back unchanged is accepted, so
 * the other fields can still be saved. Undefined: not sent. Empty: the link is removed.
 */
export function checkNewLink(link: string | undefined, saved: string, ...protocols: Protocol[]) {
  if (link && link !== saved && !isURL(link, options(protocols))) throw new BadRequestException(message(protocols))
}

/** Same rule for a list of named links, saved together: an address already in the list is accepted. The refusal names the link. */
export function checkNewLinks(links: { label: string; url: string }[], saved: { url: string }[], ...protocols: Protocol[]) {
  const known = new Set(saved.map((l) => l.url))
  const wrong = links.find((l) => !known.has(l.url) && !isURL(l.url, options(protocols)))
  if (wrong) throw new BadRequestException(`« ${wrong.label} » : ${message(protocols)}`)
}
