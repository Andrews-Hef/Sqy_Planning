import { ConflictException } from '@nestjs/common'
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator'

/** One step up or down a list. */
export class MoveDto {
  @IsIn([-1, 1]) direction: -1 | 1
  /** The neighbour to go past, as the screen showed it: sent twice, the move happens once. */
  @IsOptional() @IsString() @MaxLength(64) past?: string
}

/** The list once `id` has moved, or `list` itself when there is nothing to do. `id` must be in it. */
export function moved<T extends { id: string }>(list: T[], id: string, { direction, past }: MoveDto): T[] {
  const from = list.findIndex((x) => x.id === id)
  const to = past === undefined ? from + direction : list.findIndex((x) => x.id === past)
  if (past !== undefined && to < 0) throw new ConflictException('L’ordre a changé : l’élément voisin vient d’être supprimé. Rien n’a été déplacé : regardez le nouvel ordre, puis recommencez.')
  // At either end, or already on the other side.
  if (to < 0 || to >= list.length || (to - from) * direction <= 0) return list
  return list.toSpliced(from, 1).toSpliced(to, 0, list[from])
}
