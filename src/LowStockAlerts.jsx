import { useState, useEffect, useRef } from 'react'

function LowStockAlerts({ products, limit, onRestock }) {
  const [open, setOpen] = useState(false)
  const [toasts, setToasts] = useState([])
  const previousQuantities = useRef(null)

  // Products that are low or out of stock, emptiest first
  const alerts = products
    .filter(product => product.quantity <= limit)
    .sort((a, b) => a.quantity - b.quantity)

  // Products that are expired or expire within 30 days, soonest first
  const todayStart = new Date()
  todayStart.setHours(0, 0, 0, 0)

  const expiryAlerts = products
    .filter(product => product.expiry_date)
    .map(product => ({
      product,
      daysLeft: Math.ceil((new Date(product.expiry_date + 'T00:00:00') - todayStart) / 86400000)
    }))
    .filter(item => item.daysLeft <= 30)
    .sort((a, b) => a.daysLeft - b.daysLeft)

  const totalAlerts = alerts.length + expiryAlerts.length

  // Show a pop-up when a product drops to the low stock limit or runs out
  useEffect(() => {
    const current = {}

    products.forEach(product => {
      current[product.id] = product.quantity
    })

    if (previousQuantities.current) {
      const newAlerts = products.filter(product => {
        const before = previousQuantities.current[product.id]

        if (before === undefined) return false

        const becameLow = before > limit && product.quantity <= limit
        const becameEmpty = before > 0 && product.quantity === 0

        return becameLow || becameEmpty
      })

      if (newAlerts.length > 0) {
        const newToasts = newAlerts.map(product => ({
          id: Date.now() + '-' + product.id,
          text: product.quantity === 0
            ? product.name + ' is out of stock'
            : product.name + ' is running low: only ' + product.quantity + ' left'
        }))

        setToasts(existing => [...existing, ...newToasts])

        newToasts.forEach(toast => {
          setTimeout(() => {
            setToasts(existing => existing.filter(item => item.id !== toast.id))
          }, 8000)
        })
      }
    }

    previousQuantities.current = current
  }, [products, limit])

  return (
    <>
      <div style={{ position: 'relative' }}>
        <button
          type="button"
          onClick={() => setOpen(current => !current)}
          style={{
            background: 'white',
            color: '#172554',
            border: '1px solid #cbd5e1',
            padding: '11px 16px'
          }}
        >
          🔔
          {totalAlerts > 0 && (
            <span
              style={{
                marginLeft: '6px',
                background: '#dc2626',
                color: 'white',
                borderRadius: '10px',
                padding: '2px 8px',
                fontSize: '12px'
              }}
            >
              {totalAlerts}
            </span>
          )}
        </button>

        {open && (
          <div
          className="alerts-panel"
            style={{
              position: 'absolute',
              right: 0,
              top: '110%',
              width: '320px',
              maxHeight: '360px',
              overflowY: 'auto',
              background: 'white',
              color: '#1e293b',
              border: '1px solid #e2e8f0',
              borderRadius: '12px',
              boxShadow: '0 8px 24px rgba(0, 0, 0, 0.12)',
              padding: '12px',
              zIndex: 50
            }}
          >
            <div style={{ fontWeight: 'bold', marginBottom: '8px' }}>Stock alerts</div>

            {totalAlerts === 0 ? (
              <div style={{ fontSize: '13px', color: '#64748b' }}>
                No stock or expiry alerts.
              </div>
            ) : (
              alerts.map(product => (
                <div
                  key={product.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '10px',
                    padding: '8px 0',
                    borderTop: '1px solid #e2e8f0'
                  }}
                >
                  <div>
                    <div style={{ fontSize: '14px' }}>{product.name}</div>
                    <div
                      style={{
                        fontSize: '12px',
                        color: product.quantity === 0 ? '#dc2626' : '#d97706'
                      }}
                    >
                      {product.quantity === 0
                        ? 'Out of stock'
                        : 'Only ' + product.quantity + ' left'}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false)
                      onRestock(product)
                    }}
                    style={{ padding: '6px 12px', fontSize: '12px' }}
                  >
                    Restock
                  </button>
                </div>
              ))
            )}

            {expiryAlerts.length > 0 && (
              <div style={{ fontWeight: 'bold', margin: '12px 0 4px' }}>Expiry alerts</div>
            )}

            {expiryAlerts.map(item => (
              <div
                key={'expiry-' + item.product.id}
                style={{ padding: '8px 0', borderTop: '1px solid #e2e8f0' }}
              >
                <div style={{ fontSize: '14px' }}>{item.product.name}</div>
                <div style={{ fontSize: '12px', color: item.daysLeft < 0 ? '#dc2626' : '#d97706' }}>
                  {item.daysLeft < 0
                    ? 'Expired ' + (-item.daysLeft) + ' day(s) ago'
                    : 'Expires in ' + item.daysLeft + ' day(s)'}
                  {item.product.batch_no ? ' · Batch ' + item.product.batch_no : ''}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div
        style={{
          position: 'fixed',
          top: '16px',
          right: '16px',
          zIndex: 100,
          display: 'flex',
          flexDirection: 'column',
          gap: '8px'
        }}
      >
        {toasts.map(toast => (
          <div
            key={toast.id}
            onClick={() => setToasts(existing => existing.filter(item => item.id !== toast.id))}
            style={{
              background: '#fffbeb',
              color: '#92400e',
              border: '1px solid #fcd34d',
              borderRadius: '10px',
              padding: '12px 16px',
              fontSize: '14px',
              boxShadow: '0 4px 12px rgba(0, 0, 0, 0.12)',
              cursor: 'pointer',
              maxWidth: '320px'
            }}
          >
            {toast.text}
          </div>
        ))}
      </div>
    </>
  )
}

export default LowStockAlerts
