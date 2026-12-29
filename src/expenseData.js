import { show } from './exportReport'
import { getDates, groupByPeriod, profitOf, sumRows } from './salesReportData'
import { formatDate } from './stockTotalsData'

export const EXPENSE_CATEGORIES = [
  'Rent', 'Electricity', 'Gas and water', 'Phone and internet', 'Salaries',
  'Transport', 'Repairs', 'Packing', 'Food and tea', 'Taxes', 'Other'
]

const key = date => date.toLocaleDateString('en-CA')

export const totalOf = expenses =>
  expenses.reduce((total, expense) => total + Number(expense.amount), 0)

// Expenses of a date range such as "This month"; the day of the bill counts
export function expensesIn(expenses, range) {
  const { start, end } = getDates(range)

  return expenses.filter(expense =>
    (!start || expense.expense_date >= key(start)) &&
    (!end || expense.expense_date < key(end))
  )
}

// [category, total, number of expenses], largest first
export function expensesByCategory(expenses) {
  const groups = new Map()

  expenses.forEach(expense => {
    const group = groups.get(expense.category) || [expense.category, 0, 0]
    group[1] += Number(expense.amount)
    group[2] += 1
    groups.set(expense.category, group)
  })

  return [...groups.values()].sort((a, b) => b[1] - a[1])
}

// Net sales and expenses of the same dates
export function salesAndExpenses(stockMovements, expenses, range) {
  const { start, end } = getDates(range)
  const movements = stockMovements.filter(movement => {
    const date = new Date(movement.created_at)
    return (!start || date >= start) && (!end || date < end)
  })
  const totals = sumRows(groupByPeriod(movements, new Map(), 'Monthly'))
  const list = expensesIn(expenses, range)

  return {
    sales: totals.stockOutValue - totals.refundValue,
    cost: totals.cost,
    unknownSales: totals.unknownSales,
    profit: profitOf(totals),
    spent: totalOf(list),
    list
  }
}

const column = (title, type = 'text') => ({ title, type })

// The sales and expense tables of an exported report
export function expenseSections(stockMovements, allExpenses, range, note, showProfit) {
  const { sales, cost, unknownSales, profit, spent: total, list: expenses } = salesAndExpenses(stockMovements, allExpenses, range)
  const summary = {
    sheet: 'Sales and expenses',
    title: 'Sales and expenses',
    note: showProfit
      ? note + '. Damaged, lost and own-use stock is not taken off'
      : note + '. The cost of the goods sold is not taken off, so this is not profit',
    columns: [column('Total'), column('Amount', 'money')],
    rows: [
      ['Net sales', sales],
      ...(showProfit ? [
        ['Cost of goods sold', cost],
        ...(unknownSales === 0 ? [] : [['Net sales with no purchase price, left out of the profit', unknownSales]])
      ] : []),
      ['Expenses', total]
    ],
    total: showProfit ? ['Profit after expenses', profit - total] : ['Net sales after expenses', sales - total],
    say: row => `${row[0]}: ${show(row[1], 'money')}`,
    whole: true
  }

  if (expenses.length === 0) return [summary]

  return [
    summary,
    {
      sheet: 'Expenses by category',
      title: 'Expenses by category',
      note,
      columns: [column('Category'), column('Expenses', 'number'), column('Amount', 'money')],
      rows: expensesByCategory(expenses).map(([name, amount, count]) => [name, count, amount]),
      total: ['Total', expenses.length, total],
      say: row => `${row[0]}: ${show(row[2], 'money')}`
    },
    {
      sheet: 'Expenses',
      title: 'Expenses',
      note,
      columns: [column('Date'), column('Category'), column('Details'), column('Bill no.'), column('Paid by'), column('Amount', 'money')],
      rows: expenses.map(expense => [
        formatDate(expense.expense_date), expense.category, expense.details || '',
        expense.bill_no || '', expense.paid_by, Number(expense.amount)
      ]),
      total: ['Total', '', '', '', '', total]
    }
  ]
}
