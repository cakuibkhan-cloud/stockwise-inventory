import { useLayoutEffect, useRef } from 'react'
import { Boxes, Lock } from 'lucide-react'
import { MenuIcon } from './icons'
import { t } from './language'
import './sidebar.css'
import './locked.css'

// Which movement the icon makes when the mouse is on it or it is selected
const MOVES = {
  Dashboard: 'hop',
  Products: 'hop',
  Sales: 'drive',
  Purchases: 'drive',
  Returns: 'back',
  Settings: 'turn',
  'Stock Adjustments': 'flip',
  Reports: 'grow'
}

function Sidebar({ items, locks, active, onSelect }) {
  const navRef = useRef(null)
  const markerRef = useRef(null)
  const menuRef = useRef(null)

  // Puts the blue marker behind the selected item. It slides there through CSS.
  useLayoutEffect(() => {
    const nav = navRef.current
    const marker = markerRef.current

    function place() {
      const item = nav.querySelector('.active')
      if (!item) return

      marker.style.width = item.offsetWidth + 'px'
      marker.style.height = item.offsetHeight + 'px'
      marker.style.transform = `translate(${item.offsetLeft}px, ${item.offsetTop}px)`
      void marker.offsetWidth
      marker.classList.add('ready') // no sliding the first time

      // On phones the menu scrolls sideways: keep the selected item in view
      if (nav.scrollWidth > nav.clientWidth) {
        nav.scrollTo({ left: item.offsetLeft - (nav.clientWidth - item.offsetWidth) / 2 })
      }
    }

    place()
    const observer = new ResizeObserver(place)
    observer.observe(nav)
    return () => observer.disconnect()
  }, [active, items.length])

  // The headings of a long table stop below a menu at the top (App.css)
  useLayoutEffect(() => {
    const observer = new ResizeObserver(() => {
      document.documentElement.style.setProperty('--menu-height', menuRef.current.offsetHeight + 'px')
    })
    observer.observe(menuRef.current)
    return () => observer.disconnect()
  }, [])

  return (
    <aside className="sidebar" ref={menuRef}>
      <h2><span className="side-logo"><Boxes aria-hidden="true" /></span>StockWise</h2>

      <nav ref={navRef}>
        <span className="side-marker" ref={markerRef} aria-hidden="true" />
        {items.map((item, index) => (
          <p
            key={item}
            className={active === item ? 'active' : locks[item] ? 'locked-page' : ''}
            title={locks[item] ? t(locks[item]) : undefined}
            aria-disabled={locks[item] ? true : undefined}
            data-move={MOVES[item] || 'swing'}
            style={{ '--i': index }}
            onClick={() => {
              if (!locks[item]) onSelect(item)
            }}
          >
            <MenuIcon name={item} />
            {t(item)}
            {locks[item] && <Lock className="page-lock" aria-hidden="true" />}
          </p>
        ))}
      </nav>
    </aside>
  )
}

export default Sidebar
