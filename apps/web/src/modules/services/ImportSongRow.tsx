import { ChevronDown, Copy } from 'lucide-react'
import { Badge } from '../../components/ui/Badge'
import { Input } from '../../components/ui/Field'
import { cn, plural } from '../../lib/format'
import type { TextEncoding } from '../../lib/textFile'
import { SongSectionsEditor } from './SongSectionsEditor'
import { splitSong, type FileDraft, type ImportCheck } from './songImport'
import { hasText, sectionLabel, toDraft } from './songText'

const ENCODING_LABEL: Record<TextEncoding, string> = { 'utf-8': 'UTF-8', 'utf-16': 'UTF-16', 'windows-1252': 'Windows-1252' }

/** One file read: include or not, title, warnings, and its sections once expanded. */
export function ImportSongRow({
  draft,
  check,
  disabled,
  expanded,
  onToggle,
  onChange,
}: {
  draft: FileDraft
  check: ImportCheck
  disabled: boolean
  expanded: boolean
  onToggle: () => void
  onChange: (patch: Partial<FileDraft>) => void
}) {
  const filled = draft.sections.filter(hasText)

  const split = (splitBlankLines: boolean) => {
    if (draft.edited && !confirm('Redécouper ce chant ? Vos corrections de sections seront perdues.')) return
    onChange({ splitBlankLines, sections: splitSong(draft.text, splitBlankLines).map(toDraft), edited: false })
  }

  return (
    <li className={cn('rounded-2xl border p-3', check.errors.length ? 'border-red-200' : check.included ? 'border-line' : 'border-line bg-(--accent)/5')}>
      <div className="flex items-start gap-3">
        <input
          type="checkbox"
          className="mt-3 size-4 shrink-0 accent-(--accent)"
          aria-label={`Importer « ${draft.title || draft.fileName} »`}
          checked={check.included}
          disabled={disabled || check.errors.length > 0}
          onChange={(e) => onChange({ include: e.target.checked })}
        />
        <div className="min-w-0 flex-1 space-y-1.5">
          <Input aria-label={`Titre du chant (${draft.fileName})`} value={draft.title} maxLength={200} disabled={disabled} onChange={(e) => onChange({ title: e.target.value })} className="font-medium" />
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-soft">
            <span className="break-all">{draft.fileName}</span>
            {draft.encoding !== 'utf-8' && <Badge>{ENCODING_LABEL[draft.encoding]}</Badge>}
          </p>
          {check.errors.map((e) => (
            <p key={e} className="text-sm text-red-700">
              {e}
            </p>
          ))}
          {check.duplicates.length > 0 && (
            <p className="flex items-start gap-1.5 text-sm text-amber-800">
              <Copy className="mt-0.5 size-3.5 shrink-0" />
              <span>
                Doublon probable : {check.duplicates.map((x) => `« ${x.title} » (${x.inLibrary ? 'bibliothèque' : 'autre fichier'})`).join(', ')}.{' '}
                {check.included ? 'Un nouveau chant sera créé quand même.' : 'Ignoré, sauf si vous cochez la case.'}
              </span>
            </p>
          )}
          {draft.mentions.length > 0 && (
            <p className="text-sm text-amber-800">Répétitions et langues non gardées, à noter au besoin : {draft.mentions.map((m) => `« ${m} »`).join(', ')}.</p>
          )}
          <button type="button" onClick={onToggle} aria-expanded={expanded} className="flex w-full items-start gap-1.5 py-1 text-left text-sm text-(--accent) hover:underline">
            <ChevronDown className={cn('mt-0.5 size-4 shrink-0 transition', expanded && 'rotate-180')} />
            <span>
              {plural(filled.length, 'section', 'sections')}
              {filled.length > 0 && ` : ${filled.slice(0, 8).map(sectionLabel).join(', ')}${filled.length > 8 ? '…' : ''}`}
            </span>
          </button>
        </div>
      </div>
      {expanded && (
        <fieldset disabled={disabled} className="mt-3 space-y-3 border-t border-line pt-3">
          <legend className="sr-only">Sections de {draft.title || draft.fileName}</legend>
          {draft.canSplitMore && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" className="size-4 accent-(--accent)" checked={draft.splitBlankLines} onChange={(e) => split(e.target.checked)} />
              Couper aussi aux lignes vides
            </label>
          )}
          <SongSectionsEditor sections={draft.sections} onChange={(sections) => onChange({ sections, edited: true })} />
        </fieldset>
      )}
    </li>
  )
}
