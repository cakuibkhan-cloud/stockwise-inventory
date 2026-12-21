// Items expiring within this many days are shown as "expiring soon"
export const EXPIRY_WARNING_DAYS = 90

// Returns 'expired', 'soon', 'ok' or 'none' (no expiry date set)
export function expiryState(product) {
  if (!product.expiry_date) return 'none'

  const todayKey = new Date().toLocaleDateString('en-CA')

  const limit = new Date()
  limit.setDate(limit.getDate() + EXPIRY_WARNING_DAYS)
  const limitKey = limit.toLocaleDateString('en-CA')

  if (product.expiry_date < todayKey) return 'expired'
  if (product.expiry_date <= limitKey) return 'soon'
  return 'ok'
}