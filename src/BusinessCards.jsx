import { CardIcon } from './icons'
import { expiryState } from './stockStatus'

const rs = value =>
  'Rs. ' + Number(value).toLocaleString('en-PK', { maximumFractionDigits: 2 })

function BusinessCards({ products, stockMovements }) {
  const saleTypeOf = new Map(stockMovements.map(movement => [movement.id, movement.sale_type]))
  const productMap = new Map(products.map(product => [product.id, product]))
  const valueOf = movement => movement.quantity * Number(movement.unit_price ?? 0)

  const revenue = { retail: 0, wholesale: 0 }
  const tickets = { retail: new Map(), wholesale: new Map() }
  const unitsSold = new Map()

  stockMovements.forEach(movement => {
    if (movement.type === 'Stock Out') {
      const type = movement.sale_type === 'wholesale' ? 'wholesale' : 'retail'

      revenue[type] += valueOf(movement)
      unitsSold.set(movement.product_id, (unitsSold.get(movement.product_id) || 0) + movement.quantity)

      // One ticket = one invoice (older sales are grouped by their time)
      if (movement.reason !== 'Exchange') {
        const key = movement.invoice_id ? 'i' + movement.invoice_id : 't' + movement.created_at
        tickets[type].set(key, (tickets[type].get(key) || 0) + valueOf(movement))
      }
    }

    if (movement.type === 'Return') {
      // A return counts against the sale type of the original sale
      const type = saleTypeOf.get(movement.return_of) === 'wholesale' ? 'wholesale' : 'retail'

      revenue[type] -= valueOf(movement)
      unitsSold.set(movement.product_id, (unitsSold.get(movement.product_id) || 0) - movement.quantity)
    }
  })

  const average = type => {
    const list = [...tickets[type].values()]
    return list.length === 0 ? 0 : list.reduce((sum, value) => sum + value, 0) / list.length
  }

  const totalRevenue = revenue.retail + revenue.wholesale
  const wholesaleShare = totalRevenue > 0 ? Math.round((revenue.wholesale / totalRevenue) * 100) : 0

  const expiryRisk = products
    .filter(product => product.quantity > 0 && ['expired', 'soon'].includes(expiryState(product)))
    .reduce((sum, product) => sum + product.quantity * Number(product.price), 0)

  const topSellers = [...unitsSold.entries()]
    .filter(([, units]) => units > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)

  return (
    <>
      <h3 style={{ margin: '25px 0 15px' }}>Business Overview (all time, after returns)</h3>

      <section className="stats">
        <div className="stat-card">
          <CardIcon title="Retail Revenue" />
          <h3>Retail Revenue</h3>
          <h2>{rs(revenue.retail)}</h2>
        </div>
        <div className="stat-card">
          <CardIcon title="Wholesale Revenue" />
          <h3>Wholesale Revenue</h3>
          <h2>{rs(revenue.wholesale)}</h2>
          <p>{wholesaleShare}% of total</p>
        </div>
        <div className="stat-card">
          <CardIcon title="Avg Retail Sale" />
          <h3>Avg Retail Sale</h3>
          <h2>{rs(average('retail'))}</h2>
        </div>
        <div className="stat-card">
          <CardIcon title="Avg Wholesale Sale" />
          <h3>Avg Wholesale Sale</h3>
          <h2>{rs(average('wholesale'))}</h2>
        </div>
        <div className="stat-card">
          <CardIcon title="Expiry Risk (retail value)" />
          <h3>Expiry Risk (retail value)</h3>
          <h2 style={{ color: '#dc2626' }}>{rs(expiryRisk)}</h2>
        </div>
      </section>

      <section className="products">
        <h2>Top Selling Products</h2>
        <table>
          <thead>
            <tr>
              <th>Product</th>
              <th>Units Sold</th>
            </tr>
          </thead>
          <tbody>
            {topSellers.length === 0 ? (
              <tr><td colSpan="2">No sales data yet.</td></tr>
            ) : (
              topSellers.map(([productId, units]) => (
                <tr key={productId}>
                  <td>{productMap.get(productId)?.name ?? 'Deleted product'}</td>
                  <td>{units}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </section>
    </>
  )
}

export default BusinessCards