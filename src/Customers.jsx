
import { useState } from 'react'
import ActionButton from './ActionButton'
import { VIEW_ONLY } from './lockReasons'
import { movementPack, movementQuantity } from './packs'
import { supabase } from './supabase'
import { printStatementDocument } from './receipt'
import { fill, t } from './language'
import { useItemView } from './itemView'
import ViewToggle from './ViewToggle'
import { openWhatsApp, reminderText } from './whatsapp'

// Credit limit used by the balance bars (same for every customer)
const CREDIT_LIMIT = 25000

// editLock: the reason why this role may not edit customers, or empty if it may
function Customers({ customers, payments, stockMovements, products, onSaved, userEmail, canOperate, editLock }) {
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [address, setAddress] = useState('')
  const [paymentFor, setPaymentFor] = useState(null)
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const [ledgerFor, setLedgerFor] = useState(null)
  // The customer in the Edit pop-up, with what is typed there
  const [editing, setEditing] = useState(null)
  const [saving, setSaving] = useState(false)
  const [view, setView] = useItemView('customers', 'cards')

  const productMap = new Map(products.map(product => [product.id, product]))
  const money = value => 'Rs. ' + Number(value).toLocaleString('en-PK', { maximumFractionDigits: 2 })

  const balances = {}
  customers.forEach(customer => {
    balances[customer.id] = 0
  })

  stockMovements.forEach(movement => {
    if (movement.payment_type !== 'Credit' || balances[movement.customer_id] === undefined) return

    const value = movement.quantity * Number(movement.unit_price ?? 0)

    if (movement.type === 'Stock Out') balances[movement.customer_id] += value
    if (movement.type === 'Return') balances[movement.customer_id] -= value
  })

  payments.forEach(payment => {
    if (balances[payment.customer_id] !== undefined) {
      balances[payment.customer_id] -= Number(payment.amount)
    }
  })

  // Prices of single units out of a pack have many decimals
  Object.keys(balances).forEach(id => {
    balances[id] = Math.round(balances[id] * 100) / 100
  })

  const totalOwed = Object.values(balances).reduce((sum, value) => sum + value, 0)

  async function addCustomer(event) {
    event.preventDefault()

    const customerName = name.trim()

    if (!customerName) {
      alert(t('Please enter the customer name.'))
      return
    }

    if (customers.some(customer => customer.name.toLowerCase() === customerName.toLowerCase())) {
      alert(t('This customer already exists.'))
      return
    }

    const { error } = await supabase
      .from('customers')
      .insert([{
        name: customerName,
        phone: phone.trim() || null,
        address: address.trim() || null
      }])

    if (error) {
      alert(t('Unable to save customer:') + ' ' + error.message)
      return
    }

    await onSaved()
    setName('')
    setPhone('')
    setAddress('')
  }

  async function saveCustomer(event) {
    event.preventDefault()

    const customerName = editing.name.trim()

    if (!customerName) {
      alert(t('Please enter the customer name.'))
      return
    }

    if (customers.some(customer => customer.id !== editing.id && customer.name.toLowerCase() === customerName.toLowerCase())) {
      alert(t('This customer already exists.'))
      return
    }

    setSaving(true)

    const { data, error } = await supabase
      .from('customers')
      .update({
        name: customerName,
        phone: editing.phone.trim() || null,
        address: editing.address.trim() || null
      })
      .eq('id', editing.id)
      .select('id')

    // Without permission the database changes no row and gives no error
    if (error || data.length === 0) {
      alert(t('Unable to save customer:') + ' ' + (error ? error.message : t('the customer is gone, or you do not have permission.')))
      setSaving(false)
      return
    }

    await onSaved()
    setEditing(null)
    setSaving(false)
  }

  async function receivePayment(event) {
    event.preventDefault()

    const value = Number(amount)

    if (!Number.isFinite(value) || value <= 0) {
      alert(t('Please enter a valid amount.'))
      return
    }

    setSaving(true)

    const { error } = await supabase
      .from('payments')
      .insert([{
        customer_id: paymentFor.id,
        amount: value,
        note: note.trim() || null,
        recorded_by: userEmail || null
      }])

    if (error) {
      alert(t('Unable to save payment:') + ' ' + error.message)
      setSaving(false)
      return
    }

    await onSaved()
    setAmount('')
    setNote('')
    setPaymentFor(null)
    setSaving(false)
  }

  let entries = []

  if (ledgerFor) {
    entries = [
      ...stockMovements
        .filter(movement =>
          movement.customer_id === ledgerFor.id &&
          movement.payment_type === 'Credit' &&
          (movement.type === 'Stock Out' || movement.type === 'Return')
        )
        .map(movement => {
          const product = productMap.get(movement.product_id)
          const price = Number(movement.unit_price ?? 0)
          const value = Math.round(movement.quantity * price * 100) / 100
          const isSale = movement.type === 'Stock Out'

          // On the screen in the chosen language, on paper always in English
          const describe = translate =>
            translate(isSale ? 'Sale' : 'Return') + ': ' +
            translate('{name} x {quantity} @ {price}', {
              name: product ? product.name : translate('Deleted product'),
              quantity: movementQuantity(movement, translate),
              price: money(price * (movementPack(movement) || 1))
            })

          return {
            date: movement.created_at,
            text: describe(fill),
            shownText: describe(t),
            debit: isSale ? value : 0,
            credit: isSale ? 0 : value
          }
        }),
      ...payments
        .filter(payment => payment.customer_id === ledgerFor.id)
        .map(payment => ({
          date: payment.created_at,
          text: 'Payment received' + (payment.note ? ': ' + payment.note : ''),
          shownText: t('Payment received') + (payment.note ? ': ' + payment.note : ''),
          debit: 0,
          credit: Number(payment.amount)
        }))
    ].sort((a, b) => new Date(a.date) - new Date(b.date))

    let running = 0

    entries.forEach(entry => {
      running = Math.round((running + entry.debit - entry.credit) * 100) / 100
      entry.balance = running
    })
  }

  // How much of the credit limit a customer has used
  function creditOf(customer) {
    const balance = balances[customer.id] || 0
    const used = Math.round((balance / CREDIT_LIMIT) * 100)
    return { balance, used, color: used >= 80 ? 'red' : used >= 50 ? 'amber' : 'green' }
  }

  const actionsOf = customer => (
    <>
      <ActionButton kind="pay" small locked={canOperate ? '' : VIEW_ONLY} onClick={() => { setPaymentFor(customer); setLedgerFor(null) }}>
        {t('Receive Payment')}
      </ActionButton>
      <ActionButton kind="view" small onClick={() => { setLedgerFor(customer); setPaymentFor(null) }}>
        {t('Ledger')}
      </ActionButton>
      <ActionButton kind="edit" small locked={editLock}
        aria-label={t('Edit') + ' ' + customer.name}
        title={t('Edit Customer')}
        onClick={() => setEditing({
          id: customer.id, name: customer.name, phone: customer.phone || '', address: customer.address || ''
        })}
      >
        {t('Edit')}
      </ActionButton>
      {balances[customer.id] > 0 && (
        <ActionButton kind="whatsapp" small locked={canOperate ? '' : VIEW_ONLY}
          title={t('Send a payment reminder on WhatsApp')}
          onClick={() => openWhatsApp(reminderText(customer.name, balances[customer.id]), customer.phone)}
        >
          {t('WhatsApp Reminder')}
        </ActionButton>
      )}
    </>
  )

  const overlayStyle = {
    position: 'fixed',
    inset: 0,
    background: 'rgba(15, 23, 42, 0.65)',
    display: 'flex',
    justifyContent: 'center',
    alignItems: 'center',
    padding: '16px',
    zIndex: 9999
  }

  const modalStyle = {
    background: 'var(--surface)',
    width: '100%',
    maxWidth: '750px',
    maxHeight: '90vh',
    overflowY: 'auto',
    borderRadius: '14px',
    padding: '25px',
    boxShadow: '0 20px 50px rgba(0,0,0,0.25)'
  }

  const modalInputStyle = {
    width: '100%',
    padding: '13px',
    border: '1px solid var(--line-strong)',
    borderRadius: '8px',
    fontSize: '14px',
    background: 'var(--surface)',
    color: 'var(--ink)'
  }

  return (
    <section className="products form-section">
      <h2>{t('Customer Accounts')}</h2>
      <p>{t('Total owed by customers:')} <strong>{money(totalOwed)}</strong></p>

      {canOperate ? <form onSubmit={addCustomer}>
        <input
          type="text"
          placeholder={t('Customer name')}
          value={name}
          onChange={event => setName(event.target.value)}
          required
        />
        <input
          type="text"
          placeholder={t('Phone (optional)')}
          value={phone}
          onChange={event => setPhone(event.target.value)}
        />
        <input
          type="text"
          placeholder={t('Address (optional)')}
          value={address}
          onChange={event => setAddress(event.target.value)}
        />
        <ActionButton kind="add" type="submit">{t('Add Customer')}</ActionButton>
      </form> : <ActionButton kind="add" locked={VIEW_ONLY}>{t('Add Customer')}</ActionButton>}

      <h3>{t('Customers')}</h3>

      {customers.length === 0 && <p>{t('No customers added yet.')}</p>}
      {customers.length > 0 && <ViewToggle view={view} onChange={setView} />}

      {customers.length > 0 && view === 'list' && (
        <div className="table-box product-table">
          <table>
            <thead>
              <tr>
                <th>{t('Customer')}</th>
                <th>{t('Phone')}</th>
                <th>{t('Balance')}</th>
                <th>{t('Credit Used')}</th>
                <th>{t('Actions')}</th>
              </tr>
            </thead>
            <tbody>
              {customers.map(customer => {
                const { balance, used, color } = creditOf(customer)

                return (
                  <tr key={customer.id}>
                    <td>{customer.name}</td>
                    <td>{customer.phone || '-'}</td>
                    <td><strong>{money(balance)}</strong></td>
                    <td><span className={'badge badge-' + color}>{t('{n}% of limit', { n: used })}</span></td>
                    <td><div className="btn-row">{actionsOf(customer)}</div></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {view === 'cards' && <div className="customer-grid">
        {customers.map((customer, index) => {
          const { balance, used, color } = creditOf(customer)

          return (
            <div key={customer.id} className="customer-card stagger-row" style={{ animationDelay: Math.min(index, 8) * 60 + 'ms' }}>
              <div className="card-top">
                <div>
                  <strong>{customer.name}</strong>
                  <div className="card-phone">{customer.phone || '-'}</div>
                </div>
                <span className={'badge badge-' + color}>{t('{n}% of limit', { n: used })}</span>
              </div>
              <div className="card-top">
                <span>{t('Balance')}</span>
                <strong>{money(balance)}</strong>
              </div>
              <div className="balance-track">
                <div className={'balance-fill fill-' + color} style={{ width: Math.min(100, Math.max(0, used)) + '%' }} />
              </div>
              <div className="card-actions">
                {actionsOf(customer)}
              </div>
            </div>
          )
        })}
      </div>}

      {/* EDIT CUSTOMER POP-UP */}
      {editing && (
        <div
          className="modal-backdrop"
          style={overlayStyle}
          onClick={() => {
            if (!saving) setEditing(null)
          }}
        >
          <div
            className="modal-panel"
            style={{ ...modalStyle, maxWidth: '480px' }}
            onClick={event => event.stopPropagation()}
          >
            <h2 style={{ marginBottom: '16px' }}>{t('Edit Customer')}</h2>

            <form
              className="labelled-form"
              onSubmit={saveCustomer}
              style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '15px', marginTop: '0' }}
            >
              {[
                ['name', 'Customer name', 'text'],
                ['phone', 'Phone (optional)', 'tel'],
                ['address', 'Address (optional)', 'text']
              ].map(([field, label, type]) => (
                <label key={field}>
                  {t(label)}
                  <input
                    style={modalInputStyle}
                    type={type}
                    value={editing[field]}
                    onChange={event => setEditing({ ...editing, [field]: event.target.value })}
                    required={field === 'name'}
                  />
                </label>
              ))}

              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                <ActionButton kind="save" type="submit" disabled={saving}>
                  {saving ? t('Saving...') : t('Save')}
                </ActionButton>

                <ActionButton kind="cancel" disabled={saving} onClick={() => setEditing(null)}>
                  {t('Cancel')}
                </ActionButton>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* RECEIVE PAYMENT POP-UP */}
      {paymentFor && (
        <div
          className="modal-backdrop"
          style={overlayStyle}
          onClick={() => {
            if (!saving) setPaymentFor(null)
          }}
        >
          <div
            className="modal-panel"
            style={modalStyle}
            onClick={event => event.stopPropagation()}
          >
            <h2 style={{ marginBottom: '12px' }}>
              {t('Receive Payment')}
            </h2>

            <p style={{ marginBottom: '8px' }}>
              {t('Customer:')} <strong>{paymentFor.name}</strong>
            </p>

            <p style={{ marginBottom: '20px' }}>
              {t('Current balance:')} <strong>{money(balances[paymentFor.id] || 0)}</strong>
            </p>

            <form
              onSubmit={receivePayment}
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr',
                gap: '15px',
                marginTop: '0'
              }}
            >
              <input
                style={modalInputStyle}
                type="number"
                placeholder={t('Amount received (PKR)')}
                min="0.01"
                step="0.01"
                value={amount}
                onChange={event => setAmount(event.target.value)}
                required
              />

              <input
                style={modalInputStyle}
                type="text"
                placeholder={t('Note (optional)')}
                value={note}
                onChange={event => setNote(event.target.value)}
              />

              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                <ActionButton kind="save" type="submit" disabled={saving}>
                  {saving ? t('Saving...') : t('Save Payment')}
                </ActionButton>

                <ActionButton kind="cancel"
                  disabled={saving}
                  onClick={() => setPaymentFor(null)}
                >
                  {t('Cancel')}
                </ActionButton>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CUSTOMER LEDGER POP-UP */}
      {ledgerFor && (
        <div
          className="modal-backdrop"
          style={overlayStyle}
          onClick={() => setLedgerFor(null)}
        >
          <div
            className="modal-panel"
            style={modalStyle}
            onClick={event => event.stopPropagation()}
          >
            <h2 style={{ marginBottom: '10px' }}>
              {t('Customer Ledger')}
            </h2>

            <p style={{ marginBottom: '18px' }}>
              {t('Customer:')} <strong>{ledgerFor.name}</strong>
            </p>

            <div className="table-box">
              <table>
                <thead>
                  <tr>
                    <th>{t('Date')}</th>
                    <th>{t('Details')}</th>
                    <th>{t('Sale (Dr)')}</th>
                    <th>{t('Return / Payment (Cr)')}</th>
                    <th>{t('Balance')}</th>
                  </tr>
                </thead>
                <tbody>
                  {entries.length === 0 ? (
                    <tr>
                      <td colSpan="5">{t('No credit sales or payments yet.')}</td>
                    </tr>
                  ) : (
                    entries.map((entry, index) => (
                      <tr key={index}>
                        <td>{new Date(entry.date).toLocaleDateString('en-GB')}</td>
                        <td>{entry.shownText}</td>
                        <td>{entry.debit ? money(entry.debit) : '-'}</td>
                        <td>{entry.credit ? money(entry.credit) : '-'}</td>
                        <td>{money(entry.balance)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <h3 style={{ marginTop: '20px' }}>
              {t('Current Balance:')} {money(balances[ledgerFor.id] || 0)}
            </h3>

            <div style={{
              display: 'flex',
              gap: '10px',
              marginTop: '20px',
              flexWrap: 'wrap'
            }}>
              <ActionButton kind="print"
                disabled={entries.length === 0}
                onClick={() => printStatementDocument({
                  customerName: ledgerFor.name,
                  date: new Date().toLocaleString('en-GB'),
                  entries,
                  balance: balances[ledgerFor.id] || 0
                })}
              >
                {t('Print Statement')}
              </ActionButton>

              <ActionButton kind="cancel"
                onClick={() => setLedgerFor(null)}
              >
                {t('Close')}
              </ActionButton>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}

export default Customers
