import { useState } from 'react'
import { supabase } from './supabase'
import { printDocument } from './receipt'
import './sales.css'

function Sales({ products, customers, onSaleSaved, userEmail }) {
  const [customerName, setCustomerName] = useState('')
  const [saleCustomerId, setSaleCustomerId] = useState('')
  const [paymentType, setPaymentType] = useState('Cash')
  const [saleType, setSaleType] = useState('retail')
  const [discountInput, setDiscountInput] = useState('')
  const discountPercent = Math.min(100, Math.max(0, Number(discountInput) || 0))
  const [search, setSearch] = useState('')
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

  // Set the quantity of a product in the cart (adds it if it is not there yet)
  function setLineQuantity(product, value) {
    const amount = Math.min(product.quantity, Math.max(1, Math.floor(Number(value) || 1)))

    setCart(current =>
      current.some(line => line.productId === product.id)
        ? current.map(line =>
            line.productId === product.id ? { ...line, quantity: amount } : line
          )
        : [...current, { productId: product.id, quantity: amount }]
    )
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

  const term = search.trim().toLowerCase()
  const visibleProducts = products.filter(product =>
    product.quantity > 0 &&
    (product.name + ' ' + (product.category || '')).toLowerCase().includes(term)
  )
  const money = value => 'Rs. ' + Number(value).toLocaleString('en-PK')
  const categoryNames = [...new Set(products.map(product => product.category || ''))].sort()
  return (
    <section className="pos">
      <h2>New Sale</h2>
      {toast && <div className="toast toast-pop" role="status">{toast}</div>}

      <div className="pos-layout">
        <div>
          <div className="pos-box pos-toolbar">
            <input
              type="search"
              placeholder="Search products by name or category..."
              value={search}
              onChange={event => setSearch(event.target.value)}
            />
            <div className="pos-toggle">
              {['retail', 'wholesale'].map(type => (
                <button
                  key={type}
                  type="button"
                  className={saleType === type ? 'active ' + type : ''}
                  onClick={() => setSaleType(type)}
                >
                  {type === 'retail' ? 'Retail' : 'Wholesale'}
                </button>
              ))}
            </div>
          </div>

          <div className="pos-grid">
            {visibleProducts.length === 0 && <p>No products found.</p>}
            {visibleProducts.map(product => {
              const inCart = quantityInCart(product.id)
              const left = product.quantity - inCart
              const price = saleType === 'wholesale' ? product.wholesale_price : product.price

              return (
                <div key={product.id} className="pos-box pos-card">
                  <div className="pos-card-top">
                    {product.category && (
  <span className={'pos-cat cat-' + (categoryNames.indexOf(product.category) % 8)}>
    {product.category}
  </span>
)}
                    <span className={left <= 10 ? 'pos-stock low' : 'pos-stock'}>{left} left</span>
                  </div>
                  <strong>{product.name}</strong>
                  <div className="pos-card-bottom">
                    <div>
                      <div className="pos-price">{price == null ? 'No price' : money(price)}</div>
                      <small>
                        {saleType === 'wholesale'
                          ? 'Retail: ' + money(product.price)
                          : product.wholesale_price != null && 'Wholesale: ' + money(product.wholesale_price)}
                      </small>
                    </div>
                    <button
                      type="button"
                      className="pos-add"
                      disabled={left <= 0 || saving}
                      onClick={() => setLineQuantity(product, inCart + 1)}
                    >
                      + Add
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        <aside className="pos-receipt">
          <div className="pos-receipt-head">
            <b>CURRENT RECEIPT</b>
            <div className="pos-selects">
              <select value={saleCustomerId} onChange={event => setSaleCustomerId(event.target.value)}>
                <option value="">Walk-in customer</option>
                {customers.map(customer => (
                  <option key={customer.id} value={customer.id}>{customer.name}</option>
                ))}
              </select>
              <select value={paymentType} onChange={event => setPaymentType(event.target.value)}>
                <option value="Cash">Cash</option>
                <option value="Credit">Credit</option>
              </select>
            </div>
            {saleCustomerId === '' && (
              <input
                type="text"
                placeholder="Customer Name (optional)"
                value={customerName}
                onChange={event => setCustomerName(event.target.value)}
              />
            )}
          </div>

          <div className="pos-lines">
            {cartLines.length === 0 && <p>No items added yet.</p>}
            {cartLines.map(line => {
              const product = productMap.get(line.productId)

              return (
                <div key={line.productId} className={'pos-line ' + (removingId === line.productId ? 'cart-row-exit' : 'cart-row-enter')}>
                  <div className="pos-line-name">
                    <strong>{line.name}</strong>
                    <small className={line.missingPrice ? 'pos-red' : ''}>
                      {line.missingPrice ? 'No wholesale price' : money(line.unitPrice) + ' × ' + line.quantity}
                    </small>
                  </div>
                  <div className="pos-qty">
                    <button type="button" aria-label="Decrease" disabled={line.quantity <= 1} onClick={() => setLineQuantity(product, line.quantity - 1)}>−</button>
                    <input
                      type="number"
                      aria-label="Quantity"
                      min="1"
                      max={product.quantity}
                      value={line.quantity}
                      onChange={event => setLineQuantity(product, event.target.value)}
                    />
                    <button type="button" aria-label="Increase" disabled={line.quantity >= product.quantity} onClick={() => setLineQuantity(product, line.quantity + 1)}>+</button>
                  </div>
                  <b>{money(line.amount)}</b>
                  <button type="button" className="pos-remove" aria-label="Remove" onClick={() => removeFromCart(line.productId)}>×</button>
                </div>
              )
            })}
          </div>

          <div className="pos-summary">
            <div className="pos-discount">
              <span>Discount %</span>
              {[0, 5, 10, 15].map(value => (
                <button
                  key={value}
                  type="button"
                  className={discountPercent === value ? 'active' : ''}
                  onClick={() => setDiscountInput(String(value))}
                >
                  {value}%
                </button>
              ))}
              <input
                type="number"
                aria-label="Discount percent"
                min="0"
                max="100"
                step="0.01"
                placeholder="0"
                value={discountInput}
                onChange={event => setDiscountInput(event.target.value)}
              />
            </div>
            <input
              type="range"
              className="discount-slider"
              aria-label="Discount slider"
              min="0"
              max="100"
              step="1"
              value={discountPercent}
              onChange={event => setDiscountInput(event.target.value)}
            />
            <div className="pos-row"><span>Subtotal</span><b key={cartTotal} className="num-pop">{money(cartTotal)}</b></div>
            <div className="pos-row pos-red"><span>Discount</span><b key={discountAmount} className="num-pop">- {money(discountAmount)}</b></div>
            <div className="pos-row pos-total"><span>Total</span><b key={finalTotal} className="num-pop">{money(finalTotal)}</b></div>
            <button
              type="button"
              className="pos-complete"
              onClick={completeSale}
              disabled={saving || removingId !== null || cartLines.length === 0}
            >
              {saving ? 'Saving...' : 'Complete Sale & Print Receipt'}
            </button>
          </div>
        </aside>
      </div>
    </section>
  )
}

export default Sales
