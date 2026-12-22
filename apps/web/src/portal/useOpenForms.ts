import { todayIn } from '../lib/churchTime'
import { isOpen } from '../modules/forms/formUtils'
import { useAppStore } from '../store/useAppStore'

/** The forms that can be answered today. An admin also loads the others: they are left out. */
export function useOpenForms() {
  const forms = useAppStore((s) => s.forms)
  const today = todayIn(useAppStore((s) => s.timeZone))
  return forms.filter((f) => isOpen(f, today))
}
