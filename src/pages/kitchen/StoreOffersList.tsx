import type { TFunction } from 'i18next'
import { useTranslation } from 'react-i18next'
import { useOpenSections } from '../../components/CollapsibleSection'
import { CHAIN_NAMES, isPer100g, startsLater, type Offer, type StoreOffers } from './offers'

interface Props {
  stores: StoreOffers[]
  total: number // open products on the list
  loading: boolean
  failed: boolean
  productName: (productId: string) => string
}

const formatPrice = (price: number, language: string) =>
  new Intl.NumberFormat(language, { style: 'currency', currency: 'EUR' }).format(price)

// The printed price, with "/ 100 g" where it is not the price of a package.
export const offerPrice = (o: Offer, language: string) =>
  formatPrice(o.price, language) + (isPer100g(o) ? ' / 100 g' : '')

// "from 28.12." for an offer that has not started yet, "until 2.1." for a running one.
export function offerDates(o: Offer, t: TFunction, language: string) {
  const day = (iso: string) =>
    new Intl.DateTimeFormat(language, { day: 'numeric', month: 'numeric' }).format(new Date(`${iso}T00:00:00`))
  if (startsLater(o)) return t('kitchen.offers.from', { date: day(o.valid_from!) })
  return o.valid_to ? t('kitchen.offers.until', { date: day(o.valid_to) }) : t('kitchen.offers.thisWeek')
}

// "Lidl: 5 of 15 on offer", one expandable row per store.
export function StoreOffersList({ stores, total, loading, failed, productName }: Props) {
  const { t, i18n } = useTranslation()
  const { open, toggle } = useOpenSections('kitchen:open:offers')

  // certain offers first, then by product and price
  const sorted = (offers: Offer[]) =>
    [...offers].sort(
      (a, b) =>
        Number(a.uncertain) - Number(b.uncertain) ||
        productName(a.product_id).localeCompare(productName(b.product_id), i18n.language) ||
        a.price - b.price,
    )

  return (
    <section className="section">
      <h3>{t('kitchen.offers.title')}</h3>
      {stores.length > 0 && (
        <div className="card stores">
          {stores.map(({ chain, matched, offers }) => {
            const expanded = open.has(chain)
            return (
              <div key={chain}>
                <button className="store-head" aria-expanded={expanded} onClick={() => toggle(chain)}>
                  <span className="chevron" aria-hidden="true">
                    ›
                  </span>
                  <strong>{CHAIN_NAMES[chain]}</strong>
                  <span className="muted grow">
                    {matched > 0 ? t('kitchen.offers.matched', { matched, total }) : t('kitchen.offers.onlyUncertain')}
                  </span>
                </button>
                {expanded && (
                  <ul className="store-offers">
                    {sorted(offers).map((o) => (
                      <li key={o.id}>
                        <div className="grow">
                          <strong>{productName(o.product_id)}</strong>
                          <a href={o.url} target="_blank" rel="noopener noreferrer">
                            {o.title}
                          </a>
                          <span className="muted">
                            {[offerDates(o, t, i18n.language), !isPer100g(o) && o.unit_price].filter(Boolean).join(' · ')}
                          </span>
                          {o.uncertain && <span className="tag-warning">{t('kitchen.offers.uncertain')}</span>}
                        </div>
                        <div className="offer-price">
                          <strong>{offerPrice(o, i18n.language)}</strong>
                          {o.old_price != null && <s className="muted">{formatPrice(o.old_price, i18n.language)}</s>}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )
          })}
        </div>
      )}
      <p className="muted offers-note" role="status">
        {loading
          ? t('kitchen.offers.loading')
          : failed
            ? t('kitchen.offers.error')
            : t(stores.length > 0 ? 'kitchen.offers.note' : 'kitchen.offers.none')}
      </p>
    </section>
  )
}
