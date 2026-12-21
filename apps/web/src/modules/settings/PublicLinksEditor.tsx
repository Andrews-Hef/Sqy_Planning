import type { PublicLink } from '@rassemble/shared'
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react'
import { useId } from 'react'
import { Button, IconButton } from '../../components/ui/Button'
import { Input } from '../../components/ui/Field'
import { LIMITS, linkError, moveItem, newLink, type LinkDraft } from './publicPageForm'

/** Buttons of the public page: add, rename, reorder, remove. */
export function PublicLinksEditor({ links, onChange }: { links: LinkDraft[]; onChange: (links: LinkDraft[]) => void }) {
  return (
    <fieldset className="rounded-xl border border-line p-4">
      <legend className="px-1 text-sm font-semibold">Liens vers d’autres sites</legend>
      {links.length > 0 && (
        <ul className="mb-3 space-y-4">
          {links.map((l, i) => (
            <LinkRow
              key={l.key}
              link={l}
              index={i}
              last={i === links.length - 1}
              onChange={(patch) => onChange(links.map((x) => (x.key === l.key ? { ...x, ...patch } : x)))}
              onMove={(direction) => onChange(moveItem(links, i, direction))}
              onRemove={() => onChange(links.filter((x) => x.key !== l.key))}
            />
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="secondary" size="sm" disabled={links.length >= LIMITS.links} onClick={() => onChange([...links, newLink()])}>
          <Plus className="size-4" /> Ajouter un lien
        </Button>
        <span className="text-xs text-ink-soft">{LIMITS.links} liens au plus.</span>
      </div>
    </fieldset>
  )
}

interface RowProps {
  link: PublicLink
  index: number
  last: boolean
  onChange: (patch: Partial<PublicLink>) => void
  onMove: (direction: -1 | 1) => void
  onRemove: () => void
}

function LinkRow({ link, index, last, onChange, onMove, onRemove }: RowProps) {
  const errorId = useId()
  const error = linkError(link)
  const name = link.label.trim() || `lien ${index + 1}`
  const invalid = { 'aria-invalid': !!error, 'aria-describedby': error ? errorId : undefined }

  return (
    <li className="grid gap-2 sm:grid-cols-[1fr_1.5fr_auto]">
      <Input aria-label={`Nom du lien ${index + 1}`} {...invalid} value={link.label} onChange={(e) => onChange({ label: e.target.value })} maxLength={LIMITS.label} placeholder="Nom du bouton" />
      <Input type="url" aria-label={`Adresse du lien ${index + 1}`} {...invalid} value={link.url} onChange={(e) => onChange({ url: e.target.value })} maxLength={LIMITS.url} placeholder="https://…" />
      <div className="flex items-center justify-end">
        <IconButton aria-label={`Monter « ${name} »`} disabled={index === 0} onClick={() => onMove(-1)}>
          <ArrowUp className="size-4" />
        </IconButton>
        <IconButton aria-label={`Descendre « ${name} »`} disabled={last} onClick={() => onMove(1)}>
          <ArrowDown className="size-4" />
        </IconButton>
        <IconButton aria-label={`Retirer « ${name} »`} onClick={onRemove}>
          <Trash2 className="size-4" />
        </IconButton>
      </div>
      {error && (
        <p id={errorId} className="text-xs text-red-600 sm:col-span-3">
          {error}
        </p>
      )}
    </li>
  )
}
