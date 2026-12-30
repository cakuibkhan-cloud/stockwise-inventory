import { useSyncExternalStore } from 'react'

// index.html reads the first key before the page is drawn
const STORAGE_KEY = 'stockwise-background'
const PICTURE_KEY = 'stockwise-background-picture'
const JPEG = 'data:image/jpeg;base64,'

// The colours of each one are in background.css, for light and for dark
export const BACKGROUNDS = [
  { value: 'standard', label: 'Standard' },
  { value: 'sky', label: 'Sky' },
  { value: 'mint', label: 'Mint' },
  { value: 'lavender', label: 'Lavender' },
  { value: 'peach', label: 'Peach' },
  { value: 'sand', label: 'Sand' },
  { value: 'aurora', label: 'Aurora' },
  { value: 'dots', label: 'Dots' }
]

function load() {
  try {
    const value = localStorage.getItem(STORAGE_KEY)
    const saved = localStorage.getItem(PICTURE_KEY)
    const picture = saved?.startsWith(JPEG) ? saved : null
    const known = value === 'picture' ? picture : BACKGROUNDS.some(item => item.value === value)

    return { value: known ? value : 'standard', picture }
  } catch {
    return { value: 'standard', picture: null }
  }
}

let current = load()
let pictureUrl = null
const listeners = new Set()

// Gives the page a short address for the picture instead of the picture itself
function showPicture() {
  if (pictureUrl) URL.revokeObjectURL(pictureUrl)
  pictureUrl = null

  if (current.picture) {
    try {
      const bytes = Uint8Array.from(atob(current.picture.slice(JPEG.length)), c => c.charCodeAt(0))
      pictureUrl = URL.createObjectURL(new Blob([bytes], { type: 'image/jpeg' }))
    } catch {
      // The saved picture is damaged
      current = { value: current.value === 'picture' ? 'standard' : current.value, picture: null }
    }
  }

  document.documentElement.style.setProperty('--picture', pictureUrl ? `url("${pictureUrl}")` : 'none')
}

function change(changes) {
  current = { ...current, ...changes }
  if ('picture' in changes) showPicture()
  document.documentElement.dataset.background = current.value

  listeners.forEach(listener => listener())
}

export function chooseBackground(value) {
  change({ value })

  try {
    localStorage.setItem(STORAGE_KEY, value)
  } catch {
    // Storage is blocked: the choice lasts until the page is closed
  }
}

// A photo from a phone is too large to keep, so it is made smaller first
async function shrink(file) {
  const image = await createImageBitmap(file)
  const canvas = document.createElement('canvas')
  let result = ''

  for (const [longest, quality] of [[1920, 0.82], [1920, 0.6], [1280, 0.6], [1000, 0.4]]) {
    const scale = Math.min(1, longest / Math.max(image.width, image.height))
    canvas.width = Math.max(1, Math.round(image.width * scale))
    canvas.height = Math.max(1, Math.round(image.height * scale))

    // JPEG has no see-through parts; they would become black
    const context = canvas.getContext('2d')
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(image, 0, 0, canvas.width, canvas.height)

    result = canvas.toDataURL('image/jpeg', quality)
    if (result.length < 1500000) break
  }

  image.close()
  return result
}

// Shows the picture, and returns false when this device could not keep it.
// Throws when the file is not a picture that the browser can open.
export async function choosePicture(file) {
  const picture = await shrink(file)
  change({ value: 'picture', picture })

  try {
    localStorage.setItem(PICTURE_KEY, picture)
    localStorage.setItem(STORAGE_KEY, 'picture')
    return true
  } catch {
    return false
  }
}

export function removePicture() {
  change({ value: current.value === 'picture' ? 'standard' : current.value, picture: null })

  try {
    localStorage.removeItem(PICTURE_KEY)
    localStorage.setItem(STORAGE_KEY, current.value)
  } catch {
    // Storage is blocked: nothing was kept either
  }
}

function subscribe(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useBackground() {
  return useSyncExternalStore(subscribe, () => current)
}

// Runs once when the app opens, before anything is drawn
showPicture()
document.documentElement.dataset.background = current.value
