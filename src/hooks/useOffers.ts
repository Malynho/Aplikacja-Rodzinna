import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useFamily } from '../family/FamilyProvider'
import i18n from '../i18n'
import { mondayOf, toDay } from '../lib/date'
import { supabase } from '../lib/supabase'
import type { Offer } from '../pages/kitchen/offers'
import { productLabel, productName, type Product } from '../pages/kitchen/products'

const MAX_STEPS = 60 // a flyer takes about 12 steps, a list of 60 products 20 more
const BUSY_WAIT_MS = 15_000 // another device is reading the same source
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

// This week's offers for the shopping list. While the list is open, someone with write access also reads what is still
// missing this week, step by step (the Edge Function decides what is left and never reads anything twice).
export function useOffers(openProducts: string[], products: Map<string, Product>, canWrite: boolean) {
  const { family } = useFamily()
  const familyId = family?.id
  const [offers, setOffers] = useState<Offer[]>([])
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState(false)
  const catalogSource = useRef(products)
  catalogSource.current = products

  const load = useCallback(async () => {
    if (!familyId) return
    const { data } = await supabase
      .from('offers')
      .select('*')
      .eq('family_id', familyId)
      .gte('week', toDay(mondayOf(new Date())))
    if (data) setOffers(data as Offer[])
  }, [familyId])

  useEffect(() => {
    load()
  }, [load])

  // A new product on the list starts another round; ticking one off does not.
  const known = useRef(new Set<string>())
  const [round, setRound] = useState(0)
  useEffect(() => {
    if (openProducts.every((id) => known.current.has(id))) return
    known.current = new Set([...known.current, ...openProducts])
    setRound((n) => n + 1)
  }, [openProducts])

  useEffect(() => {
    if (!familyId || !canWrite || round === 0) return
    let active = true
    async function refresh() {
      await wait(1500) // several products added in a row count as one round
      if (!active) return
      setLoading(true)
      setFailed(false)
      const pl = i18n.getFixedT('pl')
      const de = i18n.getFixedT('de')
      const catalog = [...catalogSource.current.values()]
        .filter((p) => !p.deleted_at)
        .map((p) => ({
          id: p.id,
          names: p.seed_key ? [productLabel(p, pl), productLabel(p, de)] : [productLabel(p, de)],
          de: p.seed_key ? productName(p, de) : null,
        }))
      let errors = 0
      for (let step = 0; active && step < MAX_STEPS; step++) {
        const { data, error } = await supabase.functions.invoke('offers', { body: { family_id: familyId, catalog } })
        if (!active) return
        if (error) {
          if (++errors === 3) {
            setFailed(true)
            break
          }
          await wait(BUSY_WAIT_MS) // one slow answer should not end the whole search
          continue
        }
        await load()
        if (data?.status === 'busy') await wait(BUSY_WAIT_MS)
        else if (data?.status !== 'more') break
      }
      if (active) setLoading(false)
    }
    refresh()
    return () => {
      active = false
    }
  }, [familyId, canWrite, round, load])

  // Offers that ended, or of a store the family switched off, are not shown.
  const visible = useMemo(() => {
    const today = toDay(new Date())
    return offers.filter((o) => (!o.valid_to || o.valid_to >= today) && family?.offer_chains.includes(o.chain))
  }, [offers, family])

  return { offers: visible, loading, failed }
}
