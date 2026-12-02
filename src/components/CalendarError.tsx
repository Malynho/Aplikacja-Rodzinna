import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useFamily } from '../family/FamilyProvider'

const OWNER_PROBLEMS = ['owner_reconnect', 'owner_not_writable']

// Error of a calendar action; for a problem with the family calendar's owner connection the admin also gets the way to fix it.
export function CalendarError({ code }: { code: string }) {
  const { t } = useTranslation()
  const { role } = useFamily()
  return (
    <p className="error">
      {t(`calendars.errors.${code}`)}
      {role === 'admin' && OWNER_PROBLEMS.includes(code) && (
        <>
          {' '}
          <Link to="/admin">{t('calendars.errors.adminReconnect')}</Link>
        </>
      )}
    </p>
  )
}
