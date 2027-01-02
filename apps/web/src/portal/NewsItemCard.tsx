import { Card } from '../components/ui/Card'
import { DateTile } from '../components/ui/DateTile'
import { formatDayMonth, formatTimes } from '../lib/format'
import { AnnouncementCard } from '../modules/announcements/AnnouncementCard'
import { AnnouncementDetails } from '../modules/announcements/AnnouncementContent'
import { NewsBadge } from '../modules/announcements/NewsBadge'
import type { NewsItem } from './news'
import { SignUp, useSignUp } from './SignUp'

/** When and where, in one line: "19:00 – 21:00 · Salle 2". */
export function placeAndTime({ announcement: a, event: e }: NewsItem) {
  const time = e ? formatTimes(e.start, e.durationMin) : a?.eventTime && `À ${a.eventTime}`
  return [time, e ? e.location : a?.location].filter(Boolean).join(' · ')
}

/** One thing to know. With a date, it is on the left; an event also takes sign-ups here. */
export function NewsItemCard({ item, today }: { item: NewsItem; today: string }) {
  const { announcement: a, event: e } = item
  const signUp = useSignUp(e)
  const date = e?.start ?? (a?.eventDate && a.eventDate >= today ? a.eventDate : undefined)
  if (!date) return a && <AnnouncementCard announcement={a} showNews meta={a.startDate > today && <span>À partir du {formatDayMonth(a.startDate)}</span>} />

  const title = e?.title ?? a?.title
  const text = a?.body ?? e?.description
  return (
    <Card className="p-4">
      <div className="flex gap-4">
        <DateTile date={date} />
        <div className="min-w-0 flex-1 self-center">
          <div className="flex flex-wrap items-start gap-2">
            <h3 className="min-w-0 flex-1 font-semibold wrap-anywhere">{title}</h3>
            {a && <NewsBadge announcement={a} />}
          </div>
          <p className="mt-0.5 text-sm text-ink-soft wrap-anywhere">{placeAndTime(item)}</p>
          {e && !signUp && <p className="text-sm text-ink-soft">Sans inscription</p>}
        </div>
      </div>
      {a && a.title !== title && <p className="mt-3 text-sm font-semibold wrap-anywhere">{a.title}</p>}
      {text && <p className="mt-3 text-sm wrap-anywhere whitespace-pre-line">{text}</p>}
      {a && <AnnouncementDetails announcement={a} />}
      {e && signUp && (
        <div className="mt-4 border-t border-line pt-3">
          <SignUp event={e} />
        </div>
      )}
    </Card>
  )
}
