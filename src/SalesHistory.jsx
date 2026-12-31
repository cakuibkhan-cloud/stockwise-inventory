import { useState, useEffect } from 'react'
import ActionButton from './ActionButton'
import ItemTable from './ItemTable'
import { invoiceNumber as numberOf, loadTable, useOffline } from './offline'
import { printDocument } from './receipt'
import { movementPack, receiptLine } from './packs'
import {
  ALL_DATES, QUICK_DATES, datesOf, groupByInvoice, invoiceFigures, isInDates, sumInvoices
} from './salesHistoryData'
import { signedMoney as money } from './money'
import { t } from './language'
import './salesHistory.css'

const PAGE_SIZE = 300

// showProfit: only the Administrator sees profit
function SalesHistory({ products, stockMovements, showProfit, onRefresh }) {
  const [invoices, setInvoices] = useState([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [dates, setDates] = useState(() => datesOf('This month'))
  const [shownCount, setShownCount] = useState(PAGE_SIZE)
  const { version } = useOffline()

  async function loadInvoices() {
    // The movements are loaded again too, so that sales made on another
    // computer have their items, returns and profit
    const [{ data, error }] = await Promise.all([
      loadTable('invoices', 'created_at', false),
      onRefresh()
    ])

    if (error) {
      alert(t('Unable to load invoices:') + ' ' + error.message)
    } else {
      setInvoices(data)
    }

    setLoading(false)
  }

  useEffect(() => {
    loadInvoices()
  }, [version])

  const productMap = new Map(products.map(product => [product.id, product]))

  // With the number of the receipt that was printed without internet
  const invoiceNumber = invoice =>
    numberOf(invoice.id) + (invoice.offline_no ? ' (' + invoice.offline_no + ')' : '')

  const movementsByInvoice = groupByInvoice(stockMovements)
  const movementsOf = invoice => movementsByInvoice.get(invoice.id) || []
  const figuresOf = invoice => invoiceFigures(invoice, movementsOf(invoice), productMap)

  function linesOf(invoice) {
    return movementsOf(invoice).filter(
      movement => movement.type === 'Stock Out' && movement.reason !== 'Exchange'
    )
  }

  function printInvoice(invoice) {
    const lines = linesOf(invoice).map(movement => {
      const product = productMap.get(movement.product_id)

      return receiptLine(
        product ? product.name : 'Deleted product',
        movement.quantity, Number(movement.unit_price ?? 0), movementPack(movement)
      )
    })

    const { returned } = figuresOf(invoice)
    const discountPercent = Number(invoice.discount_percent || 0)

    printDocument({
      title: 'Sale Receipt (Copy)',
      number: invoiceNumber(invoice),
      date: new Date(invoice.created_at).toLocaleString('en-GB'),
      partyLabel: 'Customer',
      partyNames: invoice.customer_name ? [invoice.customer_name] : [],
      lines,
      showPrices: true,
      extraInfo: [
        'Sale type: ' + (invoice.sale_type === 'wholesale' ? 'Wholesale' : 'Retail'),
        'Payment: ' + invoice.payment_type,
        ...(returned > 0
          ? ['Returned since sale: Rs. ' + returned.toLocaleString('en-PK')]
          : []),
        ...(discountPercent > 0
          ? ['Discount: ' + discountPercent + '% (Rs. ' +
             Number(invoice.discount_amount).toLocaleString('en-PK') + ' off Rs. ' +
             Number(invoice.subtotal).toLocaleString('en-PK') + ')']
          : [])
      ]
    })
  }

  const term = search.trim().toLowerCase()

  const matches = invoices
    .filter(invoice =>
      isInDates(invoice, dates.from, dates.to) && (
        !term ||
        invoiceNumber(invoice).toLowerCase().includes(term) ||
        (invoice.customer_name || '').toLowerCase().includes(term)
      )
    )
    .map(invoice => ({ invoice, ...figuresOf(invoice) }))

  const visible = matches.slice(0, shownCount)
  const totals = sumInvoices(matches)
  const total = value => loading ? '...' : money(value)
  const wrongDates = dates.from && dates.to && dates.from > dates.to
  const columnCount = showProfit ? 11 : 10

  function changeDates(newDates) {
    setDates(newDates)
    setShownCount(PAGE_SIZE)
  }

  return (
    <section className="products sales-history stock-totals">
      <h2>{t('Sales History')}</h2>

      <div className="sh-dates">
        <div className="page-tabs" role="group" aria-label={t('Dates')}>
          {QUICK_DATES.map(name => {
            const range = datesOf(name)

            return (
              <button
                key={name}
                type="button"
                aria-pressed={range.from === dates.from && range.to === dates.to}
                onClick={() => changeDates(range)}
              >
                {t(name)}
              </button>
            )
          })}
        </div>
        <label>
          {t('From')}
          <input
            type="date"
            value={dates.from}
            onChange={event => changeDates({ ...dates, from: event.target.value })}
          />
        </label>
        <label>
          {t('To')}
          <input
            type="date"
            value={dates.to}
            onChange={event => changeDates({ ...dates, to: event.target.value })}
          />
        </label>
      </div>

      <input
        type="text"
        placeholder={t('Search by invoice number or customer')}
        value={search}
        onChange={event => setSearch(event.target.value)}
        className="search-input"
      />

      <dl className={showProfit ? 'st-main' : 'st-main st-three'}>
        <div>
          <dt>
            {loading
              ? t('Sales')
              : matches.length === 1
                ? t('Sales (1 invoice)')
                : t('Sales ({n} invoices)', { n: matches.length })}
          </dt>
          <dd>{total(totals.sales)}</dd>
        </div>
        <div>
          <dt>{t('Returned')}</dt>
          <dd>{total(totals.returned)}</dd>
        </div>
        <div className={showProfit ? undefined : 'st-value'}>
          <dt>{t('Net sales')}</dt>
          <dd>{total(totals.net)}</dd>
        </div>
        {showProfit && (
          <div className="st-value">
            <dt>{t('Profit before expenses')}</dt>
            <dd>{total(totals.profit)}</dd>
          </div>
        )}
      </dl>

      <ItemTable
        page="sales-history"
        className="many-columns"
        head={
          <p className="st-note">
            {t('Returns and exchanges are counted with the invoice they belong to, also when they were made later.')}
            {showProfit && !loading && totals.incomplete > 0 &&
              ' ' + t('The profit is not complete. Invoices with items that have no known purchase price: {n}. Those items are left out of it.', { n: totals.incomplete })}
          </p>
        }
      >
        <table>
          <thead>
            <tr>
              <th>{t('Invoice')}</th>
              <th>{t('Date')}</th>
              <th>{t('Type')}</th>
              <th>{t('Customer')}</th>
              <th>{t('Items')}</th>
              <th>{t('Discount')}</th>
              <th>{t('Amount')}</th>
              <th>{t('Returned')}</th>
              {showProfit && <th>{t('Profit')}</th>}
              <th>{t('Payment')}</th>
              <th>{t('Action')}</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={columnCount}>{t('Loading...')}</td></tr>
            ) : visible.length === 0 ? (
              <tr>
                <td colSpan={columnCount} className="sh-empty">
                  {wrongDates ? t('The From date is after the To date.') : t('No invoices found.')}
                  {(dates.from || dates.to) && (
                    <button type="button" onClick={() => changeDates(datesOf(ALL_DATES))}>
                      {t('Look in all dates')}
                    </button>
                  )}
                </td>
              </tr>
            ) : (
              visible.map(({ invoice, amount, exchanged, returned, profit, profitKnown }) => (
                <tr key={invoice.id}>
                  <td className="one-line">
                    <strong>{numberOf(invoice.id)}</strong>
                    {invoice.offline_no && <small className="sh-offline">{invoice.offline_no}</small>}
                  </td>
                  <td>{new Date(invoice.created_at).toLocaleString('en-GB')}</td>
                  <td><span className={`sale-badge ${invoice.sale_type === 'wholesale' ? 'wholesale' : 'retail'}`}>{invoice.sale_type === 'wholesale' ? t('Wholesale') : t('Retail')}</span></td>
                  <td>{invoice.customer_name || t('Walk-in')}</td>
                  <td>{linesOf(invoice).length}</td>
                  <td>
                    {Number(invoice.discount_percent) > 0
                      ? invoice.discount_percent + '%'
                      : '-'}
                  </td>
                  <td>
                    {money(amount)}
                    {exchanged > 0 && <small>+ {t('{amount} exchange', { amount: money(exchanged) })}</small>}
                  </td>
                  <td>
                    {returned > 0
                      ? <span className="badge-return-flash return-badge one-line">- {money(returned)}</span>
                      : '-'}
                  </td>
                  {showProfit && (
                    <td className={profitKnown !== 'none' && profit < 0 ? 'sh-profit sh-loss' : 'sh-profit'}>
                      {profitKnown === 'none' ? t('Not known') : money(profit)}
                      {profitKnown === 'part' && <small>{t('Some items not known')}</small>}
                    </td>
                  )}
                  <td>{t(invoice.payment_type)}</td>
                  <td>
                    <ActionButton kind="print" small onClick={() => printInvoice(invoice)}>
                      {t('Print')}
                    </ActionButton>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </ItemTable>

      {matches.length > visible.length && (
        <p className="sh-more">
          {t('Showing the newest {n} of {total} invoices. The totals count all of them.', { n: visible.length, total: matches.length })}
          <button type="button" onClick={() => setShownCount(count => count + PAGE_SIZE)}>{t('Show more')}</button>
        </p>
      )}
    </section>
  )
}

export default SalesHistory