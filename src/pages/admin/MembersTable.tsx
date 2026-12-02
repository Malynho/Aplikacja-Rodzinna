import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../../auth/AuthProvider'
import { useFamily } from '../../family/FamilyProvider'
import { useMembers, type Member } from '../../hooks/useMembers'
import { supabase } from '../../lib/supabase'

// Modules that carry a per-member permission (Verwaltung itself is admin-only).
const MODULES = ['kitchen', 'todo', 'notes', 'calendar'] as const
const LEVELS = ['none', 'read', 'write'] as const
const ROLE_ERRORS = ['forbidden', 'last_admin', 'creator_protected', 'not_member'] // codes of set_member_role
type Level = (typeof LEVELS)[number]

export function MembersTable({ familyId }: { familyId: string }) {
  const { t } = useTranslation()
  const { user } = useAuth()
  const { family, reload: reloadFamily } = useFamily()
  const { members, reload: reloadMembers } = useMembers(familyId)
  const [access, setAccess] = useState<Record<string, Level>>({}) // key: "<userId>:<module>"
  const [calendarOwner, setCalendarOwner] = useState<string | null>(null) // runs the family calendar with their Google token
  const [error, setError] = useState<string | null>(null) // key under admin.members.errors, or saveError

  const load = useCallback(async () => {
    const [{ data: perms }, { data: shared }] = await Promise.all([
      supabase.from('module_permissions').select('user_id, module, access').eq('family_id', familyId),
      supabase.from('calendar_links').select('owner_user_id').eq('family_id', familyId).eq('shared', true),
    ])
    setCalendarOwner(shared?.[0]?.owner_user_id ?? null)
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
    setError(error ? 'saveError' : null)
    if (error) load() // restore the real state
  }

  const nameOf = (m: Member) => m.name || '—'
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
    setError(error ? 'saveError' : null)
    load()
    reloadMembers()
  }

  // Role changes go only through the database function (it checks admin rights, the last admin and the creator).
  async function setRole(m: Member, role: Member['role']) {
    const base = role === 'admin' ? 'confirmPromote' : 'confirmDemote'
    const calendar = role === 'member' && m.user_id === calendarOwner ? ` ${t('admin.members.confirmDemoteCalendar', { name: nameOf(m) })}` : ''
    if (!window.confirm(t(`admin.members.${base}`, { name: nameOf(m) }) + calendar)) return
    const { error } = await supabase.rpc('set_member_role', { fid: familyId, target: m.user_id, new_role: role })
    const code = error?.message ?? ''
    setError(error ? (ROLE_ERRORS.includes(code) ? code : 'saveError') : null)
    await Promise.all([reloadMembers(), reloadFamily()]) // reloading the family also moves a demoted caller out of Verwaltung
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
                <td>
                  <div className="member-actions">
                    <span>{t(`admin.role.${m.role}`)}</span>
                    {m.role === 'member' && (
                      <button className="link-btn" onClick={() => setRole(m, 'admin')}>
                        {t('admin.members.makeAdmin')}
                      </button>
                    )}
                    {/* not for yourself, and not for the creator of the family */}
                    {m.role === 'admin' && m.user_id !== user?.id && m.user_id !== family?.created_by && (
                      <button className="link-btn" onClick={() => setRole(m, 'member')}>
                        {t('admin.members.removeAdmin')}
                      </button>
                    )}
                  </div>
                </td>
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
        {error && <p className="error">{t(error === 'saveError' ? 'admin.saveError' : `admin.members.errors.${error}`)}</p>}
      </div>
    </section>
  )
}
