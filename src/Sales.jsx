import { useState } from 'react'
import { supabase } from './supabase'
import { printDocument } from './receipt'

function Sales({ products, customers, onSaleSaved, userEmail }) {
  const [customerName, setCustomerName] = useState('')
  const [saleCustomerId, setSaleCustomerId] = useState('')
  const [paymentType, setPaymentType] = useState('Cash')
  const [saleType, setSaleType] = useState('retail')
  const [discountInput, setDiscountInput] = useState('')
  const discountPercent = Math.min(100, Math.max(0, Number(discountInput) || 0))
  const [selectedProduct, setSelectedProduct] = useState('')
  const [quantity, setQuantity] = useState('')
  const [cart, setCart] = useState([])
  const [saving, setSaving] = useState(false)
  const [removingId, setRemovingId] = useState(null)
  const [toast, setToast] = useState('')

  const productMap = new Map(products.map(product => [product.id, product]))

  // Items in the current sale, with the latest product name and price
  const cartLines = cart
    .map(line => {
      const product = productMap.get(line.productId)

      if (!product) return null

      const missingPrice =
        saleType === 'wholesale' && product.wholesale_price == null

      const unitPrice =
        saleType === 'wholesale'
          ? Number(product.wholesale_price ?? 0)
          : Number(product.price)

      return {
        productId: line.productId,
        name: product.name,
        quantity: line.quantity,
        unitPrice,
        amount: line.quantity * unitPrice,
        finalPrice: Math.round(unitPrice * (100 - discountPercent)) / 100,
        finalAmount: (line.quantity * Math.round(unitPrice * (100 - discountPercent))) / 100,
        missingPrice
      }
    })
    .filter(Boolean)

  const cartTotal = cartLines.reduce((sum, line) => sum + line.amount, 0)
  const finalTotal = Math.round(cartLines.reduce((sum, line) => sum + line.finalAmount, 0) * 100) / 100
  const discountAmount = Math.round((cartTotal - finalTotal) * 100) / 100

  function quantityInCart(productId) {
    const line = cart.find(item => item.productId === productId)
    return line ? line.quantity : 0
  }

  function addToCart(event) {
    event.preventDefault()

    const product = productMap.get(Number(selectedProduct))
    const amount = Number(quantity)

    if (!product || !Number.isInteger(amount) || amount <= 0) {
      alert('Please select a product and enter a valid quantity.')
      return
    }

    const stillAvailable = product.quantity - quantityInCart(product.id)

    if (amount > stillAvailable) {
      alert('Not enough stock available! Remaining for this sale: ' + stillAvailable)
      return
    }

    setCart(current => {
      const existing = current.find(line => line.productId === product.id)

      if (existing) {
        return current.map(line =>
          line.productId === product.id
            ? { ...line, quantity: line.quantity + amount }
            : line
        )
      }

      return [...current, { productId: product.id, quantity: amount }]
    })

    setSelectedProduct('')
    setQuantity('')
  }

  function removeFromCart(productId) {
    setRemovingId(productId)
    setTimeout(() => {
      setCart(current => current.filter(line => line.productId !== productId))
      setRemovingId(null)
    }, 320)
  }

  async function completeSale() {
    if (cartLines.length === 0) {
      alert('Add at least one item to the sale.')
      return
    }

    const selectedCustomer = customers.find(item => String(item.id) === saleCustomerId)

    if (paymentType === 'Credit' && !selectedCustomer) {
      alert('Select a saved customer for a credit sale. You can add customers in the Customers tab.')
      return
    }

    const missing = cartLines.filter(line => line.missingPrice)

    if (missing.length > 0) {
      alert(
        'No wholesale price set for: ' + missing.map(line => line.name).join(', ') +
        '. Set it on the Products page, or switch to Retail.'
      )
      return
    }

    setSaving(true)

    // Check the stock again using the latest quantities
    for (const line of cartLines) {
      const product = productMap.get(line.productId)

      if (line.quantity > product.quantity) {
        alert('Not enough stock for ' + line.name + '. Available: ' + product.quantity)
        setSaving(false)
        return
      }
    }

    // Create the invoice first, so nothing changes if this fails
    const invoiceCustomer = selectedCustomer ? selectedCustomer.name : customerName.trim()

    const { data: invoice, error: invoiceError } = await supabase
      .from('invoices')
      .insert([{
        customer_name: invoiceCustomer || null,
        sale_type: saleType,
        payment_type: paymentType,
        subtotal: cartTotal,
        discount_percent: discountPercent,
        discount_amount: discountAmount,
        total: finalTotal,
        recorded_by: userEmail || null
      }])
      .select('id')
      .single()

    if (invoiceError) {
      alert('Unable to create the invoice: ' + invoiceError.message)
      setSaving(false)
      return
    }

    // Reduce the stock of each item
    for (const line of cartLines) {
      const product = productMap.get(line.productId)

      const { error } = await supabase
        .from('products')
        .update({ quantity: product.quantity - line.quantity })
        .eq('id', line.productId)

      if (error) {
        alert('Unable to update stock for ' + line.name + ': ' + error.message)
        await onSaleSaved()
        setSaving(false)
        return
      }
    }

    // Save the sale in the stock movement history
    const customer = selectedCustomer ? selectedCustomer.name : customerName.trim()

    const { error: movementError } = await supabase
      .from('stock_movements')
      .insert(
        cartLines.map(line => ({
          product_id: line.productId,
          type: 'Stock Out',
          quantity: line.quantity,
          unit_price: line.finalPrice,
          sale_type: saleType,
          invoice_id: invoice.id,
          customer_name: customer || null,
          customer_id: selectedCustomer ? selectedCustomer.id : null,
          payment_type: paymentType,
          recorded_by: userEmail || null,
          reason: 'Sale'
        }))
      )

    if (movementError) {
      alert('Stock was updated, but the sale history could not be saved: ' + movementError.message)
    }

    await onSaleSaved()

    const receiptNumber = 'INV-' + (1000 + invoice.id)

    printDocument({
      title: 'Sale Receipt',
      number: receiptNumber,
      date: new Date().toLocaleString('en-GB'),
      partyLabel: 'Customer',
      partyNames: customer ? [customer] : [],
      lines: cartLines.map(line => ({
        name: line.name,
        quantity: line.quantity,
        unitPrice: line.finalPrice,
        amount: line.finalAmount
      })),
      showPrices: true,
      extraInfo: [
        'Sale type: ' + (saleType === 'wholesale' ? 'Wholesale' : 'Retail'),
        'Payment: ' + paymentType,
        ...(discountPercent > 0
          ? ['Discount: ' + discountPercent + '% (Rs. ' + discountAmount.toLocaleString('en-PK') +
             ' off Rs. ' + cartTotal.toLocaleString('en-PK') + ')']
          : [])
      ]
    })

    setCart([])
    setCustomerName('')
    setSaleCustomerId('')
    setPaymentType('Cash')
    setSaleType('retail')
    setDiscountInput('')
    setSaving(false)
    if (!movementError) {
      setToast('Sale ' + receiptNumber + ' saved')
      setTimeout(() => setToast(''), 3000)
    }
  }

  const availableProducts = products.filter(product => product.quantity > 0)

  return (
    <section className="products form-section">
      <h2>New Sale</h2>
      {toast && <div className="toast toast-pop" role="status">{toast}</div>}
      <p>Add the items the customer is buying, then complete the sale to print one receipt.</p>

      <form onSubmit={addToCart}>
        <select value={saleCustomerId} onChange={event => setSaleCustomerId(event.target.value)}>
          <option value="">Walk-in customer</option>
          {customers.map(customer => (
            <option key={customer.id} value={customer.id}>{customer.name}</option>
          ))}
        </select>

        <select value={paymentType} onChange={event => setPaymentType(event.target.value)}>
          <option value="Cash">Cash</option>
          <option value="Credit">Credit (add to customer account)</option>
        </select>

        <select value={saleType} onChange={event => setSaleType(event.target.value)}>
          <option value="retail">Retail sale</option>
          <option value="wholesale">Wholesale sale</option>
        </select>

        {saleCustomerId === '' && (
          <input
            type="text"
            placeholder="Customer Name (optional)"
            value={customerName}
            onChange={event => setCustomerName(event.target.value)}
          />
        )}

        <select
          value={selectedProduct}
          onChange={event => setSelectedProduct(event.target.value)}
          required
        >
          <option value="">Select Product</option>
          {availableProducts.map(product => (
            <option key={product.id} value={product.id}>
              {product.name} (Available: {product.quantity}, Rs. {Number(saleType === 'wholesale' ? (product.wholesale_price ?? 0) : product.price).toLocaleString('en-PK')})
            </option>
          ))}
        </select>

        <input
          type="number"
          placeholder="Quantity"
          min="1"
          step="1"
          value={quantity}
          onChange={event => setQuantity(event.target.value)}
          required
        />

        <button type="submit">Add Item</button>
      </form>

      <h3>Items in this sale</h3>

      <table>
        <thead>
          <tr>
            <th>Product</th>
            <th>Quantity</th>
            <th>Unit Price</th>
            <th>Amount</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {cartLines.length === 0 ? (
            <tr><td colSpan="5">No items added yet.</td></tr>
          ) : (
            cartLines.map(line => (
              <tr key={line.productId} className={removingId === line.productId ? 'cart-row-exit' : 'cart-row-enter'}>
                <td>{line.name}</td>
                <td>{line.quantity}</td>
                <td>
                  {line.missingPrice
                    ? <span style={{ color: '#dc2626' }}>No wholesale price</span>
                    : 'Rs. ' + line.unitPrice.toLocaleString('en-PK')}
                </td>
                <td>Rs. {line.amount.toLocaleString('en-PK')}</td>
                <td>
                  <button
                    type="button"
                    onClick={() => removeFromCart(line.productId)}
                    style={{ background: '#dc2626' }}
                  >
                    Remove
                  </button>
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>

      <div className="order-summary">
        <h3>Order Summary</h3>
        <div className="summary-row">
          <label>Discount %</label>
          <input
            type="number"
            min="0"
            max="100"
            step="0.01"
            placeholder="0"
            value={discountInput}
            onChange={event => setDiscountInput(event.target.value)}
            style={{ width: '100px' }}
          />
        </div>
        <input
          type="range"
          className="discount-slider"
          aria-label="Discount percent"
          min="0"
          max="100"
          step="1"
          value={discountPercent}
          onChange={event => setDiscountInput(event.target.value)}
        />
        <div className="summary-row">
          <span>Subtotal</span>
          <strong key={cartTotal} className="num-pop">Rs. {cartTotal.toLocaleString('en-PK')}</strong>
        </div>
        <div className="summary-row">
          <span>Discount</span>
          <strong key={discountAmount} className="num-pop" style={{ color: '#dc2626' }}>- Rs. {discountAmount.toLocaleString('en-PK')}</strong>
        </div>
        <div className="summary-row summary-total">
          <span>Total</span>
          <strong key={finalTotal} className="num-pop">Rs. {finalTotal.toLocaleString('en-PK')}</strong>
        </div>
      </div>

      <button
        type="button"
        onClick={completeSale}
        disabled={saving || removingId !== null || cartLines.length === 0}
        style={{
          marginTop: '15px',
          opacity: saving || cartLines.length === 0 ? 0.5 : 1
        }}
      >
        {saving ? 'Saving...' : 'Complete Sale & Print Receipt'}
      </button>
    </section>
  )
}

export default Sales