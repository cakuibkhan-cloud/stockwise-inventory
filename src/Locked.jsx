import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { t } from './language'
import './locked.css'

// Closes the message that is open now, so that only one shows at a time
let closeMessage = () => {}

// Around a button that this role may see but not use. The button itself is
// disabled. It moves away from the mouse, and a click or tap shows the reason.
function Locked({ reason, children }) {
  const [move, setMove] = useState(0)
  const [told, setTold] = useState(0)
  const boxRef = useRef(null)

  useEffect(() => {
    if (!told) return
    const timer = setTimeout(() => setTold(0), 2500)
    return () => clearTimeout(timer)
  }, [told])

  function moveAway(event) {
    if (event.pointerType !== 'mouse') return

    const box = boxRef.current.getBoundingClientRect()
    const distance = box.height + 4
    const scrollBox = boxRef.current.closest('.table-box, .alerts-panel')
    const bottom = scrollBox ? scrollBox.getBoundingClientRect().bottom : Infinity
    const fromTop = event.clientY < box.top + box.height / 2

    // Down only where there is room, so that no scroll bar appears
    setMove(fromTop && box.bottom + distance < bottom - 4 ? distance : -distance)
  }

  function tell() {
    closeMessage()
    closeMessage = () => setTold(0)
    setTold(current => current + 1)
  }

  return (
    <span
      ref={boxRef}
      className="locked"
      title={t(reason)}
      style={{ '--move': move + 'px' }}
      onPointerEnter={moveAway}
      onPointerLeave={() => setMove(0)}
      onClick={tell}
    >
      {children}
      {told > 0 && createPortal(
        <div key={told} className="toast toast-pop lock-note" role="status">{t(reason)}</div>,
        document.body
      )}
    </span>
  )
}

export default Locked
