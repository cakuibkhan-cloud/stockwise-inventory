import { useState } from 'react'
import ExportMenu from './ExportMenu'
import SalesExpenses from './SalesExpenses'
import { expenseSections } from './expenseData'
import StockTotals from './StockTotals'
import TableBox from './TableBox'
import { stockSections } from './stockTotalsData'
import {
  PAGE_FILTERS, formatPeriodLabel, getDates, groupByPeriod, groupByProduct,
  periodSection, productSection, profitOf, sumRows
} from './salesReportData'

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

const TABS = [
  { view: 'Stock', label: 'Stock Totals' },
  { view: 'Period', label: 'Sales by Period' },
  { view: 'Product', label: 'Sales by Product' },
  { view: 'Expenses', label: 'Sales and Expenses' }
]

const rupees = value =>
  (value < 0 ? '− ' : '') + 'Rs. ' + Math.abs(value).toLocaleString('en-PK', { maximumFractionDigits: 2 })

function ProfitCells({ row }) {
  const profit = profitOf(row)

  return (
    <>
      <td>{rupees(row.cost)}</td>
      <td className={profit < 0 ? 'st-loss' : undefined}>{rupees(profit)}{row.unknownSales !== 0 && ' *'}</td>
    </>
  )
}

// showCost: may see purchase prices. showProfit: may see profit.
// expenses is null for viewers, and until the expenses table exists
function Reports({ products, stockMovements, categories, lowStockLimit, expiryDays, expenses, showCost, showProfit }) {
  const [expenseRange, setExpenseRange] = useState('This month')
  const [stockCategory, setStockCategory] = useState('')
  const [openTab, setOpenTab] = useState('Stock')
  const [reportCategory, setReportCategory] = useState('')
  const [reportProduct, setReportProduct] = useState('')
  const [reportPeriod, setReportPeriod] = useState('Daily')
  const [reportMovementType, setReportMovementType] = useState('All')
  const [reportRange, setReportRange] = useState('All time')

  const tabs = TABS.filter(tab => tab.view !== 'Expenses' || expenses)
  const reportView = tabs.some(tab => tab.view === openTab) ? openTab : 'Stock'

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
  const { start } = getDates(reportRange)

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

    if (start && new Date(movement.created_at) < start) {
      return false
    }

    return true
  })

  const periodRows = groupByPeriod(filteredMovements, productMap, reportPeriod)
  const productRows = groupByProduct(filteredMovements, productMap)
  const rows = reportView === 'Product' ? productRows : periodRows
  const totals = sumRows(rows)
  const columnCount = (reportView === 'Period' ? 8 : 10) + (showProfit ? 2 : 0)

  // What the Export button saves: the open tab with its filters, or everything
  // that happened on a chosen day, week or month
  function getReport(choice) {
    const now = new Date()
    const made = now.toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })
    const stockOf = category => stockSections(
      products.filter(item => !category || item.category === category),
      lowStockLimit, expiryDays, category, showCost
    )

    if (choice === PAGE_FILTERS) {
      const product = productMap.get(Number(reportProduct))
      const note = [
        'Category: ' + (reportCategory || 'All'),
        'Product: ' + (product ? product.name : 'All'),
        'Movement: ' + reportMovementType,
        'Dates: ' + reportRange
      ].join('. ')

      const [name, sections] = {
        Stock: () => ['Stock report', stockOf(stockCategory)],
        Period: () => [`${reportPeriod} sales report`, [periodSection(periodRows, reportPeriod, note, showProfit)]],
        Product: () => ['Product sales report', [productSection(productRows, note, showProfit)]],
        Expenses: () => [
          'Sales and expenses',
          expenseSections(stockMovements, expenses, expenseRange, 'Dates: ' + expenseRange, showProfit)
        ]
      }[reportView]()

      return { title: name, date: made, fileDate: now.toLocaleDateString('en-CA'), sections }
    }

    const { title, start: from, end, label, fileDate } = getDates(choice)
    const movements = stockMovements.filter(movement => {
      const date = new Date(movement.created_at)
      return date >= from && date < end
    })
    const byDay = periodSection(groupByPeriod(movements, productMap, 'Daily'), 'Daily', label, showProfit)

    return {
      title,
      date: `${label}. Made on ${made}`,
      fileDate,
      sections: [
        byDay,
        productSection(groupByProduct(movements, productMap), label, showProfit),
        ...(expenses ? expenseSections(stockMovements, expenses, choice, label, showProfit) : []),
        ...stockOf('')
      ]
    }
  }

  return (
    <>
    <div className="rep-bar">
      <nav className="page-tabs" aria-label="Reports">
        {tabs.map(tab => (
          <button
            key={tab.view}
            type="button"
            aria-pressed={reportView === tab.view}
            onClick={() => setOpenTab(tab.view)}
          >
            {tab.label}
          </button>
        ))}
      </nav>
      <ExportMenu getReport={getReport} />
    </div>

    {reportView === 'Stock' && (
      <StockTotals
        products={products}
        lowStockLimit={lowStockLimit}
        expiryDays={expiryDays}
        category={stockCategory}
        onCategoryChange={setStockCategory}
        showCost={showCost}
        showProfit={showProfit}
      />
    )}

    {reportView === 'Expenses' && (
      <SalesExpenses
        stockMovements={stockMovements}
        expenses={expenses}
        range={expenseRange}
        onRangeChange={setExpenseRange}
        showProfit={showProfit}
      />
    )}

    {(reportView === 'Period' || reportView === 'Product') && (
    <section className="products">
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

        {reportView === 'Period' && (
          <div>
            <label style={labelStyle}>Period</label>
            <select
              style={selectStyle}
              value={reportPeriod}
              onChange={event => setReportPeriod(event.target.value)}
            >
              <option value="Daily">Daily</option>
              <option value="Weekly">Weekly</option>
              <option value="Monthly">Monthly</option>
            </select>
          </div>
        )}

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
            <option value="This week">This week</option>
            <option value="Last 7 days">Last 7 days</option>
            <option value="Last 30 days">Last 30 days</option>
            <option value="This month">This month</option>
          </select>
        </div>
      </div>

      <TableBox>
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
                {showProfit && <><th>Cost of Goods</th><th>Profit</th></>}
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
                {showProfit && <><th>Cost of Goods</th><th>Profit</th></>}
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
                        {showProfit && <ProfitCells row={row} />}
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
                        {showProfit && <ProfitCells row={row} />}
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
                  {showProfit && <ProfitCells row={totals} />}
                  {reportView === 'Product' && <td></td>}
                </tr>
              </>
            )}
          </tbody>
        </table>
      </TableBox>

      {showProfit && totals.unknownSales !== 0 && (
        <p className="st-note">
          * Net sales of {rupees(totals.unknownSales)} are left out of the profit, because the
          purchase price was not known when they were sold.
        </p>
      )}
    </section>
    )}
    </>
  )
}

export default Reports
