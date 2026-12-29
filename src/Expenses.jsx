import { useState } from 'react'
import ActionButton from './ActionButton'
import ItemTable from './ItemTable'
import { supabase } from './supabase'
import { EXPENSE_CATEGORIES, expensesByCategory, expensesIn, totalOf } from './expenseData'
import { formatDate } from './stockTotalsData'
import { t } from './language'
import './expensesPage.css'

const RANGES = ['Today', 'This week', 'This month', 'Last month', 'All time']

const money = value =>
  'Rs. ' + Number(value).toLocaleString('en-PK', { maximumFractionDigits: 2 })
const todayKey = () => new Date().toLocaleDateString('en-CA')

function Expenses({ expenses, loadError, deleteLock, onSaved }) {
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
        <h2>{t('Shop Expenses')}</h2>
        <p className="exp-problem" role="alert">
          {['PGRST205', '42P01'].includes(loadError.code)
            ? t('Expenses are not set up in the database yet. Run src/expenses.sql in the Supabase SQL Editor, then refresh this page.')
            : t('Unable to load expenses:') + ' ' + loadError.message}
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
      setMessage({ failed: true, text: t('Please enter an amount above 0.') })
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
      setMessage({ failed: true, text: t('The expense was not saved:') + ' ' + error.message })
    } else {
      setMessage({ text: t('{category} expense of {amount} saved.', { category: t(category), amount: money(value) }) })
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
      t('Delete the {category} expense of {amount} ({date})? This cannot be undone.', {
        category: t(expense.category), amount: money(expense.amount), date: formatDate(expense.expense_date)
      })
    )
    if (!sure) return

    const { data, error } = await supabase
      .from('expenses').delete().eq('id', expense.id).select('id')

    if (error || data.length === 0) {
      setMessage({
        failed: true,
        text: t('The expense was not deleted:') + ' ' + (error ? error.message : t('it is already gone, or you do not have permission.'))
      })
    } else {
      setMessage({ text: t('Expense deleted.') })
    }

    await onSaved()
  }

  return (
    <div className="exp">
      <dl className="exp-totals">
        {['Today', 'This month', 'Last month'].map(name => (
          <div key={name}>
            <dt>{t(name)}</dt>
            <dd>{money(totalOf(expensesIn(expenses, name)))}</dd>
          </div>
        ))}
      </dl>

      <section className="products">
        <h2>{t('Add an Expense')}</h2>

        <form className="exp-form" onSubmit={saveExpense}>
          <label>
            {t('Category')}
            <select value={category} onChange={event => setCategory(event.target.value)} required>
              <option value="">{t('Select a category')}</option>
              {categories.map(name => <option key={name} value={name}>{t(name)}</option>)}
            </select>
          </label>
          <label>
            {t('Amount (Rs.)')}
            <input
              type="number" inputMode="decimal" min="0.01" step="0.01" required
              value={amount} onChange={event => setAmount(event.target.value)}
            />
          </label>
          <label>
            {t('Date')}
            <input
              type="date" max={todayKey()} required
              value={date} onChange={event => setDate(event.target.value)}
            />
          </label>
          <label>
            {t('Paid by')}
            <select value={paidBy} onChange={event => setPaidBy(event.target.value)}>
              <option value="Cash">{t('Cash')}</option>
              <option value="Bank">{t('Bank')}</option>
            </select>
          </label>
          <label>
            {t('Details (optional)')}
            <input
              type="text" maxLength="200"
              value={details} onChange={event => setDetails(event.target.value)}
            />
          </label>
          <label>
            {t('Bill no. (optional)')}
            <input
              type="text" maxLength="60"
              value={billNo} onChange={event => setBillNo(event.target.value)}
            />
          </label>
          <ActionButton kind="save" type="submit" disabled={saving}>{saving ? t('Saving...') : t('Save Expense')}</ActionButton>
        </form>

        {message && (
          <p className={message.failed ? 'exp-problem' : 'exp-done'} role={message.failed ? 'alert' : 'status'}>
            {message.text}
          </p>
        )}
      </section>

      <section className="products">
        <div className="exp-head">
          <h2>{t('Expenses')}</h2>
          <label>
            {t('Dates')}
            <select value={range} onChange={event => setRange(event.target.value)}>
              {RANGES.map(name => <option key={name} value={name}>{t(name)}</option>)}
            </select>
          </label>
          <label>
            {t('Category')}
            <select value={shownCategory} onChange={event => setShownCategory(event.target.value)}>
              <option value="">{t('All Categories')}</option>
              {categories.map(name => <option key={name} value={name}>{t(name)}</option>)}
            </select>
          </label>
        </div>

        {groups.length > 0 && !shownCategory && (
          <ul className="exp-groups" aria-label={t('Total for each category')}>
            {groups.map(([name, total]) => (
              <li key={name}>
                <span>{t(name)}</span>
                <span className="exp-bar"><i style={{ width: (total / groups[0][1]) * 100 + '%' }} /></span>
                <b>{money(total)}</b>
              </li>
            ))}
          </ul>
        )}

        <ItemTable page="expenses" className="exp-table">
          <table>
            <thead>
              <tr>
                <th>{t('Date')}</th>
                <th>{t('Category')}</th>
                <th>{t('Amount')}</th>
                <th>{t('Details')}</th>
                <th>{t('Bill No.')}</th>
                <th>{t('Paid By')}</th>
                <th>{t('Added By')}</th>
                <th>{t('Actions')}</th>
              </tr>
            </thead>
            <tbody>
              {shown.length === 0 ? (
                <tr><td colSpan="8">{t('No expenses for this choice.')}</td></tr>
              ) : (
                <>
                  {shown.map(expense => (
                    <tr key={expense.id}>
                      <td>{formatDate(expense.expense_date)}</td>
                      <td>{t(expense.category)}</td>
                      <td>{money(expense.amount)}</td>
                      <td>{expense.details || '-'}</td>
                      <td>{expense.bill_no || '-'}</td>
                      <td>{t(expense.paid_by)}</td>
                      <td>{expense.recorded_by ? expense.recorded_by.split('@')[0] : '-'}</td>
                      <td>
                        <ActionButton kind="delete" small locked={deleteLock} onClick={() => deleteExpense(expense)}>
                          {t('Delete')}
                        </ActionButton>
                      </td>
                    </tr>
                  ))}
                  <tr className="exp-total">
                    <td colSpan="2">{t('Total')}</td>
                    <td>{money(totalOf(shown))}</td>
                    <td colSpan="5"></td>
                  </tr>
                </>
              )}
            </tbody>
          </table>
        </ItemTable>
      </section>
    </div>
  )
}

export default Expenses
