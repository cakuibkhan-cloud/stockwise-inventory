import { useSyncExternalStore } from 'react'
import { fetchAll, ping, supabase } from './supabase'
import { readStore, writeStores } from './offlineDb'
import { applyEntry, entryOf, entryText, newRealIds, savedIds, temporaryIds, withRealIds } from './offlineEntries'
import { t } from './language'

// Lets StockWise work without internet. Pages load lists with loadTable and
// save with save.*; they do not need to know if there is internet.
//
// Without internet an entry waits on this computer and is shown in the lists at
// once. When the internet is back the entries are sent in order. Every entry
// has its own key and the database saves a key only once (offline_mode.sql),
// so an entry is not saved twice when the connection breaks while saving.

const SAVE_TIMEOUT = 10000
const LOAD_TIMEOUT = 30000
const CHECK_ONLINE = 60000
const CHECK_OFFLINE = 10000
const USER_KEY = 'stockwise-last-user'

// What the pages can see, through useOffline()
let state = {
  online: true,
  // offline_mode.sql was run in the database
  ready: false,
  // Entries on this computer; status 'waiting' or 'problem'
  entries: [],
  sending: false,
  needsLogin: false,
  // Grows when the lists should be loaded again
  version: 0
}

const listeners = new Set()

function setState(change) {
  if (Object.entries(change).every(([name, value]) => state[name] === value)) return
  state = { ...state, ...change }
  listeners.forEach(listener => listener())
}

function subscribe(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export const useOffline = () => useSyncExternalStore(subscribe, () => state)

let user = null       // { id, email }
let base = {}         // the lists as they were last loaded from the database
let realIds = {}      // { table: { temporary id: real id } }
let device = ''       // letters of this computer, for its receipt numbers
let canStore = false  // false when the browser blocks its storage
let commits = 0       // entries that were saved since the page was opened

const NO_INTERNET = { code: '', message: 'Failed to fetch' }

const reload = () => setState({ version: state.version + 1 })

// The answer of a promise, or `late` when it takes too long
function within(promise, ms, late) {
  let timer
  return Promise.race([
    promise,
    new Promise(resolve => { timer = setTimeout(() => resolve(late), ms) })
  ]).finally(() => clearTimeout(timer))
}

// ---------- Numbers ----------

const offlineNumber = no => 'OFF-' + device + '-' + no

export const invoiceNumber = id => id < 0 ? offlineNumber(-id) : 'INV-' + (1000 + id)

// For returns: RT-512, or RT-OFF-K7-12 without internet
export const receiptNumber = (prefix, id) => prefix + (id < 0 ? offlineNumber(-id) : id)

// The number of a receipt for rows of the stock history
export function movementNumber(prefix, ids) {
  const id = Math.max(...ids)
  return prefix + (id < 0 ? offlineNumber(entryOf('stock_movements', id)) : id)
}

// The id that a row has now, when it had a temporary one before
export const currentId = (table, id) => realIds[table]?.[id] ?? id

// ---------- Other tabs of this browser ----------

const channel = 'BroadcastChannel' in window ? new BroadcastChannel('stockwise') : null

async function readAll() {
  const [entries, tables, meta] = await Promise.all(['entries', 'tables', 'meta'].map(readStore))
  const metaOf = name => meta.find(row => row.name === name)?.value

  base = Object.fromEntries(tables.map(table => [table.name, table.rows]))
  realIds = metaOf('ids') ?? {}
  setState({ entries })

  return metaOf
}

if (channel) {
  channel.onmessage = async () => {
    await readAll()
    reload()
  }
}

// ---------- Is there internet? ----------

let checkTimer

// A computer can be connected to a router that has no internet, so the
// database itself is asked
async function checkOnline() {
  clearTimeout(checkTimer)

  const wasOnline = state.online
  const online = await ping()

  setState({ online })

  if (online) {
    if (!state.ready) await checkReady()
    const sent = await sendEntries()
    if (!wasOnline && !sent) reload()
  }

  clearTimeout(checkTimer)
  checkTimer = setTimeout(checkOnline, state.online && !state.needsLogin ? CHECK_ONLINE : CHECK_OFFLINE)
}

function lostInternet() {
  setState({ online: false })
  clearTimeout(checkTimer)
  checkTimer = setTimeout(checkOnline, CHECK_OFFLINE)
}

async function checkReady() {
  const answer = await within(
    supabase.from('stockwise_saved_entries').select('entry_key').limit(1).retry(false),
    SAVE_TIMEOUT, { error: NO_INTERNET, status: 0 }
  )
  const { error } = answer

  if (error && isUnreachable(answer)) return lostInternet()

  // 42501: the table is there, but nobody is signed in yet
  const ready = !error || error.code === '42501'

  if (ready && canStore) await writeStores(({ meta }) => { meta.put({ name: 'ready', value: true }) })
  if (ready) setState({ ready })
}

// ---------- The session ----------

const NOT_RENEWED = { error: { name: 'AuthRetryableFetchError' } }

// 'yes', 'no', or 'unknown' when an old session cannot be renewed right now.
// Without this question a request would go out as if nobody was signed in.
async function hasSession(userId) {
  const { data, error } = await within(supabase.auth.getSession(), SAVE_TIMEOUT, NOT_RENEWED)

  if (error?.name === 'AuthRetryableFetchError') return 'unknown'
  return data?.session?.user?.id === userId ? 'yes' : 'no'
}

// ---------- Start ----------

const makeDevice = () => {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
  const pick = text => text[crypto.getRandomValues(new Uint32Array(1))[0] % text.length]
  return pick(letters) + pick('23456789')
}

async function start() {
  const internet = navigator.onLine ? ping() : false

  try {
    const metaOf = await readAll()

    device = metaOf('device') ?? makeDevice()
    if (!metaOf('device')) await writeStores(({ meta }) => { meta.put({ name: 'device', value: device }) })

    canStore = true
    setState({ ready: metaOf('ready') === true })
    // Ask the browser not to clear this storage when the disk is full
    navigator.storage?.persist?.()
  } catch (error) {
    console.error('No storage for working offline:', error)
  }

  window.addEventListener('online', checkOnline)
  window.addEventListener('offline', lostInternet)
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) checkOnline()
  })

  const online = await internet

  setState({ online })
  if (online && !state.ready) checkReady()
  checkTimer = setTimeout(checkOnline, online ? CHECK_ONLINE : CHECK_OFFLINE)
}

