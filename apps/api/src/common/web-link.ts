import { IsUrl } from 'class-validator'

/**
 * Address of another site, shown as a link: only these protocols (no javascript:, no data:), a real
 * host, and no "https://known-site@other-site". One rule and one message for every such field.
 */
export const IsWebLink = (...protocols: ('http' | 'https')[]) =>
  IsUrl(
    { protocols, require_protocol: true, require_tld: true, disallow_auth: true },
    { message: `Le lien doit être une adresse ${protocols.map((p) => `${p}://`).join(' ou ')}.` },
  )
