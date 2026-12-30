import type { PublicPage } from '@rassemble/shared'
import { Clock, HandHeart, LogIn, MapPin, type LucideIcon } from 'lucide-react'
import { Button, ButtonLink } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { AnnouncementContent } from '../modules/announcements/AnnouncementContent'
import { safeLink } from '../modules/announcements/announcementUtils'

export type PublicPageContent = Extract<PublicPage, { enabled: true }>

/**
 * The public page itself, also used as the preview in Settings.
 * Every text is rendered as plain text (React escapes it), line breaks kept.
 */
export function PublicPageView({ page, signedIn = false, preview = false }: { page: PublicPageContent; signedIn?: boolean; preview?: boolean }) {
  const donationUrl = safeLink(page.donationUrl ?? '')
  const links = page.links.filter((l) => safeLink(l.url))
  const login = (
    <>
      <LogIn className="size-4 shrink-0" aria-hidden /> {signedIn ? 'Ouvrir mon espace' : 'Se connecter'}
    </>
  )

  return (
    <div className="mx-auto w-full max-w-xl space-y-6">
      <header className="text-center">
        <h1 className="text-3xl font-bold tracking-tight break-words">{page.name}</h1>
        {page.city && <p className="mt-1 break-words text-ink-soft">{page.city}</p>}
      </header>

      {page.intro && <p className="text-center break-words whitespace-pre-line">{page.intro}</p>}

      {(page.schedule || page.address) && (
        <Card className="space-y-4 p-5">
          {page.schedule && (
            <Info icon={Clock} title="Horaires">
              {page.schedule}
            </Info>
          )}
          {page.address && (
            <Info icon={MapPin} title="Adresse">
              {page.address}
            </Info>
          )}
        </Card>
      )}

      <nav aria-label="Liens" className="space-y-3">
        {donationUrl && (
          <ButtonLink href={donationUrl} className="w-full">
            <HandHeart className="size-4 shrink-0" aria-hidden /> Faire un don
          </ButtonLink>
        )}
        {links.map((l, i) => (
          <ButtonLink key={i} href={l.url} variant="secondary" className="w-full">
            <span className="min-w-0 break-words">{l.label}</span>
          </ButtonLink>
        ))}
        {preview ? (
          // Leaving Settings would lose the unsaved texts.
          <Button variant="secondary" className="min-h-11 w-full" disabled>
            {login}
          </Button>
        ) : (
          <ButtonLink to="/" variant="secondary" className="w-full">
            {login}
          </ButtonLink>
        )}
      </nav>

      {page.announcements && page.announcements.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Annonces</h2>
          {page.announcements.map((a, i) => (
            <Card key={i} className="p-4">
              <AnnouncementContent announcement={a} />
            </Card>
          ))}
        </section>
      )}
    </div>
  )
}

function Info({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children: string }) {
  return (
    <div className="flex gap-3">
      <Icon className="mt-1 size-4 shrink-0 text-(--accent)" aria-hidden />
      <div className="min-w-0">
        <h2 className="font-semibold">{title}</h2>
        <p className="text-sm break-words whitespace-pre-line text-ink-soft">{children}</p>
      </div>
    </div>
  )
}
