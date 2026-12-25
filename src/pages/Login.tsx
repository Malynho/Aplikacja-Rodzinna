import { Link, Navigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../auth/AuthProvider'
import { Controls } from '../components/Controls'

export function Login() {
  const { t } = useTranslation()
  const { user, loading, signInWithGoogle } = useAuth()

  if (loading) return null
  if (user) return <Navigate to="/" replace />

  return (
    <div className="login">
      <div className="card login-card">
        <img src="/favicon.svg" alt="" width="64" height="64" />
        <div>
          <h1>{t('app.name')}</h1>
          <p className="muted">{t('auth.tagline')}</p>
        </div>
        <button className="primary" onClick={signInWithGoogle}>
          {t('auth.signInGoogle')}
        </button>
        <Controls />
        <Link to="/datenschutz">{t('auth.privacyLink')}</Link>
      </div>
    </div>
  )
}