const started = start()

// ---------- Who is signed in ----------

function lastUser() {
  try {
    return JSON.parse(localStorage.getItem(USER_KEY))
  } catch {
    return null
  }
}

// The session of the signed-in user. Without internet an old session cannot be
// renewed; then the last user of this computer goes on working.
export async function startSession() {
  await started

  const last = lastUser()
  const offlineSession = last && { user: { id: last.id, email: last.email } }

  if (!state.online && last) return offlineSession

  const { data, error } = await within(supabase.auth.getSession(), SAVE_TIMEOUT, NOT_RENEWED)

  if (error) {
    console.error('Session error:', error.message)
    return error.name === 'AuthRetryableFetchError' ? offlineSession : null
  }

  return data.session
}

// The role of a user: { data, error } from the database, or the role that this
// computer remembers when there is no internet
export async function loadRole(userId) {
  await started

  const last = lastUser()
  const remembered = last?.id === userId ? { data: { role: last.role, is_active: true }, error: null } : null

  if (remembered && (!state.online || await hasSession(userId) !== 'yes')) return remembered

  const answer = await within(
    supabase
      .from('stockwise_user_roles')
      .select('role, is_active')
      .eq('user_id', userId)
      .maybeSingle(),
    SAVE_TIMEOUT, { data: null, error: NO_INTERNET, status: 0 }
  )

  if (answer.error && isUnreachable(answer)) {
    lostInternet()
    return remembered ?? answer
  }

  // An account that is switched off does not work without internet either
  if (!answer.error && !answer.data?.is_active) await signedOut()

  return answer
}

