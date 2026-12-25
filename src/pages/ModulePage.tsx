import { useTranslation } from 'react-i18next'
import { PageHeader, type Photo } from '../components/PageHeader'

// Placeholder for modules and tabs that are not built yet (titleKey = translation key of the title).
export function ModulePage({ titleKey, photo }: { titleKey: string; photo: Photo }) {
  const { t } = useTranslation()
  return (
    <>
      <PageHeader photo={photo} title={t(titleKey)} />
      <div className="card muted">{t('module.comingSoon')}</div>
    </>
  )
}
