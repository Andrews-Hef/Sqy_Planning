import { Sparkles } from 'lucide-react'
import { moduleById, type ModuleId } from '../../app/modules'
import { Card } from '../../components/ui/Card'
import { PageHeader } from '../../components/ui/PageHeader'

const ROADMAP: Partial<Record<ModuleId, string[]>> = {
  groups: ['Liste des petits groupes et équipes', 'Gestion des inscrits et responsables', 'Espace de discussion par groupe'],
  calendar: ['Calendrier des événements à venir', 'Pointage rapide des arrivées (check-in)', 'Statistiques de présence'],
  giving: ['Tableau de suivi et graphiques', 'Historique des transactions', 'Formulaire de simulation de don'],
}

/** Shown for modules not built yet (MVP step 2). */
export function ModulePlaceholder({ id }: { id: ModuleId }) {
  const mod = moduleById(id)
  return (
    <>
      <PageHeader title={mod.label} subtitle={mod.description} />
      <Card className="flex flex-col items-center px-6 py-16 text-center">
        <span className="mb-4 flex size-14 items-center justify-center rounded-2xl bg-(--accent)/10 text-(--accent)">
          <mod.icon className="size-7" />
        </span>
        <h2 className="text-lg font-semibold">Module en préparation</h2>
        <p className="mt-1 max-w-md text-ink-soft">Ce module fait partie de la prochaine étape. Il contiendra :</p>
        <ul className="mt-4 space-y-2 text-left text-sm">
          {ROADMAP[id]?.map((line) => (
            <li key={line} className="flex items-center gap-2">
              <Sparkles className="size-4 text-(--accent)" />
              {line}
            </li>
          ))}
        </ul>
      </Card>
    </>
  )
}
