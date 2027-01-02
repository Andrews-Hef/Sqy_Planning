import type { PlanItem, PlanItemPart } from '@rassemble/shared'
import { Plus, X } from 'lucide-react'
import { Button, IconButton } from '../../components/ui/Button'
import { CheckboxChips } from '../../components/ui/CheckboxChips'
import { Field, Input, Textarea } from '../../components/ui/Field'
import { TECHNICAL_NEEDS } from './planItems'

const MAX_MEDIA = 10

/** What whoever leads an item fills in: its content, its equipment, what to project. */
export function ItemPartFields({ part, kind, onChange }: { part: PlanItemPart; kind: PlanItem['kind']; onChange: (part: PlanItemPart) => void }) {
  const media = part.media ?? []
  const setMedia = (i: number, change: Partial<(typeof media)[number]>) => onChange({ ...part, media: media.map((m, j) => (j === i ? { ...m, ...change } : m)) })
  return (
    <>
      <Field label="Contenu">
        <Textarea
          maxLength={1000}
          value={part.description ?? ''}
          onChange={(e) => onChange({ ...part, description: e.target.value })}
          placeholder={kind === 'song' ? 'Recueil et numéro, reprises…' : 'Texte biblique, thème, titre du message…'}
        />
      </Field>
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium">Micros et matériel</legend>
        <CheckboxChips choices={TECHNICAL_NEEDS} selected={part.needs ?? []} onChange={(needs) => onChange({ ...part, needs })} />
      </fieldset>
      <Field label="Commentaire pour la technique">
        <Textarea maxLength={1000} value={part.technicalNotes ?? ''} onChange={(e) => onChange({ ...part, technicalNotes: e.target.value })} placeholder="Deux micros pour les enfants, lumière baissée…" />
      </Field>
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium">Vidéos et images à projeter</legend>
        <ul className="space-y-3">
          {media.map((m, i) => (
            <li key={i} className="flex items-end gap-2">
              <div className="grid min-w-0 flex-1 grid-cols-1 gap-2 sm:grid-cols-2">
                <Field label="Quoi projeter *">
                  <Input required maxLength={120} pattern=".*\S.*" title="Dites ce qu’il faut projeter" value={m.label} onChange={(e) => setMedia(i, { label: e.target.value })} placeholder="Vidéo de l’histoire" />
                </Field>
                <Field label="Lien (facultatif)">
                  <Input type="url" maxLength={500} pattern="https://.*" title="Une adresse qui commence par https://" value={m.url ?? ''} onChange={(e) => setMedia(i, { url: e.target.value })} placeholder="https://…" />
                </Field>
              </div>
              <IconButton aria-label={`Retirer ${m.label || 'ce média'}`} className="hover:text-red-600" onClick={() => onChange({ ...part, media: media.filter((_, j) => j !== i) })}>
                <X className="size-4" />
              </IconButton>
            </li>
          ))}
        </ul>
        {media.length < MAX_MEDIA && (
          <Button size="sm" variant="secondary" className={media.length ? 'mt-3' : ''} onClick={() => onChange({ ...part, media: [...media, { label: '' }] })}>
            <Plus className="size-4" /> Ajouter une vidéo ou une image
          </Button>
        )}
        <p className="mt-2 text-xs text-ink-soft">Mettez un lien, ou décrivez le fichier que vous apporterez.</p>
      </fieldset>
    </>
  )
}
