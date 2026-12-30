import type { SongSection, SongSectionType } from '@rassemble/shared'
import { ArrowDown, ArrowUp, ClipboardPaste, Copy, Plus, Trash2 } from 'lucide-react'
import { useId, useRef, useState } from 'react'
import { Button, IconButton } from '../../components/ui/Button'
import { Input, Select, Textarea } from '../../components/ui/Field'
import { plural } from '../../lib/format'
import { hasText, parseLyrics, SECTION_TYPES, sectionLabel, toDraft, type DraftSection } from './songText'

const REPEATS = [1, 2, 3, 4]

/** Larger touch targets on phones. */
const ACTION = 'size-10 sm:size-8'

export function SongSectionsEditor({ sections, onChange }: { sections: DraftSection[]; onChange: (next: DraftSection[]) => void }) {
  const addRef = useRef<HTMLDivElement>(null)
  const [pasting, setPasting] = useState(false)

  const update = (key: string, patch: Partial<SongSection>) => onChange(sections.map((s) => (s.key === key ? { ...s, ...patch } : s)))
  const move = (i: number, dir: -1 | 1) => {
    const next = [...sections]
    ;[next[i], next[i + dir]] = [next[i + dir], next[i]]
    onChange(next)
  }
  const duplicate = (i: number) => onChange([...sections.slice(0, i + 1), toDraft(sections[i]), ...sections.slice(i + 1)])
  const remove = (i: number) => {
    onChange(sections.filter((_, j) => j !== i))
    addRef.current?.querySelector('button')?.focus()
  }
  const add = () => {
    // Suggest the next verse number after the last numbered verse.
    const verses = sections.filter((s) => s.type === 'couplet' && s.number)
    const number = verses.length ? Math.max(...verses.map((s) => s.number!)) + 1 : undefined
    onChange([...sections, toDraft({ type: 'couplet', ...(number && { number }), text: '' })])
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-medium">Paroles</h3>
        <Button variant="secondary" size="sm" onClick={() => setPasting((p) => !p)} aria-expanded={pasting}>
          <ClipboardPaste className="size-4" /> Coller les paroles
        </Button>
      </div>

      {pasting && (
        <PastePanel
          hasSections={sections.some(hasText)}
          onSplit={(parsed, mode) => {
            const drafts = parsed.map(toDraft)
            onChange(mode === 'append' ? [...sections.filter(hasText), ...drafts] : drafts)
            setPasting(false)
          }}
          onCancel={() => setPasting(false)}
        />
      )}

      {sections.length === 0 && <p className="rounded-xl border border-dashed border-line px-3 py-4 text-center text-sm text-ink-soft">Aucune section.</p>}

      <ol className="space-y-3">
        {sections.map((s, i) => (
          <SectionRow
            key={s.key}
            section={s}
            index={i}
            count={sections.length}
            onChange={(patch) => update(s.key, patch)}
            onMove={(dir) => move(i, dir)}
            onDuplicate={() => duplicate(i)}
            onRemove={() => remove(i)}
          />
        ))}
      </ol>

      <div ref={addRef}>
        <Button variant="secondary" size="sm" onClick={add}>
          <Plus className="size-4" /> Ajouter une section
        </Button>
      </div>
    </div>
  )
}

