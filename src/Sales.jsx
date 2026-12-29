import { useRef, useState } from 'react'
import ActionButton from './ActionButton'
import ViewToggle from './ViewToggle'
import { useItemView } from './itemView'
import { currentId, invoiceNumber, save } from './offline'
import { printDocument } from './receipt'
import { flyFromBill, flyToBill } from './flyToBill'
import { packSizeOf, packsText, receiptLine } from './packs'
import { salePriceOf, savedPriceOf } from './productCost'
import { t } from './language'
import './sales.css'

// Selected when the page opens and again after every sale
const DEFAULT_SALE_TYPE = 'wholesale'

// The same product can be on the bill twice: in packs and as single units
const lineKey = (productId, inPacks) => productId + (inPacks ? '-pack' : '')

// Units of a product on the bill, without the line that has exceptKey
const unitsOnBill = (cart, product, exceptKey) =>
  cart
    .filter(line => line.productId === product.id && line.key !== exceptKey)
    .reduce((sum, line) => sum + line.quantity * (line.inPacks ? packSizeOf(product) : 1), 0)

// A product that was added without internet gets another id when it is saved.
// The line on the bill follows as soon as the list of products has the new id.
const withCurrentIds = (cart, productMap) =>
  cart.map(line => {
    const productId = currentId('products', line.productId)

    return productMap.has(line.productId) || !productMap.has(productId)
      ? line
      : { ...line, productId, key: lineKey(productId, line.inPacks) }
  })

// The most packs or units that this line can have
const mostOf = (cart, product, key, inPacks) =>
  Math.floor((product.quantity - unitsOnBill(cart, product, key)) / (inPacks ? packSizeOf(product) : 1))