// Called when the role of the signed-in user is known
export async function signedIn({ id, email }, role) {
  const isNew = user?.id !== id

  if (isNew) {
    const last = lastUser()
    // The lists of another user are not shown to this one
    if (last && last.id !== id) await forgetLists()
  }

  user = { id, email }

  try {
    localStorage.setItem(USER_KEY, JSON.stringify({ id, email, role }))
  } catch {
    // Storage is blocked: only working offline after a restart is not possible
  }

  setState({ needsLogin: false })
  sendEntries()

  // Sales History loads this list when it is opened. It is loaded here once, so
  // that the page also opens without internet.
  if (isNew) loadTable('invoices', 'created_at', false)
}

// The lists are removed from this computer; entries that wait stay
export async function signedOut() {
  user = null

  try {
    localStorage.removeItem(USER_KEY)
  } catch {
    // Storage is blocked: nothing was remembered
  }

  await forgetLists()
}

async function forgetLists() {
  base = {}
  if (canStore) await writeStores(({ tables }) => { tables.clear() })
}

// ---------- The lists ----------

let shown = { base: null, entries: null, tables: null }

// The loaded lists with the waiting entries added
function listsNow() {
  if (shown.base !== base || shown.entries !== state.entries) {
    const tables = { ...base }

    state.entries
      .filter(entry => entry.status === 'waiting')
      .forEach(entry => applyEntry(tables, withRealIds(entry, realIds).entry, temporaryIds(entry.no)))

    shown = { base, entries: state.entries, tables }
  }

  return shown.tables
}

function inOrder(rows, orderBy, ascending) {
  const isTime = orderBy === 'created_at'
  const valueOf = row => isTime ? Date.parse(row[orderBy]) : String(row[orderBy] ?? '')
  const compare = isTime
    ? (a, b) => a.value - b.value
    : (a, b) => a.value.localeCompare(b.value)

  return rows
    .map(row => ({ row, value: valueOf(row) }))
    .sort((a, b) => ascending ? compare(a, b) : compare(b, a))
    .map(item => item.row)
}

function keepList(table, rows) {
  base = { ...base, [table]: rows }

  if (canStore) {
    writeStores(({ tables }) => { tables.put({ name: table, rows }) })
      .catch(error => console.error('List not kept for working offline:', error))
  }
}

// Whether the database can be asked for a list now. When the session is not
// renewed yet, the lists of this computer are shown; they are loaded again when
// it is.
const canAsk = async () => state.online && (!user || await hasSession(user.id) === 'yes')

// Whether the database did not really answer, so that trying again later helps.
// Status 0 is no answer at all; 5xx is an answer of a server that is not working.
function isUnreachable({ status, error }) {
  const code = error?.code ?? ''

  // Five signs is a code of the database. These groups are a broken connection,
  // two people at the same time, no resources, busy, and being shut down.
  if (/^[0-9A-Z]{5}$/.test(code)) return /^(08|40|53|55|57|58)/.test(code)

  return status === 0 || status >= 500 || status === 408 || status === 429
}

// Every row of a list: { data, error }
export async function loadTable(table, orderBy, ascending) {
  await started
  const canLoad = await canAsk()

  while (canLoad && state.online) {
    const before = commits
    const answer = await fetchAll(table, orderBy, ascending)

    if (answer.error) {
      if (!isUnreachable(answer)) return answer
      lostInternet()
      break
    }

    // An entry was saved while the list was loading, so the list can be too old.
    // The one on this computer has the entry; both are loaded again after it.
    if (commits !== before) {
      if (base[table]) break
      continue
    }

    keepList(table, answer.data)
    break
  }

  const rows = listsNow()[table]

  return rows
    ? { data: inOrder(rows, orderBy, ascending), error: null }
    : { data: null, error: { message: t('There is no internet, and this list was not opened on this computer before.') } }
}

// The shop settings: { data, error }
export async function loadShopSettings() {
  await started

  if (await canAsk()) {
    const answer = await within(
      supabase.from('app_settings').select('*').eq('id', 1).single(), LOAD_TIMEOUT, { error: NO_INTERNET, status: 0 }
    )

    if (!answer.error) keepList('app_settings', [answer.data])
    else if (!isUnreachable(answer)) return answer
    else lostInternet()
  }

  return base.app_settings
    ? { data: base.app_settings[0], error: null }
    : { data: null, error: { message: t('There is no internet.') } }
}

