import { flushSync } from 'react-dom'

const FLY_TIME = 550 // milliseconds

function middle(element) {
  const box = element.getBoundingClientRect()
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 }
}

// Flies a small label with the product name between two places on the screen.
// onLand runs exactly once, at the end, also when the animation cannot play.
function fly(from, to, name, returning, onLand) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    onLand()
    return
  }

  const outer = document.createElement('div')
  const label = document.createElement('span')
  outer.className = returning ? 'fly-item returning' : 'fly-item'
  outer.setAttribute('aria-hidden', 'true')
  outer.style.left = from.x + 'px'
  outer.style.top = from.y + 'px'
  label.textContent = name
  outer.append(label)
  document.body.append(outer)

  // Sideways and up-down move at a different pace, which makes a curve
  const x = to.x - from.x
  const y = to.y - from.y
  const lift = Math.min(0, y) - 70

  label.animate([
    { transform: 'translate(-50%, -50%) translateY(0) scale(0.6)', opacity: 0.6, easing: 'ease-out' },
    { transform: `translate(-50%, -50%) translateY(${lift}px) scale(1.1)`, opacity: 1, offset: 0.4, easing: 'ease-in' },
    { transform: `translate(-50%, -50%) translateY(${y}px) scale(0.5)`, opacity: 0.5 }
  ], { duration: FLY_TIME, fill: 'forwards' })

  outer.animate(
    [{ transform: 'translateX(0)' }, { transform: `translateX(${x}px)` }],
    { duration: FLY_TIME, easing: 'ease-in-out', fill: 'forwards' }
  )

  // A timer also ends when the browser tab is in the background; an animation may not
  setTimeout(() => {
    outer.remove()
    onLand()
  }, FLY_TIME)
}

function glow(element) {
  element?.animate(
    [{ boxShadow: 'inset 0 0 0 200px rgb(37 99 235 / 0.35)' }, { boxShadow: 'inset 0 0 0 200px rgb(37 99 235 / 0)' }],
    { duration: 600, easing: 'ease-out' }
  )
}

const canAnimate = () => !window.matchMedia('(prefers-reduced-motion: reduce)').matches
const findLine = (bill, productId) => bill.querySelector(`[data-product="${productId}"]`)
const findBar = () => {
  const bar = document.querySelector('.pos-bill-bar')
  return bar && bar.offsetHeight > 0 ? bar : null
}

// From the pressed Add button to the bill. onLand puts the item on the bill.
export function flyToBill(button, name, bill, productId, onLand) {
  const from = middle(button)

  // Wait one frame: the bar on small screens appears with the first item
  requestAnimationFrame(() => {
    const list = bill.querySelector('.pos-lines')
    const line = findLine(bill, productId)
    const last = list.querySelector('.pos-line:last-of-type')

    // A long bill scrolls: show the item, or the end where it will appear
    if (line) {
      const top = line.offsetTop - list.offsetTop
      if (top < list.scrollTop || top + line.offsetHeight > list.scrollTop + list.clientHeight) {
        list.scrollTop = top - (list.clientHeight - line.offsetHeight) / 2
      }
    } else {
      list.scrollTop = list.scrollHeight
    }

    const listBox = list.getBoundingClientRect()
    const place = line
      ? line.offsetTop + line.offsetHeight / 2
      : last ? last.offsetTop + last.offsetHeight + 30 : list.offsetTop + 40
    let to = {
      x: listBox.left + 70,
      y: Math.min(listBox.bottom - 10, listBox.top + place - list.offsetTop - list.scrollTop)
    }

    // On small screens the bill may be out of view: go to the bar at the bottom
    const bar = to.y < 0 || to.y > window.innerHeight ? findBar() : null
    if (bar) {
      const box = bar.getBoundingClientRect()
      to = { x: box.left + 60, y: box.top + box.height / 2 }
    }

    fly(from, to, name, false, () => {
      // Draw the bill at once, so that a new item can be scrolled into view
      flushSync(onLand)
      if (!line) list.scrollTop = list.scrollHeight
      if (!canAnimate()) return

      // A new line has its own entry animation
      glow(bar || line)
      bill.querySelector('.pos-bill-title span')?.animate(
        [{ transform: 'scale(1)' }, { transform: 'scale(1.35)' }, { transform: 'scale(1)' }],
        { duration: 320, easing: 'ease-out' }
      )
    })
  })
}

// From the bill back to the product. onLand takes the item off the bill.
export function flyFromBill(button, name, productId, onLand) {
  const line = button.closest('.pos-line').querySelector('.pos-line-name')
  const card = document.querySelector(`[data-card="${productId}"]`)
  const to = middle(card || document.querySelector('.pos-grid'))

  // The product may be scrolled out of view: leave over the edge of the screen
  to.y = Math.min(window.innerHeight + 30, Math.max(-30, to.y))

  fly(middle(line), to, name, true, () => {
    onLand()
    if (canAnimate()) glow(card)
  })
}
