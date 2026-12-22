// Run from the stockwise folder:  node apply-animations.cjs
const fs = require('fs')
const files = {}, eol = {}
const problems = []

function load(f) {
  if (f in files) return
  const raw = fs.readFileSync('src/' + f, 'utf8')
  eol[f] = raw.includes('\r\n') ? '\r\n' : '\n'
  files[f] = raw.replace(/\r\n/g, '\n')
}
function swap(f, find, put, times = 1) {
  load(f)
  const parts = files[f].split(find)
  if (parts.length - 1 !== times) problems.push(f + ': could not find "' + find.trim().slice(0, 60) + '"')
  files[f] = parts.join(put)
}

// ---------- Products (App.jsx) ----------
const app = 'App.jsx'
load(app)
if (files[app].includes('filter-pills')) {
  console.log('Already applied. Nothing changed.')
  process.exit(0)
}

// Status dropdown becomes sliding filter pills
const a = files[app].indexOf('<select\n                  value={statusFilter}')
const b = files[app].indexOf('</select>', a)
if (a < 0 || b < 0) problems.push('App.jsx: status filter not found')
else {
  const pills = `<div className="filter-pills">
                  <span
                    className="filter-indicator"
                    style={{ transform: \`translateX(\${['all', 'low', 'out', 'expired', 'soon'].indexOf(statusFilter) * 100}%)\` }}
                  />
                  {[['all', 'All'], ['low', 'Low'], ['out', 'Out'], ['expired', 'Expired'], ['soon', 'Expiring']].map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      className={statusFilter === value ? 'active' : ''}
                      onClick={() => setStatusFilter(value)}
                    >
                      {label}
                    </button>
                  ))}
                </div>`
  files[app] = files[app].slice(0, a) + pills + files[app].slice(b + '</select>'.length)
}
swap(app, `<span style={{ color: '#dc2626' }}>Expired</span>`,
  `<span style={{ color: '#dc2626' }}><span className="badge-expired-dot" />Expired</span>`)
swap(app, `<span style={{ color: '#d97706' }}>Expiring soon</span>`,
  `<span className="badge-soon-glow soon-badge">Expiring soon</span>`)
swap(app, `<section className="products form-section">
                  <h2>{editingId`, `<section className="products form-section tab-panel-enter">
                  <h2>{editingId`)

// ---------- Sales ----------
const s = 'Sales.jsx'
swap(s, `const [saving, setSaving] = useState(false)`, `const [saving, setSaving] = useState(false)
  const [removingId, setRemovingId] = useState(null)
  const [toast, setToast] = useState('')`)
swap(s, `  function removeFromCart(productId) {
    setCart(current => current.filter(line => line.productId !== productId))
  }`, `  function removeFromCart(productId) {
    setRemovingId(productId)
    setTimeout(() => {
      setCart(current => current.filter(line => line.productId !== productId))
      setRemovingId(null)
    }, 320)
  }`)
swap(s, `<tr key={line.productId}>`, `<tr key={line.productId} className={removingId === line.productId ? 'cart-row-exit' : 'cart-row-enter'}>`)
swap(s, `disabled={saving || cartLines.length === 0}`, `disabled={saving || removingId !== null || cartLines.length === 0}`)
swap(s, `Total: Rs. {finalTotal.toLocaleString('en-PK')}</div>`,
  `Total: <span key={finalTotal} className="num-pop">Rs. {finalTotal.toLocaleString('en-PK')}</span></div>`)
swap(s, `    setDiscountInput('')
    setSaving(false)`, `    setDiscountInput('')
    setSaving(false)
    if (!movementError) {
      setToast('Sale ' + receiptNumber + ' saved')
      setTimeout(() => setToast(''), 3000)
    }`)
swap(s, `      <h2>New Sale</h2>`, `      <h2>New Sale</h2>
      {toast && <div className="toast toast-pop" role="status">{toast}</div>}`)

// ---------- Sales History ----------
swap('SalesHistory.jsx', `? <span style={{ color: '#dc2626' }}>- Rs.`, `? <span className="badge-return-flash return-badge">- Rs.`)

// ---------- Returns ----------
const r = 'Returns.jsx'
swap(r, `<div style={{ marginTop: '15px' }}>
                <h3>New items`, `<div className="tab-panel-enter" style={{ marginTop: '15px' }}>
                <h3>New items`)
swap(r, `{netLabel}: Rs. {Math.abs(netAmount).toLocaleString('en-PK')}`,
  `{netLabel}: <span key={netAmount} className="num-pop">Rs. {Math.abs(netAmount).toLocaleString('en-PK')}</span>`)

// ---------- Customers pop-ups ----------
const c = 'Customers.jsx'
swap(c, `<div
          style={overlayStyle}`, `<div
          className="modal-backdrop"
          style={overlayStyle}`, 2)
swap(c, `<div
            style={modalStyle}`, `<div
            className="modal-panel"
            style={modalStyle}`, 2)

// ---------- Purchases ----------
const p = 'Purchases.jsx'
swap(p, `const [saving, setSaving] = useState(false)`, `const [saving, setSaving] = useState(false)
  // Rows that existed when the tab opened; later ones get the slide-in
  const [oldIds] = useState(() => new Set(stockMovements.map(item => item.id)))`)
swap(p, `<tr key={movement.id}>`, `<tr key={movement.id} className={oldIds.has(movement.id) ? undefined : 'cart-row-enter'}>`)
swap(p, `<td>{money(totalBySupplier[supplier.id] || 0)}</td>`,
  `<td><span key={totalBySupplier[supplier.id]} className="num-pop">{money(totalBySupplier[supplier.id] || 0)}</span></td>`)

// ---------- Extra styles ----------
const css = 'animations.css'
load(css)
if (!files[css].includes('.drawer-expand')) problems.push('animations.css: please copy the newest (Bouncy) file into src first')
files[css] += `
.filter-pills { position: relative; display: grid; grid-template-columns: repeat(5, 1fr); max-width: 520px; margin-bottom: 15px; padding: 4px; background: #f1f5f9; border-radius: 12px; }
.filter-indicator { position: absolute; top: 4px; bottom: 4px; left: 4px; width: calc((100% - 8px) / 5); background: #2563eb; border-radius: 9px; transition: transform var(--dur) var(--ease); }
.filter-pills button { position: relative; margin: 0; padding: 8px 2px; border: 0; background: transparent; color: #475569; font-size: 13px; cursor: pointer; }
.filter-pills button.active { color: #fff; }
.soon-badge { display: inline-block; padding: 2px 8px; border-radius: 999px; color: #b45309; background: #fffbeb; }
.return-badge { padding: 2px 8px; border-radius: 999px; color: #dc2626; background: #fef2f2; }
.toast { position: fixed; right: 16px; bottom: 16px; z-index: 1100; padding: 12px 18px; border-radius: 10px; background: #0f172a; color: #fff; }
`

if (problems.length) {
  console.log('Nothing was changed:\n' + problems.join('\n'))
  process.exit(1)
}
fs.mkdirSync('backup-before-animations', { recursive: true })
for (const f in files) {
  fs.copyFileSync('src/' + f, 'backup-before-animations/' + f)
  fs.writeFileSync('src/' + f, files[f].replace(/\n/g, eol[f]))
  console.log('Updated src/' + f)
}
console.log('Done. Originals are in backup-before-animations')
