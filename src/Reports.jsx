import { useState } from 'react'

const selectStyle = {
  padding: '12px',
  border: '1px solid var(--line-strong)',
  borderRadius: '8px',
  background: 'var(--surface)',
  color: 'var(--ink)',
  fontSize: '14px',
  minWidth: '150px'
}

const labelStyle = {
  display: 'block',
  fontSize: '12px',
  color: 'var(--muted)',
  marginBottom: '6px',
  textAlign: 'left'
}

function tabStyle(isActive) {
  return {
    background: isActive ? '#2563eb' : 'var(--surface)',
    color: isActive ? 'white' : 'var(--link)',
    border: '1px solid #2563eb',
    padding: '10px 18px'
  }
}

// Start date for the "Date range" filter (null means no limit)
function getRangeStart(range) {
  const now = new Date()
  const year = now.getFullYear()
  const month = now.getMonth()
  const day = now.getDate()

  if (range === 'Today') return new Date(year, month, day)
  if (range === 'Last 7 days') return new Date(year, month, day - 6)
  if (range === 'Last 30 days') return new Date(year, month, day - 29)
  if (range === 'This month') return new Date(year, month, 1)

  return null
}

// Group key for the period view: day, week (starting Monday) or month
function getPeriodKey(dateString, period) {
  const date = new Date(dateString)

  if (period === 'Monthly') {
    return date.toLocaleDateString('en-CA').slice(0, 7)
  }

  if (period === 'Weekly') {
    const weekStart = new Date(date)
    const day = weekStart.getDay()
    const diff = day === 0 ? -6 : 1 - day
    weekStart.setDate(weekStart.getDate() + diff)
    return weekStart.toLocaleDateString('en-CA')
  }

  return date.toLocaleDateString('en-CA')
}

function formatPeriodLabel(key, period) {
  if (period === 'Monthly') {
    const [year, month] = key.split('-').map(Number)
    return new Date(year, month - 1, 1)
      .toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })
  }

  const [year, month, day] = key.split('-').map(Number)
  const label = new Date(year, month - 1, day)
    .toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

  return period === 'Weekly' ? `Week of ${label}` : label
}

function addToGroup(group, movement, price) {
  group.movements += 1

  if (movement.type === 'Stock In') {
    group.stockIn += movement.quantity
  } else if (movement.type === 'Return') {
    group.returned += movement.quantity
    group.refundValue += movement.quantity * price
  } else {
    group.stockOut += movement.quantity
    group.stockOutValue += movement.quantity * price
  }
}

function sumRows(rows) {
  return rows.reduce(
    (totals, row) => ({
      stockIn: totals.stockIn + row.stockIn,
      stockOut: totals.stockOut + row.stockOut,
      returned: totals.returned + row.returned,
      movements: totals.movements + row.movements,
      stockOutValue: totals.stockOutValue + row.stockOutValue,
      refundValue: totals.refundValue + row.refundValue
    }),
    { stockIn: 0, stockOut: 0, returned: 0, movements: 0, stockOutValue: 0, refundValue: 0 }
  )
}

