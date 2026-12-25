import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useFamily } from '../../family/FamilyProvider'
import { supabase } from '../../lib/supabase'
import { CHAIN_NAMES, CHAINS, type Chain } from '../kitchen/offers'

// Stores whose offers appear next to the shopping list. Admins only (RLS).
export function OfferChains({ familyId, current }: { familyId: string; current: Chain[] }) {
  const { t } = useTranslation()
  const { reload } = useFamily()
  const [error, setError] = useState(false)
  const [saving, setSaving] = useState(false)

  async function toggle(chain: Chain) {
    const offer_chains = CHAINS.filter((c) => current.includes(c) !== (c === chain))
    setSaving(true)
    const { error: err } = await supabase.from('families').update({ offer_chains }).eq('id', familyId)
    setError(!!err)
    if (!err) await reload()
    setSaving(false)
  }

  return (
    <section className="section">
      <h2>{t('admin.offers.title')}</h2>
      <div className="card stack">
        <p className="muted">{t('admin.offers.hint')}</p>
        <div className="chips">
          {CHAINS.map((chain) => (
            <button key={chain} className="chip" aria-pressed={current.includes(chain)} disabled={saving} onClick={() => toggle(chain)}>
              {CHAIN_NAMES[chain]}
            </button>
          ))}
        </div>
        {error && <p className="error">{t('admin.offers.error')}</p>}
      </div>
    </section>
  )
}
