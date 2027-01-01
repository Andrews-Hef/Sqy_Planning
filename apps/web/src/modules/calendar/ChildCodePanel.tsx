import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'

/** A family being checked in: its code, shown until the parent has it. */
export interface Family {
  /** Check-in of its first child. */
  withId: string
  code: string
  names: string[]
}

export function ChildCodePanel({ family, onDone }: { family: Family; onDone: () => void }) {
  return (
    <Card className="p-5 text-center">
      <p className="text-sm text-ink-soft">Code à remettre au parent de {family.names.join(', ')}</p>
      <p role="status" aria-label={`Code : ${[...family.code].join(' ')}`} className="my-2 font-mono text-5xl font-bold tracking-[0.2em] text-(--accent)">
        {family.code}
      </p>
      <p className="mx-auto max-w-md text-sm text-ink-soft">Le parent le note ou le prend en photo : il ne sera plus affiché. Pour un frère ou une sœur, cherchez son nom maintenant : ce sera le même code.</p>
      <Button className="mt-4" onClick={onDone}>
        Le parent a le code
      </Button>
    </Card>
  )
}
