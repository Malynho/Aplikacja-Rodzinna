// Store offers (table offers, written by the Edge Function "offers") and how they are grouped for the shopping list.

import { toDay } from '../../lib/date'

// Store names are brands, so they are the same in every language.
export const CHAIN_NAMES = {
  aldi_sued: 'ALDI SÜD',
  edeka: 'EDEKA',
  globus: 'GLOBUS',
  kaufland: 'Kaufland',
  lidl: 'Lidl',
  netto: 'Netto',
  norma: 'Norma',
  penny: 'Penny',
  rewe: 'REWE',
  tegut: 'tegut…',
} as const
export type Chain = keyof typeof CHAIN_NAMES
export const CHAINS = Object.keys(CHAIN_NAMES) as Chain[]

export interface Offer {
  id: string
  week: string
  product_id: string
  chain: Chain
  title: string
  price: number
  old_price: number | null
  unit_price: string | null
  valid_from: string | null // YYYY-MM-DD
  valid_to: string | null
  uncertain: boolean
  url: string
}

export interface StoreOffers {
  chain: Chain
  matched: number // products of the list with a certain offer
  offers: Offer[]
}

export const startsLater = (o: Offer) => !!o.valid_from && o.valid_from > toDay(new Date())

// Offers of the open products per store, the store with the most products first.
export function groupByStore(offers: Offer[], openProducts: Set<string>): StoreOffers[] {
  const stores = new Map<Chain, Offer[]>()
  for (const o of offers) {
    if (openProducts.has(o.product_id)) stores.set(o.chain, [...(stores.get(o.chain) ?? []), o])
  }
  return [...stores]
    .map(([chain, list]) => ({
      chain,
      matched: new Set(list.filter((o) => !o.uncertain).map((o) => o.product_id)).size,
      offers: list,
    }))
    .sort((a, b) => b.matched - a.matched || CHAIN_NAMES[a.chain].localeCompare(CHAIN_NAMES[b.chain]))
}

// The printed price is for 100 g (meat and fish counters), not for a package.
export const isPer100g = (o: Offer) => o.unit_price === '100 g'

// The cheapest certain offer of each product. A price for 100 g cannot be compared, so it only fills a gap.
export function bestOffers(offers: Offer[]): Map<string, Offer> {
  const best = new Map<string, Offer>()
  for (const o of offers) {
    const known = best.get(o.product_id)
    if (o.uncertain) continue
    if (!known || Number(isPer100g(o)) - Number(isPer100g(known)) < 0 || (isPer100g(o) === isPer100g(known) && o.price < known.price)) {
      best.set(o.product_id, o)
    }
  }
  return best
}
