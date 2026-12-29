import { Package } from 'lucide-react'
import LanguageToggle from './LanguageToggle'
import ThemeToggle from './ThemeToggle'
import { t } from './language'
import './auth.css'

// Shared frame for the login, password and loading screens
function AuthLayout({ title, text, theme, onThemeChange, language, onLanguageChange, children }) {
  return (
    <div className="auth-screen">
      <aside className="auth-brand">
        <div className="auth-logo">
          <Package aria-hidden="true" />
          StockWise
        </div>
        <p>{t('Stock, sales and customer accounts for your shop, in one place.')}</p>
      </aside>

      <main className="auth-main">
        <div className="auth-tools">
          <LanguageToggle language={language} onChange={onLanguageChange} />
          <ThemeToggle theme={theme} onChange={onThemeChange} />
        </div>

        <div className="auth-card">
          <h1>{title}</h1>
          {text && <p>{text}</p>}
          {children}
        </div>
      </main>
    </div>
  )
}

export default AuthLayout
