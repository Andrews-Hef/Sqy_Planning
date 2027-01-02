import { Card } from '../components/ui/Card'
import { Masked } from '../components/ui/Masked'
import { api } from '../lib/api'
import { DownloadDataButton } from '../modules/people/DownloadDataButton'
import { useViewing } from '../store/useViewAsStore'

/** Download what the app keeps about the signed-in person. */
export function MyDataCard() {
  const viewing = useViewing()
  return (
    <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
      <div className="min-w-0 flex-1 basis-60">
        <h2 className="font-semibold">Mes données</h2>
        <p className="mt-0.5 text-sm text-ink-soft">Un fichier avec ce que l’application conserve sur vous.</p>
      </div>
      {viewing ? <Masked /> : <DownloadDataButton label="Télécharger" filename="mes-donnees.json" load={api.people.myData} />}
    </Card>
  )
}
