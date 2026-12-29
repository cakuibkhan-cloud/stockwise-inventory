// Opens StockWise without internet. vite.config.js puts the names of the built
// files in here and saves it as /sw.js; it is not used by "npm run dev".
/* global __FILES__, __VERSION__ */
const CACHE = 'stockwise-' + __VERSION__
const FILES = __FILES__

// The page and its files are kept together, so they always fit each other
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => cache.addAll(FILES.map(file => new Request(file, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  )
})

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(names => Promise.all(
        names.filter(name => name.startsWith('stockwise-') && name !== CACHE).map(name => caches.delete(name))
      ))
      .then(() => self.clients.claim())
  )
})

const waitFor = ms => new Promise((resolve, reject) => setTimeout(reject, ms))

self.addEventListener('fetch', event => {
  const { request } = event

  // The database is on another address and never comes from here
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return

  if (request.mode === 'navigate') {
    // The newest page, or the kept one when there is no quick answer
    event.respondWith(
      Promise.race([fetch(request), waitFor(4000)])
        .then(answer => answer.ok ? answer : Promise.reject())
        .catch(async () => (await caches.match('/')) ?? Response.error())
    )
    return
  }

  event.respondWith(caches.match(request).then(kept => kept ?? fetch(request)))
})
