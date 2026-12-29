import { getDates, groupByPeriod, profitOf, sumRows } from './salesReportData'

export const ALL_DATES = 'All dates'
export const QUICK_DATES = ['Today', 'This month', 'Last month', ALL_DATES]

const dayKey = date => date.toLocaleDateString('en-CA')

// First and last day of a quick choice, for the two date boxes. Empty means no limit.
export function datesOf(range) {
  const { start, end } = getDates(range)
  if (!start) return { from: '', to: '' }

  return {
    from: dayKey(start),
    to: dayKey(new Date(end.getFullYear(), end.getMonth(), end.getDate() - 1))
  }
}

export function isInDates(invoice, from, to) {
  const day = dayKey(new Date(invoice.created_at))
  return (!from || day >= from) && (!to || day <= to)
}

export function groupByInvoice(stockMovements) {
  const groups = new Map()

  stockMovements.forEach(movement => {
    if (movement.invoice_id == null) return
    if (!groups.has(movement.invoice_id)) groups.set(movement.invoice_id, [])
    groups.get(movement.invoice_id).push(movement)
  })

  return groups
}

// The figures of one invoice, with its later returns and exchanged items
export function invoiceFigures(invoice, movements, productMap) {
  const sold = movements.filter(movement => movement.type === 'Stock Out')
  const totals = sumRows(groupByPeriod(movements, productMap, 'Monthly'))
  const exchanged = sold
    .filter(movement => movement.reason === 'Exchange')
    .reduce((sum, movement) => sum + movement.quantity * Number(movement.unit_price ?? 0), 0)
  const missingCosts = sold.filter(movement => movement.unit_cost == null).length

  return {
    amount: Number(invoice.total),
    exchanged,
    returned: totals.refundValue,
    profit: profitOf(totals),
    // 'all': the profit is known, 'part': only for some items, 'none': not at all
    profitKnown: sold.length === missingCosts ? 'none' : missingCosts > 0 ? 'part' : 'all'
  }
}

export function sumInvoices(figures) {
  const sum = pick => figures.reduce((total, row) => total + pick(row), 0)
  const sales = sum(row => row.amount + row.exchanged)
  const returned = sum(row => row.returned)

  return {
    sales,
    returned,
    net: sales - returned,
    profit: sum(row => row.profit),
    incomplete: figures.filter(row => row.profitKnown !== 'all').length
  }
}
