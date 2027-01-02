import { useAppStore } from '../store/useAppStore'

/** Where I am in the splits shown to those signed up: « Bus : Bus 1 ». Nothing otherwise. */
export function MyPlaces({ registrationId }: { registrationId: string }) {
  const all = useAppStore((s) => s.myPlaces)
  const places = all.filter((p) => p.registrationId === registrationId)
  if (places.length === 0) return null
  return (
    <ul className="w-full min-w-0 text-sm font-medium wrap-anywhere">
      {places.map((p, i) => (
        <li key={i}>
          {p.allocation} : {p.slot}
        </li>
      ))}
    </ul>
  )
}
