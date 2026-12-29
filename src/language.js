import { useState } from 'react'
import { urdu } from './urdu'

const STORAGE_KEY = 'stockwise-language'

function savedLanguage() {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'ur' ? 'ur' : 'en'
  } catch {
    return 'en'
  }
}

let language = savedLanguage()
document.documentElement.lang = language

// Puts values into a text: fill('{n} units', { n: 5 }) is "5 units"
export const fill = (text, values = {}) =>
  text.replace(/\{(\w+)\}/g, (whole, name) => name in values ? values[name] : whole)

// Two invisible characters that keep a name or price in its own direction, so
// that an English name does not mix up the Urdu words around it
const apart = value => '\u2068' + value + '\u2069'

// The text in the chosen language. The English text is the key in urdu.js; a
// text that is not there stays English. Printed receipts do not use this.
export function t(text, values = {}) {
  if (language !== 'ur' || !Object.hasOwn(urdu, text)) return fill(text, values)

  return fill(urdu[text], Object.fromEntries(
    Object.entries(values).map(([name, value]) => [name, apart(value)])
  ))
}

// For dates with the name of a day or month
export const dateLocale = () => language === 'ur' ? 'ur-PK-u-nu-latn' : 'en-GB'

// The English / Urdu choice, remembered on this device. Used once, in App, so
// that every page is drawn again in the new language.
export function useLanguage() {
  const [shown, setShown] = useState(language)

  function changeLanguage(next) {
    language = next
    document.documentElement.lang = next

    try {
      localStorage.setItem(STORAGE_KEY, next)
    } catch {
      // Storage is blocked: the choice lasts until the page is closed
    }

    setShown(next)
  }

  return [shown, changeLanguage]
}
