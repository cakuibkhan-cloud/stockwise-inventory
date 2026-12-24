import { useState } from 'react'
import ActionButton from './ActionButton'
import { supabase } from './supabase'
import { EXPENSE_CATEGORIES, expensesByCategory, expensesIn, totalOf } from './expenseData'
import { formatDate } from './stockTotalsData'
import './expensesPage.css'

const RANGES = ['Today', 'This week', 'This month', 'Last month', 'All time']

const money = value =>
  'Rs. ' + Number(value).toLocaleString('en-PK', { maximumFractionDigits: 2 })
const todayKey = () => new Date().toLocaleDateString('en-CA')

function Expenses({ expenses, loadError, isAdmin, onSaved }) {
  const [date, setDate] = useState(todayKey)
  const [category, setCategory] = useState('')
  const [amount, setAmount] = useState('')
  const [paidBy, setPaidBy] = useState('Cash')
  const [details, setDetails] = useState('')
  const [billNo, setBillNo] = useState('')
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState(null)
  const [range, setRange] = useState('This month')
  const [shownCategory, setShownCategory] = useState('')

  if (loadError) {
    return (
      <section className="products">
        <h2>Shop Expenses</h2>
        <p className="exp-problem" role="alert">
          {['PGRST205', '42P01'].includes(loadError.code)
            ? 'Expenses are not set up in the database yet. Run src/expenses.sql in the Supabase SQL Editor, then refresh this page.'
            : 'Unable to load expenses: ' + loadError.message}
        </p>
      </section>
    )
  }

  const inRange = expensesIn(expenses, range)
  const shown = inRange.filter(expense => !shownCategory || expense.category === shownCategory)
  const groups = expensesByCategory(inRange)
  const categories = [...new Set([
    ...EXPENSE_CATEGORIES,
    ...expenses.map(expense => expense.category)
  ])]

  async function saveExpense(event) {
    event.preventDefault()
    if (saving) return

    const value = Number(amount)

    if (!Number.isFinite(value) || value <= 0) {
      setMessage({ failed: true, text: 'Please enter an amount above 0.' })
      return
    }

    setSaving(true)
    setMessage(null)

    const { error } = await supabase.from('expenses').insert([{
      expense_date: date,
      category,
      amount: value,
      paid_by: paidBy,
      details: details.trim() || null,
      bill_no: billNo.trim() || null
    }])

    if (error) {
      setMessage({ failed: true, text: 'The expense was not saved: ' + error.message })
    } else {
      setMessage({ text: `${category} expense of ${money(value)} saved.` })
      setCategory('')
      setAmount('')
      setDetails('')
      setBillNo('')
      await onSaved()
    }

    setSaving(false)
  }

  async function deleteExpense(expense) {
    const sure = window.confirm(
      `Delete the ${expense.category} expense of ${money(expense.amount)} (${formatDate(expense.expense_date)})? This cannot be undone.`
    )
    if (!sure) return

    const { data, error } = await supabase
      .from('expenses').delete().eq('id', expense.id).select('id')

    if (error || data.length === 0) {
      setMessage({
        failed: true,
        text: 'The expense was not deleted: ' + (error ? error.message : 'it is already gone, or you do not have permission.')
      })
    } else {
      setMessage({ text: 'Expense deleted.' })
    }

    await onSaved()
  }

  return (
    <div className="exp">
      <dl className="exp-totals">
        {['Today', 'This month', 'Last month'].map(name => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{money(totalOf(expensesIn(expenses, name)))}</dd>
          </div>
        ))}
      </dl>

      <section className="products">
        <h2>Add an Expense</h2>

        <form className="exp-form" onSubmit={saveExpense}>
          <label>
            Category
            <select value={category} onChange={event => setCategory(event.target.value)} required>
              <option value="">Select a category</option>
              {categories.map(name => <option key={name}>{name}</option>)}
            </select>
          </label>
          <label>
            Amount (Rs.)
            <input
              type="number" inputMode="decimal" min="0.01" step="0.01" required
              value={amount} onChange={event => setAmount(event.target.value)}
            />
          </label>
          <label>
            Date
            <input
              type="date" max={todayKey()} required
              value={date} onChange={event => setDate(event.target.value)}
            />
          </label>
          <label>
            Paid by
            <select value={paidBy} onChange={event => setPaidBy(event.target.value)}>
              <option>Cash</option>
              <option>Bank</option>
            </select>
          </label>
          <label>
            Details (optional)
            <input
              type="text" maxLength="200"
              value={details} onChange={event => setDetails(event.target.value)}
            />
          </label>
          <label>
            Bill no. (optional)
            <input
              type="text" maxLength="60"
              value={billNo} onChange={event => setBillNo(event.target.value)}
            />
          </label>
          <ActionButton kind="save" type="submit" disabled={saving}>{saving ? 'Saving...' : 'Save Expense'}</ActionButton>
        </form>

        {message && (
          <p className={message.failed ? 'exp-problem' : 'exp-done'} role={message.failed ? 'alert' : 'status'}>
            {message.text}
          </p>
        )}
      </section>

      <section className="products">
        <div className="exp-head">
          <h2>Expenses</h2>
          <label>
            Dates
            <select value={range} onChange={event => setRange(event.target.value)}>
              {RANGES.map(name => <option key={name}>{name}</option>)}
            </select>
          </label>
          <label>
            Category
            <select value={shownCategory} onChange={event => setShownCategory(event.target.value)}>
              <option value="">All Categories</option>
              {categories.map(name => <option key={name}>{name}</option>)}
            </select>
          </label>
        </div>

        {groups.length > 0 && !shownCategory && (
          <ul className="exp-groups" aria-label="Total for each category">
            {groups.map(([name, total]) => (
              <li key={name}>
                <span>{name}</span>
                <span className="exp-bar"><i style={{ width: (total / groups[0][1]) * 100 + '%' }} /></span>
                <b>{money(total)}</b>
              </li>
            ))}
          </ul>
        )}

        <div className="exp-table table-box">
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Category</th>
                <th>Amount</th>
                <th>Details</th>
                <th>Bill No.</th>
                <th>Paid By</th>
                <th>Added By</th>
                {isAdmin && <th>Actions</th>}
              </tr>
            </thead>
            <tbody>
              {shown.length === 0 ? (
                <tr><td colSpan={isAdmin ? 8 : 7}>No expenses for this choice.</td></tr>
              ) : (
                <>
                  {shown.map(expense => (
                    <tr key={expense.id}>
                      <td>{formatDate(expense.expense_date)}</td>
                      <td>{expense.category}</td>
                      <td>{money(expense.amount)}</td>
                      <td>{expense.details || '-'}</td>
                      <td>{expense.bill_no || '-'}</td>
                      <td>{expense.paid_by}</td>
                      <td>{expense.recorded_by ? expense.recorded_by.split('@')[0] : '-'}</td>
                      {isAdmin && (
                        <td>
                          <ActionButton kind="delete" small onClick={() => deleteExpense(expense)}>
                            Delete
                          </ActionButton>
                        </td>
                      )}
                    </tr>
                  ))}
                  <tr className="exp-total">
                    <td colSpan="2">Total</td>
                    <td>{money(totalOf(shown))}</td>
                    <td colSpan={isAdmin ? 5 : 4}></td>
                  </tr>
                </>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}

export default Expenses
