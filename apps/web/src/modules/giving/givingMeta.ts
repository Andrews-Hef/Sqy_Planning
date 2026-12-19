import type { FundId, PaymentMethod } from '@rassemble/shared'

export const FUNDS: Record<FundId, string> = {
  offrandes: 'Dîme & offrandes',
  missions: 'Missions',
  batiment: 'Travaux du bâtiment',
  solidarite: 'Fonds de solidarité',
  cotisation: 'Cotisation annuelle',
}

export const METHODS: Record<PaymentMethod, string> = {
  carte: 'Carte',
  virement: 'Virement',
  cheque: 'Chèque',
  especes: 'Espèces',
}

export const monthKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}`
