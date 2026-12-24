import { Package } from 'lucide-react'
import ThemeToggle from './ThemeToggle'
import './auth.css'

// Shared frame for the login, password and loading screens
function AuthLayout({ title, text, theme, onThemeChange, children }) {
  return (
    <div className="auth-screen">
      <aside className="auth-brand">
        <div className="auth-logo">
          <Package aria-hidden="true" />
          StockWise
        </div>
        <p>Stock, sales and customer accounts for your shop, in one place.</p>
      </aside>

      <main className="auth-main">
        <ThemeToggle theme={theme} onChange={onThemeChange} />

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