// The newest stock of one product: { data: number, error }
export async function currentStock(productId) {
  const id = currentId('products', productId)
  const waiting = state.entries.some(entry => entry.status === 'waiting')

  if (!waiting && await canAsk()) {
    const answer = await within(
      supabase.from('products').select('quantity').eq('id', id).single(), SAVE_TIMEOUT, { error: NO_INTERNET, status: 0 }
    )

    if (!answer.error) return { data: answer.data.quantity, error: null }
    if (!isUnreachable(answer)) return { data: null, error: answer.error }
    lostInternet()
  }

  const product = listsNow().products?.find(item => item.id === id)
  return product
    ? { data: product.quantity, error: null }
    : { data: null, error: { message: t('There is no internet.') } }
}

// ---------- Saving ----------

const newEntry = (kind, name, args) => ({
  key: crypto.randomUUID?.() ?? uuid(), time: Date.now(), kind, name, args,
  user: user?.id, email: user?.email, status: 'waiting'
})

// randomUUID is not there on a page without https
function uuid() {
  const hex = [...crypto.getRandomValues(new Uint8Array(16))]
    .map((byte, i) => (i === 6 ? byte & 15 | 64 : i === 8 ? byte & 63 | 128 : byte).toString(16).padStart(2, '0'))
    .join('')
  return hex.replace(/(.{8})(.{4})(.{4})(.{4})(.{12})/, '$1-$2-$3-$4-$5')
}

// Sends one entry: { result }, { error } from the database, or a reason to try
// again later: { unreachable } or { needsLogin }
async function send(entry) {
  const session = await hasSession(entry.user)

  if (session === 'unknown') return { unreachable: true }
  if (session === 'no') return { needsLogin: true }

  const answer = await within(
    supabase.rpc('stockwise_save_entry', {
      p_key: entry.key,
      p_entry: { kind: entry.kind, name: entry.name, args: entry.args },
      p_age_seconds: entry.no ? (Date.now() - entry.time) / 1000 : null,
      p_offline_no: entry.no ? offlineNumber(entry.no) : null
    }),
    SAVE_TIMEOUT, { error: NO_INTERNET, status: 0 }
  )

  if (!answer.error) return { result: answer.data }

  const { code } = answer.error

  if (['PGRST301', 'PGRST302', 'PGRST303'].includes(code)) return { needsLogin: true }

  // An answer without a code does not come from the database, so it says nothing
  // about the entry
  if (!code || isUnreachable(answer)) return { unreachable: true }

  return { error: answer.error }
}

// The entry is in the database: remember its ids and its effect on the lists,
// and take it off the waiting entries. On the disk that is done all at once; if
// it fails there, the entry is sent again another day and the database sees that
// it has it already.
async function commit(entry, result) {
  const saved = savedIds(entry, result)
  const newIds = newRealIds(entry, saved)
  const before = base
  const tables = { ...base }

  applyEntry(tables, entry, saved)

  const nextIds = { ...realIds }
  Object.entries(newIds).forEach(([table, ids]) => { nextIds[table] = { ...nextIds[table], ...ids } })

  if (entry.name === 'stockwise_complete_sale' && entry.no && tables.invoices) {
    tables.invoices = tables.invoices.map(invoice =>
      invoice.id === saved.row ? { ...invoice, offline_no: offlineNumber(entry.no) } : invoice)
  }

  commits += 1
  base = tables
  realIds = nextIds
  if (entry.no) setState({ entries: state.entries.filter(item => item.no !== entry.no) })

  if (canStore) {
    await writeStores(stores => {
      if (entry.no) {
        stores.entries.delete(entry.no)
        stores.meta.put({ name: 'ids', value: nextIds })
      }
      Object.entries(tables).forEach(([name, rows]) => {
        if (rows && rows !== before[name]) stores.tables.put({ name, rows })
      })
    })
  }
}

