import { useEffect, useState } from 'react'

const STORAGE_KEY = 'stockwise-menu'

function savedPosition() {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'top' ? 'top' : 'left'
  } catch {
    return 'left'
  }
}

// Menu on the left or at the top (topMenu.css), remembered on this device
export function useMenuPosition() {
  const [position, setPosition] = useState(savedPosition)

  useEffect(() => {
    document.documentElement.dataset.menu = position

    try {
      localStorage.setItem(STORAGE_KEY, position)
    } catch {
      // Storage is blocked: the choice lasts until the page is closed
    }
  }, [position])

  return [position, setPosition]
}
