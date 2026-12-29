import { useState } from 'react'
import ActionButton from './ActionButton'
import { supabase } from './supabase'
import { printReturnDocument } from './receipt'
import { isNonSale } from './stockStatus'
import { salePriceOf } from './productCost'

function Returns({ products, stockMovements, onSaved }) {
  const [search, setSearch] = useState('')
  const [returnQty, setReturnQty] = useState({})
  const [returnCondition, setReturnCondition] = useState({})
  const [isExchange, setIsExchange] = useState(false)
  const [newProduct, setNewProduct] = useState('')
  const [newQuantity, setNewQuantity] = useState('')
  const [newItems, setNewItems] = useState([])
  const [saving, setSaving] = useState(false)
  const [openSaleTime, setOpenSaleTime] = useState(null)

  const productMap = new Map(products.map(product => [product.id, product]))

  // Rows from the same invoice belong together (older sales: same time)
  const saleKey = movement =>
    movement.invoice_id ? 'i' + movement.invoice_id : 't' + movement.created_at

  const invoiceLabel = movement =>
    movement.invoice_id ? 'INV-' + (1000 + movement.invoice_id) : '-'

  // Units of each sale row that have already been returned
  const returnedBySale = {}

  stockMovements.forEach(movement => {
    if (movement.type === 'Return' && movement.return_of) {
      returnedBySale[movement.return_of] =
        (returnedBySale[movement.return_of] || 0) + movement.quantity
    }
  })

  // Past sales that still have units that can be returned (newest first)
  const allRows = stockMovements
    .filter(movement =>
      movement.type === 'Stock Out' &&
      !isNonSale(movement) &&
      productMap.has(movement.product_id)
    )
    .map(movement => {
      const product = productMap.get(movement.product_id)
      const returned = returnedBySale[movement.id] || 0

      return {
        movement,
        product,
        returned,
        returnable: movement.quantity - returned,
        unitPrice: Number(movement.unit_price ?? product.price)
      }
    })
    .filter(row => row.returnable > 0)

  const term = search.trim().toLowerCase()

  const visibleRows = allRows
    .filter(row =>
      !term ||
      invoiceLabel(row.movement).toLowerCase().includes(term) ||
      (row.movement.customer_name || '').toLowerCase().includes(term) ||
      row.product.name.toLowerCase().includes(term)
    )
    .slice(0, 50)

  // Items of the sale that is open in the pop-up
  const modalRows = openSaleTime
    ? allRows.filter(row => saleKey(row.movement) === openSaleTime)
    : []

  // Rows the shopkeeper has entered a return quantity for
  const returnLines = allRows
    .map(row => ({
      ...row,
      qty: Number(returnQty[row.movement.id] || 0),
      condition: returnCondition[row.movement.id] || 'Back to stock'
    }))
    .filter(row => row.qty > 0)

  const refundTotal = returnLines.reduce((sum, row) => sum + row.qty * row.unitPrice, 0)

  // New exchange items follow the sale type of the first returned item
  const exchangeSaleType =
    returnLines.length > 0 && returnLines[0].movement.sale_type === 'wholesale'
      ? 'wholesale'
      : 'retail'

  function restockedFor(productId) {
    return returnLines
      .filter(row => row.product.id === productId && row.condition === 'Back to stock')
      .reduce((sum, row) => sum + row.qty, 0)
  }

  // New items for an exchange
  const newLines = newItems
    .map(item => {
      const product = productMap.get(item.productId)

      if (!product) return null

      const { priceInput, missingPrice, unitPrice } =
        salePriceOf(product, exchangeSaleType, item.price)

      return {
        productId: item.productId,
        name: product.name,
        quantity: item.quantity,
        priceInput,
        unitPrice,
        amount: item.quantity * unitPrice,
        missingPrice
      }
    })
    .filter(Boolean)

  const newTotal = newLines.reduce((sum, line) => sum + line.amount, 0)
  const activeNewLines = isExchange ? newLines : []
  const netAmount = (isExchange ? newTotal : 0) - refundTotal
  const netLabel = netAmount > 0 ? 'Customer pays' : netAmount < 0 ? 'Refund to customer' : 'No payment due'

  function addNewItem() {
    const product = productMap.get(Number(newProduct))
    const amount = Number(newQuantity)

    if (!product || !Number.isInteger(amount) || amount <= 0) {
      alert('Please select a product and enter a valid quantity.')
      return
    }

    const existing = newItems.find(item => item.productId === product.id)
    const stillAvailable =
      product.quantity + restockedFor(product.id) - (existing ? existing.quantity : 0)

    if (amount > stillAvailable) {
      alert('Not enough stock available! Remaining: ' + stillAvailable)
      return
    }

    setNewItems(current => {
      if (existing) {
        return current.map(item =>
          item.productId === product.id
            ? { ...item, quantity: item.quantity + amount }
            : item
        )
      }

      return [...current, { productId: product.id, quantity: amount }]
    })

    setNewProduct('')
    setNewQuantity('')
  }

  // The price for this exchange only; the product keeps its own price
  function setNewItemPrice(productId, value) {
    setNewItems(current =>
      current.map(item => item.productId === productId ? { ...item, price: value } : item)
    )
  }

  function removeNewItem(productId) {
    setNewItems(current => current.filter(item => item.productId !== productId))
  }

  function closeModal() {
    setOpenSaleTime(null)
    setReturnQty({})
    setReturnCondition({})
    setNewItems([])
    setIsExchange(false)
  }

  async function completeReturn() {
    if (returnLines.length === 0) {
      alert('Enter a return quantity for at least one item.')
      return
    }

    for (const row of returnLines) {
      if (!Number.isInteger(row.qty) || row.qty > row.returnable) {
        alert(
          'Check the return quantity for ' + row.product.name +
          '. You can return at most ' + row.returnable + '.'
        )
        return
      }
    }

    const missing = activeNewLines.filter(line => line.missingPrice)

    if (missing.length > 0) {
      alert(
        'Enter a price for: ' + missing.map(line => line.name).join(', ') + '.'
      )
      return
    }

    setSaving(true)

    // Stock change for each product: returned items going back to stock add,
    // new exchange items subtract. Damaged items do not go back to stock.
    const delta = {}

    returnLines.forEach(row => {
      if (row.condition === 'Back to stock') {
        delta[row.product.id] = (delta[row.product.id] || 0) + row.qty
      }
    })

    activeNewLines.forEach(line => {
      delta[line.productId] = (delta[line.productId] || 0) - line.quantity
    })

    for (const [productId, change] of Object.entries(delta)) {
      const product = productMap.get(Number(productId))

      if (product.quantity + change < 0) {
        alert('Not enough stock for ' + product.name + '.')
        setSaving(false)
        return
      }
    }

    const customer =
      returnLines.map(row => row.movement.customer_name).find(Boolean) || null

    // The database saves the stock and history together, or nothing
    const { data: receiptId, error } = await supabase.rpc('stockwise_complete_return', {
      p_returns: returnLines.map(row => ({
        movement_id: row.movement.id,
        quantity: row.qty,
        unit_price: row.unitPrice,
        condition: row.condition
      })),
      p_new_items: activeNewLines.map(line => ({
        product_id: line.productId,
        quantity: line.quantity,
        unit_price: line.unitPrice
      })),
      p_new_sale_type: exchangeSaleType
    })

    if (error) {
      alert('The return was not saved: ' + error.message)
      await onSaved()
      setSaving(false)
      return
    }

    await onSaved()

    const isExchangeReceipt = activeNewLines.length > 0

    printReturnDocument({
      title: isExchangeReceipt ? 'Exchange Receipt' : 'Return Receipt',
      number: (isExchangeReceipt ? 'EX-' : 'RT-') + receiptId,
      date: new Date().toLocaleString('en-GB'),
      customerName: customer,
      returnLines: returnLines.map(row => ({
        name: row.product.name + (row.condition === 'Damaged' ? ' (damaged)' : ''),
        quantity: row.qty,
        unitPrice: row.unitPrice,
        amount: row.qty * row.unitPrice
      })),
      newLines: activeNewLines
    })

    setReturnQty({})
    setReturnCondition({})
    setNewItems([])
    setIsExchange(false)
    setOpenSaleTime(null)
    setSearch('')
    setSaving(false)
  }

  const availableProducts = products.filter(product => product.quantity > 0)

  return (
    <section className="products form-section">
      <h2>Returns and Exchanges</h2>
      <p>Find the original sale, enter how many units are coming back, and complete the return.</p>

      <input
        type="text"
        placeholder="Search by invoice, customer name, or product"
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
              <th>Customer</th>
              <th>Product</th>
              <th>Sold</th>
              <th>Price</th>
              <th>Returned</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {visibleRows.length === 0 ? (
              <tr><td colSpan="8">No sales with returnable items found.</td></tr>
            ) : (
              visibleRows.map(row => (
                <tr key={row.movement.id}>
                  <td>{invoiceLabel(row.movement)}</td>
                  <td>{new Date(row.movement.created_at).toLocaleDateString('en-GB')}</td>
                  <td>{row.movement.customer_name || '-'}</td>
                  <td>{row.product.name}</td>
                  <td>{row.movement.quantity}</td>
                  <td>Rs. {row.unitPrice.toLocaleString('en-PK')}</td>
                  <td>{row.returned}</td>
                  <td>
                    <ActionButton kind="return" small
                      onClick={() => setOpenSaleTime(saleKey(row.movement))}
                    >
                      Return
                    </ActionButton>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {openSaleTime && (
        <div
          className="modal-backdrop"
          onClick={closeModal}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.55)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: '15px'
          }}
        >
          <div
            className="modal-panel"
            onClick={event => event.stopPropagation()}
            style={{
              background: 'var(--surface)',
              color: 'var(--ink)',
              borderRadius: '12px',
              padding: '24px',
              width: 'min(900px, 100%)',
              maxHeight: '90vh',
              overflowY: 'auto'
            }}
          >
            <h2>Return or Exchange</h2>
            <p>
              {modalRows[0]?.movement.customer_name || 'Walk-in customer'}
              {modalRows[0]
                ? ' - ' + new Date(modalRows[0].movement.created_at).toLocaleDateString('en-GB')
                : ''}
            </p>

            <table>
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Sold</th>
                  <th>Price</th>
                  <th>Returned</th>
                  <th>Return Now</th>
                  <th>Condition</th>
                </tr>
              </thead>
              <tbody>
                {modalRows.map(row => (
                  <tr key={row.movement.id}>
                    <td>{row.product.name}</td>
                    <td>{row.movement.quantity}</td>
                    <td>Rs. {row.unitPrice.toLocaleString('en-PK')}</td>
                    <td>{row.returned}</td>
                    <td>
                      <input
                        type="number"
                        min="0"
                        max={row.returnable}
                        step="1"
                        value={returnQty[row.movement.id] || ''}
                        placeholder="0"
                        onChange={event =>
                          setReturnQty(current => ({ ...current, [row.movement.id]: event.target.value }))
                        }
                        style={{ width: '80px', padding: '8px' }}
                      />
                    </td>
                    <td>
                      <select
                        value={returnCondition[row.movement.id] || 'Back to stock'}
                        onChange={event =>
                          setReturnCondition(current => ({ ...current, [row.movement.id]: event.target.value }))
                        }
                        style={{ minWidth: '130px', padding: '8px' }}
                      >
                        <option value="Back to stock">Back to stock</option>
                        <option value="Damaged">Damaged</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '20px' }}>
              <input
                type="checkbox"
                checked={isExchange}
                onChange={event => setIsExchange(event.target.checked)}
                style={{ width: 'auto', padding: 0 }}
              />
              This is an exchange (customer takes new items)
            </label>

            {isExchange && (
              <div className="tab-panel-enter" style={{ marginTop: '15px' }}>
                <h3>New items for the customer</h3>
                <p>Prices: {exchangeSaleType === 'wholesale' ? 'Wholesale' : 'Retail'} (same as the returned sale). You can change the price of each item below.</p>

                <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', margin: '10px 0' }}>
                  <select
                    value={newProduct}
                    onChange={event => setNewProduct(event.target.value)}
                    style={{ flex: 1, minWidth: '220px' }}
                  >
                    <option value="">Select Product</option>
                    {availableProducts.map(product => (
                      <option key={product.id} value={product.id}>
                        {product.name} (Available: {product.quantity}, Rs. {Number(exchangeSaleType === 'wholesale' ? (product.wholesale_price ?? 0) : product.price).toLocaleString('en-PK')})
                      </option>
                    ))}
                  </select>

                  <input
                    type="number"
                    placeholder="Quantity"
                    min="1"
                    step="1"
                    value={newQuantity}
                    onChange={event => setNewQuantity(event.target.value)}
                    style={{ width: '120px' }}
                  />

                  <ActionButton kind="add" onClick={addNewItem}>Add Item</ActionButton>
                </div>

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
                    {newLines.length === 0 ? (
                      <tr><td colSpan="5">No new items added yet.</td></tr>
                    ) : (
                      newLines.map(line => (
                        <tr key={line.productId}>
                          <td>{line.name}</td>
                          <td>{line.quantity}</td>
                          <td>
                            <input
                              type="number"
                              aria-label={'Price of ' + line.name}
                              min="0"
                              step="0.01"
                              placeholder="Rs."
                              value={line.priceInput}
                              disabled={saving}
                              onChange={event => setNewItemPrice(line.productId, event.target.value)}
                              style={{ width: '110px' }}
                            />
                            {line.missingPrice && <div style={{ color: 'var(--red-ink)' }}>Enter a price</div>}
                          </td>
                          <td>Rs. {line.amount.toLocaleString('en-PK')}</td>
                          <td>
                            <ActionButton kind="delete" small
                              onClick={() => removeNewItem(line.productId)}
                            >
                              Remove
                            </ActionButton>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}

            <div style={{ marginTop: '20px', lineHeight: 1.8 }}>
              <div>Returned items: Rs. {refundTotal.toLocaleString('en-PK')}</div>
              {isExchange && <div>New items: Rs. {newTotal.toLocaleString('en-PK')}</div>}
              <div style={{ fontWeight: 'bold' }}>
                {netLabel}: <span key={netAmount} className="num-pop">Rs. {Math.abs(netAmount).toLocaleString('en-PK')}</span>
              </div>
            </div>

            <div className="btn-row" style={{ marginTop: '15px' }}>
              <ActionButton kind="save"
                onClick={completeReturn}
                disabled={saving || returnLines.length === 0}
              >
                {saving
                  ? 'Saving...'
                  : isExchange && newLines.length > 0
                    ? 'Complete Exchange & Print Receipt'
                    : 'Complete Return & Print Receipt'}
              </ActionButton>

              <ActionButton kind="cancel"
                onClick={closeModal}
              >
                Cancel
              </ActionButton>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}

export default Returns