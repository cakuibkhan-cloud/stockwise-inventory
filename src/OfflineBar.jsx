import { useEffect, useRef, useState } from 'react'
import { CircleAlert, CloudOff, CloudUpload, CircleCheck } from 'lucide-react'
import ActionButton from './ActionButton'
import { ADMIN_ONLY } from './lockReasons'
import { deleteEntry, describeEntry, retryEntry, takeOverEntries, useOffline } from './offline'
import { dateLocale, t } from './language'
import './offline.css'

const timeText = entry => new Date(entry.time).toLocaleString(dateLocale(), {
  day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false
})

const count = (n, one, many) => n === 1 ? t(one) : t(many, { n })

// Shows when there is no internet, how many entries wait, and which ones could
// not be saved. Nothing is shown when everything is in the database.
function OfflineBar({ isAdmin, userId }) {
  const { online, ready, entries, sending, needsLogin } = useOffline()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [allSaved, setAllSaved] = useState(false)
  const hadWaiting = useRef(false)

  const waiting = entries.filter(entry => entry.status === 'waiting')
  const problems = entries.filter(entry => entry.status === 'problem')
  const ofOthers = waiting.filter(entry => entry.user !== userId)

  // Does not open again by itself with the next entry
  if (open && entries.length === 0) setOpen(false)

  // "All entries are saved" for a few seconds after the last one was sent
  useEffect(() => {
    if (waiting.length > 0) {
      hadWaiting.current = true
      return
    }
    if (!hadWaiting.current) return

    hadWaiting.current = false
    setAllSaved(true)
    const timer = setTimeout(() => setAllSaved(false), 5000)
    return () => clearTimeout(timer)
  }, [waiting.length])

  async function run(action) {
    setBusy(true)
    try {
      await action()
    } catch (error) {
      alert(error.message)
    }
    setBusy(false)
  }

  function remove(entry) {
    const { number, text } = describeEntry(entry)

    if (window.confirm(t('Delete entry {number} ({text})? It was never saved in the database and cannot be brought back.', { number, text }))) {
      run(() => deleteEntry(entry.no))
    }
  }

  let look = null

  if (problems.length > 0) {
    look = ['problem', CircleAlert, count(problems.length,
      '1 entry could not be saved.', '{n} entries could not be saved.') +
      (online ? '' : ' ' + t('There is no internet.'))]
  } else if (!online && !ready) {
    look = ['problem', CloudOff, t('There is no internet. Nothing can be saved, because working without internet is not set up yet.')]
  } else if (!online) {
    look = ['offline', CloudOff, waiting.length === 0
      ? t('No internet. Go on working: entries are kept on this computer and saved when it is back.')
      : t('No internet.') + ' ' + count(waiting.length,
        '1 entry is kept on this computer and is saved when the internet is back.',
        '{n} entries are kept on this computer and are saved when the internet is back.')]
  } else if (waiting.length > ofOthers.length && needsLogin) {
    look = ['offline', CloudUpload, count(waiting.length, '1 entry waits.', '{n} entries wait.') + ' ' +
      t('Sign out and sign in again if this message stays.')]
  } else if (waiting.length > ofOthers.length) {
    look = ['offline', CloudUpload, count(waiting.length, 'Saving 1 entry...', 'Saving {n} entries...')]
  } else if (ofOthers.length > 0) {
    look = ['offline', CloudUpload, t('Entries that wait on this computer: {n}. They are saved when {email} signs in here.', {
      n: ofOthers.length, email: [...new Set(ofOthers.map(entry => entry.email))].join(', ')
    })]
  } else if (allSaved) {
    look = ['saved', CircleCheck, t('All entries are saved in the database.')]
  }

  if (!look) return null

  const [kind, Icon, text] = look

  return (
    <>
      <div className={'offline-bar offline-' + kind}>
        <Icon aria-hidden="true" />
        <span role="status">{text}</span>

        {entries.length > 0 && (
          <button type="button" className="offline-open" onClick={() => setOpen(true)}>
            {t('See the entries')}
          </button>
        )}
      </div>

      {open && (
        <div className="modal-backdrop offline-backdrop" onClick={() => setOpen(false)}>
          <div className="modal-panel offline-panel" role="dialog" aria-label={t('Entries on this computer')} onClick={event => event.stopPropagation()}>
            <h2>{t('Entries on this computer')}</h2>
            <p>{t('These are not in the database yet. Do not clear the data of this browser.')}</p>

            <ul>
              {[...problems, ...waiting].map(entry => {
                const { number, text: words } = describeEntry(entry)

                return (
                  <li key={entry.no} className={entry.status}>
                    <div>
                      <strong>{words}</strong>
                      <small>
                        {number} · <bdi>{timeText(entry)}</bdi> · {entry.email}
                      </small>
                      {entry.status === 'problem' && <em>{entry.problem}</em>}
                    </div>

                    {entry.status === 'waiting'
                      ? <span className="offline-waits">{t('Waiting')}</span>
                      : (
                        <div className="btn-row">
                          <ActionButton small kind="refresh" disabled={busy || sending} onClick={() => run(() => retryEntry(entry.no))}>
                            {t('Try again')}
                          </ActionButton>
                          <ActionButton small kind="delete" locked={isAdmin ? '' : ADMIN_ONLY} disabled={busy || sending} onClick={() => remove(entry)}>
                            {t('Delete')}
                          </ActionButton>
                        </div>
                      )}
                  </li>
                )
              })}
            </ul>

            {problems.length > 0 && (
              <p>{t('Entries that could not be saved are not counted in the stock and the balances. Correct the cause, such as the stock of a product, and press Try again.')}</p>
            )}

            {isAdmin && ofOthers.length > 0 && (
              <p>{t('Some entries were made by another user. You can save them now; they are then recorded in your name.')}</p>
            )}

            <div className="btn-row">
              {isAdmin && ofOthers.length > 0 && (
                <ActionButton kind="save" disabled={busy || sending || !online} onClick={() => run(takeOverEntries)}>
                  {t('Save them now')}
                </ActionButton>
              )}
              <ActionButton kind="cancel" onClick={() => setOpen(false)}>{t('Close')}</ActionButton>
            </div>
          </div>
        </div>
      )}
    </>
  )
}

export default OfflineBar
