// Choices in the "Report for" list of the Export button
export const PAGE_FILTERS = 'This tab, as shown'
export const REPORT_CHOICES = [
  PAGE_FILTERS, 'Today', 'Yesterday', 'This week', 'Last week', 'This month', 'Last month'
]

// First moment of a date range and the first moment after it. Weeks start on
// Monday. An empty result means no limit ("All time").
export function getDates(range, now = new Date()) {
  const year = now.getFullYear()
  const month = now.getMonth()
  const day = now.getDate()
  const monday = day - (now.getDay() + 6) % 7

  const [title, start, end] = {
    'Today': ['Daily report', new Date(year, month, day), new Date(year, month, day + 1)],
    'Yesterday': ['Daily report', new Date(year, month, day - 1), new Date(year, month, day)],
    'This week': ['Weekly report', new Date(year, month, monday), new Date(year, month, monday + 7)],
    'Last week': ['Weekly report', new Date(year, month, monday - 7), new Date(year, month, monday)],
    'This month': ['Monthly report', new Date(year, month, 1), new Date(year, month + 1, 1)],
    'Last month': ['Monthly report', new Date(year, month - 1, 1), new Date(year, month, 1)],
    'Last 7 days': ['', new Date(year, month, day - 6)],
    'Last 30 days': ['', new Date(year, month, day - 29)]
  }[range] || []

  if (!title) return { start }

  // A period that is still running ends today
  const last = new Date(end.getFullYear(), end.getMonth(), end.getDate() - 1)
  const lastDay = last > now ? new Date(year, month, day) : last
  const text = date => date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
  const key = date => date.toLocaleDateString('en-CA')
  const oneDay = key(start) === key(lastDay)

  return {
    title,
    start,
    end,
    label: oneDay ? text(start) : `${text(start)} to ${text(lastDay)}`,
    fileDate: oneDay ? key(start) : `${key(start)} to ${key(lastDay)}`
  }
}

// Group key for the period view: day, week (starting Monday) or month
function getPeriodKey(dateString, period) {
  const date = new Date(dateString)

  if (period === 'Monthly') {
    return date.toLocaleDateString('en-CA').slice(0, 7)
  }

  if (period === 'Weekly') {
    const weekStart = new Date(date)
    const day = weekStart.getDay()
    const diff = day === 0 ? -6 : 1 - day
    weekStart.setDate(weekStart.getDate() + diff)
    return weekStart.toLocaleDateString('en-CA')
  }

  return date.toLocaleDateString('en-CA')
}

export function formatPeriodLabel(key, period) {
  if (period === 'Monthly') {
    const [year, month] = key.split('-').map(Number)
    return new Date(year, month - 1, 1)
      .toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })
  }

  const [year, month, day] = key.split('-').map(Number)
  const label = new Date(year, month - 1, day)
    .toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

  return period === 'Weekly' ? `Week of ${label}` : label
}

function addToGroup(group, movement, price) {
  group.movements += 1

  if (movement.type === 'Stock In') {
    group.stockIn += movement.quantity
  } else if (movement.type === 'Return') {
    group.returned += movement.quantity
    group.refundValue += movement.quantity * price
  } else {
    group.stockOut += movement.quantity
    group.stockOutValue += movement.quantity * price
  }
}

export function sumRows(rows) {
  return rows.reduce(
    (totals, row) => ({
      stockIn: totals.stockIn + row.stockIn,
      stockOut: totals.stockOut + row.stockOut,
      returned: totals.returned + row.returned,
      movements: totals.movements + row.movements,
      stockOutValue: totals.stockOutValue + row.stockOutValue,
      refundValue: totals.refundValue + row.refundValue
    }),
    { stockIn: 0, stockOut: 0, returned: 0, movements: 0, stockOutValue: 0, refundValue: 0 }
  )
}

const emptyRow = () => ({
  stockIn: 0, stockOut: 0, returned: 0, movements: 0, stockOutValue: 0, refundValue: 0
})

const priceOf = (movement, product) => Number(movement.unit_price ?? (product ? product.price : 0))

// One row for each day, week or month, newest first
export function groupByPeriod(movements, productMap, period) {
  const groups = {}

  movements.forEach(movement => {
    const key = getPeriodKey(movement.created_at, period)
    groups[key] ??= { key, ...emptyRow() }
    addToGroup(groups[key], movement, priceOf(movement, productMap.get(movement.product_id)))
  })

  return Object.values(groups).sort((a, b) => b.key.localeCompare(a.key))
}

// One row for each product, most units out first
export function groupByProduct(movements, productMap) {
  const groups = {}

  movements.forEach(movement => {
    const product = productMap.get(movement.product_id)
    const key = String(movement.product_id)

    groups[key] ??= {
      key,
      name: product ? product.name : 'Deleted product',
      category: product ? product.category : '-',
      currentStock: product ? product.quantity : '-',
      ...emptyRow()
    }
    addToGroup(groups[key], movement, priceOf(movement, product))
  })

  return Object.values(groups).sort((a, b) => b.stockOut - a.stockOut)
}

// The two tables in the form that the Export button needs
const column = (title, type = 'text') => ({ title, type })

const COLUMNS = [
  column('Stock in (units)', 'number'), column('Stock out (units)', 'number'),
  column('Returned (units)', 'number'), column('Movements', 'number'),
  column('Sales value', 'money'), column('Refunds', 'money'), column('Net sales', 'money')
]

const figures = row => [
  row.stockIn, row.stockOut, row.returned, row.movements,
  row.stockOutValue, row.refundValue, row.stockOutValue - row.refundValue
]

export function periodSection(rows, period, note) {
  return {
    sheet: `${period} sales`,
    title: `${period} sales and stock movements`,
    note,
    columns: [column('Period'), ...COLUMNS],
    rows: rows.map(row => [formatPeriodLabel(row.key, period), ...figures(row)]),
    total: ['Total', ...figures(sumRows(rows))]
  }
}

export function productSection(rows, note) {
  return {
    sheet: 'Sales by product',
    title: 'Sales and stock movements by product',
    note,
    columns: [column('Product'), column('Category'), ...COLUMNS, column('Current stock', 'number')],
    rows: rows.map(row => [row.name, row.category || '-', ...figures(row), row.currentStock]),
    total: ['Total', '', ...figures(sumRows(rows)), '']
  }
}