function Reports({ products, stockMovements, categories }) {
  const [reportView, setReportView] = useState('Period')
  const [reportCategory, setReportCategory] = useState('')
  const [reportProduct, setReportProduct] = useState('')
  const [reportPeriod, setReportPeriod] = useState('Daily')
  const [reportMovementType, setReportMovementType] = useState('All')
  const [reportRange, setReportRange] = useState('All time')

  const productMap = new Map(products.map(product => [product.id, product]))

  // Categories come from the Categories page; any category still used by
  // an older product is kept too, so no product becomes unfilterable
  const categoryOptions = [...new Set([
    ...categories.map(item => item.name),
    ...products.map(product => product.category)
  ].filter(Boolean))].sort()

  const productOptions = products
    .filter(product => !reportCategory || product.category === reportCategory)
    .sort((a, b) => a.name.localeCompare(b.name))

  // Apply all filters together
  const rangeStart = getRangeStart(reportRange)

  const filteredMovements = stockMovements.filter(movement => {
    const product = productMap.get(movement.product_id)

    if (reportCategory && (!product || product.category !== reportCategory)) {
      return false
    }

    if (reportProduct && movement.product_id !== Number(reportProduct)) {
      return false
    }

    if (reportMovementType !== 'All' && movement.type !== reportMovementType) {
      return false
    }

    if (rangeStart && new Date(movement.created_at) < rangeStart) {
      return false
    }

    return true
  })

  // Period view rows
  const periodGroups = {}

  filteredMovements.forEach(movement => {
    const key = getPeriodKey(movement.created_at, reportPeriod)
    const product = productMap.get(movement.product_id)

    if (!periodGroups[key]) {
      periodGroups[key] = {
        key,
        stockIn: 0,
        stockOut: 0,
        returned: 0,
        movements: 0,
        stockOutValue: 0,
        refundValue: 0
      }
    }

    addToGroup(
      periodGroups[key],
      movement,
      Number(movement.unit_price ?? (product ? product.price : 0))
    )
  })

  const periodRows = Object.values(periodGroups)
    .sort((a, b) => b.key.localeCompare(a.key))

  // Product-wise view rows
  const productGroups = {}

  filteredMovements.forEach(movement => {
    const product = productMap.get(movement.product_id)
    const key = String(movement.product_id)

    if (!productGroups[key]) {
      productGroups[key] = {
        key,
        name: product ? product.name : 'Deleted product',
        category: product ? product.category : '-',
        currentStock: product ? product.quantity : '-',
        stockIn: 0,
        stockOut: 0,
        returned: 0,
        movements: 0,
        stockOutValue: 0,
        refundValue: 0
      }
    }

    addToGroup(
      productGroups[key],
      movement,
      Number(movement.unit_price ?? (product ? product.price : 0))
    )
  })

  const productRows = Object.values(productGroups)
    .sort((a, b) => b.stockOut - a.stockOut)

  const rows = reportView === 'Period' ? periodRows : productRows
  const totals = sumRows(rows)
  const columnCount = reportView === 'Period' ? 8 : 10

  return (
    <section className="products">
      <h2>Stock Reports</h2>

      <div style={{ display: 'flex', justifyContent: 'center', gap: '10px', marginBottom: '20px' }}>
        <button
          type="button"
          style={tabStyle(reportView === 'Period')}
          onClick={() => setReportView('Period')}
        >
          By Period
        </button>
        <button
          type="button"
          style={tabStyle(reportView === 'Product')}
          onClick={() => setReportView('Product')}
        >
          Product-wise
        </button>
      </div>

      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'center',
          gap: '14px',
          marginBottom: '24px'
        }}
      >
        <div>
          <label style={labelStyle}>Category</label>
          <select
            style={selectStyle}
            value={reportCategory}
            onChange={event => {
              setReportCategory(event.target.value)
              setReportProduct('')
            }}
          >
            <option value="">All Categories</option>
            {categoryOptions.map(categoryName => (
              <option key={categoryName} value={categoryName}>{categoryName}</option>
            ))}
          </select>
        </div>

        <div>
          <label style={labelStyle}>Product</label>
          <select
            style={selectStyle}
            value={reportProduct}
            onChange={event => setReportProduct(event.target.value)}
          >
            <option value="">All Products</option>
            {productOptions.map(product => (
              <option key={product.id} value={product.id}>{product.name}</option>
            ))}
          </select>
        </div>

        <div>
          <label style={labelStyle}>Period</label>
          <select
            style={{ ...selectStyle, opacity: reportView === 'Product' ? 0.5 : 1 }}
            value={reportPeriod}
            onChange={event => setReportPeriod(event.target.value)}
            disabled={reportView === 'Product'}
          >
            <option value="Daily">Daily</option>
            <option value="Weekly">Weekly</option>
            <option value="Monthly">Monthly</option>
          </select>
        </div>

        <div>
          <label style={labelStyle}>Movement</label>
          <select
            style={selectStyle}
            value={reportMovementType}
            onChange={event => setReportMovementType(event.target.value)}
          >
            <option value="All">All Movements</option>
            <option value="Stock In">Stock In</option>
            <option value="Stock Out">Stock Out</option>
            <option value="Return">Return</option>
          </select>
        </div>

        <div>
          <label style={labelStyle}>Date Range</label>
          <select
            style={selectStyle}
            value={reportRange}
            onChange={event => setReportRange(event.target.value)}
          >
            <option value="All time">All time</option>
            <option value="Today">Today</option>
            <option value="Last 7 days">Last 7 days</option>
            <option value="Last 30 days">Last 30 days</option>
            <option value="This month">This month</option>
          </select>
        </div>
      </div>

      <table>
        <thead>
          {reportView === 'Period' ? (
            <tr>
              <th>Period</th>
              <th>Stock In (units)</th>
              <th>Stock Out (units)</th>
              <th>Returned (units)</th>
              <th>Movements</th>
              <th>Sales Value</th>
              <th>Refunds</th>
              <th>Net Sales</th>
            </tr>
          ) : (
            <tr>
              <th>Product</th>
              <th>Category</th>
              <th>Stock In (units)</th>
              <th>Stock Out (units)</th>
              <th>Returned (units)</th>
              <th>Movements</th>
              <th>Sales Value</th>
              <th>Refunds</th>
              <th>Net Sales</th>
              <th>Current Stock</th>
            </tr>
          )}
        </thead>

        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td colSpan={columnCount}>No stock movements match these filters.</td>
            </tr>
          ) : (
            <>
              {reportView === 'Period'
                ? periodRows.map(row => (
                    <tr key={row.key}>
                      <td>{formatPeriodLabel(row.key, reportPeriod)}</td>
                      <td>{row.stockIn}</td>
                      <td>{row.stockOut}</td>
                      <td>{row.returned}</td>
                      <td>{row.movements}</td>
                      <td>Rs. {row.stockOutValue.toLocaleString('en-PK')}</td>
                      <td>Rs. {row.refundValue.toLocaleString('en-PK')}</td>
                      <td>Rs. {(row.stockOutValue - row.refundValue).toLocaleString('en-PK')}</td>
                    </tr>
                  ))
                : productRows.map(row => (
                    <tr key={row.key}>
                      <td>{row.name}</td>
                      <td>{row.category}</td>
                      <td>{row.stockIn}</td>
                      <td>{row.stockOut}</td>
                      <td>{row.returned}</td>
                      <td>{row.movements}</td>
                      <td>Rs. {row.stockOutValue.toLocaleString('en-PK')}</td>
                      <td>Rs. {row.refundValue.toLocaleString('en-PK')}</td>
                      <td>Rs. {(row.stockOutValue - row.refundValue).toLocaleString('en-PK')}</td>
                      <td>{row.currentStock}</td>
                    </tr>
                  ))}

              <tr style={{ fontWeight: 'bold' }}>
                <td>Total</td>
                {reportView === 'Product' && <td></td>}
                <td>{totals.stockIn}</td>
                <td>{totals.stockOut}</td>
                <td>{totals.returned}</td>
                <td>{totals.movements}</td>
                <td>Rs. {totals.stockOutValue.toLocaleString('en-PK')}</td>
                <td>Rs. {totals.refundValue.toLocaleString('en-PK')}</td>
                <td>Rs. {(totals.stockOutValue - totals.refundValue).toLocaleString('en-PK')}</td>
                {reportView === 'Product' && <td></td>}
              </tr>
            </>
          )}
        </tbody>
      </table>
    </section>
  )
}

export default Reports
