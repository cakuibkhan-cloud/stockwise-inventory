import { useRef, useState } from 'react'
import ActionButton from './ActionButton'
import { supabase } from './supabase'
import { printDocument } from './receipt'
import { flyFromBill, flyToBill } from './flyToBill'
import { salePriceOf } from './productCost'
import './sales.css'

function Sales({ products, customers, onSaleSaved, lowStockLimit }) {
  const [customerName, setCustomerName] = useState('')
  const [saleCustomerId, setSaleCustomerId] = useState('')
  const [paymentType, setPaymentType] = useState('Cash')
  const [saleType, setSaleType] = useState('retail')
  const [discountInput, setDiscountInput] = useState('')
  const discountPercent = Math.min(100, Math.max(0, Number(discountInput) || 0))
  const [search, setSearch] = useState('')
  const [cart, setCart] = useState([])
  const [saving, setSaving] = useState(false)
  // Product ids of the items that are flying to the bill or back right now
  const [adding, setAdding] = useState([])
  const [removing, setRemoving] = useState([])
  const [toast, setToast] = useState('')
  const billRef = useRef(null)

  const productMap = new Map(products.map(product => [product.id, product]))

  // Items in the current sale, with the latest product name and the price of this sale
  const cartLines = cart
    .map(line => {
      const product = productMap.get(line.productId)

      if (!product) return null

      const { savedPrice, priceInput, missingPrice, unitPrice } =
        salePriceOf(product, saleType, line.price)

      return {
        productId: line.productId,
        name: product.name,
        quantity: line.quantity,
        savedPrice,
        priceInput,
        unitPrice,
        amount: line.quantity * unitPrice,
        finalPrice: Math.round(unitPrice * (100 - discountPercent)) / 100,
        finalAmount: (line.quantity * Math.round(unitPrice * (100 - discountPercent))) / 100,
        missingPrice,
        isLoss: !missingPrice && product.purchase_price != null &&
          unitPrice * (100 - discountPercent) / 100 < Number(product.purchase_price)
      }
    })
    .filter(Boolean)

  const itemCount = cartLines.reduce((sum, line) => sum + line.quantity, 0)
  const itemText = itemCount + (itemCount === 1 ? ' item' : ' items')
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

  // The price for this sale only; the price on the Products page stays the same
  function setLinePrice(productId, value) {
    setCart(current =>
      current.map(line => line.productId === productId ? { ...line, price: value } : line)
    )
  }

  const countAdding = productId => adding.filter(id => id === productId).length
  const isMoving = adding.length > 0 || removing.length > 0

  // The item is put on the bill when the flying label arrives there
  function addToCart(button, product) {
    setAdding(current => [...current, product.id])

    flyToBill(button, product.name, billRef.current, product.id, () => {
      setAdding(current => current.toSpliced(current.indexOf(product.id), 1))
      setCart(current =>
        current.some(line => line.productId === product.id)
          ? current.map(line =>
              line.productId === product.id
                ? { ...line, quantity: Math.min(product.quantity, line.quantity + 1) }
                : line
            )
          : [...current, { productId: product.id, quantity: 1 }]
      )
    })
  }

  // The item leaves the bill when the flying label is back at the product
  function removeFromCart(button, line) {
    setRemoving(current => [...current, line.productId])

    flyFromBill(button, line.name, line.productId, () => {
      setCart(current => current.filter(item => item.productId !== line.productId))
      setRemoving(current => current.filter(id => id !== line.productId))
    })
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
        'Enter a sale price on the bill for: ' + missing.map(line => line.name).join(', ') + '.'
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

    // The database saves the invoice, stock and history together, or nothing
    const customer = selectedCustomer ? selectedCustomer.name : customerName.trim()

    const { data: invoiceId, error } = await supabase.rpc('stockwise_complete_sale', {
      p_lines: cartLines.map(line => ({
        product_id: line.productId,
        quantity: line.quantity,
        unit_price: line.finalPrice
      })),
      p_customer_id: selectedCustomer ? selectedCustomer.id : null,
      p_customer_name: customer || null,
      p_sale_type: saleType,
      p_payment_type: paymentType,
      p_subtotal: cartTotal,
      p_discount_percent: discountPercent,
      p_discount_amount: discountAmount,
      p_total: finalTotal
    })

    if (error) {
      alert('The sale was not saved: ' + error.message)
      await onSaleSaved()
      setSaving(false)
      return
    }

    await onSaleSaved()

    const receiptNumber = 'INV-' + (1000 + invoiceId)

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
    setToast('Sale ' + receiptNumber + ' saved')
    setTimeout(() => setToast(''), 3000)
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
              const left = product.quantity - inCart - countAdding(product.id)
              const price = saleType === 'wholesale' ? product.wholesale_price : product.price

              return (
                <div key={product.id} data-card={product.id} className="pos-box pos-card">
                  <div className="pos-card-top">
                    {product.category && (
  <span className={'pos-cat cat-' + (categoryNames.indexOf(product.category) % 8)}>
    {product.category}
  </span>
)}
                    <span className={left <= lowStockLimit ? 'pos-stock low' : 'pos-stock'}>{left} left</span>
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
                    <ActionButton kind="add" small
                      disabled={left <= 0 || saving || removing.includes(product.id)}
                      onClick={event => addToCart(event.currentTarget, product)}
                    >
                      Add
                    </ActionButton>
                  </div>
                </div>
              )
            })}
          </div>

          {/* On small screens the bill is below the products */}
          {(cartLines.length > 0 || adding.length > 0) && (
            <div className="pos-bill-bar">
              <span>
                <small>{itemText}</small>
                <b>{money(finalTotal)}</b>
              </span>
              <button
                type="button"
                className="active"
                onClick={() => billRef.current.scrollIntoView({ block: 'start' })}
              >
                View bill
              </button>
            </div>
          )}
        </div>

        <aside className="pos-receipt" ref={billRef} aria-label="Current bill">
          <div className="pos-receipt-head">
            <div className="pos-bill-title">
              <h3>Current bill</h3>
              <span>{itemText}</span>
            </div>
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
            {cartLines.length === 0 && (
              <p className="pos-empty">No items yet. Press <b>+ Add</b> on a product to start the bill.</p>
            )}
            {cartLines.map(line => {
              const product = productMap.get(line.productId)

              return (
                <div key={line.productId} data-product={line.productId} className={'pos-line ' + (removing.includes(line.productId) ? 'cart-row-exit' : 'cart-row-enter')}>
                  <div className="pos-line-name">
                    <strong>{line.name}</strong>
                    <label className="pos-line-price">
                      Rs.
                      <input
                        type="number"
                        aria-label={'Sale price of ' + line.name}
                        min="0"
                        step="0.01"
                        placeholder="Price"
                        value={line.priceInput}
                        disabled={saving}
                        onChange={event => setLinePrice(line.productId, event.target.value)}
                      />
                      × {line.quantity}
                    </label>
                    {line.missingPrice && <small className="pos-red">Enter a sale price</small>}
                    {!line.missingPrice && line.savedPrice != null && line.unitPrice !== Number(line.savedPrice) && (
                      <small>Usual price: {money(line.savedPrice)}</small>
                    )}
                    {line.isLoss && <small className="pos-red pos-loss">Below purchase price</small>}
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
                  <b className="pos-line-amount">{money(line.amount)}</b>
                  <button type="button" className="pos-remove" aria-label="Remove" disabled={saving || countAdding(line.productId) > 0 || removing.includes(line.productId)} onClick={event => removeFromCart(event.currentTarget, line)}>×</button>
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
            <div className="pos-row pos-sums">
              <span>Subtotal <b key={cartTotal} className="num-pop">{money(cartTotal)}</b></span>
              <span className="pos-red">Discount <b key={discountAmount} className="num-pop">- {money(discountAmount)}</b></span>
            </div>
            <div className="pos-row pos-total"><span>Total</span><b key={finalTotal} className="num-pop">{money(finalTotal)}</b></div>
            <button
              type="button"
              className="pos-complete"
              onClick={completeSale}
              disabled={saving || isMoving || cartLines.length === 0}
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
