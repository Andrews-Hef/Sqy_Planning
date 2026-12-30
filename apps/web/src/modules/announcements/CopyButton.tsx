import { Check, Copy } from 'lucide-react'
import { useState } from 'react'
import { Button } from '../../components/ui/Button'

/** Clipboard API when allowed, else the older selection copy (plain HTTP, embedded views). */
async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const active = document.activeElement
    const area = document.createElement('textarea')
    area.value = text
    area.setAttribute('readonly', '')
    area.style.position = 'fixed'
    area.style.opacity = '0'
    const container = active?.closest('[role=dialog]') ?? document.body
    container.appendChild(area)
    try {
      area.select()
      return document.execCommand('copy')
    } catch {
      return false
    } finally {
      area.remove()
      if (active instanceof HTMLElement) active.focus({ preventScroll: true })
    }
  }
}

/** `about`: what is copied, for a screen reader, when several buttons share a label. */
export function CopyButton({ text, label, about, disabled }: { text: string; label: string; about?: string; disabled?: boolean }) {
  const [state, setState] = useState<'idle' | 'done' | 'error'>('idle')
  const copy = async () => {
    setState((await copyText(text)) ? 'done' : 'error')
    setTimeout(() => setState('idle'), 2000)
  }
  const shown = state === 'done' ? 'Copié' : state === 'error' ? 'Copie impossible' : label
  return (
    <Button size="sm" variant="secondary" onClick={copy} aria-live="polite" aria-label={about && `${shown} : ${about}`} disabled={disabled}>
      {state === 'done' ? <Check className="size-4" /> : <Copy className="size-4" />}
      {shown}
    </Button>
  )
}
