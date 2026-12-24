import { useEffect, useState } from 'react'

// index.html reads the same key before the page is drawn
const STORAGE_KEY = 'stockwise-theme'

function savedTheme() {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'dark' ? 'dark' : 'light'
  } catch {
    return 'light'
  }
}

// The Light / Dark choice, remembered on this device
export function useTheme() {
  const [theme, setTheme] = useState(savedTheme)

  useEffect(() => {
    document.documentElement.dataset.theme = theme

    try {
      localStorage.setItem(STORAGE_KEY, theme)
    } catch {
      // Storage is blocked: the choice lasts until the page is closed
    }
  }, [theme])

  return [theme, setTheme]
}
