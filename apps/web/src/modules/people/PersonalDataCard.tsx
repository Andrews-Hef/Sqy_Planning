import type { Person } from '@rassemble/shared'
import { Card, CardHeader } from '../../components/ui/Card'
import { api } from '../../lib/api'
import { fullName, normalize } from '../../lib/format'
import { DownloadDataButton } from './DownloadDataButton'

/** Everything the app keeps about a person, as a file (admins only). */
export function PersonalDataCard({ person }: { person: Person }) {
  return (
    <Card>
      <CardHeader title="Données personnelles" subtitle="Tout ce que l’application conserve sur cette personne, notes comprises." />
      <div className="px-5 py-4">
        <DownloadDataButton
          className="w-full"
          label="Télécharger ses données"
          filename={`donnees-${normalize(fullName(person)).replace(/[^a-z0-9]+/g, '-')}.json`}
          load={() => api.people.data(person.id)}
        />
      </div>
    </Card>
  )
}
