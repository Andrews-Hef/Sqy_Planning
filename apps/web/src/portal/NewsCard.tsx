import { Link } from 'react-router-dom'
import { colorOf, moduleById } from '../app/modules'
import { AccentZone } from '../components/ui/AccentZone'
import { Card } from '../components/ui/Card'
import { DateTile } from '../components/ui/DateTile'
import { NewsBadge } from '../modules/announcements/NewsBadge'
import type { NewsItem } from './news'
import { placeAndTime } from './NewsItemCard'
import { NextServices } from './NextServices'

const INFOS = 2
const DATED = 3

/** What is going on in the church, in a single card: what to know, then the next dates. */
export function NewsCard({ infos, dated }: { infos: NewsItem[]; dated: NewsItem[] }) {
  const Icon = moduleById('announcements').icon
  return (
    <AccentZone color={colorOf('announcements')}>
      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4">
          <h2 className="flex items-center gap-2.5 text-lg font-bold">
            <span aria-hidden className="grid size-8 place-items-center rounded-xl accent-fill text-white shadow-clay-color">
              <Icon className="size-4.5" />
            </span>
            Actualités
          </h2>
          <Link to="/portal/news" className="text-sm font-semibold text-(--accent) hover:underline">
            Toutes les actualités
          </Link>
        </div>
        <Card className="space-y-4 p-4">
          <NextServices />
          {infos.length + dated.length === 0 && <p className="text-sm text-ink-soft">Rien d’autre à signaler pour l’instant.</p>}
          <ul className="space-y-4 empty:hidden">
            {infos.slice(0, INFOS).map(({ id, announcement: a }) => a && (
              <li key={id}>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <h3 className="font-semibold wrap-anywhere">{a.title}</h3>
                  <NewsBadge announcement={a} />
                </div>
                <p className="line-clamp-2 text-sm text-ink-soft wrap-anywhere">{a.body}</p>
              </li>
            ))}
            {dated.slice(0, DATED).map((item) => (
              <li key={item.id} className="flex gap-4">
                <DateTile date={item.event?.start ?? item.announcement!.eventDate!} />
                <div className="min-w-0 flex-1 self-center wrap-anywhere">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <h3 className="font-semibold">{item.event?.title ?? item.announcement?.title}</h3>
                    {item.announcement && <NewsBadge announcement={item.announcement} />}
                  </div>
                  <p className="text-sm text-ink-soft">{placeAndTime(item)}</p>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      </section>
    </AccentZone>
  )
}
