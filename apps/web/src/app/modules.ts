import { CalendarDays, ClipboardList, HandCoins, House, ListChecks, ListMusic, Megaphone, MessagesSquare, Settings, Users, type LucideIcon } from 'lucide-react'

export type ModuleId = 'home' | 'people' | 'services' | 'groups' | 'calendar' | 'giving' | 'announcements' | 'forms' | 'tasks' | 'settings'

/** Colour of buttons, links and selected items. Green, amber and red are kept for answers. */
export const BRAND = '#474cc4'

export interface ModuleDef {
  id: ModuleId
  label: string
  /** Short description shown on Home and on placeholder pages. */
  description: string
  path: string
  icon: LucideIcon
  /** Accent colour, exposed to the UI as the CSS variable --accent. */
  color: string
  ready: boolean
}

export const MODULES: ModuleDef[] = [
  { id: 'home', label: 'Accueil', description: 'Vue d’ensemble de la communauté', path: '/', icon: House, color: BRAND, ready: true },
  { id: 'people', label: 'Personnes', description: 'Annuaire, profils et suivi des membres', path: '/people', icon: Users, color: BRAND, ready: true },
  { id: 'services', label: 'Célébrations', description: 'Déroulés, équipes et bénévoles', path: '/services', icon: ListMusic, color: BRAND, ready: true },
  { id: 'groups', label: 'Groupes', description: 'Petits groupes, inscrits et discussions', path: '/groups', icon: MessagesSquare, color: BRAND, ready: true },
  { id: 'calendar', label: 'Agenda', description: 'Événements à venir et pointage des arrivées', path: '/calendar', icon: CalendarDays, color: BRAND, ready: true },
  { id: 'giving', label: 'Dons', description: 'Suivi des dons et cotisations', path: '/giving', icon: HandCoins, color: BRAND, ready: true },
  { id: 'announcements', label: 'Annonces', description: 'Demandes d’annonces à relire et diffuser', path: '/announcements', icon: Megaphone, color: BRAND, ready: true },
  { id: 'forms', label: 'Formulaires', description: 'Questions posées aux membres et leurs réponses', path: '/forms', icon: ClipboardList, color: BRAND, ready: true },
  { id: 'tasks', label: 'Tâches', description: 'Ce que les administrateurs ont à faire', path: '/tasks', icon: ListChecks, color: BRAND, ready: true },
]

/** Settings page: not a module (absent from Home), but it has its own label and accent. */
export const SETTINGS: ModuleDef = {
  id: 'settings',
  label: 'Réglages',
  description: 'Informations de l’église et administrateurs',
  path: '/settings',
  icon: Settings,
  color: BRAND,
  ready: true,
}

export const moduleById = (id: ModuleId) => MODULES.find((m) => m.id === id)!

/** Module owning a URL path (longest matching prefix wins). */
export function moduleForPath(pathname: string): ModuleDef {
  return (
    [...MODULES, SETTINGS].filter((m) => m.path !== '/' && pathname.startsWith(m.path)).sort((a, b) => b.path.length - a.path.length)[0] ??
    moduleById('home')
  )
}
