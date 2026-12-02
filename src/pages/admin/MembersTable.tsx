import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNames } from '../../hooks/useNames'
import { supabase } from '../../lib/supabase'

// Modules that carry a per-member permission (Verwaltung itself is admin-only).
const MODULES = ['kitchen', 'todo', 'notes', 'calendar'] as const
const LEVELS = ['none', 'read', 'write'] as const
type Level = (typeof LEVELS)[number]

interface Member {
  user_id: string
  role: 'admin' | 'member'
}

export function MembersTable({ familyId }: { familyId: string }) {
  const { t } = useTranslation()
  const [members, setMembers] = useState<Member[]>([])
  const names = useNames(members.map((m) => m.user_id))
  const [access, setAccess] = useState<Record<string, Level>>({}) // key: "<userId>:<module>"
  const [calendarOwner, setCalendarOwner] = useState<string | null>(null) // runs the family calendar with their Google token
  const [error, setError] = useState(false)

  const load = useCallback(async () => {
    const { data: rows } = await supabase
      .from('family_members')
      .select('user_id, role')
      .eq('family_id', familyId)
    const [{ data: perms }, { data: shared }] = await Promise.all([
      supabase.from('module_permissions').select('user_id, module, access').eq('family_id', familyId),
      supabase.from('calendar_links').select('owner_user_id').eq('family_id', familyId).eq('shared', true),
    ])
    setCalendarOwner(shared?.[0]?.owner_user_id ?? null)
    setMembers((rows ?? []).map((r) => ({ user_id: r.user_id, role: r.role })))
    setAccess(Object.fromEntries((perms ?? []).map((p) => [`${p.user_id}:${p.module}`, p.access])))
  }, [familyId])

  useEffect(() => {
    load()
  }, [load])

  async function setLevel(userId: string, mod: string, level: Level) {
    setAccess((a) => ({ ...a, [`${userId}:${mod}`]: level }))
    const { error } = await supabase
      .from('module_permissions')
      .upsert(
        { family_id: familyId, user_id: userId, module: mod, access: level },
        { onConflict: 'family_id,user_id,module' },
      )
    setError(!!error)
    if (error) load() // restore the real state
  }

  const nameOf = (m: Member) => names.get(m.user_id) || '—'
  const sorted = [...members].sort((a, b) =>
    a.role === b.role ? nameOf(a).localeCompare(nameOf(b)) : a.role === 'admin' ? -1 : 1,
  )

  async function remove(m: Member) {
    const key = m.user_id === calendarOwner ? 'confirmRemoveCalendarOwner' : 'confirmRemove'
    if (!window.confirm(t(`admin.members.${key}`, { name: nameOf(m) }))) return
    const { error } = await supabase
      .from('family_members')
      .delete()
      .eq('family_id', familyId)
      .eq('user_id', m.user_id)
    setError(!!error)
    load()
  }

  return (
    <section className="section">
      <h2>{t('admin.members.title')}</h2>
      <div className="card table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>{t('admin.members.person')}</th>
              <th>{t('admin.members.role')}</th>
              {MODULES.map((mod) => (
                <th key={mod}>{t(`nav.${mod}`)}</th>
              ))}
              <th />
            </tr>
          </thead>
          <tbody>
            {sorted.map((m) => (
              <tr key={m.user_id}>
                <td>{nameOf(m)}</td>
                <td>{t(`admin.role.${m.role}`)}</td>
                {m.role === 'admin' ? (
                  <td className="muted" colSpan={MODULES.length}>
                    {t('admin.members.fullAccess')}
                  </td>
                ) : (
                  MODULES.map((mod) => (
                    <td key={mod}>
                      <select
                        className="input"
                        value={access[`${m.user_id}:${mod}`] ?? 'none'}
                        onChange={(e) => setLevel(m.user_id, mod, e.target.value as Level)}
                      >
                        {LEVELS.map((l) => (
                          <option key={l} value={l}>
                            {t(`admin.access.${l}`)}
                          </option>
                        ))}
                      </select>
                    </td>
                  ))
                )}
                <td>
                  {m.role === 'member' && (
                    <button className="link-btn" onClick={() => remove(m)}>
                      {t('admin.members.remove')}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {error && <p className="error">{t('admin.saveError')}</p>}
      </div>
    </section>
  )
}
