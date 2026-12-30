import { useRef, useState } from 'react'
import { ImagePlus } from 'lucide-react'
import ActionButton from './ActionButton'
import { BACKGROUNDS, chooseBackground, choosePicture, removePicture, useBackground } from './background'

// One background to choose, with a small example of it
function Option({ name, label, children, ...rest }) {
  return (
    <button type="button" {...rest}>
      <span className={`background-example bg-${name}`}>{children}</span>
      {label}
    </button>
  )
}

function BackgroundSettings() {
  const { value, picture } = useBackground()
  const fileInput = useRef(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  const openFiles = () => fileInput.current.click()

  function choose(next) {
    setMessage('')
    chooseBackground(next)
  }

  async function openPicture(event) {
    const input = event.target
    const file = input.files[0]
    if (!file) return

    setBusy(true)
    setMessage('')

    try {
      const kept = await choosePicture(file)
      if (!kept) setMessage('This device has no room to keep the picture. It goes away when you close the page.')
    } catch {
      setMessage('This file could not be opened as a picture. Try a JPG or PNG file.')
    } finally {
      setBusy(false)
      // So that the same file can be chosen again
      input.value = ''
    }
  }

  return (
    <div className="settings-box">
      <h3>Background</h3>
      <p>
        Choose a background, or use a picture of your own. Saved on this device only;
        the picture is not sent to the internet.
      </p>

      <div className="background-options" role="group" aria-label="Background">
        {BACKGROUNDS.map(item => (
          <Option
            key={item.value}
            name={item.value}
            label={item.label}
            aria-pressed={value === item.value}
            onClick={() => choose(item.value)}
            disabled={busy}
          />
        ))}
        <Option
          name="picture"
          label="My picture"
          aria-pressed={value === 'picture'}
          onClick={picture ? () => choose('picture') : openFiles}
          disabled={busy}
        >
          {!picture && <ImagePlus aria-hidden="true" />}
        </Option>
      </div>

      <input ref={fileInput} type="file" accept="image/*" aria-label="Background picture" hidden onChange={openPicture} />

      {picture && (
        <div className="background-picture-buttons">
          <ActionButton kind="edit" small onClick={openFiles} disabled={busy}>
            Change picture
          </ActionButton>
          <ActionButton kind="delete" small onClick={() => { setMessage(''); removePicture() }} disabled={busy}>
            Remove picture
          </ActionButton>
        </div>
      )}

      {message && <p role="status">{message}</p>}
    </div>
  )
}

export default BackgroundSettings
