import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react'
import { useId } from 'react'
import { Button, IconButton } from './Button'
import { Input } from './Field'
import { linkError, moveItem, newLink, type LinkDraft, type NamedLink } from '../../lib/links'

/** Same lengths as the API, for every list of links. */
const LENGTHS = { label: 60, url: 500 } as const

interface Props {
  legend: string
  links: LinkDraft[]
  onChange: (links: LinkDraft[]) => void
  max: number
  /** Example of a name. */
  placeholder: string
  /** Refuse http:// addresses. */
  httpsOnly?: boolean
}

/** A list of links: add, rename, reorder, remove. */
export function LinksEditor({ legend, links, onChange, max, placeholder, httpsOnly = false }: Props) {
  return (
    <fieldset className="rounded-2xl border border-line p-4">
      <legend className="px-1 text-sm font-semibold">{legend}</legend>
      {links.length > 0 && (
        <ul className="mb-3 space-y-4">
          {links.map((l, i) => (
            <LinkRow
              key={l.key}
              link={l}
              placeholder={placeholder}
              error={linkError(l, httpsOnly)}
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
        <Button variant="secondary" size="sm" disabled={links.length >= max} onClick={() => onChange([...links, newLink()])}>
          <Plus className="size-4" /> Ajouter un lien
        </Button>
        <span className="text-xs text-ink-soft">{max} liens au plus.</span>
      </div>
    </fieldset>
  )
}

interface RowProps {
  link: NamedLink
  placeholder: string
  error?: string
  index: number
  last: boolean
  onChange: (patch: Partial<NamedLink>) => void
  onMove: (direction: -1 | 1) => void
  onRemove: () => void
}

function LinkRow({ link, placeholder, error, index, last, onChange, onMove, onRemove }: RowProps) {
  const errorId = useId()
  const name = link.label.trim() || `lien ${index + 1}`
  const invalid = { 'aria-invalid': !!error, 'aria-describedby': error ? errorId : undefined }

  return (
    <li className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1.5fr_auto]">
      <Input aria-label={`Nom du lien ${index + 1}`} {...invalid} value={link.label} onChange={(e) => onChange({ label: e.target.value })} maxLength={LENGTHS.label} placeholder={placeholder} />
      <Input type="url" aria-label={`Adresse du lien ${index + 1}`} {...invalid} value={link.url} onChange={(e) => onChange({ url: e.target.value })} maxLength={LENGTHS.url} placeholder="https://…" />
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
