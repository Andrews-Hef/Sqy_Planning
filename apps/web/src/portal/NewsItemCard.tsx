import { Card } from '../components/ui/Card'
import { DateTile } from '../components/ui/DateTile'
import { formatDayMonth, formatPeriod, formatTimes } from '../lib/format'
import { AnnouncementCard } from '../modules/announcements/AnnouncementCard'
import { AnnouncementDetails } from '../modules/announcements/AnnouncementContent'
import { NewsBadge } from '../modules/announcements/NewsBadge'
import { sameTimes, type NewsItem } from './news'
import { SeriesSignUp } from './SeriesSignUp'
import { SignUp, useSignUp } from './SignUp'

/** When and where, in one line: "19:00 – 21:00 · Salle 2", or "Du 5 au 14 janvier · 19:00 – 20:00 · Salle 2". */
export function placeAndTime({ announcement: a, event: e, days }: NewsItem) {
  const period = days && formatPeriod(days[0].start, days.at(-1)!.start).replace(/^d/, 'D')
  const time = e ? (!days || sameTimes(days)) && formatTimes(e.start, e.durationMin) : a?.eventTime && `À ${a.eventTime}`
  const place = days?.some((d) => d.location !== e?.location) ? '' : e ? e.location : a?.location
  return [period, time, place].filter(Boolean).join(' · ')
}

/** One thing to know. With a date, it is on the left; an event also takes sign-ups here. */
export function NewsItemCard({ item, today }: { item: NewsItem; today: string }) {
  const { announcement: a, event: e, days } = item
  const signUp = useSignUp(days ?? (e ? [e] : []))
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
          {days ? <SeriesSignUp days={days} /> : <SignUp event={e} />}
        </div>
      )}
    </Card>
  )
}
