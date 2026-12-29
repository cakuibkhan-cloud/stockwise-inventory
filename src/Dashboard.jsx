import { useState } from 'react'
import { buildDashboard } from './dashboardData'
import { expensesIn, totalOf } from './expenseData'
import Locked from './Locked'
import { VIEW_ONLY } from './lockReasons'
import { dateLocale, t } from './language'
import './dashboard.css'

const SHOWN_PROBLEMS = 5

const rs = value => {
  const amount = Math.abs(Number(value)).toLocaleString('en-PK', { maximumFractionDigits: 2 })
  return (value < 0 ? '− ' : '') + 'Rs. ' + amount
}

const shortDate = date =>
  date.toLocaleDateString(dateLocale(), { weekday: 'short', day: 'numeric', month: 'short' })

// A round number at or above the highest bar, for the top line of the chart
function chartTop(highest) {
  if (highest <= 0) return 1000

  const size = 10 ** Math.floor(Math.log10(highest))
  return [1, 2, 4, 5, 10].map(step => step * size).find(value => value >= highest)
}

const compact = value =>
  value >= 1000000 ? value / 1000000 + 'M' : value >= 1000 ? value / 1000 + 'K' : String(value)

function Row({ title, text, children }) {
  return (
    <li className="dash-row">
      <div>
        <strong>{title}</strong>
        <small>{text}</small>
      </div>
      <span>{children}</span>
    </li>
  )
}

function SalesChart({ days }) {
  const [selected, setSelected] = useState(days.length - 1)
  const top = chartTop(Math.max(...days.map(day => day.net)))
  const day = days[selected]

  return (
    <div className="dash-chart">
      <p className="dash-chart-value" aria-live="polite">
        {selected === days.length - 1 ? t('Today so far') : shortDate(day.date)}: <strong>{rs(day.net)}</strong>
      </p>

      <div className="dash-plot">
        {[1, 0.5].map(part => (
          <span key={part} className="dash-line" style={{ bottom: part * 100 + '%' }}>
            {compact(top * part)}
          </span>
        ))}

        <div className="dash-bars">
          {days.map((item, i) => (
            <button
              key={item.key}
              type="button"
              className={(item.current ? 'current' : '') + (i === selected ? ' selected' : '')}
              aria-label={`${shortDate(item.date)}: ${rs(item.net)}`}
              onMouseEnter={() => setSelected(i)}
              onFocus={() => setSelected(i)}
              onClick={() => setSelected(i)}
            >
              <span style={{ height: Math.max(0, item.net / top) * 100 + '%' }} />
            </button>
          ))}
        </div>
      </div>

      <div className="dash-days" aria-hidden="true">
        {days.map(item => <span key={item.key}>{item.date.getDate()}</span>)}
      </div>
      <div className="dash-weeks" aria-hidden="true">
        <span>{t('7 days before')}</span>
        <span>{t('Last 7 days')}</span>
      </div>
    </div>
  )
}

const ACTIONS = [
  ['New sale', 'Sales'],
  ['Receive payment', 'Customers'],
  ['Record purchase', 'Purchases'],
  ['Add expense', 'Expenses']
]