function SectionRow({
  section,
  index,
  count,
  onChange,
  onMove,
  onDuplicate,
  onRemove,
}: {
  section: DraftSection
  index: number
  count: number
  onChange: (patch: Partial<SongSection>) => void
  onMove: (dir: -1 | 1) => void
  onDuplicate: () => void
  onRemove: () => void
}) {
  const id = useId()
  const name = `« ${sectionLabel(section)} » (section ${index + 1})`
  return (
    <li className="rounded-2xl border border-line bg-(--accent)/5 p-3">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <Select aria-label={`Type de la section ${index + 1}`} value={section.type} onChange={(e) => onChange({ type: e.target.value as SongSectionType })} className="w-auto bg-white">
          {SECTION_TYPES.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </Select>
        <Input
          aria-label={`Numéro de la section ${index + 1} (facultatif)`}
          placeholder="N°"
          type="number"
          inputMode="numeric"
          min={1}
          max={99}
          value={section.number ?? ''}
          onChange={(e) => {
            const n = Math.trunc(Number(e.target.value))
            onChange({ number: n >= 1 && n <= 99 ? n : undefined })
          }}
          className="w-20 bg-white"
        />
        <Select
          aria-label={`Répétition de la section ${index + 1}`}
          value={section.repeat ?? 1}
          onChange={(e) => onChange({ repeat: Number(e.target.value) > 1 ? Number(e.target.value) : undefined })}
          className="w-auto bg-white"
        >
          {REPEATS.includes(section.repeat ?? 1) ? null : <option value={section.repeat}>x{section.repeat}</option>}
          {REPEATS.map((n) => (
            <option key={n} value={n}>
              {n === 1 ? 'Une fois' : `x${n}`}
            </option>
          ))}
        </Select>
        <div className="ml-auto flex items-center">
          <IconButton className={ACTION} aria-label={`Monter ${name}`} disabled={index === 0} onClick={() => onMove(-1)}>
            <ArrowUp className="size-4" />
          </IconButton>
          <IconButton className={ACTION} aria-label={`Descendre ${name}`} disabled={index === count - 1} onClick={() => onMove(1)}>
            <ArrowDown className="size-4" />
          </IconButton>
          <IconButton className={ACTION} aria-label={`Dupliquer ${name}`} onClick={onDuplicate}>
            <Copy className="size-4" />
          </IconButton>
          <IconButton className={`${ACTION} hover:text-red-600`} aria-label={`Supprimer ${name}`} onClick={onRemove}>
            <Trash2 className="size-4" />
          </IconButton>
        </div>
      </div>
      <label htmlFor={id} className="sr-only">
        Texte de {name}
      </label>
      <Textarea id={id} rows={Math.min(10, Math.max(3, section.text.split('\n').length + 1))} value={section.text} onChange={(e) => onChange({ text: e.target.value })} maxLength={20_000} className="bg-white" />
    </li>
  )
}

function PastePanel({ hasSections, onSplit, onCancel }: { hasSections: boolean; onSplit: (sections: SongSection[], mode: 'replace' | 'append') => void; onCancel: () => void }) {
  const [text, setText] = useState('')
  const id = useId()
  const parsed = text.trim() ? parseLyrics(text) : []
  const split = (mode: 'replace' | 'append') => parsed.length && onSplit(parsed, mode)

  return (
    <div className="space-y-2 rounded-2xl border border-(--accent)/30 bg-(--accent)/5 p-3">
      <label htmlFor={id} className="block text-sm text-ink-soft">
        Collez les paroles. Elles seront découpées aux lignes vides ; les titres comme « Refrain » ou « Couplet 2 » donnent le type de section. Vous pourrez tout corriger avant d’enregistrer.
      </label>
      <Textarea id={id} autoFocus rows={8} value={text} onChange={(e) => setText(e.target.value)} maxLength={20_000} className="bg-white" />
      <div className="flex flex-wrap items-center justify-end gap-2">
        {parsed.length > 0 && (
          <span className="mr-auto text-xs text-ink-soft" role="status">
            {plural(parsed.length, 'section trouvée', 'sections trouvées')}
          </span>
        )}
        <Button variant="ghost" size="sm" onClick={onCancel}>
          Annuler
        </Button>
        {hasSections && (
          <Button variant="secondary" size="sm" disabled={!parsed.length} onClick={() => split('append')}>
            Ajouter à la suite
          </Button>
        )}
        <Button size="sm" disabled={!parsed.length} onClick={() => split('replace')}>
          {hasSections ? 'Remplacer les sections' : 'Découper en sections'}
        </Button>
      </div>
    </div>
  )
}
