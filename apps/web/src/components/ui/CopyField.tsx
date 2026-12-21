import { Check, Copy } from 'lucide-react'
import { useState } from 'react'
import { Button } from './Button'
import { Input } from './Field'

/** Read-only value (a link, an address) with a copy button. */
export function CopyField({ value, label, copyLabel }: { value: string; label: string; copyLabel: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle')

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value)
      setState('copied')
      setTimeout(() => setState('idle'), 2000)
    } catch {
      setState('failed')
    }
  }

  return (
    <div>
      <div className="flex gap-2">
        <Input readOnly value={value} aria-label={label} onFocus={(e) => e.target.select()} className="font-mono text-xs" />
        <Button variant="secondary" onClick={() => void copy()} aria-label={copyLabel}>
          {state === 'copied' ? <Check className="size-4 text-green-600" /> : <Copy className="size-4" />}
        </Button>
      </div>
      <p role="status" className={state === 'failed' ? 'mt-1 text-xs text-red-600' : 'sr-only'}>
        {state === 'copied' && 'Copié'}
        {state === 'failed' && 'La copie n’a pas marché : sélectionnez le texte et copiez-le à la main.'}
      </p>
    </div>
  )
}
