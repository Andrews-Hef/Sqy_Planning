import { EyeOff } from 'lucide-react'

/** In « Voir comme », in place of what stays private: an empty list would be false. */
export function Masked() {
  return (
    <p className="flex items-center gap-2 text-sm text-ink-soft">
      <EyeOff className="size-4 shrink-0" aria-hidden /> Masqué dans ce mode
    </p>
  )
}
