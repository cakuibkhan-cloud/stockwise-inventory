import { useEffect, useRef } from 'react'
import { createTrail } from './trailEffects'
import { useTrailSettings } from './trailSettings'

// The mouse trail chosen in Settings. It never blocks clicks, does nothing on
// touch screens, and stays off when the device is set to reduce motion.
function MouseTrail() {
  const canvasRef = useRef(null)
  const settings = useTrailSettings()

  useEffect(() => {
    if (settings.effect === 'off') return

    const canvas = canvasRef.current
    const context = canvas.getContext('2d')
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
    const trail = createTrail(context, settings)
    let frame = null
    let lastFrame = 0

    function clear() {
      context.clearRect(0, 0, window.innerWidth, window.innerHeight)
    }

    function resize() {
      const scale = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = window.innerWidth * scale
      canvas.height = window.innerHeight * scale
      context.setTransform(scale, 0, 0, scale, 0, 0)
    }

    function draw() {
      const now = performance.now()
      const step = Math.min(3, (now - lastFrame) / (1000 / 60))
      const dark = document.documentElement.dataset.theme === 'dark'

      lastFrame = now
      clear()

      // Stop when nothing moves any more, so an idle page uses no power
      frame = trail.draw(step, now, dark) ? requestAnimationFrame(draw) : null
    }

    function start() {
      if (frame !== null) return
      lastFrame = performance.now()
      frame = requestAnimationFrame(draw)
    }

    const ignore = event => event.pointerType !== 'mouse' || reducedMotion.matches

    function handleMove(event) {
      if (ignore(event)) return
      trail.move(event.clientX, event.clientY, performance.now())
      start()
    }

    function handleClick(event) {
      if (ignore(event)) return
      trail.click(event.clientX, event.clientY)
      start()
    }

    function handleLeave() {
      trail.leave()
      start()
    }

    const page = document.documentElement

    resize()
    window.addEventListener('resize', resize)
    window.addEventListener('pointermove', handleMove, { passive: true })
    window.addEventListener('pointerdown', handleClick, { passive: true })
    page.addEventListener('pointerleave', handleLeave)

    return () => {
      window.removeEventListener('resize', resize)
      window.removeEventListener('pointermove', handleMove)
      window.removeEventListener('pointerdown', handleClick)
      page.removeEventListener('pointerleave', handleLeave)
      if (frame !== null) cancelAnimationFrame(frame)
      clear()
    }
  }, [settings])

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      style={{
        position: 'fixed',
        inset: 0,
        width: '100%',
        height: '100%',
        pointerEvents: 'none',
        zIndex: 10000
      }}
    />
  )
}

export default MouseTrail
