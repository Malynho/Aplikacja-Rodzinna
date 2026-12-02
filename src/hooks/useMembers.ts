import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useNames } from './useNames'

export interface Member {
  user_id: string
  name: string // '' when a profile has no name
  role: 'admin' | 'member'
}

// The members of a family with their names and roles, sorted by name (the list is visible to every member).
export function useMembers(familyId: string): { members: Member[]; reload: () => Promise<void> } {
  const [rows, setRows] = useState<{ user_id: string; role: Member['role'] }[]>([])
  const names = useNames(rows.map((r) => r.user_id))

  const reload = useCallback(async () => {
    const { data } = await supabase.from('family_members').select('user_id, role').eq('family_id', familyId)
    setRows((data ?? []) as { user_id: string; role: Member['role'] }[])
  }, [familyId])

  useEffect(() => {
    reload()
  }, [reload])

  const members = rows
    .map((r) => ({ ...r, name: names.get(r.user_id) ?? '' }))
    .sort((a, b) => a.name.localeCompare(b.name) || a.user_id.localeCompare(b.user_id))
  return { members, reload }
}
