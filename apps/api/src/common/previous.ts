import { isDeepStrictEqual } from 'node:util'
import { ConflictException } from '@nestjs/common'

/** Without the ids: a new choice of a list is sent without one. */
const bare = (value: unknown): unknown => JSON.parse(JSON.stringify(value ?? null, (key, v: unknown) => (key === 'id' ? undefined : v)))

const OUTDATED_FORM = 'Quelqu’un d’autre vient de modifier la même chose. Rien n’a été enregistré : copiez votre saisie si besoin, puis fermez et rouvrez ce formulaire, ou rechargez la page.'

/**
 * For a form left open while somebody else saves: it sends only what was changed in it and, in
 * `previous`, what each of these fields held when it opened. Refused when one of them holds something
 * else by now; changes to other fields are both kept. A field that already holds what is sent is fine:
 * the first answer was lost and the form is sent again. `current` is what the API sends to the screens,
 * read under a lock. Without `previous` (a script, « Enregistrer comme modèle »), the write replaces.
 * `message`: for a decision taken on what was read, which is not a form.
 */
export function checkPrevious({ previous, ...sent }: { previous?: object }, current: object, message = OUTDATED_FORM) {
  const now = JSON.parse(JSON.stringify(current)) as Record<string, unknown>
  const next = sent as Record<string, unknown>
  const outdated = Object.entries(previous ?? {}).some(
    ([field, value]) => !isDeepStrictEqual(value ?? null, now[field] ?? null) && !(next[field] !== undefined && isDeepStrictEqual(bare(next[field]), bare(now[field]))),
  )
  if (outdated) throw new ConflictException(message)
}
