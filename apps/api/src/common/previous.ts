import { isDeepStrictEqual } from 'node:util'
import { ConflictException } from '@nestjs/common'

/**
 * For a form left open while somebody else saves: it sends only what was changed in it and, in
 * `previous`, what each of these fields held when it opened. Refused when one of them holds something
 * else by now; changes to other fields are both kept. `current` is what the API sends to the screens,
 * read under a lock. Without `previous` (a script, « Enregistrer comme modèle »), the write replaces.
 */
export function checkPrevious(previous: object | undefined, current: object) {
  const now = JSON.parse(JSON.stringify(current)) as Record<string, unknown>
  const outdated = Object.entries(previous ?? {}).some(([field, value]) => !isDeepStrictEqual(value ?? null, now[field] ?? null))
  if (outdated) throw new ConflictException('Quelqu’un d’autre vient de modifier la même chose. Rien n’a été enregistré : copiez votre saisie si besoin, puis fermez et rouvrez ce formulaire, ou rechargez la page.')
}
