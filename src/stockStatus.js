import { dateLocale, t } from './language'

// True for stock that left the shop without being sold (damage, loss, own use,
// corrections). These are saved with a price of 0 and no sale type.
export function isNonSale(movement) {
  return movement.type === 'Stock Out' &&
    !movement.sale_type &&
    movement.unit_price != null &&
    Number(movement.unit_price) === 0
}

// Returns 'expired', 'soon', 'ok' or 'none' (no expiry date set).
// Items expiring within warningDays are "soon".
export function expiryState(product, warningDays) {
  if (!product.expiry_date) return 'none'

  const todayKey = new Date().toLocaleDateString('en-CA')

  const limit = new Date()
  limit.setDate(limit.getDate() + warningDays)
  const limitKey = limit.toLocaleDateString('en-CA')

  if (product.expiry_date < todayKey) return 'expired'
  if (product.expiry_date <= limitKey) return 'soon'
  return 'ok'
}

// What is wrong with a product, most urgent first (null when nothing is)
function problemOf(product, lowStockLimit, expiryDays) {
  const { quantity } = product

  if (quantity < 0) {
    return { rank: 0, tone: 'red', status: t('{n} in stock', { n: quantity }), text: t('Negative stock, please count it') }
  }

  if (quantity === 0) return { rank: 2, tone: 'red', status: t('Out of stock'), text: t('Nothing left to sell') }

  const units = quantity === 1 ? t('1 unit') : t('{n} units', { n: quantity })
  const expiry = expiryState(product, expiryDays)

  if (expiry === 'expired') {
    return { rank: 1, tone: 'red', isExpiry: true, status: t('Expired'), text: t('{units} still in stock', { units }) }
  }

  if (expiry === 'soon') {
    const [year, month, day] = product.expiry_date.split('-').map(Number)
    const date = new Date(year, month - 1, day)
      .toLocaleDateString(dateLocale(), { day: 'numeric', month: 'short', year: 'numeric' })

    return { rank: 3, tone: 'amber', isExpiry: true, status: t('Expiring'), text: t('{units}, expires {date}', { units, date }) }
  }

  if (quantity <= lowStockLimit) {
    return { rank: 4, tone: 'amber', status: t('{n} left', { n: quantity }), text: t('Low stock') }
  }

  return null
}

// Products that need attention, once each and most urgent first
export function listProblems(products, lowStockLimit, expiryDays) {
  return products
    .map(product => ({ product, ...problemOf(product, lowStockLimit, expiryDays) }))
    .filter(item => item.status)
    .sort((a, b) => a.rank - b.rank || a.product.quantity - b.product.quantity)
}
