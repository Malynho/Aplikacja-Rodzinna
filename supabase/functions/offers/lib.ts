// Pure helpers of the "offers" function (no Deno APIs, so they can be tested in Node).

export const ALDI_HOST = 'prospekt.aldi-sued.de'
export const KAUFDA_HOST = 'www.kaufda.de'
export const PAGES_PER_GROUP = 4

export interface Offer {
  product_id: string
  chain: string
  title: string
  price: number
  old_price: number | null
  unit_price: string | null
  valid_from: string | null
  valid_to: string | null
  uncertain: boolean
  url: string
}

export function nextMonday(monday: string): string {
  const d = new Date(`${monday}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + 7)
  return d.toISOString().slice(0, 10)
}

// Monday (YYYY-MM-DD) -> the slug of ALDI SÜD's flyer for that week, e.g. "kw52-26-op-mp" (next week's has no "-mp").
export function aldiSlug(monday: string, isNext = false): string {
  const thursday = new Date(`${monday}T00:00:00Z`)
  thursday.setUTCDate(thursday.getUTCDate() + 3) // the ISO week belongs to the year of its Thursday
  const year = thursday.getUTCFullYear()
  const week = Math.floor((thursday.getTime() - Date.UTC(year, 0, 1)) / 86_400_000 / 7) + 1
  return `kw${String(week).padStart(2, '0')}-${String(year % 100).padStart(2, '0')}-op${isNext ? '' : '-mp'}`
}

// The page images of a flyer (spreads.json). Only paths on ALDI's own host are accepted.
export function flyerPages(spreads: unknown): { number: number; image: string }[] {
  if (!Array.isArray(spreads)) return []
  const pages: { number: number; image: string }[] = []
  for (const spread of spreads) {
    for (const page of Array.isArray(spread?.pages) ? spread.pages : []) {
      const path = page?.images?.at1200
      if (!Number.isInteger(page?.number) || typeof path !== 'string') continue
      const url = new URL(path, `https://${ALDI_HOST}`)
      if (url.protocol === 'https:' && url.host === ALDI_HOST) pages.push({ number: page.number, image: url.href })
    }
  }
  return pages.sort((a, b) => a.number - b.number).slice(0, 80)
}

// "Süßkartoffeln" -> "Suesskartoffeln", "Büffel Mozzarella" -> "Bueffel-Mozzarella" (kaufDA's own spelling).
export function kaufdaSlug(name: string): string {
  return name
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue')
    .replace(/Ä/g, 'Ae').replace(/Ö/g, 'Oe').replace(/Ü/g, 'Ue')
    .replace(/ß/g, 'ss')
    .replace(/ł/g, 'l').replace(/Ł/g, 'L')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
}

// Publisher names of the portal -> our chains. Everything else (ALDI Nord, furniture stores, ...) is skipped.
const PUBLISHERS: [RegExp, string][] = [
  [/^(edeka|e[ -]?center|e aktiv|marktkauf)/i, 'edeka'],
  [/^globus(?!.*baumarkt)/i, 'globus'],
  [/^kaufland/i, 'kaufland'],
  [/^lidl/i, 'lidl'],
  [/^netto marken/i, 'netto'],
  [/^norma/i, 'norma'],
  [/^penny/i, 'penny'],
  [/^rewe/i, 'rewe'],
  [/^tegut/i, 'tegut'],
]

export interface PortalOffer extends Omit<Offer, 'product_id'> {
  details: string // package size and conditions, only for matching
}

// ISO time -> calendar day in Germany ("2026-12-20T23:00Z" is the 21st there).
function berlinDay(iso: unknown): string | null {
  if (typeof iso !== 'string') return null
  const date = new Date(iso.replace(/([+-]\d{2})(\d{2})$/, '$1:$2'))
  return Number.isNaN(date.getTime()) ? null : new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(date)
}

// The offers a kaufDA page carries as data (its own JSON, so prices and dates are exact). null = not such a page.
export function portalOffers(html: string, opts: { chains: Set<string>; url: string; today: string }): PortalOffer[] | null {
  const json = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)?.[1]
  if (!json) return null
  let items: unknown
  try {
    items = JSON.parse(json)?.props?.pageProps?.pageInformation?.offers?.main?.items
  } catch {
    return null
  }
  if (!Array.isArray(items)) return null
  const text = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '')
  const out = new Map<string, PortalOffer>()
  for (const o of items) {
    const chain = PUBLISHERS.find(([name]) => name.test(text(o?.publisherName, 60)))?.[1]
    const title = [text(o?.brand, 50), text(o?.title, 69)].filter(Boolean).join(' ')
    const price = money(o?.prices?.mainPrice)
    const validTo = berlinDay(o?.validUntil)
    if (!chain || !opts.chains.has(chain) || !title || !price || (validTo && validTo < opts.today)) continue
    const old = money(o.prices.secondaryPrice)
    // meat and fish counters print the price of 100 g; "100 g" as the unit price tells the app to say so
    const per100g = /(^|[\s,;])100 g$/i.test(text(o.description, 500))
    const unit = text(o.prices.priceByBaseUnit, 60).replace(/^\(|\)$/g, '').slice(0, 40) || (per100g ? '100 g' : '')
    const details = `${text(o.description, 200)} ${JSON.stringify(o.prices.conditions ?? []).slice(0, 200)}`
    // the same offer appears once per regional flyer
    out.set([chain, title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' '), price].join('|'), {
      chain,
      title,
      price,
      old_price: old && old > price ? old : null,
      unit_price: unit || null,
      valid_from: berlinDay(o.validFrom),
      valid_to: validTo,
      uncertain: /\bapp\b|payback|bonus|card/i.test(`${unit} ${details}`), // a price only for members
      url: opts.url,
      details,
    })
  }
  return [...out.values()].slice(0, 60)
}

const DAY = /^\d{4}-\d{2}-\d{2}$/
const day = (v: unknown) => (typeof v === 'string' && DAY.test(v) && !Number.isNaN(Date.parse(v)) ? v : null)
const money = (v: unknown) => {
  const n = Math.round(Number(v) * 100) / 100
  return typeof v === 'number' && n > 0 && n < 10_000 ? n : null
}

// Never trust the model output: known products only, sane prices, no duplicates, no expired offers.
export function cleanOffers(
  raw: unknown,
  opts: { products: Set<string>; chain: string; url: string; monday: string },
): Offer[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  const out: Offer[] = []
  for (const o of raw) {
    const price = money(o?.price)
    const title = typeof o?.title === 'string' ? o.title.replace(/\s+/g, ' ').trim().slice(0, 120) : ''
    if (!price || !title || !opts.products.has(o.product_id)) continue
    const validTo = day(o.valid_to)
    if (validTo && validTo < opts.monday) continue
    const key = [o.product_id, title.toLowerCase(), price].join('|')
    if (seen.has(key)) continue
    seen.add(key)
    const old = money(o.old_price)
    const unit = typeof o.unit_price === 'string' ? o.unit_price.replace(/\s+/g, ' ').trim().slice(0, 40) : ''
    out.push({
      product_id: o.product_id,
      chain: opts.chain,
      title,
      price,
      old_price: old && old > price ? old : null,
      unit_price: unit || null,
      valid_from: day(o.valid_from),
      valid_to: validTo,
      uncertain: o.uncertain !== false,
      url: opts.url,
    })
  }
  return out.slice(0, 200)
}
