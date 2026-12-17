import { useState } from 'react'
import { supabase } from './supabase'
import { printStatementDocument } from './receipt'

function Customers({ customers, payments, stockMovements, products, onSaved, userEmail }) {
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [address, setAddress] = useState('')
  const [paymentFor, setPaymentFor] = useState(null)
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const [ledgerFor, setLedgerFor] = useState(null)
  const [saving, setSaving] = useState(false)

  const productMap = new Map(products.map(product => [product.id, product]))
  const money = value => 'Rs. ' + Number(value).toLocaleString('en-PK')

  // Balance = credit sales - credit returns - payments (positive = customer owes you)
  const balances = {}
  customers.forEach(customer => { balances[customer.id] = 0 })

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

  const totalOwed = Object.values(balances).reduce((sum, value) => sum + value, 0)

  async function addCustomer(event) {
    event.preventDefault()

    const customerName = name.trim()

    if (!customerName) {
      alert('Please enter the customer name.')
      return
    }

    if (customers.some(customer => customer.name.toLowerCase() === customerName.toLowerCase())) {
      alert('This customer already exists.')
      return
    }

    const { error } = await supabase
      .from('customers')
      .insert([{ name: customerName, phone: phone.trim() || null, address: address.trim() || null }])

    if (error) {
      alert('Unable to save customer: ' + error.message)
      return
    }

    await onSaved()
    setName('')
    setPhone('')
    setAddress('')
  }

  async function receivePayment(event) {
    event.preventDefault()

    const value = Number(amount)

    if (!Number.isFinite(value) || value <= 0) {
      alert('Please enter a valid amount.')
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
      alert('Unable to save payment: ' + error.message)
      setSaving(false)
      return
    }

    await onSaved()
    setAmount('')
    setNote('')
    setPaymentFor(null)
    setSaving(false)
  }

  // Ledger (statement) for the selected customer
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
          const value = movement.quantity * price
          const isSale = movement.type === 'Stock Out'

          return {
            date: movement.created_at,
            text: (isSale ? 'Sale: ' : 'Return: ') +
              (product ? product.name : 'Deleted product') +
              ' x ' + movement.quantity + ' @ ' + money(price),
            debit: isSale ? value : 0,
            credit: isSale ? 0 : value
          }
        }),
      ...payments
        .filter(payment => payment.customer_id === ledgerFor.id)
        .map(payment => ({
          date: payment.created_at,
          text: 'Payment received' + (payment.note ? ': ' + payment.note : ''),
          debit: 0,
          credit: Number(payment.amount)
        }))
    ].sort((a, b) => new Date(a.date) - new Date(b.date))

    let running = 0

    entries.forEach(entry => {
      running += entry.debit - entry.credit
      entry.balance = running
    })
  }

  return (
    <section className="products form-section">
      <h2>Customer Accounts</h2>
      <p>Total owed by customers: <strong>{money(totalOwed)}</strong></p>

      <form onSubmit={addCustomer}>
        <input
          type="text"
          placeholder="Customer name"
          value={name}
          onChange={event => setName(event.target.value)}
          required
        />
        <input
          type="text"
          placeholder="Phone (optional)"
          value={phone}
          onChange={event => setPhone(event.target.value)}
        />
        <input
          type="text"
          placeholder="Address (optional)"
          value={address}
          onChange={event => setAddress(event.target.value)}
        />
        <button type="submit">Add Customer</button>
      </form>

      <h3>Customers</h3>

      <table>
        <thead>
          <tr>
            <th>Name</th>
            <th>Phone</th>
            <th>Balance (owes you)</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {customers.length === 0 ? (
            <tr><td colSpan="4">No customers added yet.</td></tr>
          ) : (
            customers.map(customer => (
              <tr key={customer.id}>
                <td>{customer.name}</td>
                <td>{customer.phone || '-'}</td>
                <td>{money(balances[customer.id] || 0)}</td>
                <td>
                  <button type="button" onClick={() => { setPaymentFor(customer); setLedgerFor(null) }}>
                    Receive Payment
                  </button>
                  <button
                    type="button"
                    onClick={() => { setLedgerFor(customer); setPaymentFor(null) }}
                    style={{ background: '#0f766e', marginLeft: '8px' }}
                  >
                    Ledger
                  </button>
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>

      {paymentFor && (
        <div style={{ marginTop: '25px' }}>
          <h3>Receive payment from {paymentFor.name}</h3>
          <p>Current balance: {money(balances[paymentFor.id] || 0)}</p>

          <form onSubmit={receivePayment}>
            <input
              type="number"
              placeholder="Amount received (PKR)"
              min="1"
              step="0.01"
              value={amount}
              onChange={event => setAmount(event.target.value)}
              required
            />
            <input
              type="text"
              placeholder="Note (optional)"
              value={note}
              onChange={event => setNote(event.target.value)}
            />
            <button type="submit" disabled={saving}>{saving ? 'Saving...' : 'Save Payment'}</button>
            <button type="button" onClick={() => setPaymentFor(null)} style={{ background: '#64748b' }}>
              Cancel
            </button>
          </form>
        </div>
      )}

      {ledgerFor && (
        <div style={{ marginTop: '25px' }}>
          <h3>Ledger: {ledgerFor.name}</h3>

          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Details</th>
                <th>Sale (Dr)</th>
                <th>Return / Payment (Cr)</th>
                <th>Balance</th>
              </tr>
            </thead>
            <tbody>
              {entries.length === 0 ? (
                <tr><td colSpan="5">No credit sales or payments yet.</td></tr>
              ) : (
                entries.map((entry, index) => (
                  <tr key={index}>
                    <td>{new Date(entry.date).toLocaleDateString('en-GB')}</td>
                    <td>{entry.text}</td>
                    <td>{entry.debit ? money(entry.debit) : '-'}</td>
                    <td>{entry.credit ? money(entry.credit) : '-'}</td>
                    <td>{money(entry.balance)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>

          <div style={{ display: 'flex', gap: '10px', marginTop: '15px', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => printStatementDocument({
                customerName: ledgerFor.name,
                date: new Date().toLocaleString('en-GB'),
                entries,
                balance: balances[ledgerFor.id] || 0
              })}
              disabled={entries.length === 0}
              style={{ opacity: entries.length === 0 ? 0.5 : 1 }}
            >
              Print Statement
            </button>
            <button type="button" onClick={() => setLedgerFor(null)} style={{ background: '#64748b' }}>
              Close
            </button>
          </div>
        </div>
      )}
    </section>
  )
}

export default Customers
