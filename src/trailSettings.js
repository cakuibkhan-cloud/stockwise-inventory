import { useSyncExternalStore } from 'react'

const STORAGE_KEY = 'stockwise-mouse-trail'

export const TRAIL_EFFECTS = [
  { value: 'off', label: 'Off' },
  { value: 'rainbow', label: 'Rainbow' },
  { value: 'aurora', label: 'Aurora ribbon' },
  { value: 'sparkles', label: 'Sparkles' },
  { value: 'dots', label: 'Magnetic dots' },
  { value: 'rings', label: 'Cyber rings' },
  { value: 'spotlight', label: 'Spotlight glow' },
  { value: 'fireflies', label: 'Fireflies' }
]

// main, second and glow are "red, green, blue" values
export const TRAIL_COLORS = {
  emerald: { label: 'Emerald', main: '16, 185, 129', second: '20, 184, 166', glow: '52, 211, 153' },
  blue: { label: 'Blue', main: '6, 182, 212', second: '59, 130, 246', glow: '56, 189, 248' },
  violet: { label: 'Violet', main: '139, 92, 246', second: '236, 72, 153', glow: '192, 132, 252' },
  gold: { label: 'Gold', main: '245, 158, 11', second: '249, 115, 22', glow: '251, 191, 36' }
}

export const LENGTH_RANGE = { min: 10, max: 60 }
export const SPEED_RANGE = { min: 1, max: 10 }

export const DEFAULT_TRAIL = { effect: 'rainbow', color: 'emerald', length: 28, speed: 5 }

function inRange(value, { min, max }, fallback) {
  return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback
}

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY)) || {}

    return {
      effect: TRAIL_EFFECTS.some(item => item.value === saved.effect)
        ? saved.effect
        : DEFAULT_TRAIL.effect,
      color: Object.hasOwn(TRAIL_COLORS, saved.color) ? saved.color : DEFAULT_TRAIL.color,
      length: inRange(saved.length, LENGTH_RANGE, DEFAULT_TRAIL.length),
      speed: inRange(saved.speed, SPEED_RANGE, DEFAULT_TRAIL.speed)
    }
  } catch {
    return DEFAULT_TRAIL
  }
}

let current = load()
const listeners = new Set()

function subscribe(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

// Changes some of the choices and remembers them on this device
export function saveTrailSettings(changes) {
  current = { ...current, ...changes }

  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(current))
  } catch {
    // Storage is blocked: the choice lasts until the page is closed
  }

  listeners.forEach(listener => listener())
}

export function useTrailSettings() {
  return useSyncExternalStore(subscribe, () => current)
}
