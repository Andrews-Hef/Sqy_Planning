import { colorOf } from '../../app/modules'
import { AccentZone } from '../../components/ui/AccentZone'
import { LinkCard } from '../../components/ui/LinkCard'
import { plural } from '../../lib/format'
import { unreadPrivateMessages } from '../../store/privateMessages'
import { useAppStore } from '../../store/useAppStore'

/** From the home page of the portal. */
export function MessagesLink() {
  const unread = useAppStore(unreadPrivateMessages)
  if (unread === undefined) return null
  return (
    <AccentZone color={colorOf('groups')}>
      <LinkCard to="/portal/messages" title="Messages" heading>
        {unread ? <span className="font-semibold text-(--accent)">{plural(unread, 'message non lu', 'messages non lus')}</span> : 'Écrire en privé à une personne de vos groupes ou de l’annuaire.'}
      </LinkCard>
    </AccentZone>
  )
}
