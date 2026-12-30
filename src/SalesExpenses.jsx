import TableBox from './TableBox'
import { expensesByCategory, salesAndExpenses, totalOf } from './expenseData'

const RANGES = ['Today', 'This week', 'This month', 'Last month', 'All time']

const money = value =>
  (value < 0 ? '− ' : '') + 'Rs. ' +
  Math.abs(Number(value)).toLocaleString('en-PK', { maximumFractionDigits: 2 })

// Net sales next to the shop's expenses (on the Reports page)
function SalesExpenses({ stockMovements, expenses, range, onRangeChange, showProfit }) {
  const { sales, cost, unknownSales, profit, spent, list } = salesAndExpenses(stockMovements, expenses, range)
  const groups = expensesByCategory(list)

  return (
    <section className="products stock-totals">
      <div className="st-head">
        <div>
          <h2>Sales and Expenses</h2>
          <p>
            {showProfit
              ? 'Profit is net sales minus what the sold goods cost you, minus expenses. Damaged, lost and own-use stock is not taken off.'
              : 'The cost of the goods you sold is not taken off, so this is not your profit.'}
          </p>
        </div>
        <label>
          Dates
          <select value={range} onChange={event => onRangeChange(event.target.value)}>
            {RANGES.map(name => <option key={name}>{name}</option>)}
          </select>
        </label>
      </div>

      <dl className={showProfit ? 'st-main' : 'st-main st-three'}>
        <div>
          <dt>Net sales</dt>
          <dd>{money(sales)}</dd>
        </div>
        {showProfit && (
          <div>
            <dt>Cost of goods sold</dt>
            <dd>{money(cost)}</dd>
          </div>
        )}
        <div>
          <dt>Expenses</dt>
          <dd>{money(spent)}</dd>
        </div>
        <div className="st-value">
          <dt>{showProfit ? 'Profit after expenses' : 'Net sales after expenses'}</dt>
          <dd>{money((showProfit ? profit : sales) - spent)}</dd>
        </div>
      </dl>

      {showProfit && unknownSales !== 0 && (
        <p className="st-note">
          Net sales of {money(unknownSales)} are left out of the profit, because the
          purchase price was not known when they were sold.
        </p>
      )}

      <TableBox className="st-table">
        <table>
          <thead>
            <tr>
              <th>Expense Category</th>
              <th>Expenses</th>
              <th>Amount</th>
            </tr>
          </thead>
          <tbody>
            {groups.length === 0 && <tr><td colSpan="3">No expenses in these dates.</td></tr>}
            {groups.map(([name, amount, count]) => (
              <tr key={name}>
                <td>{name}</td>
                <td>{count}</td>
                <td>{money(amount)}</td>
              </tr>
            ))}
            {groups.length > 0 && (
              <tr className="st-total">
                <td>Total</td>
                <td>{list.length}</td>
                <td>{money(totalOf(list))}</td>
              </tr>
            )}
          </tbody>
        </table>
      </TableBox>
    </section>
  )
}

export default SalesExpenses
