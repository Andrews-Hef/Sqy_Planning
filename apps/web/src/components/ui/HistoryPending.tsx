import { Button } from './Button'
import { ErrorMessage } from './ErrorMessage'
import { Loading } from './Loading'

/** In place of old data being read, or that could not be (see `useHistory`). `inline`: within a text. */
export function HistoryPending({ error, retry, inline }: { error?: string; retry: () => void; inline?: boolean }) {
  if (inline && !error) return <span role="status">Chargement des présences…</span>
  if (inline) {
    return (
      <span role="alert">
        Présences non chargées : {error}{' '}
        <button type="button" onClick={retry} className="font-semibold text-(--accent) hover:underline">
          Réessayer
        </button>
      </span>
    )
  }
  return (
    <div className="space-y-3 px-5 py-6 text-sm">
      {error ? (
        <>
          <ErrorMessage>{error}</ErrorMessage>
          <Button size="sm" variant="secondary" onClick={retry}>
            Réessayer
          </Button>
        </>
      ) : (
        <Loading />
      )}
    </div>
  )
}
