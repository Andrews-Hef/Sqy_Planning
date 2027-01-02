import type { Person, PrivateConversation, PrivateMessage, PrivateMessageReport } from '@rassemble/shared'
import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PrivateReportsCard } from '../../modules/settings/privateReports/PrivateReportsCard'
import { PrivateReportsNotice } from '../../modules/settings/privateReports/PrivateReportsNotice'
import { ReportList } from '../../modules/settings/privateReports/PrivateReportsPage'
import { EMPTY } from '../../store/state'
import { useAppStore } from '../../store/useAppStore'
import { useViewAsStore } from '../../store/useViewAsStore'
import { Conversation } from './Conversation'
import { MessagesEntry } from './MessagesEntry'
import { MessagesLink } from './MessagesLink'
import { ConversationList, PortalMessages } from './PortalMessages'
import { ReportMessage } from './ReportMessage'

vi.mock('../../components/ui/Modal', () => ({ Modal: ({ open, children }: { open: boolean; children: ReactNode }) => (open ? children : null) }))

const people = [{ id: 'p1', firstName: 'Zoé', lastName: 'Exemple' }, { id: 'p2', firstName: 'Ana', lastName: 'Exemple' }] as Person[]
const received: PrivateMessage = { id: 'm1', mine: false, text: 'Bonjour Zoé', sentAt: '2027-03-10T11:00:00Z' }
const mine: PrivateMessage = { id: 'm2', mine: true, text: 'Bonjour Ana', sentAt: '2027-03-10T11:30:00Z' }
const conversation: PrivateConversation = { id: 'c1', personId: 'p2', lastMessage: mine, unread: 0, blocked: false, canWrite: true }

// What React reads when it renders to a string.
const initial = useAppStore.getInitialState()
const html = (page: ReactNode) => renderToStaticMarkup(<MemoryRouter>{page}</MemoryRouter>)
beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2027-03-10T12:00:00Z') })
  Object.assign(initial, EMPTY, { currentUserId: 'p1', people, privateUnread: 0 })
})
afterEach(() => {
  vi.useRealTimers()
  Object.assign(initial, EMPTY)
  Object.assign(useViewAsStore.getInitialState(), { view: null })
})

describe('entrée « Messages »', () => {
  it('dit combien ne sont pas lus, à voix haute aussi', () => {
    expect(html(<MessagesEntry />)).toContain('aria-label="Messages"')
    Object.assign(initial, { privateUnread: 3 })
    expect(html(<MessagesEntry />)).toContain('aria-label="Messages, 3 non lus"')
    expect(html(<MessagesLink />)).toContain('3 messages non lus')
  })

  it('absente pour un mineur, et la page n’existe pas pour lui', () => {
    Object.assign(initial, { privateUnread: undefined })
    expect(html(<MessagesEntry />) + html(<MessagesLink />)).toBe('')
    expect(html(<PortalMessages />)).toContain('Page introuvable')
  })

  it('« Voir comme » : masqué', () => {
    Object.assign(initial, { privateUnread: undefined })
    Object.assign(useViewAsStore.getInitialState(), { view: {} })
    expect(html(<PortalMessages />)).toContain('Masqué dans ce mode')
  })
})

describe('liste', () => {
  it('montre le dernier message, le nombre de non lus et qui est bloqué', () => {
    const page = html(<ConversationList conversations={[{ ...conversation, unread: 2, blocked: true }, { ...conversation, id: 'c2', personId: 'parti', lastMessage: { ...received, text: null } }]} />)
    for (const text of ['Ana Exemple', 'Vous : Bonjour Ana', '2 non lus', 'Bloqué', 'Ancien membre', 'Message supprimé', 'href="/portal/messages/p2"']) expect(page).toContain(text)
  })

  it('vide : dit à qui écrire ; et dit toujours qui pourrait lire', () => {
    const page = html(<ConversationList conversations={[]} />)
    expect(page).toContain('Aucun message pour le moment')
    expect(page).toContain('ne peuvent pas lire vos messages dans l’application')
    expect(page).toContain('pas chiffrés de bout en bout')
  })
})

describe('conversation', () => {
  const show = (over: Partial<PrivateConversation> = {}, messages = [received, mine], more = false) =>
    html(<Conversation personId="p2" page={{ personId: 'p2', conversations: [{ ...conversation, ...over }], thread: { messages, more } }} />)

  it('supprimer seulement les siens, signaler seulement ceux de l’autre', () => {
    const page = show()
    expect(page).toContain('aria-label="Supprimer mon message : Bonjour Ana"')
    expect(page).toContain('aria-label="Signaler ce message : Bonjour Zoé"')
    expect(page.match(/<h1/g)).toHaveLength(1)
    const gone = show({}, [{ ...received, reported: true }, { ...mine, text: null }])
    expect(gone).toContain('Signalé')
    expect(gone).toContain('Message supprimé')
    expect(gone).not.toMatch(/aria-label="(Supprimer|Signaler)/)
  })

  it('sans droit d’écrire : la même phrase neutre, et le champ disparaît', () => {
    expect(show()).toContain('aria-label="Votre message"')
    const closed = show({ canWrite: false })
    expect(closed).toContain('Vous ne pouvez pas écrire à cette personne.')
    expect(closed).not.toContain('aria-label="Votre message"')
    const blocked = show({ blocked: true, canWrite: false })
    expect(blocked).toContain('Vous avez bloqué cette personne')
    expect(blocked).toContain('Débloquer')
  })

  it('propose les plus anciens seulement s’il en reste', () => {
    expect(show()).not.toContain('plus anciens')
    expect(show({}, undefined, true)).toContain('Voir les messages plus anciens')
  })

  it('signaler prévient d’abord de ce qui sera montré', () => {
    const form = html(<ReportMessage conversationId="c1" message={received} onClose={() => {}} />)
    expect(form).toContain('seront montrés aux administrateurs')
    expect(form).toContain('Ils ne verront pas le reste de la conversation')
    expect(form).toContain('Motif (facultatif)')
  })
})

describe('signalements', () => {
  const report: PrivateMessageReport = { id: 'r1', authorId: 'p2', reporterId: null, text: 'Un texte', sentAt: '2027-03-09T11:00:00Z', reason: '', createdAt: '2027-03-09T12:00:00Z', handledAt: null, handledBy: null }

  it('à traiter, puis traité par qui', () => {
    const open = html(<ReportList reports={[report]} />)
    for (const text of ['Ana Exemple', 'Un texte', 'non précisé', 'une personne qui n’est plus dans l’application', 'À traiter', 'aria-label="Marquer comme traité le message de Ana Exemple"']) expect(open).toContain(text)
    const done = html(<ReportList reports={[{ ...report, handledAt: '2027-03-10T08:00:00Z', handledBy: 'p1' }]} />)
    expect(done).toContain('Traité par Zoé Exemple')
    expect(done).not.toContain('Marquer comme traité')
  })

  it('l’accueil et les réglages disent combien attendent', () => {
    expect(html(<PrivateReportsNotice />)).toBe('')
    Object.assign(initial, { privateReports: 2 })
    expect(html(<PrivateReportsNotice />)).toContain('2 messages signalés à traiter.')
    expect(html(<PrivateReportsCard />)).toContain('Voir 2 signalements à traiter')
  })
})
