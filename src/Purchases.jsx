import { useState } from 'react'
import ActionButton from './ActionButton'
import ItemTable from './ItemTable'
import { VIEW_ONLY } from './lockReasons'
import { movementPack, movementQuantity, packSizeOf, stockText } from './packs'
import { confirmPrices } from './productCost'
import { supabase } from './supabase'
import { t } from './language'

const round = value => Math.round(value * 100) / 100

// What one unit or one pack costs now, for the price box
const costOf = (product, inPacks) =>
  product?.purchase_price == null
    ? ''
    : round(Number(product.purchase_price) * (inPacks ? packSizeOf(product) : 1))

function Purchases({ products, suppliers, stockMovements, onSaved, canOperate, initialProductId = '' }) {
  const [supplierName, setSupplierName] = useState('')
  const [supplierPhone, setSupplierPhone] = useState('')
  const [supplierId, setSupplierId] = useState('')
  const [productId, setProductId] = useState(initialProductId)
  const [quantity, setQuantity] = useState('')
  const firstProduct = products.find(product => String(product.id) === String(initialProductId))
  const [unitCost, setUnitCost] = useState(costOf(firstProduct, packSizeOf(firstProduct) > 0))
  const [inPacks, setInPacks] = useState(packSizeOf(firstProduct) > 0)
  const [packPrice, setPackPrice] = useState(firstProduct?.pack_price ?? '')
  const [packWholesalePrice, setPackWholesalePrice] = useState(firstProduct?.pack_wholesale_price ?? '')
  const [salePrice, setSalePrice] = useState(firstProduct?.price ?? '')
  const [wholesalePrice, setWholesalePrice] = useState(firstProduct?.wholesale_price ?? '')
  const [reference, setReference] = useState('')
  const [saving, setSaving] = useState(false)
  // Rows that existed when the tab opened; later ones get the slide-in
  const [oldIds] = useState(() => new Set(stockMovements.map(item => item.id)))

  const productMap = new Map(products.map(product => [product.id, product]))
  const supplierMap = new Map(suppliers.map(supplier => [supplier.id, supplier]))
  const money = value => 'Rs. ' + Number(value).toLocaleString('en-PK', { maximumFractionDigits: 2 })
  const packSize = packSizeOf(productMap.get(Number(productId)))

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
      alert(t('Please enter the supplier name.'))
      return
    }

    if (suppliers.some(supplier => supplier.name.toLowerCase() === nameValue.toLowerCase())) {
      alert(t('This supplier already exists.'))
      return
    }

    const { error } = await supabase
      .from('suppliers')
      .insert([{ name: nameValue, phone: supplierPhone.trim() || null }])

    if (error) {
      alert(t('Unable to save supplier:') + ' ' + error.message)
      return
    }

    await onSaved()
    setSupplierName('')
    setSupplierPhone('')
  }

  // Shows the prices the product has now
  function chooseProduct(id) {
    const product = productMap.get(Number(id))

    const bySize = packSizeOf(product) > 0

    setProductId(id)
    setInPacks(bySize)
    setUnitCost(costOf(product, bySize))
    setPackPrice(product?.pack_price ?? '')
    setPackWholesalePrice(product?.pack_wholesale_price ?? '')
    setSalePrice(product?.price ?? '')
    setWholesalePrice(product?.wholesale_price ?? '')
  }

  async function recordPurchase(event) {
    event.preventDefault()

    const product = productMap.get(Number(productId))
    const amount = Number(quantity)
    const cost = Number(unitCost)

    if (!supplierId || !product || !Number.isInteger(amount) || amount <= 0 || !Number.isFinite(cost) || cost < 0) {
      alert(t('Please select a supplier and a product, and enter a valid quantity and cost.'))
      return
    }

    // unitCost is the price of a pack when the purchase is in packs
    const costOfUnit = inPacks ? round(cost / packSize) : cost

    if (!confirmPrices(costOfUnit, salePrice, wholesalePrice)) return
    if (packSize > 0 && !confirmPrices(
      inPacks ? cost : round(cost * packSize), packPrice, packWholesalePrice, true
    )) return

    setSaving(true)

    const reason = reference.trim() ? 'Purchase: ' + reference.trim() : 'Purchase'

    const { error } = inPacks
      ? await supabase.rpc('stockwise_record_pack_purchase', {
          p_product_id: product.id,
          p_packs: amount,
          p_pack_size: packSize,
          p_pack_cost: cost,
          p_supplier_id: Number(supplierId),
          p_reason: reason
        })
      : await supabase.rpc('stockwise_record_movement', {
          p_product_id: product.id,
          p_type: 'Stock In',
          p_quantity: amount,
          p_unit_cost: cost,
          p_supplier_id: Number(supplierId),
          p_reason: reason
        })

    if (error) {
      alert(t('The purchase was not saved:') + ' ' + error.message)
      setSaving(false)
      return
    }

    // The purchase price is updated by the database, the sale prices here
    const priceOrNull = value => value === '' || value == null ? null : Number(value)
    const newPrices = {
      price: Number(salePrice),
      wholesale_price: priceOrNull(wholesalePrice),
      ...(packSize > 0 && {
        pack_price: priceOrNull(packPrice),
        pack_wholesale_price: priceOrNull(packWholesalePrice)
      })
    }

    if (Object.entries(newPrices).some(([name, value]) => value !== priceOrNull(product[name]))) {
      const { error: priceError } = await supabase
        .from('products')
        .update(newPrices)
        .eq('id', product.id)

      if (priceError) {
        alert(t('The purchase was saved, but the sale prices were not changed:') + ' ' + priceError.message)
      }
    }

    await onSaved()
    chooseProduct('')
    setQuantity('')
    setReference('')
    setSaving(false)
  }

  return (
    <section className="products form-section">
      <h2>{t('Purchases from Suppliers')}</h2>

      {canOperate ? (<>
      <h3>{t('Add a supplier')}</h3>
      <form onSubmit={addSupplier}>
        <input
          type="text"
          placeholder={t('Supplier name')}
          value={supplierName}
          onChange={event => setSupplierName(event.target.value)}
          required
        />
        <input
          type="text"
          placeholder={t('Phone (optional)')}
          value={supplierPhone}
          onChange={event => setSupplierPhone(event.target.value)}
        />
        <ActionButton kind="add" type="submit">{t('Add Supplier')}</ActionButton>
      </form>

      <h3>{t('Record a purchase')}</h3>
      <form className="labelled-form" onSubmit={recordPurchase}>
        <label>
          {t('Supplier')}
  <select value={supplierId} onChange={event => setSupplierId(event.target.value)} required>
            <option value="">{t('Select Supplier')}</option>
            {suppliers.map(supplier => (
              <option key={supplier.id} value={supplier.id}>{supplier.name}</option>
            ))}
          </select>
        </label>

        <label>
          {t('Product')}
  <select value={productId} onChange={event => chooseProduct(event.target.value)} required>
            <option value="">{t('Select Product')}</option>
            {products.map(product => (
              <option key={product.id} value={product.id}>
                {t('{name} (In stock: {stock})', { name: product.name, stock: stockText(product) })}
              </option>
            ))}
          </select>
        </label>

        {packSize > 0 && (
          <label>
            {t('Bought as')}
            <select
              value={inPacks ? 'packs' : 'units'}
              onChange={event => {
                const bySize = event.target.value === 'packs'
                setInPacks(bySize)
                setUnitCost(costOf(productMap.get(Number(productId)), bySize))
              }}
            >
              <option value="packs">{t('Packs of {size}', { size: packSize })}</option>
              <option value="units">{t('Single units')}</option>
            </select>
          </label>
        )}

        <label>
          {inPacks ? t('Packs received') : t('Quantity received')}
  <input
            type="number"
            placeholder={inPacks ? t('Number of packs') : t('Quantity received')}
            min="1"
            step="1"
            value={quantity}
            onChange={event => setQuantity(event.target.value)}
            required
          />
          {inPacks && Number(quantity) > 0 && <small>= {t('{n} units', { n: Number(quantity) * packSize })}</small>}
        </label>

        <label>
          {inPacks ? t('Purchase price per pack') : t('Purchase price per unit')}
          <input
            type="number"
            placeholder="Rs."
            min="0"
            step="0.01"
            value={unitCost}
            onChange={event => setUnitCost(event.target.value)}
            required
          />
          {inPacks && Number(unitCost) > 0 && <small>= {t('{price} for one unit', { price: money(Number(unitCost) / packSize) })}</small>}
        </label>

        {productId && (
          <>
            <label>
              {packSize > 0 ? t('Sale price of one unit (retail)') : t('Sale price (retail)')}
              <input
                type="number"
                placeholder="Rs."
                min="0"
                step="0.01"
                value={salePrice}
                onChange={event => setSalePrice(event.target.value)}
                required
              />
            </label>

            <label>
              {packSize > 0 ? t('Sale price of one unit (wholesale, optional)') : t('Sale price (wholesale, optional)')}
              <input
                type="number"
                placeholder="Rs."
                min="0"
                step="0.01"
                value={wholesalePrice}
                onChange={event => setWholesalePrice(event.target.value)}
              />
            </label>

            {packSize > 0 && [
              ['Pack price (retail, optional)', packPrice, setPackPrice],
              ['Pack price (wholesale, optional)', packWholesalePrice, setPackWholesalePrice]
            ].map(([label, value, setValue]) => (
              <label key={label}>
                {t(label)}
                <input
                  type="number"
                  placeholder={t('Rs. (empty: units × unit price)')}
                  min="0"
                  step="0.01"
                  value={value}
                  onChange={event => setValue(event.target.value)}
                />
              </label>
            ))}
          </>
        )}

        <label>
          {t('Supplier invoice no.')}
  <input
            type="text"
            placeholder={t('Supplier invoice no. (optional)')}
            value={reference}
            onChange={event => setReference(event.target.value)}
          />
        </label>

        <ActionButton kind="save" type="submit" disabled={saving}>
          {saving ? t('Saving...') : t('Record Purchase')}
        </ActionButton>
      </form>

      </>) : (
        <div className="btn-row">
          <ActionButton kind="add" locked={VIEW_ONLY}>{t('Add Supplier')}</ActionButton>
          <ActionButton kind="save" locked={VIEW_ONLY}>{t('Record Purchase')}</ActionButton>
        </div>
      )}

      <h3>{t('Suppliers')}</h3>
      <ItemTable page="suppliers">
        <table>
          <thead>
            <tr>
              <th>{t('Name')}</th>
              <th>{t('Phone')}</th>
              <th>{t('Total Purchased')}</th>
            </tr>
          </thead>
          <tbody>
            {suppliers.length === 0 ? (
              <tr><td colSpan="3">{t('No suppliers added yet.')}</td></tr>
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
      </ItemTable>

      <h3>{t('Purchase history')}</h3>
      <ItemTable page="purchases">
        <table>
          <thead>
            <tr>
              <th>{t('Date')}</th>
              <th>{t('Supplier')}</th>
              <th>{t('Product')}</th>
              <th>{t('Quantity')}</th>
              <th>{t('Purchase Price')}</th>
              <th>{t('Total')}</th>
              <th>{t('Reference')}</th>
            </tr>
          </thead>
          <tbody>
            {purchases.length === 0 ? (
              <tr><td colSpan="7">{t('No purchases recorded yet.')}</td></tr>
            ) : (
              purchases.map(movement => (
                <tr key={movement.id} className={oldIds.has(movement.id) ? undefined : 'cart-row-enter'}>
                  <td>{new Date(movement.created_at).toLocaleDateString('en-GB')}</td>
                  <td>{supplierMap.get(movement.supplier_id)?.name ?? '-'}</td>
                  <td>{productMap.get(movement.product_id)?.name ?? t('Deleted product')}</td>
                  <td>{movementQuantity(movement)}</td>
                  <td>{money(Number(movement.unit_cost ?? 0) * (movementPack(movement) || 1))}</td>
                  <td>{money(movement.quantity * Number(movement.unit_cost ?? 0))}</td>
                  <td>{movement.reason}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </ItemTable>
    </section>
  )
}

export default Purchases
