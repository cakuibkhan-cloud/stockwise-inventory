import { t } from './language'
import { invoiceNumber } from './offline'
import { groupByPeriod, profitOf, sumRows } from './salesReportData'
import { expiryState, isNonSale, listProblems } from './stockStatus'

const DAYS = 7

const valueOf = movement => movement.quantity * Number(movement.unit_price ?? 0)
const sum = (list, read) => list.reduce((total, item) => total + read(item), 0)
const isCredit = movement => movement.payment_type === 'Credit'

// Local calendar day as a number, e.g. 20261224
const dayKey = date => date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate()

function addTo(map, key, amount) {
  map.set(key, (map.get(key) || 0) + amount)
}

const largest = map => [...map.entries()]
  .filter(([, amount]) => amount > 0)
  .sort((a, b) => b[1] - a[1])

// Every figure on the Dashboard, worked out from the records already loaded
export function buildDashboard({ products, stockMovements, payments, customers, lowStockLimit, expiryDays, now }) {
  const productMap = new Map(products.map(product => [product.id, product]))
  const saleTypeOf = new Map(stockMovements.map(movement => [movement.id, movement.sale_type]))
  const daysAgo = count => new Date(now.getFullYear(), now.getMonth(), now.getDate() - count)

  // The last 14 days, oldest first; the second half is the current 7 days
  const days = Array.from({ length: DAYS * 2 }, (_, i) => {
    const date = daysAgo(DAYS * 2 - 1 - i)
    return { key: dayKey(date), date, net: 0, current: i >= DAYS }
  })
  const dayMap = new Map(days.map(day => [day.key, day]))
  const todayKey = dayKey(now)

  const today = { sales: [], returns: [] }
  const split = { retail: 0, wholesale: 0 }
  const categories = new Map()
  const units = new Map()
  const tickets = new Map()

  stockMovements.forEach(movement => {
    const isReturn = movement.type === 'Return'
    const isSale = movement.type === 'Stock Out' && !isNonSale(movement)

    if (!isReturn && !isSale) return

    // One ticket is one invoice (older sales are grouped by their time)
    if (isSale && movement.reason !== 'Exchange') {
      const key = movement.invoice_id ? 'i' + movement.invoice_id : 't' + movement.created_at
      const ticket = tickets.get(key) || {
        key,
        name: movement.invoice_id ? invoiceNumber(movement.invoice_id) : t('Sale'),
        customer: movement.customer_name || t('Walk-in'),
        payment: movement.payment_type || 'Cash',
        date: new Date(movement.created_at),
        total: 0
      }

      ticket.total += valueOf(movement)
      tickets.set(key, ticket)
    }

    const key = dayKey(new Date(movement.created_at))
    const day = dayMap.get(key)

    if (key === todayKey) today[isReturn ? 'returns' : 'sales'].push(movement)
    if (!day) return

    const sign = isReturn ? -1 : 1
    const amount = sign * valueOf(movement)

    day.net += amount
    if (!day.current) return

    // A return counts against the sale type of the original sale
    const saleType = isReturn ? saleTypeOf.get(movement.return_of) : movement.sale_type
    split[saleType === 'wholesale' ? 'wholesale' : 'retail'] += amount

    addTo(categories, productMap.get(movement.product_id)?.category || t('Other'), amount)
    addTo(units, movement.product_id, sign * movement.quantity)
  })

  const cashSales = sum(today.sales.filter(item => !isCredit(item)), valueOf)
  const cashReturns = sum(today.returns.filter(item => !isCredit(item)), valueOf)
  const received = sum(
    payments.filter(payment => dayKey(new Date(payment.created_at)) === todayKey),
    payment => Number(payment.amount)
  )

  // Same calculation as the Customers page
  const customerIds = new Set(customers.map(customer => customer.id))
  const owed =
    sum(
      stockMovements.filter(item => isCredit(item) && customerIds.has(item.customer_id)),
      item => item.type === 'Stock Out' ? valueOf(item) : item.type === 'Return' ? -valueOf(item) : 0
    ) -
    sum(payments.filter(item => customerIds.has(item.customer_id)), item => Number(item.amount))

  const problems = listProblems(products, lowStockLimit, expiryDays)

  const atRisk = products.filter(product =>
    product.quantity > 0 && ['expired', 'soon'].includes(expiryState(product, expiryDays))
  )
  const todayTotals = sumRows(groupByPeriod([...today.sales, ...today.returns], productMap, 'Daily'))
  const retailValue = product => product.quantity * Number(product.price)

  return {
    today: {
      net: sum(today.sales, valueOf) - sum(today.returns, valueOf),
      profit: profitOf(todayTotals),
      unknownSales: todayTotals.unknownSales,
      lastWeek: days[DAYS - 1],
      cashSales,
      received,
      cashReturns,
      cash: cashSales + received - cashReturns,
      credit: sum(today.sales.filter(isCredit), valueOf),
      creditReturns: sum(today.returns.filter(isCredit), valueOf)
    },
    latestSales: [...tickets.values()].sort((a, b) => b.date - a.date).slice(0, 5),
    problems,
    days,
    week: sum(days.filter(day => day.current), day => day.net),
    weekBefore: sum(days.filter(day => !day.current), day => day.net),
    split,
    categories: largest(categories).slice(0, 5),
    topSellers: largest(units).slice(0, 5).map(([id, count]) => ({
      id,
      name: productMap.get(id)?.name ?? t('Deleted product'),
      category: productMap.get(id)?.category || '-',
      count
    })),
    shop: {
      owed,
      stockValue: sum(products, retailValue),
      products: products.length,
      expiryRisk: sum(atRisk, retailValue)
    }
  }
}
