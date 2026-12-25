import { useState } from 'react'
import ActionButton from './ActionButton'
import { VIEW_ONLY } from './lockReasons'
import { supabase } from './supabase'

function Purchases({ products, suppliers, stockMovements, onSaved, canOperate, initialProductId = '' }) {
  const [supplierName, setSupplierName] = useState('')
  const [supplierPhone, setSupplierPhone] = useState('')
  const [supplierId, setSupplierId] = useState('')
  const [productId, setProductId] = useState(initialProductId)
  const [quantity, setQuantity] = useState('')
  const [unitCost, setUnitCost] = useState('')
  const [reference, setReference] = useState('')
  const [saving, setSaving] = useState(false)
  // Rows that existed when the tab opened; later ones get the slide-in
  const [oldIds] = useState(() => new Set(stockMovements.map(item => item.id)))

  const productMap = new Map(products.map(product => [product.id, product]))
  const supplierMap = new Map(suppliers.map(supplier => [supplier.id, supplier]))
  const money = value => 'Rs. ' + Number(value).toLocaleString('en-PK')

  // Purchases are Stock In movements that have a supplier
  const purchases = stockMovements.filter(
    movement => movement.type === 'Stock In' && movement.supplier_id
  )

  const totalBySupplier = {}

  purchases.forEach(movement => {
    totalBySupplier[movement.supplier_id] =
      (totalBySupplier[movement.supplier_id] || 0) +
      movement.quantity * Number(movement.unit_cost ?? 0)
  })

  async function addSupplier(event) {
    event.preventDefault()

    const nameValue = supplierName.trim()

    if (!nameValue) {
      alert('Please enter the supplier name.')
      return
    }

    if (suppliers.some(supplier => supplier.name.toLowerCase() === nameValue.toLowerCase())) {
      alert('This supplier already exists.')
      return
    }

    const { error } = await supabase
      .from('suppliers')
      .insert([{ name: nameValue, phone: supplierPhone.trim() || null }])

    if (error) {
      alert('Unable to save supplier: ' + error.message)
      return
    }

    await onSaved()
    setSupplierName('')
    setSupplierPhone('')
  }

  async function recordPurchase(event) {
    event.preventDefault()

    const product = productMap.get(Number(productId))
    const amount = Number(quantity)
    const cost = Number(unitCost)

    if (!supplierId || !product || !Number.isInteger(amount) || amount <= 0 || !Number.isFinite(cost) || cost < 0) {
      alert('Please select a supplier and a product, and enter a valid quantity and cost.')
      return
    }

    setSaving(true)

    const { error } = await supabase.rpc('stockwise_record_movement', {
      p_product_id: product.id,
      p_type: 'Stock In',
      p_quantity: amount,
      p_unit_cost: cost,
      p_supplier_id: Number(supplierId),
      p_reason: reference.trim() ? 'Purchase: ' + reference.trim() : 'Purchase'
    })

    if (error) {
      alert('The purchase was not saved: ' + error.message)
      setSaving(false)
      return
    }

    await onSaved()
    setProductId('')
    setQuantity('')
    setUnitCost('')
    setReference('')
    setSaving(false)
  }

  return (
    <section className="products form-section">
      <h2>Purchases from Suppliers</h2>

      {canOperate ? (<>
      <h3>Add a supplier</h3>
      <form onSubmit={addSupplier}>
        <input
          type="text"
          placeholder="Supplier name"
          value={supplierName}
          onChange={event => setSupplierName(event.target.value)}
          required
        />
        <input
          type="text"
          placeholder="Phone (optional)"
          value={supplierPhone}
          onChange={event => setSupplierPhone(event.target.value)}
        />
        <ActionButton kind="add" type="submit">Add Supplier</ActionButton>
      </form>

      <h3>Record a purchase</h3>
      <form onSubmit={recordPurchase}>
        <select value={supplierId} onChange={event => setSupplierId(event.target.value)} required>
          <option value="">Select Supplier</option>
          {suppliers.map(supplier => (
            <option key={supplier.id} value={supplier.id}>{supplier.name}</option>
          ))}
        </select>

        <select value={productId} onChange={event => setProductId(event.target.value)} required>
          <option value="">Select Product</option>
          {products.map(product => (
            <option key={product.id} value={product.id}>
              {product.name} (In stock: {product.quantity})
            </option>
          ))}
        </select>

        <input
          type="number"
          placeholder="Quantity received"
          min="1"
          step="1"
          value={quantity}
          onChange={event => setQuantity(event.target.value)}
          required
        />

        <input
          type="number"
          placeholder="Cost price per unit (PKR)"
          min="0"
          step="0.01"
          value={unitCost}
          onChange={event => setUnitCost(event.target.value)}
          required
        />

        <input
          type="text"
          placeholder="Supplier invoice no. (optional)"
          value={reference}
          onChange={event => setReference(event.target.value)}
        />

        <ActionButton kind="save" type="submit" disabled={saving}>
          {saving ? 'Saving...' : 'Record Purchase'}
        </ActionButton>
      </form>

      </>) : (
        <div className="btn-row">
          <ActionButton kind="add" locked={VIEW_ONLY}>Add Supplier</ActionButton>
          <ActionButton kind="save" locked={VIEW_ONLY}>Record Purchase</ActionButton>
        </div>
      )}

      <h3>Suppliers</h3>
      <div className="table-box">
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Phone</th>
              <th>Total Purchased</th>
            </tr>
          </thead>
          <tbody>
            {suppliers.length === 0 ? (
              <tr><td colSpan="3">No suppliers added yet.</td></tr>
            ) : (
              suppliers.map(supplier => (
                <tr key={supplier.id}>
                  <td>{supplier.name}</td>
                  <td>{supplier.phone || '-'}</td>
                  <td><span key={totalBySupplier[supplier.id]} className="num-pop">{money(totalBySupplier[supplier.id] || 0)}</span></td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <h3>Purchase history</h3>
      <div className="table-box">
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Supplier</th>
              <th>Product</th>
              <th>Quantity</th>
              <th>Cost / Unit</th>
              <th>Total</th>
              <th>Reference</th>
            </tr>
          </thead>
          <tbody>
            {purchases.length === 0 ? (
              <tr><td colSpan="7">No purchases recorded yet.</td></tr>
            ) : (
              purchases.map(movement => (
                <tr key={movement.id} className={oldIds.has(movement.id) ? undefined : 'cart-row-enter'}>
                  <td>{new Date(movement.created_at).toLocaleDateString('en-GB')}</td>
                  <td>{supplierMap.get(movement.supplier_id)?.name ?? '-'}</td>
                  <td>{productMap.get(movement.product_id)?.name ?? 'Deleted product'}</td>
                  <td>{movement.quantity}</td>
                  <td>{money(movement.unit_cost ?? 0)}</td>
                  <td>{money(movement.quantity * Number(movement.unit_cost ?? 0))}</td>
                  <td>{movement.reason}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  )
}

export default Purchases
