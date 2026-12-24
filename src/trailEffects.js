import { TRAIL_COLORS } from './trailSettings'

const MAX_PARTICLES = 250
const RAINBOW = [
  '239, 68, 68', '249, 115, 22', '234, 179, 8', '34, 197, 94', '6, 182, 212', '59, 130, 246', '217, 70, 239'
]
const random = (from, to) => from + Math.random() * (to - from)

// Draws one mouse trail effect on a canvas.
// draw() returns true while something is still moving or fading.
export function createTrail(context, { effect, color, length, speed }) {
  const { main, second, glow } = TRAIL_COLORS[color]
  const size = length / 28 // 1 at the default length
  let points = [] // rainbow and aurora
  let sparkles = []
  let rings = []
  let fireflies = []
  let dots = []
  let mouse = null
  let lastMove = 0
  let hue = 0
  let ringDistance = 0

  function addSparkle(x, y, vx, vy, fade, color) {
    sparkles.push({ x, y, vx, vy, fade, color, size: random(1.5, 4.5), alpha: 1, bright: Math.random() < 0.5 })
    if (sparkles.length > MAX_PARTICLES) sparkles.shift()
  }

  function move(x, y, now) {
    const vx = mouse ? x - mouse.x : 0
    const vy = mouse ? y - mouse.y : 0
    const distance = Math.hypot(vx, vy)

    mouse = { x, y }
    lastMove = now

    if (effect === 'rainbow') {
      // The colour changes with the distance moved
      hue = (hue + distance * 0.12 * speed) % 360
      points.push({ x, y, hue, life: 1 })
    }

    if (effect === 'aurora') {
      points.push({ x, y, life: 1 })
      if (points.length > length * 1.6) points.shift()
    }

    if (effect === 'sparkles') {
      const count = Math.min(5, Math.max(1, Math.floor(distance / 6)))

      for (let i = 0; i < count; i++) {
        addSparkle(
          x + random(-7, 7),
          y + random(-7, 7),
          random(-0.8, 0.8) + vx * 0.08,
          random(-1.2, 0.4) + vy * 0.08,
          (0.015 + (11 - speed) * 0.002 + random(0, 0.012)) / size
        )
      }
    }

    if (effect === 'dots' && dots.length === 0) {
      dots = Array.from({ length: Math.max(8, Math.floor(length / 1.8)) }, () => ({ x, y }))
    }

    if (effect === 'rings') {
      ringDistance += distance

      if (ringDistance >= Math.max(16, 48 - speed * 2.8)) {
        ringDistance = 0
        rings.push({ x, y, r: 4, maxR: 45 + length * 1.6 })
      }
    }

    if (effect === 'fireflies') {
      const count = Math.min(3, Math.max(1, Math.floor(distance / 10)))

      for (let i = 0; i < count; i++) {
        fireflies.push({
          x: x + random(-10, 10),
          y: y + random(-10, 10),
          vx: random(-0.4, 0.4) + vx * 0.12,
          vy: random(-0.75, 0.05) + vy * 0.12,
          radius: random(6, 20),
          alpha: 0.9,
          fade: Math.max(0.006, 0.026 - length * 0.0003)
        })
      }

      if (fireflies.length > MAX_PARTICLES) fireflies.splice(0, fireflies.length - MAX_PARTICLES)
    }
  }

  // A small burst where the mouse is clicked
  function click(x, y) {
    if (effect === 'rainbow') return

    if (effect === 'rings') {
      rings.push({ x, y, r: 6, maxR: 120 })
      return
    }

    for (let i = 0; i < 12; i++) {
      const angle = (Math.PI * 2 * i) / 12 + random(0, 0.3)
      const force = random(1.5, 5)
      addSparkle(x, y, Math.cos(angle) * force, Math.sin(angle) * force, random(0.02, 0.04))
    }
  }

  // A finger tapped the screen: a ring and a burst in the chosen style
  function tap(x, y) {
    const rainbow = effect === 'rainbow'

    rings.push({ x, y, r: 6, maxR: 40 + length * 0.6, color: rainbow ? RAINBOW[5] : undefined })

    if (effect === 'rings') {
      rings.push({ x, y, r: 2, maxR: 80 + length })
      return
    }

    for (let i = 0; i < 14; i++) {
      const angle = (Math.PI * 2 * i) / 14 + random(0, 0.3)
      const force = random(1.5, 4)
      const vx = Math.cos(angle) * force
      const vy = Math.sin(angle) * force

      if (effect === 'fireflies') {
        fireflies.push({ x, y, vx, vy, radius: random(6, 14), alpha: 0.9, fade: 0.025 })
      } else {
        addSparkle(x, y, vx, vy, random(0.02, 0.035) / size, rainbow ? RAINBOW[i % RAINBOW.length] : undefined)
      }
    }
  }

  // The mouse left the page: do not join this place to where it comes back
  function leave() {
    points = []
    dots = []
    mouse = null
  }

  function circle(x, y, radius) {
    context.beginPath()
    context.arc(x, y, radius, 0, Math.PI * 2)
  }

  function drawLines(step) {
    const fade = effect === 'rainbow'
      ? 0.028 / size
      : 0.018 + speed * 0.003

    points.forEach(point => { point.life -= fade * step })
    points = points.filter(point => point.life > 0)

    context.lineCap = 'round'

    for (let i = 1; i < points.length; i++) {
      const from = points[i - 1]
      const to = points[i]

      if (effect === 'rainbow') {
        context.strokeStyle = `hsla(${to.hue}, 95%, 58%, ${to.life * 0.8})`
        context.lineWidth = Math.max(1, 9 * to.life)
      } else {
        const progress = i / points.length
        context.strokeStyle = `rgba(${progress > 0.5 ? main : second}, ${to.life * progress})`
        context.lineWidth = Math.max(1, progress * 14 * to.life)
        context.shadowBlur = 18
        context.shadowColor = `rgb(${glow})`
      }

      context.beginPath()
      context.moveTo(from.x, from.y)
      context.lineTo(to.x, to.y)
      context.stroke()
    }

    context.shadowBlur = 0
    return points.length > 0
  }

  function drawDots(step, now) {
    // Fade away when the mouse rests, so the dots do not hide what is under it
    const visible = Math.min(1, Math.max(0, 1 - (now - lastMove - 250) / 400))

    if (visible === 0 || !mouse) {
      dots = []
      return false
    }

    const pull = Math.min(0.65, 0.12 + speed * 0.045)

    dots.forEach((dot, i) => {
      const target = i === 0 ? mouse : dots[i - 1]
      const share = 1 - (1 - pull * (i === 0 ? 1 : 0.85)) ** step
      dot.x += (target.x - dot.x) * share
      dot.y += (target.y - dot.y) * share
    })

    context.shadowColor = `rgb(${glow})`
    context.shadowBlur = 14

    for (let i = dots.length - 1; i >= 0; i--) {
      const ratio = 1 - i / dots.length
      circle(dots[i].x, dots[i].y, 3 + ratio * 9)
      context.fillStyle = `rgba(${i % 2 === 0 ? main : second}, ${(0.12 + ratio * 0.5) * visible})`
      context.fill()
    }

    context.shadowBlur = 0
    return true
  }

  function drawSparkles(step, dark) {
    const drift = 0.6 + speed * 0.12

    sparkles.forEach(sparkle => {
      sparkle.x += sparkle.vx * drift * step
      sparkle.y += sparkle.vy * drift * step
      sparkle.alpha -= sparkle.fade * step
    })
    sparkles = sparkles.filter(sparkle => sparkle.alpha > 0)

    context.shadowColor = `rgb(${main})`
    context.shadowBlur = dark ? 12 : 4

    sparkles.forEach(sparkle => {
      // White sparkles would be invisible on the light theme
      const fill = sparkle.color || (sparkle.bright ? (dark ? '255, 255, 255' : second) : (dark ? glow : main))
      context.fillStyle = `rgba(${fill}, ${sparkle.alpha})`
      circle(sparkle.x, sparkle.y, sparkle.size * sparkle.alpha)
      context.fill()
    })

    context.shadowBlur = 0
    return sparkles.length > 0
  }

  function drawRings(step, dark) {
    rings.forEach(ring => { ring.r += (0.8 + speed * 0.28) * step })
    rings = rings.filter(ring => ring.r < ring.maxR)

    context.lineWidth = 1.6
    context.shadowColor = `rgb(${main})`
    context.shadowBlur = dark ? 12 : 4

    rings.forEach(ring => {
      context.strokeStyle = `rgba(${ring.color || (dark ? glow : main)}, ${(1 - ring.r / ring.maxR) * 0.85})`
      circle(ring.x, ring.y, ring.r)
      context.stroke()
    })

    context.shadowBlur = 0
    return rings.length > 0
  }

  function drawSpotlight() {
    if (!mouse) return

    const radius = 110 + length * 4
    const light = context.createRadialGradient(mouse.x, mouse.y, 10, mouse.x, mouse.y, radius)
    light.addColorStop(0, `rgba(${glow}, 0.28)`)
    light.addColorStop(0.4, `rgba(${main}, 0.12)`)
    light.addColorStop(1, `rgba(${main}, 0)`)
    context.fillStyle = light
    circle(mouse.x, mouse.y, radius)
    context.fill()
  }

  function drawFireflies(step, dark) {
    const drift = 0.5 + speed * 0.1

    fireflies.forEach(fly => {
      fly.x += fly.vx * drift * step
      fly.y += fly.vy * drift * step
      fly.alpha -= fly.fade * step
    })
    fireflies = fireflies.filter(fly => fly.alpha > 0)

    fireflies.forEach(fly => {
      const light = context.createRadialGradient(fly.x, fly.y, 0, fly.x, fly.y, fly.radius)
      light.addColorStop(0, `rgba(${dark ? '255, 255, 255' : second}, ${fly.alpha * 0.9})`)
      light.addColorStop(0.35, `rgba(${dark ? glow : main}, ${fly.alpha * 0.55})`)
      light.addColorStop(1, `rgba(${main}, 0)`)
      context.fillStyle = light
      circle(fly.x, fly.y, fly.radius)
      context.fill()
    })

    return fireflies.length > 0
  }

  // step is 1 for a normal 60-per-second frame, so speed is equal on all screens
  function draw(step, now, dark) {
    if (effect === 'spotlight') drawSpotlight()

    const active = [
      drawLines(step),
      dots.length > 0 && drawDots(step, now),
      drawRings(step, dark),
      drawFireflies(step, dark),
      drawSparkles(step, dark)
    ]

    return active.includes(true)
  }

  return { move, click, tap, leave, draw }
}
