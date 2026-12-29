import { Moon, Sun } from 'lucide-react'
import { t } from './language'

function ThemeToggle({ theme, onChange }) {
  const next = theme === 'dark' ? 'light' : 'dark'
  const label = t(next === 'dark' ? 'Switch to dark mode' : 'Switch to light mode')

  return (
    <button
      type="button"
      className="theme-toggle"
      aria-label={label}
      title={label}
      onClick={() => onChange(next)}
    >
      {theme === 'dark' ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
    </button>
  )
}

export default ThemeToggle
