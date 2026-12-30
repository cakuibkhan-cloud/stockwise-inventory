import { useLayoutEffect, useRef } from 'react'

// Around a table. The headings scroll with the page and then stay at the top
// (App.css). That is not possible for a table that is too wide for the window:
// it gets data-wide, and scrolls sideways and down inside its own box.
function TableBox({ ref, className = '', children }) {
  const ownRef = useRef(null)
  const boxRef = ref ?? ownRef

  useLayoutEffect(() => {
    const box = boxRef.current
    const table = box.querySelector('table')

    let frame

    const measure = () => box.toggleAttribute('data-wide', table.offsetWidth > box.offsetWidth + 1)

    // In the next frame, because the change gives the box another size
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(measure)
    })

    measure()
    observer.observe(box)
    observer.observe(table)

    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
    }
  }, [boxRef])

  return <div ref={boxRef} className={'table-box ' + className}>{children}</div>
}

export default TableBox
