// Shop details printed at the top of every receipt. They come from Settings;
// these are only used until the settings are loaded.
export let SHOP_NAME = 'StockWise'
export let SHOP_CONTACT = ''
let shopAddress = ''
let receiptFooter = 'Thank you for your purchase!'

export function setShopDetails(data) {
  SHOP_NAME = data.shop_name
  SHOP_CONTACT = data.shop_phone
  shopAddress = data.shop_address
  receiptFooter = data.receipt_footer
}

// Makes text safe to place inside the receipt's HTML
function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function money(value) {
  return 'Rs. ' + Number(value).toLocaleString('en-PK', { maximumFractionDigits: 2 })
}

// Opens a printable receipt in a new window and starts printing
function openReceiptWindow(windowTitle, innerHtml) {
  const receiptWindow = window.open('', '_blank', 'width=420,height=640')

  if (!receiptWindow) {
    alert('Please allow pop-ups for this site to print the receipt.')
    return false
  }

  receiptWindow.document.write(`<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>${escapeHtml(windowTitle)}</title>
<style>
  @page { margin: 0; }
  body { font-family: Arial, sans-serif; font-size: 13px; color: #000; max-width: 300px; margin: 0 auto; padding: 10mm 6mm; }
  h1 { font-size: 18px; text-align: center; margin: 0 0 4px; }
  .center { text-align: center; }
  .small { font-size: 11px; color: #444; }
  .title { font-size: 13px; font-weight: bold; text-align: center; margin-top: 6px; letter-spacing: 1px; }
  .section { font-size: 12px; font-weight: bold; margin: 4px 0; }
  hr { border: none; border-top: 1px dashed #000; margin: 10px 0; }
  table { width: 100%; border-collapse: collapse; }
  th { text-align: left; font-size: 11px; border-bottom: 1px solid #000; padding: 4px 0; }
  td { padding: 4px 0; vertical-align: top; }
  .num { text-align: right; }
  .total { font-size: 15px; font-weight: bold; }
</style>
</head>
<body>
  <h1>${escapeHtml(SHOP_NAME)}</h1>
  ${SHOP_CONTACT ? `<div class="center small">${escapeHtml(SHOP_CONTACT)}</div>` : ''}
  ${shopAddress ? `<div class="center small">${escapeHtml(shopAddress)}</div>` : ''}
  ${innerHtml}
</body>
</html>`)

  receiptWindow.document.close()
  receiptWindow.focus()
  setTimeout(() => receiptWindow.print(), 300)

  return true
}

function infoHtml(title, number, date, partyLabel, partyNames, extraInfo) {
  const partyHtml = partyNames && partyNames.length
    ? `<div class="small">${escapeHtml(partyLabel)}: ${escapeHtml(partyNames.join(', '))}</div>`
    : ''

  const extraHtml = (extraInfo || [])
    .map(line => `<div class="small">${escapeHtml(line)}</div>`)
    .join('')

  return `
  <div class="title">${escapeHtml(title.toUpperCase())}</div>
  <hr />
  ${number ? `<div class="small">No: ${escapeHtml(number)}</div>` : ''}
  <div class="small">Date: ${escapeHtml(date)}</div>
  ${partyHtml}
  ${extraHtml}
  <hr />`
}

function pricedTable(lines) {
  const rowsHtml = lines.map(line => `
    <tr>
      <td>${escapeHtml(line.name)}</td>
      <td class="num">${line.quantity}</td>
      <td class="num">${money(line.unitPrice)}</td>
      <td class="num">${money(line.amount)}</td>
    </tr>`).join('')

  return `<table>
    <thead>
      <tr><th>Item</th><th class="num">Qty</th><th class="num">Price</th><th class="num">Amount</th></tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>`
}

// Sale receipt (showPrices = true) or stock in receipt (showPrices = false)
export function printDocument({ title, number, date, partyLabel, partyNames, lines, showPrices, extraInfo }) {
  const totalQuantity = lines.reduce((sum, line) => sum + line.units, 0)
  const grandTotal = lines.reduce((sum, line) => sum + line.amount, 0)

  const tableHtml = showPrices
    ? pricedTable(lines)
    : `<table>
        <thead><tr><th>Item</th><th class="num">Qty</th></tr></thead>
        <tbody>${lines.map(line => `
          <tr>
            <td>${escapeHtml(line.name)}</td>
            <td class="num">${line.quantity}</td>
          </tr>`).join('')}</tbody>
      </table>`

  const totalHtml = showPrices
    ? `<td>Total</td><td class="num">${money(grandTotal)}</td>`
    : `<td>Total units</td><td class="num">${totalQuantity}</td>`

    const footerText = showPrices ? escapeHtml(receiptFooter) : 'Stock received'

  return openReceiptWindow(
    title + ' ' + number,
    `${infoHtml(title, number, date, partyLabel, partyNames, extraInfo)}
  ${tableHtml}
  <hr />
  <table><tr class="total">${totalHtml}</tr></table>
  <hr />
  <div class="center">${footerText}</div>`
  )
}

// Return receipt, or exchange receipt when newLines is not empty
export function printReturnDocument({ title, number, date, customerName, returnLines, newLines }) {
  const refundTotal = returnLines.reduce((sum, line) => sum + line.amount, 0)
  const newTotal = newLines.reduce((sum, line) => sum + line.amount, 0)
  const net = Math.round((newTotal - refundTotal) * 100) / 100

  const netLabel = net > 0 ? 'Customer pays' : net < 0 ? 'Refund to customer' : 'No payment due'

  const newItemsHtml = newLines.length > 0
    ? `<hr />
  <div class="section">New items</div>
  ${pricedTable(newLines)}
  <table><tr><td>New items total</td><td class="num">${money(newTotal)}</td></tr></table>`
    : ''

  return openReceiptWindow(
    title + ' ' + number,
    `${infoHtml(title, number, date, 'Customer', customerName ? [customerName] : [])}
  <div class="section">Returned items</div>
  ${pricedTable(returnLines)}
  <table><tr><td>Returned items total</td><td class="num">${money(refundTotal)}</td></tr></table>
  ${newItemsHtml}
  <hr />
  <table><tr class="total"><td>${netLabel}</td><td class="num">${money(Math.abs(net))}</td></tr></table>
  <hr />
  <div class="center">${escapeHtml(receiptFooter)}</div>`
  )
}

// Customer statement (ledger) for credit customers
export function printStatementDocument({ customerName, date, entries, balance }) {
  const rowsHtml = entries.map(entry => `
    <tr>
      <td>${escapeHtml(new Date(entry.date).toLocaleDateString('en-GB'))}</td>
      <td>${escapeHtml(entry.text)}</td>
      <td class="num">${entry.debit ? money(entry.debit) : ''}</td>
      <td class="num">${entry.credit ? money(entry.credit) : ''}</td>
    </tr>`).join('')

  return openReceiptWindow(
    'Statement ' + customerName,
    `${infoHtml('Account Statement', '', date, 'Customer', [customerName])}
  <table>
    <thead><tr><th>Date</th><th>Details</th><th class="num">Dr</th><th class="num">Cr</th></tr></thead>
    <tbody>${rowsHtml}</tbody>
  </table>
  <hr />
  <table><tr class="total"><td>Balance owed</td><td class="num">${money(balance)}</td></tr></table>
  <hr />
  <div class="center small">Dr = sale on credit. Cr = return or payment.</div>`
  )
}
