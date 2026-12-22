import 'reflect-metadata'
import type { Type } from '@nestjs/common'
import { MODULE_METADATA } from '@nestjs/common/constants'

/** Every controller the application really registers, found from AppModule. */
export function controllersOf(module: unknown, seen = new Set<unknown>()): Type[] {
  if (!module || seen.has(module)) return []
  seen.add(module)
  // forRoot() modules are objects: { module, imports, controllers }.
  const dynamic = typeof module === 'object' ? (module as { module: Type; imports?: unknown[]; controllers?: Type[] }) : undefined
  const target = dynamic?.module ?? (module as Type)
  const imports: unknown[] = [...(Reflect.getMetadata(MODULE_METADATA.IMPORTS, target) ?? []), ...(dynamic?.imports ?? [])]
  const own: Type[] = [...(Reflect.getMetadata(MODULE_METADATA.CONTROLLERS, target) ?? []), ...(dynamic?.controllers ?? [])]
  return [...own, ...imports.flatMap((m) => controllersOf(m, seen))]
}