// The way of saving before offline_mode.sql was run: only with internet
async function saveDirectly({ kind, name, args }) {
  const [column, value] = Object.entries(args.match || {})[0] || []

  const answer = await (kind === 'rpc' ? supabase.rpc(name, args)
    : kind === 'insert' ? supabase.from(name).insert([args.values])
      : kind === 'update' ? supabase.from(name).update(args.values).eq(column, value).select('id')
        : supabase.from(name).delete().eq(column, value).select('id'))

  if (answer.error && isUnreachable(answer)) lostInternet()
  return answer
}

// Only what is really changed, so that an old price on this computer does not
// undo a new one from another computer
function changedValues({ name, args }) {
  const row = args.match.id && listsNow()[name]?.find(item => item.id === args.match.id)
  if (!row) return args.values

  return Object.fromEntries(
    Object.entries(args.values).filter(([column, value]) => (row[column] ?? null) !== value)
  )
}

// Keeps an entry on this computer. The answer is like that of the database.
async function keepEntry(entry) {
  if (entry.kind === 'update') {
    const values = changedValues(entry)
    if (Object.keys(values).length === 0) return { data: [{ id: entry.args.match.id }], error: null }
    entry = { ...entry, args: { ...entry.args, values } }
  }

  if (entry.args.match?.id) {
    entry = { ...entry, about: listsNow()[entry.name]?.find(row => row.id === entry.args.match.id)?.name }
  }

  // Stock can not go below 0 here either. A trial, before it is kept.
  if (entry.kind === 'rpc') {
    const trial = { ...listsNow() }
    applyEntry(trial, withRealIds(entry, realIds).entry, temporaryIds(0))

    const missing = trial.products?.find((product, index) =>
      product.quantity < 0 && product.quantity < listsNow().products[index].quantity)
    if (missing) return { data: null, error: { message: t('Not enough stock for {name}.', { name: missing.name }) } }
  }

  let no

  try {
    no = await writeStores(({ entries }) => entries.add(entry))
  } catch (error) {
    return { data: null, error: { message: t('This computer could not keep the entry:') + ' ' + (error?.message ?? '') } }
  }

  setState({ entries: [...state.entries.filter(item => item.no !== no), { ...entry, no }] })
  channel?.postMessage('changed')

  return { data: entry.kind === 'rpc' ? -no : [{ id: entry.args.match?.id ?? -no }], error: null }
}

async function saveEntry(kind, name, args) {
  await started

  if (!user) return { data: null, error: { message: t('Please sign in again.') } }

  const entry = newEntry(kind, name, args)

  if (!state.ready && state.online) await checkReady()

  if (!state.ready) {
    return state.online ? saveDirectly(entry) : {
      data: null,
      error: { message: t('There is no internet, and working without internet is not set up yet (src/offline_mode.sql).') }
    }
  }

  // Entries that wait go first: this one can depend on them
  const { entry: real, waitsFor } = withRealIds(entry, realIds)
  const isFirst = waitsFor.length === 0 &&
    !state.entries.some(item => item.status === 'waiting' && item.user === entry.user)

  if (state.online && isFirst) {
    const answer = await send(real)

    if (answer.error) return { data: null, error: answer.error }

    if (answer.result !== undefined) {
      // The lists have it at once; the copy on the disk is not waited for
      commit(real, answer.result).catch(error => console.error('Copy not updated:', error))
      const id = answer.result?.id ?? args.match?.id
      return { data: kind === 'rpc' ? id : [{ id }], error: null }
    }

    if (answer.unreachable) lostInternet()
    else setState({ needsLogin: true })
  }

  if (!canStore) {
    return { data: null, error: { message: t('There is no internet, and this browser does not let StockWise keep entries.') } }
  }

  const kept = await keepEntry(real)
  if (state.online) sendEntries()

  return kept
}

// Each gives { data, error }. Rows that are added or changed come back as
// [{ id }], a database function gives its number.
export const save = {
  insert: (table, values) => saveEntry('insert', table, { values }),
  update: (table, match, values) => saveEntry('update', table, { match, values }),
  remove: (table, match) => saveEntry('delete', table, { match }),
  run: (name, args) => saveEntry('rpc', name, args)
}

