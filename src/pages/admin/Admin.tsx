import { Navigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useFamily } from '../../family/FamilyProvider'
import { CalendarLinks } from '../../components/CalendarLinks'
import { PageHeader } from '../../components/PageHeader'
import { CreateFamily } from './CreateFamily'
import { HomeState } from './HomeState'
import { Invitations } from './Invitations'
import { MembersTable } from './MembersTable'
import { OfferChains } from './OfferChains'

// Verwaltung: without a family it offers creation, otherwise admin-only management.
export function Admin() {
  const { t } = useTranslation()
  const { family, role, loading } = useFamily()

  if (loading) return null
  if (!family) return <CreateFamily />
  if (role !== 'admin') return <Navigate to="/" replace />

  return (
    <>
      <PageHeader photo="house" title={t('nav.admin')}>
        <p className="muted">{family.name}</p>
      </PageHeader>
      <HomeState familyId={family.id} current={family.home_state} />
      <OfferChains familyId={family.id} current={family.offer_chains} />
      <CalendarLinks
        familyId={family.id}
        shared
        canWrite
        title={t('calendars.sharedTitle')}
        intro={t('calendars.sharedIntro')}
      />
      <Invitations familyId={family.id} />
      <MembersTable familyId={family.id} />
    </>
  )
}
