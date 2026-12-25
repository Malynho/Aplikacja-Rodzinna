import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/AuthProvider'
import type { Chain } from '../pages/kitchen/offers'

export interface Family {
  id: string
  name: string
  home_state: string // ISO 3166-2 code of the German state (public holidays)
  offer_chains: Chain[] // stores whose offers are shown next to the shopping list
  created_by: string // the creator of the family (cannot be demoted by others)
}
type Role = 'admin' | 'member'
export type Level = 'none' | 'read' | 'write'

interface FamilyState {
  family: Family | null
  role: Role | null
  permissions: Record<string, Level> // own per-module permissions (members only; admins have full access)
  loading: boolean
  reload: () => Promise<void>
}

interface Membership {
  role: Role
  families: Family & { created_at: string }
}

const FamilyContext = createContext<FamilyState | null>(null)

export function FamilyProvider({ children }: { children: ReactNode }) {
  const { user, loading: authLoading } = useAuth()
  const [state, setState] = useState<Omit<FamilyState, 'reload' | 'loading'> & { loadedFor: string | null }>({
    family: null,
    role: null,
    permissions: {},
    loadedFor: null, // id of the user this state belongs to
  })

  const reload = useCallback(async () => {
    if (!user) {
      setState({ family: null, role: null, permissions: {}, loadedFor: null })
      return
    }
    const { data } = await supabase
      .from('family_members')
      .select('role, families(id, name, created_at, home_state, offer_chains, created_by)')
      .eq('user_id', user.id)
    // The UI uses only the first (oldest) family for now; the schema supports many.
    const rows = ((data ?? []) as unknown as Membership[]).sort((a, b) =>
      a.families.created_at.localeCompare(b.families.created_at),
    )
    const first = rows[0]
    let permissions: Record<string, Level> = {}
    if (first?.role === 'member') {
      const { data: perms } = await supabase
        .from('module_permissions')
        .select('module, access')
        .eq('family_id', first.families.id)
        .eq('user_id', user.id)
      permissions = Object.fromEntries((perms ?? []).map((p) => [p.module, p.access as Level]))
    }
    setState({
      family: first
        ? { id: first.families.id, name: first.families.name, home_state: first.families.home_state, offer_chains: first.families.offer_chains, created_by: first.families.created_by }
        : null,
      role: first?.role ?? null,
      permissions,
      loadedFor: user.id,
    })
  }, [user])

  useEffect(() => {
    reload()
  }, [reload])

  // Derived, so there is no render in which the login is known but the family looks missing (pages would redirect home).
  const { loadedFor, ...family } = state
  const loading = authLoading || (!!user && loadedFor !== user.id)

  return <FamilyContext.Provider value={{ ...family, loading, reload }}>{children}</FamilyContext.Provider>
}

export function useFamily() {
  const ctx = useContext(FamilyContext)
  if (!ctx) throw new Error('useFamily must be used inside FamilyProvider')
  return ctx
}