// ---------- Sending the entries that wait ----------

let sending = null
let sendAgain = false

// Resolves to true when at least one entry was handled
function sendEntries() {
  if (sending) {
    sendAgain = true
    return sending
  }

  sending = oneTabAtATime(sendAll)
    .catch(error => {
      console.error('Sending the entries failed:', error)
      return false
    })
    .finally(() => {
      sending = null
      setState({ sending: false })

      if (sendAgain) {
        sendAgain = false
        sendEntries()
      }
    })

  return sending
}

const oneTabAtATime = work =>
  navigator.locks
    ? navigator.locks.request('stockwise-send', { ifAvailable: true }, lock => lock ? work() : false)
    : work()

async function markProblem(entry, problem) {
  const changed = { ...entry, status: 'problem', problem }
  await writeStores(({ entries }) => { entries.put(changed) })
  setState({ entries: state.entries.map(item => item.no === entry.no ? changed : item) })
}

async function removeEntry(no) {
  await writeStores(({ entries }) => { entries.delete(no) })
  setState({ entries: state.entries.filter(item => item.no !== no) })
}

async function sendAll() {
  if (!canStore || !state.online || !state.ready || !user) return false
  if (!state.entries.some(entry => entry.status === 'waiting')) return false

  // Another tab may have sent some of them already
  await readAll()

  const later = new Set() // entries that need an entry of another user first
  let handled = 0

  while (user && state.online) {
    const entry = state.entries.find(item =>
      item.status === 'waiting' && item.user === user.id && !later.has(item.no))
    if (!entry) break

    setState({ sending: true })

    const { entry: real, waitsFor } = withRealIds(entry, realIds)

    if (waitsFor.length > 0) {
      const first = state.entries.find(item => waitsFor.includes(item.no) && item.status === 'waiting')

      if (first) later.add(entry.no)
      else {
        await markProblem(entry, t('It needs entry {number}, which is not saved.', { number: offlineNumber(waitsFor[0]) }))
        handled += 1
      }
      continue
    }

    const answer = await send(real)

    if (answer.unreachable) {
      lostInternet()
      break
    }
    if (answer.needsLogin) {
      setState({ needsLogin: true })
      break
    }

    setState({ needsLogin: false })
    handled += 1

    if (!answer.error) await commit(real, answer.result)
    // The same category was added on another computer: nothing is missing
    else if (entry.name === 'categories' && entry.kind === 'insert' && answer.error.code === '23505') await removeEntry(entry.no)
    else await markProblem(entry, answer.error.message)
  }

  if (handled > 0) {
    channel?.postMessage('changed')
    reload()
  }

  return handled > 0
}

// ---------- The list of entries ----------

export const describeEntry = entry => ({
  number: offlineNumber(entry.no),
  text: entryText(withRealIds(entry, realIds).entry, listsNow())
})

// Sends an entry with a problem again, for the user who is signed in now
export async function retryEntry(no) {
  const entry = state.entries.find(item => item.no === no)
  if (entry?.status !== 'problem') return

  const changed = { ...entry, status: 'waiting', problem: undefined, user: user.id, email: user.email }
  await writeStores(({ entries }) => { entries.put(changed) })
  setState({ entries: state.entries.map(item => item.no === no ? changed : item) })
  await sendEntries()
  reload()
}

// For an Administrator: saves what another user left on this computer. An entry
// that is in the database already is not saved again, because its key is known.
export async function takeOverEntries() {
  const changed = new Map(state.entries
    .filter(entry => entry.status === 'waiting' && entry.user !== user.id)
    .map(entry => [entry.no, { ...entry, user: user.id, email: user.email }]))

  await writeStores(({ entries }) => { changed.forEach(entry => entries.put(entry)) })
  setState({ entries: state.entries.map(entry => changed.get(entry.no) ?? entry) })
  await sendEntries()
  reload()
}

export async function deleteEntry(no) {
  await removeEntry(no)
  channel?.postMessage('changed')
  reload()
}
