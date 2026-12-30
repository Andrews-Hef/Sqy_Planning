import { useEffect } from 'react'

const APP = 'Rassemble'

/** The tab's title while a screen is shown: which part of the app it is, or `alone` a full title. */
export function usePageTitle(label: string, alone = false) {
  useEffect(() => {
    if (!label) return
    document.title = alone ? label : `${label} · ${APP}`
    return () => {
      document.title = APP
    }
  }, [label, alone])
}