function Sales({ products, customers, onSaleSaved, lowStockLimit }) {
  const [customerName, setCustomerName] = useState('')
  const [chosenCustomerId, setSaleCustomerId] = useState('')
  const [paymentType, setPaymentType] = useState('Cash')
  const [saleType, setSaleType] = useState(DEFAULT_SALE_TYPE)
  const [discountInput, setDiscountInput] = useState('')
  const discountPercent = Math.min(100, Math.max(0, Number(discountInput) || 0))
  const [search, setSearch] = useState('')
  const [savedCart, setSavedCart] = useState([])
  const [saving, setSaving] = useState(false)
  // Lines of the bill whose items are flying to the bill or back right now
  const [adding, setAdding] = useState([])
  const [removing, setRemoving] = useState([])
  const [toast, setToast] = useState('')
  const billRef = useRef(null)
  const [view, setView] = useItemView('sales', 'cards')

  const productMap = new Map(products.map(product => [product.id, product]))
  const cart = withCurrentIds(savedCart, productMap)
  const setCart = change => setSavedCart(current => change(withCurrentIds(current, productMap)))
  const saleCustomerId = chosenCustomerId === '' || customers.some(item => String(item.id) === chosenCustomerId)
    ? chosenCustomerId
    : String(currentId('customers', Number(chosenCustomerId)))

  // Items in the current sale, with the latest product name and the price of this sale
  const cartLines = cart
    .map(line => {
      const product = productMap.get(line.productId)

      const packSize = line.inPacks ? packSizeOf(product) : 1

      if (!product || packSize === 0) return null

      // unitPrice is the price of one pack when the line is in packs
      const { savedPrice, priceInput, missingPrice, unitPrice } =
        salePriceOf(product, saleType, line.price, line.inPacks)
      const finalPrice = Math.round(unitPrice * (100 - discountPercent)) / 100

      return {
        key: line.key,
        productId: line.productId,
        inPacks: line.inPacks,
        packSize,
        name: product.name,
        quantity: line.quantity,
        units: line.quantity * packSize,
        savedPrice,
        priceInput,
        unitPrice,
        amount: line.quantity * unitPrice,
        finalPrice,
        finalAmount: (line.quantity * Math.round(unitPrice * (100 - discountPercent))) / 100,
        missingPrice,
        isLoss: !missingPrice && product.purchase_price != null &&
          finalPrice < Math.round(Number(product.purchase_price) * packSize * 100) / 100
      }
    })
    .filter(Boolean)

  const itemCount = cartLines.reduce((sum, line) => sum + line.quantity, 0)
  const itemText = itemCount === 1 ? t('1 item') : t('{n} items', { n: itemCount })
  const cartTotal = Math.round(cartLines.reduce((sum, line) => sum + line.amount, 0) * 100) / 100
  const finalTotal = Math.round(cartLines.reduce((sum, line) => sum + line.finalAmount, 0) * 100) / 100
  const discountAmount = Math.round((cartTotal - finalTotal) * 100) / 100

  // Set the number of packs or units of a line on the bill
  function setLineQuantity(line, value) {
    const product = productMap.get(line.productId)
    const wanted = Math.max(1, Math.floor(Number(value) || 1))

    setCart(current => {
      const most = Math.max(1, mostOf(current, product, line.key, line.inPacks))
      return current.map(item =>
        item.key === line.key ? { ...item, quantity: Math.min(most, wanted) } : item
      )
    })
  }

  // The price for this sale only; the price on the Products page stays the same
  function setLinePrice(key, value) {
    setCart(current =>
      current.map(line => line.key === key ? { ...line, price: value } : line)
    )
  }

  const countAdding = key => adding.filter(item => item === key).length
  const isMoving = adding.length > 0 || removing.length > 0

  // The item is put on the bill when the flying label arrives there
  function addToCart(button, product, inPacks) {
    const key = lineKey(product.id, inPacks)
    setAdding(current => [...current, key])

    flyToBill(button, product.name, billRef.current, key, () => {
      setAdding(current => current.toSpliced(current.indexOf(key), 1))
      setCart(current => {
        const most = mostOf(current, product, key, inPacks)
        const line = current.find(item => item.key === key)

        // The stock can be used up by the other line of this product
        if (!line && most < 1) return current
        if (!line) return [...current, { key, productId: product.id, inPacks, quantity: 1 }]

        return current.map(item =>
          item === line
            ? { ...line, quantity: Math.max(1, Math.min(most, line.quantity + 1)) }
            : item
        )
      })
    })
  }

  // The item leaves the bill when the flying label is back at the product
  function removeFromCart(button, line) {
    setRemoving(current => [...current, line.key])

    flyFromBill(button, line.name, line.productId, () => {
      setCart(current => current.filter(item => item.key !== line.key))
      setRemoving(current => current.filter(key => key !== line.key))
    })
  }

  async function completeSale() {
    if (cartLines.length === 0) {
      alert(t('Add at least one item to the sale.'))
      return
    }

    const selectedCustomer = customers.find(item => String(item.id) === saleCustomerId)

    if (paymentType === 'Credit' && !selectedCustomer) {
      alert(t('Select a saved customer for a credit sale. You can add customers in the Customers tab.'))
      return
    }

    const missing = cartLines.filter(line => line.missingPrice)

    if (missing.length > 0) {
      alert(
        t('Enter a sale price on the bill for: {names}.', { names: missing.map(line => line.name).join(', ') })
      )
      return
    }

    setSaving(true)

    // Check the stock again using the latest quantities
    for (const line of cartLines) {
      const product = productMap.get(line.productId)

      if (unitsOnBill(cart, product) > product.quantity) {
        alert(t('Not enough stock for {name}. Available: {n}', { name: line.name, n: product.quantity }))
        setSaving(false)
        return
      }
    }

    // The database saves the invoice, stock and history together, or nothing
    const customer = selectedCustomer ? selectedCustomer.name : customerName.trim()

    const { data: invoiceId, error } = await save.run('stockwise_complete_sale', {
      p_lines: cartLines.map(line => ({
        product_id: line.productId,
        quantity: line.units,
        unit_price: line.finalPrice / line.packSize,
        pack_size: line.inPacks ? line.packSize : null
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
      alert(t('The sale was not saved:') + ' ' + error.message)
      await onSaleSaved()
      setSaving(false)
      return
    }

    await onSaleSaved()

    const receiptNumber = invoiceNumber(invoiceId)

    printDocument({
      title: 'Sale Receipt',
      number: receiptNumber,
      date: new Date().toLocaleString('en-GB'),
      partyLabel: 'Customer',
      partyNames: customer ? [customer] : [],
      lines: cartLines.map(line => receiptLine(
        line.name, line.units, line.finalPrice / line.packSize, line.inPacks ? line.packSize : 0
      )),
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

    setSavedCart([])
    setCustomerName('')
    setSaleCustomerId('')
    setPaymentType('Cash')
    setSaleType(DEFAULT_SALE_TYPE)
    setDiscountInput('')
    setSaving(false)
    setToast(t('Sale {number} saved', { number: receiptNumber }))
    setTimeout(() => setToast(''), 3000)
  }

  const term = search.trim().toLowerCase()
  const visibleProducts = products.filter(product =>
    product.quantity > 0 &&
    (product.name + ' ' + (product.category || '')).toLowerCase().includes(term)
  )
  const money = value =>
    'Rs. ' + Number(value).toLocaleString('en-PK', { maximumFractionDigits: 2 })
  const categoryNames = [...new Set(products.map(product => product.category || ''))].sort()
  return (
    <section className="pos">
      {toast && <div className="toast toast-pop" role="status">{toast}</div>}

      <div className="pos-layout">
        <div>
          <div className="pos-box pos-toolbar">
            <input
              type="search"
              placeholder={t('Search products by name or category...')}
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
                  {type === 'retail' ? t('Retail') : t('Wholesale')}
                </button>
              ))}
            </div>
            <ViewToggle small view={view} onChange={setView} />
          </div>

          <div className={view === 'list' ? 'pos-grid pos-list' : 'pos-grid'}>
            {visibleProducts.length === 0 && <p>{t('No products found.')}</p>}
            {visibleProducts.map(product => {
              const packSize = packSizeOf(product)
              const left = product.quantity - unitsOnBill(cart, product) -
                countAdding(lineKey(product.id, false)) -
                countAdding(lineKey(product.id, true)) * packSize
              const otherType = saleType === 'wholesale' ? 'retail' : 'wholesale'

              return (
                <div key={product.id} data-card={product.id} className="pos-box pos-card">
                  <div className="pos-card-top">
                    {product.category && (
  <span className={'pos-cat cat-' + (categoryNames.indexOf(product.category) % 8)}>
    {product.category}
  </span>
)}
                    <span className={left <= lowStockLimit ? 'pos-stock low' : 'pos-stock'}>{t('{n} left', { n: left })}</span>
                  </div>
                  <div className="pos-card-name">
                    <strong>{product.name}</strong>
                    {packSize > 0 && left > 0 && <small>{t('{n} left', { n: packsText(left, packSize) })}</small>}
                  </div>
                  <div className="pos-prices">
                  {(packSize > 0 ? [true, false] : [false]).map(inPacks => {
                    const price = savedPriceOf(product, saleType, inPacks)
                    const otherPrice = savedPriceOf(product, otherType, inPacks)

                    return (
                      <div key={String(inPacks)} className="pos-card-bottom">
                        <div>
                          {packSize > 0 && <small>{inPacks ? t('Pack of {size}', { size: packSize }) : t('One unit')}</small>}
                          <div className="pos-price">{price == null ? t('No price') : money(price)}</div>
                          <small>
                            {otherPrice != null &&
                              t(otherType === 'retail' ? 'Retail' : 'Wholesale') + ': ' + money(otherPrice)}
                          </small>
                        </div>
                        <ActionButton kind="add" small
                          disabled={left < (inPacks ? packSize : 1) || saving || removing.includes(lineKey(product.id, inPacks))}
                          onClick={event => addToCart(event.currentTarget, product, inPacks)}
                        >
                          {packSize === 0 ? t('Add') : inPacks ? t('Pack') : t('Unit')}
                        </ActionButton>
                      </div>
                    )
                  })}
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
                {t('View bill')}
              </button>
            </div>
          )}
        </div>

        <aside className="pos-receipt" ref={billRef} aria-label={t('Current bill')}>
          <div className="pos-receipt-head">
            <div className="pos-bill-title">
              <h3>{t('Current bill')}</h3>
              <span>{itemText}</span>
            </div>
            <div className="pos-selects">
              <select value={saleCustomerId} onChange={event => setSaleCustomerId(event.target.value)}>
                <option value="">{t('Walk-in customer')}</option>
                {customers.map(customer => (
                  <option key={customer.id} value={customer.id}>{customer.name}</option>
                ))}
              </select>
              <select value={paymentType} onChange={event => setPaymentType(event.target.value)}>
                <option value="Cash">{t('Cash')}</option>
                <option value="Credit">{t('Credit')}</option>
              </select>
            </div>
            {saleCustomerId === '' && (
              <input
                type="text"
                placeholder={t('Customer Name (optional)')}
                value={customerName}
                onChange={event => setCustomerName(event.target.value)}
              />
            )}
          </div>

          <div className="pos-lines">
            {cartLines.length === 0 && (
              <p className="pos-empty">{t('No items yet. Press + Add on a product to start the bill.')}</p>
            )}
            {cartLines.map(line => {
              const product = productMap.get(line.productId)
              const most = mostOf(cart, product, line.key, line.inPacks)
              const itemName = line.inPacks
                ? t('{name} (pack of {size})', { name: line.name, size: line.packSize })
                : line.name

              return (
                <div key={line.key} data-product={line.key} className={'pos-line ' + (removing.includes(line.key) ? 'cart-row-exit' : 'cart-row-enter')}>
                  <div className="pos-line-name">
                    <strong>{line.name}</strong>
                    {line.inPacks && <small>{t('Pack of {size}', { size: line.packSize })} · {t('{n} units', { n: line.units })}</small>}
                    {!line.inPacks && packSizeOf(product) > 0 && <small>{t('Single units')}</small>}
                    <label className="pos-line-price">
                      Rs.
                      <input
                        type="number"
                        aria-label={t('Sale price of {name}', { name: itemName })}
                        min="0"
                        step="0.01"
                        placeholder={t('Price')}
                        value={line.priceInput}
                        disabled={saving}
                        onChange={event => setLinePrice(line.key, event.target.value)}
                      />
                      × {line.quantity}
                    </label>
                    {line.missingPrice && <small className="pos-red">{t('Enter a sale price')}</small>}
                    {!line.missingPrice && line.savedPrice != null && line.unitPrice !== Number(line.savedPrice) && (
                      <small>{t('Usual price: {price}', { price: money(line.savedPrice) })}</small>
                    )}
                    {line.isLoss && <small className="pos-red pos-loss">{t('Below purchase price')}</small>}
                  </div>
                  <div className="pos-qty">
                    <button type="button" aria-label={t('Decrease')} disabled={line.quantity <= 1} onClick={() => setLineQuantity(line, line.quantity - 1)}>−</button>
                    <input
                      type="number"
                      aria-label={t('Quantity')}
                      min="1"
                      max={most}
                      value={line.quantity}
                      onChange={event => setLineQuantity(line, event.target.value)}
                    />
                    <button type="button" aria-label={t('Increase')} disabled={line.quantity >= most} onClick={() => setLineQuantity(line, line.quantity + 1)}>+</button>
                  </div>
                  <b className="pos-line-amount">{money(line.amount)}</b>
                  <button type="button" className="pos-remove" aria-label={t('Remove')} disabled={saving || countAdding(line.key) > 0 || removing.includes(line.key)} onClick={event => removeFromCart(event.currentTarget, line)}>×</button>
                </div>
              )
            })}
          </div>

          <div className="pos-summary">
            <div className="pos-discount">
              <span>{t('Discount %')}</span>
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
                aria-label={t('Discount percent')}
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
              aria-label={t('Discount slider')}
              min="0"
              max="100"
              step="1"
              value={discountPercent}
              onChange={event => setDiscountInput(event.target.value)}
            />
            <div className="pos-row pos-sums">
              <span>{t('Subtotal')} <b key={cartTotal} className="num-pop">{money(cartTotal)}</b></span>
              <span className="pos-red">{t('Discount')} <b key={discountAmount} className="num-pop">- {money(discountAmount)}</b></span>
            </div>
            <div className="pos-row pos-total"><span>{t('Total')}</span><b key={finalTotal} className="num-pop">{money(finalTotal)}</b></div>
            <button
              type="button"
              className="pos-complete"
              onClick={completeSale}
              disabled={saving || isMoving || cartLines.length === 0}
            >
              {saving ? t('Saving...') : t('Complete Sale & Print Receipt')}
            </button>
          </div>
        </aside>
      </div>
    </section>
  )
}

export default Sales
