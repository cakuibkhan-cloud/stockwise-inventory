import { useState } from 'react'
import TableBox from './TableBox'
import { buildStockTotals, formatDate, retailValue, totalsByCategory } from './stockTotalsData'
import './reportTotals.css'

const money = value =>
  'Rs. ' + Number(value).toLocaleString('en-PK', { maximumFractionDigits: 2 })
const number = value => Number(value).toLocaleString('en-PK')
const count = (value, word) => `${number(value)} ${word}${value === 1 ? '' : 's'}`

// Totals of the stock in the shop right now (top of the Reports page)
function StockTotals({ products, lowStockLimit, expiryDays, category, onCategoryChange, showCost, showProfit }) {
  const [openList, setOpenList] = useState(null)

  const names = [...new Set(products.map(product => product.category).filter(Boolean))].sort()
  const chosen = category ? products.filter(product => product.category === category) : products
  const totals = buildStockTotals(chosen, lowStockLimit, expiryDays)

  const checks = [
    { key: 'expired', tone: 'red', title: 'Expired', big: money(totals.expired.retail) },
    { key: 'soon', tone: 'amber', title: `Expiring within ${expiryDays} days`, big: money(totals.soon.retail) },
    { key: 'low', tone: 'amber', title: `Low stock (${lowStockLimit} or less)`, big: money(totals.low.retail) },
    { key: 'out', tone: 'red', title: 'Out of stock', big: count(totals.out.products, 'product') }
  ]
  const open = checks.find(check => check.key === openList)
  const rows = open ? totals[open.key].list : totalsByCategory(chosen, lowStockLimit, expiryDays)

  return (
    <section className="products stock-totals">
      <div className="st-head">
        <div>
          <h2>Stock Totals</h2>
          <p>What is in your shop right now, at today&apos;s prices.</p>
        </div>
        <label>
          Category
          <select value={category} onChange={event => onCategoryChange(event.target.value)}>
            <option value="">All Categories</option>
            {names.map(name => <option key={name} value={name}>{name}</option>)}
          </select>
        </label>
      </div>

      <dl className={showCost ? 'st-main st-cost' : 'st-main'}>
        {showCost && (
          <div>
            <dt>Stock value (purchase price)</dt>
            <dd>{money(totals.purchase)}</dd>
            {totals.noPurchasePrice > 0 && (
              <dd className="st-note">
                Leaves out {count(totals.noPurchasePrice, 'product')} with no purchase price
              </dd>
            )}
          </div>
        )}
        <div className="st-value">
          <dt>Stock value (retail price)</dt>
          <dd>{money(totals.retail)}</dd>
        </div>
        <div>
          <dt>Stock value (wholesale price)</dt>
          <dd>{money(totals.wholesale)}</dd>
          {totals.noWholesalePrice > 0 && (
            <dd className="st-note">
              Leaves out {count(totals.noWholesalePrice, 'product')} with no wholesale price
            </dd>
          )}
        </div>
        {showCost && showProfit && (
          <div>
            <dt>Profit if all is sold at retail price</dt>
            <dd>{money(totals.expectedProfit)}</dd>
          </div>
        )}
        <div>
          <dt>Units in stock</dt>
          <dd>{number(totals.units)}</dd>
        </div>
        <div>
          <dt>Products in stock</dt>
          <dd>{number(totals.inStock)} of {number(totals.products)}</dd>
        </div>
      </dl>

      <div className="st-checks">
        {checks.map(check => (
          <button
            key={check.key}
            type="button"
            className={'st-' + check.tone}
            aria-pressed={openList === check.key}
            onClick={() => setOpenList(openList === check.key ? null : check.key)}
          >
            <span>{check.title}</span>
            <b>{check.big}</b>
            <span>
              {check.key === 'out'
                ? 'Nothing left to sell'
                : `${count(totals[check.key].products, 'product')}, ${count(totals[check.key].units, 'unit')}`}
            </span>
          </button>
        ))}
      </div>

      <div className="st-list-head">
        <h3>{open ? open.title : 'By category'}</h3>
        {open && (
          <button type="button" onClick={() => setOpenList(null)}>Back to categories</button>
        )}
      </div>

      {(openList === 'expired' || openList === 'soon') && totals.noExpiryDate > 0 && (
        <p className="st-note">
          {count(totals.noExpiryDate, 'product')} in stock {totals.noExpiryDate === 1 ? 'has' : 'have'} no
          expiry date, so {totals.noExpiryDate === 1 ? 'it is' : 'they are'} not checked here.
        </p>
      )}

      <TableBox className="st-table">
        <table>
          <thead>
            {open ? (
              <tr>
                <th>Product</th>
                <th>Category</th>
                <th>Expiry Date</th>
                <th>Units</th>
                <th>Value (retail)</th>
              </tr>
            ) : (
              <tr>
                <th>Category</th>
                <th>Products</th>
                <th>Units</th>
                {showCost && <th>Value (purchase)</th>}
                <th>Value (retail)</th>
                <th>Value (wholesale)</th>
                <th>Expired</th>
                <th>Expiring Soon</th>
              </tr>
            )}
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr><td colSpan={open ? 5 : showCost ? 8 : 7}>{open ? 'No products here.' : 'No products yet.'}</td></tr>
            )}

            {open
              ? rows.map(product => (
                  <tr key={product.id}>
                    <td>{product.name}</td>
                    <td>{product.category || 'No category'}</td>
                    <td>{formatDate(product.expiry_date)}</td>
                    <td>{number(product.quantity)}</td>
                    <td>{money(retailValue(product))}</td>
                  </tr>
                ))
              : rows.map(row => (
                  <tr key={row.name}>
                    <td>{row.name}</td>
                    <td>{number(row.products)}</td>
                    <td>{number(row.units)}</td>
                    {showCost && <td>{money(row.purchase)}</td>}
                    <td>{money(row.retail)}</td>
                    <td>{money(row.wholesale)}</td>
                    <td>{money(row.expired.retail)}</td>
                    <td>{money(row.soon.retail)}</td>
                  </tr>
                ))}

            {rows.length > 0 && (open ? (
              <tr className="st-total">
                <td colSpan="3">Total</td>
                <td>{number(totals[open.key].units)}</td>
                <td>{money(totals[open.key].retail)}</td>
              </tr>
            ) : (
              <tr className="st-total">
                <td>Total</td>
                <td>{number(totals.products)}</td>
                <td>{number(totals.units)}</td>
                {showCost && <td>{money(totals.purchase)}</td>}
                <td>{money(totals.retail)}</td>
                <td>{money(totals.wholesale)}</td>
                <td>{money(totals.expired.retail)}</td>
                <td>{money(totals.soon.retail)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableBox>
    </section>
  )
}

export default StockTotals
