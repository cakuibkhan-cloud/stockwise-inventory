// Run from the stockwise folder:  node apply-colors.cjs
const fs = require('fs')
const files = {}, eol = {}, problems = []

function load(f) {
  if (f in files) return
  const raw = fs.readFileSync('src/' + f, 'utf8')
  eol[f] = raw.includes('\r\n') ? '\r\n' : '\n'
  files[f] = raw.replace(/\r\n/g, '\n')
}
// Replace everything from "start" up to and including "end"
function block(f, start, end, put) {
  load(f)
  const a = files[f].indexOf(start)
  const b = a < 0 ? -1 : files[f].indexOf(end, a)
  if (b < 0) return problems.push(f + ': could not find "' + start.trim().slice(0, 50) + '"')
  files[f] = files[f].slice(0, a) + put + files[f].slice(b + end.length)
}

load('Customers.jsx')
if (files['Customers.jsx'].includes('customer-card')) {
  console.log('Already applied. Nothing changed.')
  process.exit(0)
}

// ---------- Product status badges ----------
block('App.jsx', `{product.quantity === 0
                              ? 'Out of Stock'`, `: 'In Stock'}`,
`<span className={'badge ' + (product.quantity === 0 ? 'badge-grey' : product.quantity <= LOW_STOCK_LIMIT ? 'badge-amber' : 'badge-green')}>
                              {product.quantity === 0
                                ? 'Out of Stock'
                                : product.quantity <= LOW_STOCK_LIMIT
                                  ? 'Low Stock'
                                  : 'In Stock'}
                            </span>`)

// ---------- Customer cards with balance bars ----------
block('Customers.jsx', `<h3>Customers</h3>`, `</table>`,
`<h3>Customers</h3>

      {customers.length === 0 && <p>No customers added yet.</p>}
      <div className="customer-grid">
        {customers.map((customer, index) => {
          const balance = balances[customer.id] || 0
          const used = Math.round((balance / CREDIT_LIMIT) * 100)
          const color = used >= 80 ? 'red' : used >= 50 ? 'amber' : 'green'
          return (
            <div key={customer.id} className="customer-card stagger-row" style={{ animationDelay: Math.min(index, 8) * 60 + 'ms' }}>
              <div className="card-top">
                <div>
                  <strong>{customer.name}</strong>
                  <div className="card-phone">{customer.phone || '-'}</div>
                </div>
                <span className={'badge badge-' + color}>{used}% of limit</span>
              </div>
              <div className="card-top">
                <span>Balance</span>
                <strong>{money(balance)}</strong>
              </div>
              <div className="balance-track">
                <div className={'balance-fill fill-' + color} style={{ width: Math.min(100, Math.max(0, used)) + '%' }} />
              </div>
              <div className="card-actions">
                <button type="button" onClick={() => { setPaymentFor(customer); setLedgerFor(null) }}>
                  Receive Payment
                </button>
                <button type="button" onClick={() => { setLedgerFor(customer); setPaymentFor(null) }} style={{ background: '#0f766e' }}>
                  Ledger
                </button>
              </div>
            </div>
          )
        })}
      </div>`)
block('Customers.jsx', `function Customers(`, `function Customers(`,
`// Credit limit used by the balance bars (same for every customer)
const CREDIT_LIMIT = 25000

function Customers(`)

// ---------- Sales: discount slider and order summary ----------
block('Sales.jsx', `<div style={{ marginTop: '15px', display: 'flex'`, `</span></div>
      </div>`,
`<div className="order-summary">
        <h3>Order Summary</h3>
        <div className="summary-row">
          <label>Discount %</label>
          <input
            type="number"
            min="0"
            max="100"
            step="0.01"
            placeholder="0"
            value={discountInput}
            onChange={event => setDiscountInput(event.target.value)}
            style={{ width: '100px' }}
          />
        </div>
        <input
          type="range"
          className="discount-slider"
          aria-label="Discount percent"
          min="0"
          max="100"
          step="1"
          value={discountPercent}
          onChange={event => setDiscountInput(event.target.value)}
        />
        <div className="summary-row">
          <span>Subtotal</span>
          <strong key={cartTotal} className="num-pop">Rs. {cartTotal.toLocaleString('en-PK')}</strong>
        </div>
        <div className="summary-row">
          <span>Discount</span>
          <strong key={discountAmount} className="num-pop" style={{ color: '#dc2626' }}>- Rs. {discountAmount.toLocaleString('en-PK')}</strong>
        </div>
        <div className="summary-row summary-total">
          <span>Total</span>
          <strong key={finalTotal} className="num-pop">Rs. {finalTotal.toLocaleString('en-PK')}</strong>
        </div>
      </div>`)

// ---------- Sales History type badge ----------
block('SalesHistory.jsx', `<td>{invoice.sale_type === 'wholesale'`, `</td>`,
`<td><span className="badge badge-blue">{invoice.sale_type === 'wholesale' ? 'Wholesale' : 'Retail'}</span></td>`)

// ---------- Styles ----------
load('animations.css')
files['animations.css'] += `
.badge { display: inline-block; padding: 3px 10px; border-radius: 999px; font-size: 12px; font-weight: 700; white-space: nowrap; }
.badge-green { background: #ecfdf5; color: #047857; }
.badge-amber { background: #fffbeb; color: #b45309; }
.badge-red { background: #fef2f2; color: #dc2626; }
.badge-grey { background: #f1f5f9; color: #475569; }
.badge-blue { background: #eff6ff; color: #1d4ed8; }
.customer-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 14px; margin-top: 12px; }
.customer-card { display: flex; flex-direction: column; gap: 12px; padding: 16px; border: 1px solid #e2e8f0; border-radius: 14px; background: #fff; }
.card-top { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; }
.card-phone { font-size: 12px; color: #64748b; }
.balance-track { height: 8px; border-radius: 99px; background: #e2e8f0; overflow: hidden; }
.balance-fill { height: 100%; border-radius: 99px; }
.fill-green { background: #059669; }
.fill-amber { background: #f59e0b; }
.fill-red { background: #dc2626; }
.card-actions { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.card-actions button { margin: 0; }
.order-summary { max-width: 380px; margin-top: 18px; padding: 16px; border: 1px solid #e2e8f0; border-radius: 14px; background: #f8fafc; }
.summary-row { display: flex; justify-content: space-between; align-items: center; gap: 10px; margin-top: 10px; }
.summary-total { font-size: 19px; border-top: 1px dashed #cbd5e1; padding-top: 10px; }
.order-summary input.discount-slider { width: 100%; padding: 0; margin: 12px 0 0; border: 0; box-shadow: none; accent-color: #2563eb; cursor: pointer; }
`

if (problems.length) {
  console.log('Nothing was changed:\n' + problems.join('\n'))
  process.exit(1)
}
fs.mkdirSync('backup-before-colors', { recursive: true })
for (const f in files) {
  fs.copyFileSync('src/' + f, 'backup-before-colors/' + f)
  fs.writeFileSync('src/' + f, files[f].replace(/\n/g, eol[f]))
  console.log('Updated src/' + f)
}
console.log('Done. Originals are in backup-before-colors')
