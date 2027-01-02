import type { PrivateMessageReport } from '@rassemble/shared'
import { Check, Flag } from 'lucide-react'
import { Link } from 'react-router-dom'
import { BackLink } from '../../../components/ui/BackLink'
import { Badge } from '../../../components/ui/Badge'
import { Button } from '../../../components/ui/Button'
import { Card } from '../../../components/ui/Card'
import { ErrorMessage } from '../../../components/ui/ErrorMessage'
import { HistoryPending } from '../../../components/ui/HistoryPending'
import { EmptyState, PageHeader } from '../../../components/ui/PageHeader'
import { api } from '../../../lib/api'
import { formatDateYear, formatTime, fullName } from '../../../lib/format'
import { useFetched } from '../../../lib/useFetched'
import { useSave } from '../../../lib/useSave'
import { useAppStore, usePeopleById } from '../../../store/useAppStore'

const moment = (iso: string) => `${formatDateYear(iso)} à ${formatTime(iso)}`
const read = () => api.privateMessages.reports()

/** The reported messages, those to handle first. Read here only, and again with each reload. */
export function PrivateReportsPage() {
  const people = useAppStore((s) => s.people)
  const { data: reports, error, retry } = useFetched(read, people)
  return (
    <div className="mx-auto max-w-3xl">
      <BackLink to="/settings">Réglages</BackLink>
      <PageHeader title="Messages signalés" subtitle="Seulement le message signalé, tel qu’il était à ce moment-là. Le reste de la conversation reste privé." />
      {reports ? (
        <ReportList reports={reports} />
      ) : (
        <Card>
          <HistoryPending error={error} retry={retry} />
        </Card>
      )}
    </div>
  )
}

export function ReportList({ reports }: { reports: PrivateMessageReport[] }) {
  return (
    <>
      <p className="mb-4 text-sm text-ink-soft">Un signalement sur un de vos propres messages ne vous est pas montré : les autres super-administrateurs le voient.</p>
      {reports.length === 0 ? (
        <Card>
          <EmptyState icon={<Flag className="size-6" />} title="Aucun message signalé">
            Une personne peut signaler un message privé qu’elle a reçu. Il apparaîtra ici.
          </EmptyState>
        </Card>
      ) : (
        <ul className="space-y-3">
          {reports.map((report) => (
            <li key={report.id}>
              <Report report={report} />
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

function Report({ report: { id, authorId, reporterId, text, sentAt, reason, createdAt, handledAt, handledBy } }: { report: PrivateMessageReport }) {
  const handle = useAppStore((s) => s.handlePrivateReport)
  const { error, saving, save } = useSave()
  const author = useName(authorId)
  const reporter = useName(reporterId)
  const handler = useName(handledBy)
  return (
    <Card className="space-y-3 p-5 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="min-w-0 text-base font-semibold wrap-anywhere">
          Message de{' '}
          <Link to={`/people/${authorId}`} className="text-(--accent) hover:underline">
            {author}
          </Link>
        </h2>
        {!handledAt && <Badge tone="amber">À traiter</Badge>}
      </div>
      <blockquote className="rounded-xl bg-(--accent)/8 px-3 py-2 whitespace-pre-line wrap-anywhere">{text}</blockquote>
      <div className="space-y-0.5 text-ink-soft">
        <p>Envoyé le {moment(sentAt)}</p>
        <p className="wrap-anywhere">
          Signalé par {reporter}, le {moment(createdAt)}
        </p>
      </div>
      <p className="whitespace-pre-line wrap-anywhere">
        <span className="font-semibold">Motif :</span> {reason || 'non précisé'}
      </p>
      {error && <ErrorMessage>{error}</ErrorMessage>}
      {handledAt ? (
        <p className="text-ink-soft">
          Traité par {handler}, le {moment(handledAt)}
        </p>
      ) : (
        <Button size="sm" variant="secondary" disabled={saving} aria-label={`Marquer comme traité le message de ${author}`} onClick={() => void save(() => handle(id))}>
          <Check className="size-4" aria-hidden /> Marquer comme traité
        </Button>
      )}
    </Card>
  )
}

function useName(personId: string | null) {
  const person = usePeopleById().get(personId ?? '')
  return person ? fullName(person) : 'une personne qui n’est plus dans l’application'
}
