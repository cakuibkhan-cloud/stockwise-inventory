// The storage of this browser (IndexedDB) that keeps StockWise working without
// internet:
//   entries  what was entered and is not in the database yet, in order
//   tables   the last loaded copy of every list
//   meta     small things, such as the letters of this computer
const STORES = {
  entries: { keyPath: 'no', autoIncrement: true },
  tables: { keyPath: 'name' },
  meta: { keyPath: 'name' }
}

let opened = null

function open() {
  opened ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('stockwise', 1)

    request.onupgradeneeded = () => {
      Object.entries(STORES).forEach(([name, options]) =>
        request.result.createObjectStore(name, options)
      )
    }
    request.onsuccess = () => {
      request.result.onversionchange = () => request.result.close()
      resolve(request.result)
    }
    request.onerror = () => reject(request.error)
  })

  return opened
}

// Every row of one store
export async function readStore(name) {
  const db = await open()

  return new Promise((resolve, reject) => {
    const request = db.transaction(name).objectStore(name).getAll()
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

// Runs change({ entries, tables, meta }) and saves all of it or nothing. It is
// finished only when the data is really on the disk.
export async function writeStores(change) {
  const db = await open()

  return new Promise((resolve, reject) => {
    const names = Object.keys(STORES)
    const transaction = db.transaction(names, 'readwrite', { durability: 'strict' })
    const answer = change(Object.fromEntries(
      names.map(name => [name, transaction.objectStore(name)])
    ))

    // A new entry gets its number here
    transaction.oncomplete = () => resolve(answer?.result)
    transaction.onerror = () => reject(transaction.error)
    transaction.onabort = () => reject(transaction.error)
  })
}
