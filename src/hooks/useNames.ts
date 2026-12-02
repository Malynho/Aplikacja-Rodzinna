import { useEffect, useState } from 'react'
import { useAuth } from '../auth/AuthProvider'
import { supabase } from '../lib/supabase'

// First names of family members by user id: profiles.display_name (first word); for the signed-in person, when
// that is empty, the Google name or the part of the e-mail before @ (see AuthProvider). '' for other people without a name.
export function useNames(ids: string[]): Map<string, string> {
  const { user, firstName } = useAuth()
  const [names, setNames] = useState<Map<string, string>>(new Map())
  const key = [...new Set(ids)].sort().join(',')

  useEffect(() => {
    if (!key) return
    supabase
      .from('profiles')
      .select('id, display_name')
      .in('id', key.split(','))
      .then(({ data }) =>
        setNames(new Map((data ?? []).map((p) => [p.id as string, ((p.display_name as string | null) ?? '').trim().split(/\s+/)[0]]))),
      )
  }, [key])

  // a profile without a name (or not loaded yet) falls back to the account data for the signed-in person only
  if (user && ids.includes(user.id) && !names.get(user.id)) return new Map(names).set(user.id, firstName)
  return names
}
