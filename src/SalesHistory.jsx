import { useState, useEffect } from 'react'
import ActionButton from './ActionButton'
import { supabase } from './supabase'
import { printDocument } from './receipt'

function SalesHistory({ products, stockMovements }) {
  const [invoices, setInvoices] = useState([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')

  async function loadInvoices() {
    const { data, error } = await supabase
      .from('invoices')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(300)

    if (error) {
      alert('Unable to load invoices: ' + error.message)
    } else {
      setInvoices(data)
    }

    setLoading(false)
  }

  useEffect(() => {
    loadInvoices()
  }, [])

  const productMap = new Map(products.map(product => [product.id, product]))
  const invoiceNumber = invoice => 'INV-' + (1000 + invoice.id)

  const returnedOf = invoice =>
    stockMovements
      .filter(movement => movement.invoice_id === invoice.id && movement.type === 'Return')
      .reduce((sum, movement) => sum + movement.quantity * Number(movement.unit_price ?? 0), 0)

  function linesOf(invoice) {
    return stockMovements.filter(
      movement =>
        movement.invoice_id === invoice.id &&
        movement.type === 'Stock Out' &&
        movement.reason !== 'Exchange'
    )
  }

  function printInvoice(invoice) {
    const lines = linesOf(invoice).map(movement => {
      const product = productMap.get(movement.product_id)
      const unitPrice = Number(movement.unit_price ?? 0)

      return {
        name: product ? product.name : 'Deleted product',
        quantity: movement.quantity,
        unitPrice,
        amount: movement.quantity * unitPrice
      }
    })

    const discountPercent = Number(invoice.discount_percent || 0)

    printDocument({
      title: 'Sale Receipt (Copy)',
      number: invoiceNumber(invoice),
      date: new Date(invoice.created_at).toLocaleString('en-GB'),
      partyLabel: 'Customer',
      partyNames: invoice.customer_name ? [invoice.customer_name] : [],
      lines,
      showPrices: true,
      extraInfo: [
        'Sale type: ' + (invoice.sale_type === 'wholesale' ? 'Wholesale' : 'Retail'),
        'Payment: ' + invoice.payment_type,
        ...(returnedOf(invoice) > 0
          ? ['Returned since sale: Rs. ' + returnedOf(invoice).toLocaleString('en-PK')]
          : []),
        ...(discountPercent > 0
          ? ['Discount: ' + discountPercent + '% (Rs. ' +
             Number(invoice.discount_amount).toLocaleString('en-PK') + ' off Rs. ' +
             Number(invoice.subtotal).toLocaleString('en-PK') + ')']
          : [])
      ]
    })
  }

  const term = search.trim().toLowerCase()

  const visible = invoices.filter(invoice =>
    !term ||
    invoiceNumber(invoice).toLowerCase().includes(term) ||
    (invoice.customer_name || '').toLowerCase().includes(term)
  )

  return (
    <section className="products">
      <h2>Sales History</h2>

      <input
        type="text"
        placeholder="Search by invoice number or customer"
        value={search}
        onChange={event => setSearch(event.target.value)}
        className="search-input"
      />

      <div className="table-box">
        <table>
          <thead>
            <tr>
              <th>Invoice</th>
              <th>Date</th>
              <th>Type</th>
              <th>Customer</th>
              <th>Items</th>
              <th>Discount</th>
              <th>Amount</th>
              <th>Returned</th>
              <th>Payment</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan="10">Loading...</td></tr>
            ) : visible.length === 0 ? (
              <tr><td colSpan="10">No invoices found.</td></tr>
            ) : (
              visible.map(invoice => (
                <tr key={invoice.id}>
                  <td><strong>{invoiceNumber(invoice)}</strong></td>
                  <td>{new Date(invoice.created_at).toLocaleString('en-GB')}</td>
                  <td><span className={`sale-badge ${invoice.sale_type === 'wholesale' ? 'wholesale' : 'retail'}`}>{invoice.sale_type === 'wholesale' ? 'Wholesale' : 'Retail'}</span></td>
                  <td>{invoice.customer_name || 'Walk-in'}</td>
                  <td>{linesOf(invoice).length}</td>
                  <td>
                    {Number(invoice.discount_percent) > 0
                      ? invoice.discount_percent + '%'
                      : '-'}
                  </td>
                  <td>Rs. {Number(invoice.total).toLocaleString('en-PK')}</td>
                  <td>
                    {returnedOf(invoice) > 0
                      ? <span className="badge-return-flash return-badge">- Rs. {returnedOf(invoice).toLocaleString('en-PK')}</span>
                      : '-'}
                  </td>
                  <td>{invoice.payment_type}</td>
                  <td>
                    <ActionButton kind="print" small onClick={() => printInvoice(invoice)}>
                      Print
                    </ActionButton>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  )
}

export default SalesHistory