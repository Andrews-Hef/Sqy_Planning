import { Card, CardHeader } from '../../components/ui/Card'

/** What the figures cannot tell, so that nobody reads more into them. */
export function StatsLimits() {
  return (
    <Card>
      <CardHeader title="Ce que ces chiffres ne disent pas" />
      <ul className="list-disc space-y-2 py-4 pr-5 pl-9 text-sm text-ink-soft">
        <li>Les anciens statuts ne sont pas conservés : seule la répartition d’aujourd’hui est connue, pas son évolution.</li>
        <li>La courbe des fiches part des fiches d’aujourd’hui. Une fiche supprimée ou fusionnée disparaît aussi des mois passés, et une personne devenue inactive y reste comptée.</li>
        <li>Une fiche importée sans date d’arrivée porte la date de l’import : un mois d’import peut paraître très élevé.</li>
        <li>Un mois sans comptage (« – ») n’est pas un mois à zéro : personne n’a compté.</li>
        <li>Les comptages additionnent des présences, pas des personnes : quelqu’un venu quatre fois compte quatre fois. Un mois avec plus de comptages a donc un total plus élevé.</li>
        <li>Les comptages et le check-in ne s’additionnent jamais : le check-in n’apparaît pas ici.</li>
      </ul>
    </Card>
  )
}
