import { expiryState } from './stockStatus'

function AlertBanner({ products, limit }) {
  const inStock = products.filter(product => product.quantity > 0)
  const expired = inStock.filter(product => expiryState(product) === 'expired')
  const soon = inStock.filter(product => expiryState(product) === 'soon')
  const low = inStock.filter(product => product.quantity <= limit)

  if (expired.length === 0 && soon.length === 0 && low.length === 0) {
    return null
  }

  const names = list =>
    list.slice(0, 4).map(product => product.name).join(', ') +
    (list.length > 4 ? ' +' + (list.length - 4) + ' more' : '')

  return (
    <div
      style={{
        background: '#fef3c7',
        border: '1px solid #fcd34d',
        color: '#92400e',
        borderRadius: '10px',
        padding: '12px 16px',
        marginBottom: '20px',
        lineHeight: 1.7,
        fontSize: '14px'
      }}
    >
      {expired.length > 0 && (
        <div>⛔ {expired.length} item(s) expired in stock: {names(expired)}</div>
      )}
      {soon.length > 0 && (
        <div>⚠️ {soon.length} item(s) expiring within 90 days: {names(soon)}</div>
      )}
      {low.length > 0 && (
        <div>📉 Low stock ({limit} or less): {names(low)}</div>
      )}
    </div>
  )
}

export default AlertBanner