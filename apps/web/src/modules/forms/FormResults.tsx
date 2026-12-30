import { ReferenceLink } from '../../app/ReferenceLink'
import type { Form, FormResponse } from '@rassemble/shared'
import { Inbox } from 'lucide-react'
import { useCallback } from 'react'
import { Avatar } from '../../components/ui/Avatar'
import { Button } from '../../components/ui/Button'
import { Card, CardHeader } from '../../components/ui/Card'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { Loading } from '../../components/ui/Loading'
import { EmptyState } from '../../components/ui/PageHeader'
import { api } from '../../lib/api'
import { formatDateYear, fullName, plural } from '../../lib/format'
import { useFetched } from '../../lib/useFetched'
import { useAppStore, usePeopleById } from '../../store/useAppStore'
import { answerText, QUESTION_TYPE_LABEL, totalsOf, valuesOf, type QuestionTotals } from './formUtils'

/** Totals per question, then each response. Read again whenever the shared data is. */
export function FormResults({ form }: { form: Form }) {
  const counts = useAppStore((s) => s.formCounts)
  const fetcher = useCallback(() => api.forms.responses(form.id), [form.id])
  const { data, error, retry } = useFetched(fetcher, counts)

  if (error)
    return (
      <Card className="space-y-3 p-5">
        <ErrorMessage>{error}</ErrorMessage>
        <Button size="sm" variant="secondary" onClick={retry}>
          Réessayer
        </Button>
      </Card>
    )
  if (!data) return <Loading />

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
      <Card className="h-fit min-w-0">
        <CardHeader title={data.length ? 'Totaux' : 'Questions'} />
        {form.questions.length === 0 ? (
          <p className="px-5 py-6 text-center text-sm text-ink-soft">Aucune question pour l’instant.</p>
        ) : (
          <ol className="divide-y divide-line">
            {totalsOf(form.questions, data).map((t) => (
              <Totals key={t.question.id} totals={t} total={data.length} />
            ))}
          </ol>
        )}
      </Card>
      <Card className="h-fit min-w-0">
        <CardHeader title={`Réponses (${data.length})`} />
        {data.length === 0 ? (
          <EmptyState icon={<Inbox className="size-6" />} title="Aucune réponse pour l’instant" />
        ) : (
          <ul className="divide-y divide-line">
            {data.map((r) => (
              <Response key={r.personId} form={form} response={r} />
            ))}
          </ul>
        )}
      </Card>
    </div>
  )
}

/** `total`: number of responses to the form. */
function Totals({ totals: { question, answered, lines }, total }: { totals: QuestionTotals; total: number }) {
  return (
    <li className="px-5 py-4 text-sm">
      <p className="font-medium break-words">
        {question.title}
        {question.required && ' *'}
      </p>
      <p className="text-ink-soft">
        {QUESTION_TYPE_LABEL[question.type]}
        {total > 0 && ` · ${plural(answered, 'réponse')}`}
      </p>
      {lines.length > 0 && (
        <ul className="mt-2 space-y-2">
          {lines.map((l, i) => (
            <li key={i}>
              <p className="flex justify-between gap-3">
                <span className="min-w-0 break-words">{l.label}</span>
                {total > 0 && <span className="font-semibold tabular-nums">{l.count}</span>}
              </p>
              {total > 0 && (
                <div aria-hidden className="mt-1 h-1.5 rounded-full bg-(--accent)/8">
                  <div className="h-full rounded-full accent-fill" style={{ width: `${answered ? (100 * l.count) / answered : 0}%` }} />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </li>
  )
}

function Response({ form, response }: { form: Form; response: FormResponse }) {
  const person = usePeopleById().get(response.personId)
  const values = valuesOf(response)
  const [sent, changed] = [formatDateYear(response.createdAt), formatDateYear(response.updatedAt)]
  return (
    <li>
      <details>
        <summary className="cursor-pointer px-5 py-3 hover:bg-(--accent)/5">
          <span className="inline-flex max-w-[90%] items-center gap-2.5 align-middle">
            {person && <Avatar person={person} size="sm" />}
            <span className="min-w-0">
              <span className="block font-medium break-words">{person ? fullName(person) : 'Personne supprimée'}</span>
              <span className="block text-sm text-ink-soft">
                {sent}
                {changed !== sent && `, modifiée le ${changed}`}
              </span>
            </span>
          </span>
        </summary>
        <dl className="space-y-3 px-5 pb-4 text-sm">
          {form.questions.map((q) => (
            <div key={q.id}>
              <dt className="break-words text-ink-soft">{q.title}</dt>
              <dd className="font-medium break-words whitespace-pre-line">{answerText(q, values[q.id]) || 'Pas de réponse'}</dd>
            </div>
          ))}
          {person && (
            <ReferenceLink permission="people" to={`/people/${person.id}`} className="inline-block font-semibold text-(--accent) hover:underline">
              Voir la fiche
            </ReferenceLink>
          )}
        </dl>
      </details>
    </li>
  )
}
