import { show } from './exportReport'
import { expiryState } from './stockStatus'

const sum = (list, read) => list.reduce((total, item) => total + read(item), 0)

export const retailValue = product => product.quantity * Number(product.price)
export const wholesaleValue = product => product.quantity * Number(product.wholesale_price ?? 0)

export const purchaseValue = product => product.quantity * Number(product.purchase_price ?? 0)

const sumWholesale = list => sum(list, wholesaleValue)
const sumPurchase = list => sum(list, purchaseValue)

const summary = list => ({
  list,
  products: list.length,
  units: sum(list, product => product.quantity),
  retail: sum(list, retailValue)
})

// What is in the shop right now, worked out from the current products
export function buildStockTotals(products, lowStockLimit, expiryDays) {
  const inStock = products.filter(product => product.quantity > 0)
  const byExpiry = state => summary(
    inStock
      .filter(product => expiryState(product, expiryDays) === state)
      .sort((a, b) => a.expiry_date.localeCompare(b.expiry_date))
  )

  return {
    ...summary(products),
    wholesale: sumWholesale(products),
    purchase: sumPurchase(products),
    // Only products with a purchase price, so the rest does not look like profit
    expectedProfit: sum(
      products.filter(product => product.purchase_price != null),
      product => retailValue(product) - purchaseValue(product)
    ),
    noPurchasePrice: inStock.filter(product => product.purchase_price == null).length,
    inStock: inStock.length,
    noWholesalePrice: inStock.filter(product => product.wholesale_price == null).length,
    noExpiryDate: inStock.filter(product => !product.expiry_date).length,
    expired: byExpiry('expired'),
    soon: byExpiry('soon'),
    low: summary(
      inStock
        .filter(product => product.quantity <= lowStockLimit)
        .sort((a, b) => a.quantity - b.quantity)
    ),
    out: summary(
      products
        .filter(product => product.quantity <= 0)
        .sort((a, b) => a.name.localeCompare(b.name))
    )
  }
}

// The same totals for each category, highest value first
export function totalsByCategory(products, lowStockLimit, expiryDays) {
  const groups = new Map()

  products.forEach(product => {
    const name = product.category || 'No category'
    groups.set(name, [...(groups.get(name) || []), product])
  })

  return [...groups.entries()]
    .map(([name, list]) => ({ name, ...buildStockTotals(list, lowStockLimit, expiryDays) }))
    .sort((a, b) => b.retail - a.retail || a.name.localeCompare(b.name))
}

const column = (title, type = 'text') => ({ title, type })

export function formatDate(key) {
  if (!key) return 'Not set'
  const [year, month, day] = key.split('-').map(Number)
  return new Date(year, month - 1, day)
    .toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

// The Stock Totals part of an exported report
export function stockSections(products, lowStockLimit, expiryDays, category, showCost) {
  const totals = buildStockTotals(products, lowStockLimit, expiryDays)
  const note = 'Category: ' + (category || 'All')
  const costColumn = showCost ? [column('Value (purchase price)', 'money')] : []
  const cost = value => showCost ? [value] : []

  const lists = [
    ['expired', 'Expired', 'Expired'],
    ['soon', 'Expiring soon', `Expiring within ${expiryDays} days`],
    ['low', 'Low stock', `Low stock (${lowStockLimit} or less)`],
    ['out', 'Out of stock', 'Out of stock']
  ]

  return [
    {
      sheet: 'Stock totals',
      title: 'Stock in the shop now',
      note: [
        note,
        showCost && totals.noPurchasePrice > 0 && `Products with no purchase price, left out of that value: ${totals.noPurchasePrice}`,
        totals.noWholesalePrice > 0 && `Products with no wholesale price, left out of that value: ${totals.noWholesalePrice}`,
        totals.noExpiryDate > 0 && `Products with no expiry date, not checked for expiry: ${totals.noExpiryDate}`
      ].filter(Boolean).join('. '),
      columns: [column('Total'), column('Products', 'number'), column('Units', 'number'), ...costColumn, column('Value (retail)', 'money'), column('Value (wholesale)', 'money')],
      rows: [
        ['All stock', totals.products, totals.units, ...cost(totals.purchase), totals.retail, totals.wholesale],
        ...lists.map(([key, , title]) =>
          [title, totals[key].products, totals[key].units, ...cost(sumPurchase(totals[key].list)), totals[key].retail, sumWholesale(totals[key].list)])
      ],
      say: row => `${row[0]}: ${show(row[1], 'number')} products, ${show(row[2], 'number')} units, retail value ${show(row[showCost ? 4 : 3], 'money')}`,
      whole: true
    },
    {
      sheet: 'By category',
      title: 'Stock in the shop now, by category',
      note,
      columns: [column('Category'), column('Products', 'number'), column('Units', 'number'), ...costColumn, column('Value (retail)', 'money'), column('Value (wholesale)', 'money'), column('Expired', 'money'), column('Expiring soon', 'money')],
      rows: totalsByCategory(products, lowStockLimit, expiryDays).map(row =>
        [row.name, row.products, row.units, ...cost(row.purchase), row.retail, row.wholesale, row.expired.retail, row.soon.retail]),
      total: ['Total', totals.products, totals.units, ...cost(totals.purchase), totals.retail, totals.wholesale, totals.expired.retail, totals.soon.retail]
    },
    ...lists.filter(([key]) => totals[key].products > 0).map(([key, sheet, title]) => ({
      sheet,
      title,
      note,
      columns: [column('Product'), column('Category'), column('Expiry date'), column('Units', 'number'), column('Value (retail)', 'money')],
      rows: totals[key].list.map(product =>
        [product.name, product.category || 'No category', formatDate(product.expiry_date), product.quantity, retailValue(product)]),
      total: ['Total', '', '', totals[key].units, totals[key].retail],
      say: row => `${row[0]}: ${show(row[3], 'number')} units`
    }))
  ]
}