function Dashboard({ products, stockMovements, payments, customers, lowStockLimit, expiryDays, canOperate, showProfit, expenses, onOpen }) {
  const {
    today, latestSales, problems, days, week, weekBefore, split, categories, topSellers, shop
  } = buildDashboard({
    products, stockMovements, payments, customers, lowStockLimit, expiryDays, now: new Date()
  })

  const change = weekBefore > 0 ? Math.round(((week - weekBefore) / weekBefore) * 100) : null
  const retail = Math.max(0, split.retail)
  const wholesale = Math.max(0, split.wholesale)
  const retailShare = retail + wholesale > 0 ? Math.round((retail / (retail + wholesale)) * 100) : null
  // expenses is null for viewers, and until the expenses table exists
  const cashSpent = totalOf(expensesIn(expenses || [], 'Today').filter(expense => expense.paid_by === 'Cash'))
  const moreProblems = problems.length - SHOWN_PROBLEMS

  return (
    <div className="dash">
      <div className="dash-actions">
        {ACTIONS.map(([label, page], index) => {
          const look = index === 0 ? undefined : 'plain'

          return canOperate ? (
            <button key={page} type="button" className={look} onClick={() => onOpen(page)}>{t(label)}</button>
          ) : (
            <Locked key={page} reason={VIEW_ONLY}>
              <button type="button" className={look} disabled>{t(label)}</button>
            </Locked>
          )
        })}
      </div>

      <section className="dash-today" aria-label={t('Today')}>
        <div>
          <p>{t('Net sales today')}</p>
          <p className="dash-big">{rs(today.net)}</p>
          <p>
            {today.lastWeek.net > 0
              ? t('Last {day}, full day: {amount}', {
                  day: today.lastWeek.date.toLocaleDateString(dateLocale(), { weekday: 'long' }),
                  amount: rs(today.lastWeek.net)
                })
              : t('Sales after returns, so far today')}
          </p>
          {showProfit && (
            <p className="dash-profit">
              {t('Profit on goods today:')} <b>{today.profit < 0 && '− '}{rs(Math.abs(today.profit))}</b>
              {today.unknownSales !== 0 && ' ' + t('(some items have no purchase price)')}
            </p>
          )}
        </div>

        <dl>
          <div><dt>{t('Cash sales')}</dt><dd>{rs(today.cashSales)}</dd></div>
          <div><dt>{t('Payments from customers')}</dt><dd>+ {rs(today.received)}</dd></div>
          <div><dt>{t('Cash returns')}</dt><dd>− {rs(today.cashReturns)}</dd></div>
          <div className={cashSpent > 0 ? undefined : 'dash-cash'}><dt>{t('Cash collected')}</dt><dd>{rs(today.cash)}</dd></div>
          {cashSpent > 0 && (
            <>
              <div><dt>{t('Cash expenses')}</dt><dd>− {rs(cashSpent)}</dd></div>
              <div className="dash-cash"><dt>{t('Cash after expenses')}</dt><dd>{rs(today.cash - cashSpent)}</dd></div>
            </>
          )}
          {(today.credit > 0 || today.creditReturns > 0) && (
            <p>
              {t('Sold on credit:')} {rs(today.credit)}
              {today.creditReturns > 0 && ', ' + t('returned on credit: {amount}', { amount: rs(today.creditReturns) })}
            </p>
          )}
        </dl>
      </section>

      <div className="dash-grid">
        <section className="dash-card">
          <h2>{t('Latest sales')}</h2>
          {latestSales.length === 0 ? <p>{t('No sales yet.')}</p> : (
            <ul>
              {latestSales.map(sale => (
                <Row
                  key={sale.key}
                  title={sale.name}
                  text={<>
                    <span>{sale.customer}</span>, <span>{t(sale.payment.toLowerCase())}</span>, <span>
                      {sale.date.toLocaleString(dateLocale(), {
                        day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false
                      })}
                    </span>
                  </>}
                >
                  {rs(sale.total)}
                </Row>
              ))}
            </ul>
          )}
          <button type="button" className="dash-link" onClick={() => onOpen('Sales History')}>{t('See all sales')}</button>
        </section>

        <section className="dash-card">
          <h2>{t('Needs attention')}{problems.length > 0 && ` (${problems.length})`}</h2>
          {problems.length === 0 ? <p>{t('All products are in stock and in date.')}</p> : (
            <ul>
              {problems.slice(0, SHOWN_PROBLEMS).map(item => (
                <Row key={item.product.id} title={item.product.name} text={item.text}>
                  <span className={'badge badge-' + item.tone}>{item.status}</span>
                </Row>
              ))}
            </ul>
          )}
          <button type="button" className="dash-link" onClick={() => onOpen('Products')}>
            {moreProblems > 0 ? t('See products ({n} more)', { n: moreProblems }) : t('See products')}
          </button>
        </section>
      </div>

      <section className="dash-card dash-trend">
        <div>
          <h2>{t('Last 7 days')}</h2>
          <p className="dash-week">{rs(week)}</p>
          <p>{t('Net sales, including today so far')}</p>
          <p>
            {change === null ? t('No sales in the 7 days before') : <strong>
              {t(change === 0
                ? 'Same as the 7 days before ({amount})'
                : change > 0
                  ? 'Up {n}% from the 7 days before ({amount})'
                  : 'Down {n}% from the 7 days before ({amount})',
              { n: Math.abs(change), amount: rs(weekBefore) })}
            </strong>}
          </p>

          {retailShare !== null && (
            <>
              <div className="dash-split" aria-hidden="true">
                {retail > 0 && <span className="retail" style={{ flexGrow: retail }}>{retailShare >= 15 && retailShare + '%'}</span>}
                {wholesale > 0 && <span className="wholesale" style={{ flexGrow: wholesale }}>{retailShare <= 85 && 100 - retailShare + '%'}</span>}
              </div>
              <ul className="dash-legend">
                <li><i className="retail" />{t('Retail')} {rs(split.retail)}</li>
                <li><i className="wholesale" />{t('Wholesale')} {rs(split.wholesale)}</li>
              </ul>
            </>
          )}
        </div>

        <SalesChart days={days} />
      </section>

      <div className="dash-grid">
        <section className="dash-card">
          <h2>{t('Sales by category')}</h2>
          <p>{t('Last 7 days')}</p>
          {categories.length === 0 ? <p>{t('No sales in this period.')}</p> : (
            <ul>
              {categories.map(([name, amount]) => (
                <li key={name} className="dash-bar">
                  <span>{name}</span>
                  <strong>{rs(amount)}</strong>
                  <i style={{ width: (amount / categories[0][1]) * 100 + '%' }} />
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="dash-card">
          <h2>{t('Top sellers')}</h2>
          <p>{t('Last 7 days')}</p>
          {topSellers.length === 0 ? <p>{t('No sales in this period.')}</p> : (
            <ul>
              {topSellers.map(item => (
                <Row key={item.id} title={item.name} text={item.category}>{t('{n} sold', { n: item.count })}</Row>
              ))}
            </ul>
          )}
        </section>

        <section className="dash-card">
          <h2>{t('Shop overview')}</h2>
          <p>{t('Right now')}</p>
          <ul>
            <Row title={t('Owed by customers')} text={t('Credit still to be paid')}>{rs(shop.owed)}</Row>
            {expenses && <Row title={t('Expenses')} text={t('This month')}>{rs(totalOf(expensesIn(expenses, 'This month')))}</Row>}
            <Row title={t('Stock value')} text={t('At retail price')}>{rs(shop.stockValue)}</Row>
            <Row title={t('Expiry risk')} text={t('Expired or within {n} days', { n: expiryDays })}>{rs(shop.expiryRisk)}</Row>
            <Row title={t('Products')} text={t('In your list')}>{shop.products}</Row>
          </ul>
        </section>
      </div>
    </div>
  )
}

export default Dashboard
