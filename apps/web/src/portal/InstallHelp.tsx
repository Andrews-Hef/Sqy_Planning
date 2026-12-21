import { Smartphone, X } from 'lucide-react'
import { useState } from 'react'
import { Button, IconButton } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { isInstalled, phonePlatform, useInstallPrompt } from '../lib/install'

const DISMISSED = 'rassemble-install-dismissed'

/** How to add the portal to the home screen: phones only, until installed or closed. */
export function InstallHelp() {
  const prompt = useInstallPrompt((s) => s.prompt)
  const [open, setOpen] = useState(() => !isInstalled() && !localStorage.getItem(DISMISSED))
  const platform = phonePlatform(navigator)

  if (!open || !platform) return null

  const close = () => {
    localStorage.setItem(DISMISSED, '1')
    setOpen(false)
  }

  return (
    <Card className="mb-6 flex items-start gap-3 p-4">
      <Smartphone className="mt-0.5 size-5 shrink-0 text-(--accent)" />
      <div className="min-w-0 flex-1 text-sm">
        <h2 className="font-semibold">Installer Rassemble sur votre téléphone</h2>
        {platform === 'ios' ? (
          <p className="mt-1 text-ink-soft">
            Dans Safari, touchez <b>Partager</b> (parfois rangé dans le menu <b>•••</b>), puis <b>Sur l’écran d’accueil</b>. À la première ouverture, reconnectez-vous.
          </p>
        ) : prompt ? (
          <Button
            className="mt-3"
            onClick={() => {
              // The browser accepts a single use of each prompt.
              useInstallPrompt.setState({ prompt: null })
              void prompt.prompt()
            }}
          >
            Installer
          </Button>
        ) : (
          <p className="mt-1 text-ink-soft">
            Dans Chrome, ouvrez le menu <b>⋮</b>, puis touchez <b>Ajouter à l’écran d’accueil</b> ou <b>Installer l’application</b>.
          </p>
        )}
      </div>
      <IconButton aria-label="Fermer l’aide à l’installation" onClick={close}>
        <X className="size-4" />
      </IconButton>
    </Card>
  )
}
