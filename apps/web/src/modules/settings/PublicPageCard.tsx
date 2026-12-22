import type { PublicPageSettings } from '@rassemble/shared'
import { Check, ExternalLink, Eye } from 'lucide-react'
import { useCallback, useId, useState, type FormEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card, CardHeader } from '../../components/ui/Card'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { Field, Textarea } from '../../components/ui/Field'
import { LinksEditor } from '../../components/ui/LinksEditor'
import { Modal } from '../../components/ui/Modal'
import { todayIn } from '../../lib/churchTime'
import { changedFields, changesSince, startAgain } from '../../lib/changes'
import { linkError, newLink, type LinkDraft } from '../../lib/links'
import { useSave } from '../../lib/useSave'
import { PublicPageView } from '../../public/PublicPageView'
import { useAppStore } from '../../store/useAppStore'
import { cleanSettings, LIMITS, previewPage } from './publicPageForm'

type Draft = Omit<PublicPageSettings, 'links'> & { links: LinkDraft[] }

const toDraft = (s: PublicPageSettings): Draft => ({ ...s, links: s.links.map((l) => newLink(l)) })

/** Settings of the public page /bienvenue. */
export function PublicPageCard() {
  const settings = useAppStore((s) => s.publicPage)
  return settings ? <PublicPageForm settings={settings} /> : null
}

function PublicPageForm({ settings }: { settings: PublicPageSettings }) {
  const organization = useAppStore((s) => s.organization)
  const announcements = useAppStore((s) => s.announcements)
  const timeZone = useAppStore((s) => s.timeZone)
  const updatePublicPage = useAppStore((s) => s.updatePublicPage)
  /** What the form started from: `settings` follows what others save meanwhile. */
  const [opened, setOpened] = useState(settings)
  const [draft, setDraft] = useState(() => toDraft(settings))
  const [preview, setPreview] = useState(false)
  const [saved, setSaved] = useState(false)
  const { error, setError, saving: busy, save } = useSave()
  const closePreview = useCallback(() => setPreview(false), [])

  const set = (patch: Partial<Draft>) => {
    setDraft((d) => ({ ...d, ...patch }))
    setSaved(false)
    setError('')
  }
  const clean = cleanSettings(draft)
  const changes = changesSince(opened, clean)
  const dirty = Object.keys(changes.previous ?? {}).length > 0
  // This form stays on the page: what is saved here or elsewhere replaces every field without a change waiting.
  const { start, waiting } = startAgain(opened, clean, settings)
  if (Object.keys(changedFields(opened, start)).length) {
    setOpened(start)
    setDraft((d) => ({ ...toDraft(settings), ...Object.fromEntries(waiting.map((field) => [field, d[field]])) }))
  }
  const invalid = draft.links.some((l) => linkError(l, true))

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!dirty || invalid || busy) return
    if (!(await save(() => updatePublicPage(changes)))) return
    setOpened((o) => ({ ...o, ...changedFields(opened, clean) }))
    setSaved(true)
  }

  return (
    <Card>
      <CardHeader
        title="Page publique"
        subtitle="Une page de présentation que tout le monde peut lire sans se connecter."
        action={<Badge tone={settings.enabled ? 'green' : 'slate'}>{settings.enabled ? 'En ligne' : 'Désactivée'}</Badge>}
      />
      <form onSubmit={submit} className="space-y-5 p-5">
        <Option checked={draft.enabled} onChange={(enabled) => set({ enabled })} label="Activer la page publique">
          Elle montre le nom, la ville et l’adresse postale de l’église, avec les textes et les liens ci-dessous. L’e-mail et le téléphone n’y sont pas.
        </Option>
        {settings.enabled && (
          <Link to="/bienvenue" target="_blank" className="inline-flex items-center gap-1.5 text-sm font-semibold text-(--accent) hover:underline">
            Ouvrir la page /bienvenue <ExternalLink className="size-4" aria-hidden />
            <span className="sr-only">(nouvel onglet)</span>
          </Link>
        )}

        <Field label="Texte de présentation">
          <Textarea rows={4} value={draft.intro} onChange={(e) => set({ intro: e.target.value })} maxLength={LIMITS.intro} />
        </Field>
        <Field label="Horaires habituels">
          <Textarea rows={3} value={draft.schedule} onChange={(e) => set({ schedule: e.target.value })} maxLength={LIMITS.schedule} placeholder="Dimanche à 10 h : culte" />
        </Field>

        <LinksEditor legend="Liens vers d’autres sites" links={draft.links} onChange={(links) => set({ links })} max={LIMITS.links} placeholder="Nom du bouton" httpsOnly />

        <Option checked={draft.showDonation} onChange={(showDonation) => set({ showDonation })} label="Publier le lien de don">
          Un bouton « Faire un don » ouvre le lien SumUp réglé plus haut. Sans cette case, seules les personnes connectées le voient.
          {draft.showDonation && !organization.donationUrl && <b className="block text-amber-800">Aucun lien de don n’est réglé : le bouton n’apparaîtra pas.</b>}
        </Option>
        <Option checked={draft.showAnnouncements} onChange={(showAnnouncements) => set({ showAnnouncements })} label="Publier les annonces prévues pour le site">
          Les annonces acceptées et à diffuser « Sur le site » s’affichent pendant leurs dates. La personne à contacter n’est pas publiée, mais le titre et le texte le sont tels
          quels : vérifiez qu’ils ne contiennent ni nom ni numéro.
        </Option>

        {error && <ErrorMessage>{error}</ErrorMessage>}
        <div className="flex flex-wrap items-center justify-end gap-3">
          {saved && !dirty && (
            <span role="status" className="inline-flex items-center gap-1 text-sm text-green-700">
              <Check className="size-4" /> Enregistré
            </span>
          )}
          <Button variant="secondary" onClick={() => setPreview(true)}>
            <Eye className="size-4" /> Aperçu
          </Button>
          <Button type="submit" disabled={!dirty || invalid || busy}>
            {busy ? 'Enregistrement…' : 'Enregistrer'}
          </Button>
        </div>
      </form>

      <Modal open={preview} onClose={closePreview} title="Aperçu de la page publique" size="lg">
        <PublicPageView page={previewPage(draft, organization, announcements, todayIn(timeZone))} preview />
      </Modal>
    </Card>
  )
}

function Option({ checked, onChange, label, children }: { checked: boolean; onChange: (checked: boolean) => void; label: string; children: ReactNode }) {
  const hintId = useId()
  return (
    <div className="text-sm">
      <label className="flex items-start gap-2.5 font-medium">
        <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} aria-describedby={hintId} className="mt-0.5 size-4 shrink-0 accent-(--accent)" />
        {label}
      </label>
      <p id={hintId} className="mt-0.5 pl-6.5 text-xs text-ink-soft">
        {children}
      </p>
    </div>
  )
}
