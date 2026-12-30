import { Sunset } from 'lucide-react'
import { formatLongDate, formatTime } from '../lib/format'
import { keepsSabbath, sabbathAround } from '../lib/sabbath'
import { CITIES, sunsetCityOf } from '../lib/sunset'
import { useAppStore } from '../store/useAppStore'
import { Card } from './ui/Card'

/** Start and end of the sabbath. Nothing where the main service is on another day, or without a known city. */
export function SabbathCard({ className }: { className?: string }) {
  const types = useAppStore((s) => s.serviceTypes)
  const organization = useAppStore((s) => s.organization)
  const timeZone = useAppStore((s) => s.timeZone)
  const city = sunsetCityOf(organization)
  const sabbath = city && keepsSabbath(types) ? sabbathAround(CITIES[city], timeZone) : undefined
  if (!sabbath) return null

  return (
    <Card className={className}>
      <section className="flex items-start gap-4 px-5 py-4">
        <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-2xl accent-fill text-white shadow-clay-color">
          <Sunset className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold">Heures du sabbat</h2>
          <dl className="mt-2 grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2">
            {[
              { label: 'Début', at: sabbath.start },
              { label: 'Fin', at: sabbath.end },
            ].map(({ label, at }) => (
              <div key={label}>
                <dt className="text-sm text-ink-soft">
                  {label}, {formatLongDate(at).toLowerCase()}
                </dt>
                <dd className="text-xl font-bold">{formatTime(at)}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-2 text-xs text-ink-soft">Coucher du soleil à {city}, à une ou deux minutes près.</p>
        </div>
      </section>
    </Card>
  )
}
