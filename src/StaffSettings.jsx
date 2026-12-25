import Locked from './Locked'
import MouseTrailSettings from './MouseTrailSettings'
import { ADMIN_ONLY } from './lockReasons'
import { SETTINGS_TABS } from './settingsTabs'
import './settings.css'

// Settings for everyone who is not an Administrator: only the mouse trail opens.
// The Administrator's page is not used here, so no shop or user data is loaded.
function StaffSettings() {
  return (
    <section className="settings">
      <nav className="page-tabs" aria-label="Settings">
        {SETTINGS_TABS.map(item => item.view === 'trail' ? (
          <button key={item.view} type="button" aria-pressed="true">{item.label}</button>
        ) : (
          <Locked key={item.view} reason={ADMIN_ONLY}>
            <button type="button" disabled>{item.label}</button>
          </Locked>
        ))}
      </nav>

      <MouseTrailSettings />
    </section>
  )
}

export default StaffSettings
