import { ArrowLeft, CalendarDays, HandCoins, MessagesSquare } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Logo } from '../components/layout/Sidebar'

/** Member portal: full version comes with the next modules. */
export function PortalPage() {
  const tiles = [
    { icon: CalendarDays, label: 'Mon planning', color: '#16a34a' },
    { icon: MessagesSquare, label: 'Mes groupes', color: '#7c3aed' },
    { icon: HandCoins, label: 'Faire un don', color: '#ea580c' },
  ]
  return (
    <div className="min-h-full bg-linear-to-b from-amber-50 via-white to-sky-50">
      <header className="flex items-center justify-between px-6 py-4">
        <Logo />
        <Link to="/" className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink-soft hover:text-ink">
          <ArrowLeft className="size-4" /> Retour à l’administration
        </Link>
      </header>
      <main className="mx-auto max-w-md px-6 pt-10 text-center">
        <h1 className="text-3xl font-bold tracking-tight">Bonjour 👋</h1>
        <p className="mt-2 text-ink-soft">Le portail membre arrive à l’étape suivante.</p>
        <div className="mt-8 grid gap-3">
          {tiles.map((t) => (
            <div key={t.label} className="flex items-center gap-3 rounded-2xl border border-line bg-white p-4 text-left opacity-70">
              <span className="flex size-10 items-center justify-center rounded-xl text-white" style={{ backgroundColor: t.color }}>
                <t.icon className="size-5" />
              </span>
              <span className="font-semibold">{t.label}</span>
              <span className="ml-auto text-xs text-ink-soft">Bientôt</span>
            </div>
          ))}
        </div>
      </main>
    </div>
  )
}
