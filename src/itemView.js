import { useState } from 'react'

const STORAGE_KEY = 'stockwise-view-'

function savedView(page, usual) {
  try {
    const view = localStorage.getItem(STORAGE_KEY + page)
    return view === 'list' || view === 'cards' ? view : usual
  } catch {
    return usual
  }
}

// The List / Cards choice of one page, remembered on this device
export function useItemView(page, usual) {
  const [view, setView] = useState(() => savedView(page, usual))

  function changeView(next) {
    try {
      localStorage.setItem(STORAGE_KEY + page, next)
    } catch {
      // Storage is blocked: the choice lasts until the page is closed
    }

    setView(next)
  }

  return [view, changeView]
}
