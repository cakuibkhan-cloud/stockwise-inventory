import { LayoutGrid, List } from 'lucide-react'
import { t } from './language'
import './itemView.css'

const VIEWS = [
  { view: 'list', label: 'List', Icon: List },
  { view: 'cards', label: 'Cards', Icon: LayoutGrid }
]

// small: only the icons, for a narrow place
function ViewToggle({ view, onChange, small = false }) {
  return (
    <div className="view-toggle" role="group" aria-label={t('View')}>
      {VIEWS.map(({ view: value, label, Icon }) => (
        <button
          key={value}
          type="button"
          aria-pressed={view === value}
          aria-label={small ? t(label) : undefined}
          title={small ? t(label) : undefined}
          onClick={() => onChange(value)}
        >
          <Icon aria-hidden="true" />
          {!small && <span>{t(label)}</span>}
        </button>
      ))}
    </div>
  )
}

export default ViewToggle
