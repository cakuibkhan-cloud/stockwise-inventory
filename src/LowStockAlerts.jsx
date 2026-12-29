import { useState, useEffect, useRef } from 'react'
import Locked from './Locked'
import { VIEW_ONLY } from './lockReasons'
import { Bell, X } from 'lucide-react'
import { listProblems } from './stockStatus'
import { t } from './language'
import './alerts.css'

const FILTERS = [
  { value: 'all', label: 'All', match: () => true },
  { value: 'out', label: 'Out', match: item => item.product.quantity <= 0 },
  { value: 'low', label: 'Low', match: (item, limit) => item.product.quantity > 0 && item.product.quantity <= limit },
  { value: 'expiry', label: 'Expiry', match: item => item.isExpiry }
]

function LowStockAlerts({ products, limit, expiryDays = 90, onRestock, onSeeAll }) {
  const [open, setOpen] = useState(false)
  const [filter, setFilter] = useState('all')
  const boxRef = useRef(null)
  const bellRef = useRef(null)
  const [toasts, setToasts] = useState([])
  const previousQuantities = useRef(null)

  const alerts = listProblems(products, limit, expiryDays)
  const activeFilter = FILTERS.find(item => item.value === filter)
  const visible = alerts.filter(item => activeFilter.match(item, limit))

  // Close the panel with a click anywhere else, or with the Escape key
  useEffect(() => {
    if (!open) return

    function handlePointer(event) {
      if (!boxRef.current?.contains(event.target)) setOpen(false)
    }

    function handleKey(event) {
      if (event.key !== 'Escape') return
      setOpen(false)
      bellRef.current?.focus()
    }

    document.addEventListener('pointerdown', handlePointer)
    document.addEventListener('keydown', handleKey)

    return () => {
      document.removeEventListener('pointerdown', handlePointer)
      document.removeEventListener('keydown', handleKey)
    }
  }, [open])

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
            ? t('{name} is out of stock', { name: product.name })
            : t('{name} is running low: only {n} left', { name: product.name, n: product.quantity })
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
      <div className="alerts" ref={boxRef}>
        <button
          type="button"
          ref={bellRef}
          className={'alerts-bell' + (open ? ' open' : '')}
          aria-label={t('Stock alerts') + ': ' + alerts.length}
          aria-expanded={open}
          title={t('Stock alerts')}
          onClick={() => setOpen(current => !current)}
        >
          <Bell aria-hidden="true" />
          {alerts.length > 0 && (
            <span className="alerts-count">{alerts.length > 99 ? '99+' : alerts.length}</span>
          )}
        </button>

        {open && (
          <div className="alerts-panel" role="dialog" aria-label={t('Stock alerts')}>
            <div className="alerts-head">
              <div>
                <strong>{t('Stock alerts')}</strong>
                <small>
                  {alerts.length === 0
                    ? t('Nothing needs attention')
                    : alerts.length === 1 ? t('1 product needs attention') : t('{n} products need attention', { n: alerts.length })}
                </small>
              </div>
              <button type="button" aria-label={t('Close alerts')} onClick={() => setOpen(false)}>
                <X aria-hidden="true" />
              </button>
            </div>

            {alerts.length > 0 && (
              <div className="alerts-filters" role="group" aria-label={t('Show')}>
                {FILTERS.map(item => (
                  <button
                    key={item.value}
                    type="button"
                    aria-pressed={filter === item.value}
                    onClick={() => setFilter(item.value)}
                  >
                    {t(item.label)} {alerts.filter(alert => item.match(alert, limit)).length}
                  </button>
                ))}
              </div>
            )}

            <ul>
              {visible.length === 0 && (
                <li className="alerts-empty">
                  {alerts.length === 0 ? t('All products are in stock and in date.') : t('No alerts of this kind.')}
                </li>
              )}

              {visible.map(item => (
                <li key={item.product.id}>
                  <div>
                    <strong>{item.product.name}</strong>
                    <small>
                      {item.text}
                      {item.product.batch_no && item.isExpiry
                        ? ', ' + t('batch {batch}', { batch: item.product.batch_no })
                        : ''}
                    </small>
                  </div>
                  <span className={'badge badge-' + item.tone}>{item.status}</span>
                  {item.product.quantity <= limit && (onRestock ? (
                    <button
                      type="button"
                      aria-label={t('Restock') + ' ' + item.product.name}
                      onClick={() => {
                        setOpen(false)
                        onRestock(item.product)
                      }}
                    >
                      {t('Restock')}
                    </button>
                  ) : (
                    <Locked reason={VIEW_ONLY}>
                      <button type="button" aria-label={t('Restock') + ' ' + item.product.name} disabled>{t('Restock')}</button>
                    </Locked>
                  ))}
                </li>
              ))}
            </ul>

            <button
              type="button"
              className="alerts-all"
              onClick={() => {
                setOpen(false)
                onSeeAll()
              }}
            >
              {t('See all products')}
            </button>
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
              background: 'var(--amber-soft)',
              color: 'var(--amber-ink-2)',
              border: '1px solid var(--amber-line)',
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
