import { useEffect, useState } from 'react'
import { entryScript } from '../../lib/version'
import { Button } from '../ui/Button'

/**
 * An installed app stays in memory for days and has no reload button. When it
 * comes back to the foreground, compare its script with the one online and offer
 * to reload. Never automatic: someone may be typing.
 */
export function UpdateBanner() {
  const [outdated, setOutdated] = useState(false)

  useEffect(() => {
    const current = entryScript(document.documentElement.outerHTML)
    if (!current) return // development
    const check = async () => {
      if (document.visibilityState !== 'visible') return
      try {
        const res = await fetch('/index.html', { cache: 'no-store' })
        const latest = res.ok ? entryScript(await res.text()) : undefined
        if (latest) setOutdated(latest !== current)
      } catch {
        // Offline: checked again next time.
      }
    }
    document.addEventListener('visibilitychange', check)
    return () => document.removeEventListener('visibilitychange', check)
  }, [])

  if (!outdated) return null
  return (
    <div
      role="status"
      className="fixed inset-x-4 bottom-above-tabs z-50 mx-auto flex max-w-sm items-center justify-between gap-3 rounded-2xl border border-line bg-white px-4 py-3 text-sm shadow-clay sm:bottom-4"
    >
      <span>Une nouvelle version est disponible.</span>
      <Button onClick={() => window.location.reload()}>Recharger</Button>
    </div>
  )
}
