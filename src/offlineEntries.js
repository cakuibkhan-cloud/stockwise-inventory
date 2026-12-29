import { t } from './language'

// What an entry does to the lists on this computer. The database does the same
// when the entry is sent (see offline_mode.sql, pack_sizes.sql, purchase_price.sql).
//
// An entry: { no, key, time, user, email, kind, name, args, status, problem }
//   kind 'insert' | 'update' | 'delete': name is the table, args { match, values }
//   kind 'rpc': name is the database function, args its values
//
// New rows get a number below 0 until the database gives the real one. Entry 12
// makes row -12; its stock movements are -12000, -12001 and so on.

const LINES = 1000

export const temporaryIds = no => ({ row: -no, movement: index => -(no * LINES + index) })

export const entryOf = (table, id) =>
  table === 'stock_movements' ? Math.floor(-id / LINES) : -id

// Which list the ids in an entry belong to
const TABLE_OF = {
  product_id: 'products', p_product_id: 'products',
  customer_id: 'customers', p_customer_id: 'customers',
  supplier_id: 'suppliers', p_supplier_id: 'suppliers',
  movement_id: 'stock_movements'
}

function mapIds(value, change) {
  if (Array.isArray(value)) return value.map(item => mapIds(item, change))
  if (value === null || typeof value !== 'object') return value

  return Object.fromEntries(Object.entries(value).map(([name, item]) => [
    name, name in TABLE_OF && item < 0 ? change(TABLE_OF[name], item) : mapIds(item, change)
  ]))
}

// The entry with real ids in place of the temporary ones that are known by now,
// and the numbers of the entries that must be saved before it
export function withRealIds(entry, realIds) {
  const waitsFor = new Set()

  const change = (table, id) => {
    const real = realIds[table]?.[id]
    if (real === undefined) waitsFor.add(entryOf(table, id))
    return real ?? id
  }

  const args = mapIds(entry.args, change)

  if (args.match?.id < 0) args.match = { id: change(entry.name, args.match.id) }

  return { entry: { ...entry, args }, waitsFor: [...waitsFor] }
}

// The ids that the database gave, in the order in which applyEntry uses them
export function savedIds(entry, result) {
  const rows = [...(result?.rows || [])]

  // The database saves the lines of a sale in the order of the products
  const movements = entry.name === 'stockwise_complete_sale'
    ? entry.args.p_lines.map(line => {
        const index = rows.findIndex(row =>
          row.product_id === line.product_id && (row.pack_size ?? null) === (line.pack_size ?? null))
        return index < 0 ? undefined : rows.splice(index, 1)[0].id
      })
    : rows.map(row => row.id)

  return { row: result?.id, movement: index => movements[index], count: movements.length }
}

// { table: { temporary id: real id } } of an entry that was saved
export function newRealIds(entry, saved) {
  if (!entry.no) return {}

  const temporary = temporaryIds(entry.no)
  const table = entry.kind === 'insert' ? entry.name
    : entry.name === 'stockwise_complete_sale' ? 'invoices' : null
  const ids = { stock_movements: {} }

  if (table && saved.row != null) ids[table] = { [temporary.row]: saved.row }

  for (let index = 0; index < saved.count; index++) {
    const real = saved.movement(index)
    if (real !== undefined) ids.stock_movements[temporary.movement(index)] = real
  }

  return ids
}

// ---------- The effect on the lists ----------

// A new row with every column that the other rows have
function addRow(tables, table, row) {
  if (!tables[table]) return

  const columns = Object.keys(tables[table][0] || {}).map(name => [name, null])
  tables[table] = [{ ...Object.fromEntries(columns), ...row }, ...tables[table]]
}

function changeProduct(tables, id, change) {
  tables.products = tables.products?.map(product =>
    product.id === id ? { ...product, ...change(product) } : product
  )
}

function addMovement(tables, entry, id, movement, stockChange) {
  const product = tables.products?.find(item => item.id === movement.product_id)
  let cost = movement.unit_cost ?? null

  if (movement.type === 'Stock Out' && cost === null) cost = product?.purchase_price ?? null

  addRow(tables, 'stock_movements', {
    id,
    created_at: new Date(entry.time).toISOString(),
    recorded_by: entry.email,
    ...movement,
    unit_cost: cost
  })

  changeProduct(tables, movement.product_id, current => ({
    quantity: Number(current.quantity) + stockChange,
    // A purchase from a supplier becomes the purchase price of the product
    ...(movement.type === 'Stock In' && movement.supplier_id && cost > 0 && 'purchase_price' in current
      ? { purchase_price: cost } : {})
  }))
}

const RPC = {
  stockwise_record_movement(tables, entry, ids) {
    const args = entry.args

    addMovement(tables, entry, ids.movement(0), {
      product_id: args.p_product_id,
      type: args.p_type,
      quantity: args.p_quantity,
      unit_price: args.p_unit_price ?? null,
      unit_cost: args.p_unit_cost ?? null,
      supplier_id: args.p_supplier_id ?? null,
      reason: args.p_reason
    }, args.p_type === 'Stock In' ? args.p_quantity : -args.p_quantity)
  },

  stockwise_record_pack_purchase(tables, entry, ids) {
    const args = entry.args
    const units = args.p_packs * args.p_pack_size

    addMovement(tables, entry, ids.movement(0), {
      product_id: args.p_product_id,
      type: 'Stock In',
      quantity: units,
      supplier_id: args.p_supplier_id,
      unit_cost: args.p_pack_cost / args.p_pack_size,
      reason: args.p_reason,
      pack_size: args.p_pack_size
    }, units)
  },

  stockwise_complete_sale(tables, entry, ids) {
    const args = entry.args

    addRow(tables, 'invoices', {
      id: ids.row,
      created_at: new Date(entry.time).toISOString(),
      customer_name: args.p_customer_name,
      sale_type: args.p_sale_type,
      payment_type: args.p_payment_type,
      subtotal: args.p_subtotal,
      discount_percent: args.p_discount_percent,
      discount_amount: args.p_discount_amount,
      total: args.p_total,
      recorded_by: entry.email
    })

    args.p_lines.forEach((line, index) => addMovement(tables, entry, ids.movement(index), {
      ...line,
      type: 'Stock Out',
      sale_type: args.p_sale_type,
      invoice_id: ids.row,
      customer_name: args.p_customer_name,
      customer_id: args.p_customer_id,
      payment_type: args.p_payment_type,
      reason: 'Sale'
    }, -line.quantity))
  },

  stockwise_complete_return(tables, entry, ids) {
    const args = entry.args
    const sales = args.p_returns.map(line =>
      tables.stock_movements?.find(movement => movement.id === line.movement_id))
    const first = sales[0]
    if (!first) return

    args.p_returns.forEach((line, index) => {
      const sale = sales[index]
      if (!sale) return

      const damaged = line.condition === 'Damaged'

      addMovement(tables, entry, ids.movement(index), {
        product_id: sale.product_id,
        type: 'Return',
        quantity: line.quantity,
        unit_price: sale.unit_price ?? line.unit_price,
        unit_cost: sale.unit_cost ?? null,
        customer_name: sale.customer_name,
        customer_id: sale.customer_id,
        payment_type: sale.payment_type,
        reason: damaged ? 'Return (damaged)' : 'Return',
        return_of: sale.id,
        invoice_id: sale.invoice_id,
        return_condition: line.condition
      }, damaged ? 0 : line.quantity)
    })

    ;(args.p_new_items || []).forEach((line, index) => {
      addMovement(tables, entry, ids.movement(args.p_returns.length + index), {
        ...line,
        type: 'Stock Out',
        sale_type: args.p_new_sale_type,
        customer_name: sales.map(sale => sale?.customer_name).find(Boolean) ?? null,
        customer_id: first.customer_id,
        payment_type: first.payment_type,
        invoice_id: first.invoice_id,
        reason: 'Exchange'
      }, -line.quantity)
    })
  }
}

const isMatch = (row, match) =>
  Object.entries(match).every(([name, value]) => row[name] === value)

// Changes tables ({ products: [...], ... }); the old lists and rows stay as they were
export function applyEntry(tables, entry, ids) {
  const { values, match } = entry.args

  if (entry.kind === 'rpc') {
    RPC[entry.name](tables, entry, ids)
  } else if (entry.kind === 'insert') {
    addRow(tables, entry.name, {
      id: ids.row,
      created_at: new Date(entry.time).toISOString(),
      ...(entry.name === 'expenses' && { recorded_by: entry.email }),
      ...values
    })
  } else if (entry.kind === 'update') {
    tables[entry.name] = tables[entry.name]?.map(row => isMatch(row, match) ? { ...row, ...values } : row)
  } else {
    tables[entry.name] = tables[entry.name]?.filter(row => !isMatch(row, match))
  }
}

// ---------- The entry in words ----------

const money = value =>
  'Rs. ' + Number(value).toLocaleString('en-PK', { maximumFractionDigits: 2 })

const ADDED = {
  products: 'New product: {name}',
  categories: 'New category: {name}',
  customers: 'New customer: {name}',
  suppliers: 'New supplier: {name}'
}
const CHANGED = {
  products: 'Product changed: {name}',
  categories: 'Category changed: {name}',
  customers: 'Customer changed: {name}'
}
const DELETED = {
  products: 'Product deleted: {name}',
  categories: 'Category deleted: {name}',
  expenses: 'Expense deleted'
}

export function entryText(entry, tables) {
  const { args, kind, name } = entry
  const nameIn = (table, id) => tables[table]?.find(row => row.id === id)?.name ?? '?'

  if (name === 'stockwise_complete_sale') {
    return [t('Sale'), money(args.p_total), args.p_customer_name].filter(Boolean).join(' · ')
  }
  if (name === 'stockwise_complete_return') {
    return args.p_new_items?.length > 0 ? t('Exchange') : t('Return')
  }
  if (name === 'stockwise_record_pack_purchase') {
    return t('Purchase') + ' · ' + nameIn('products', args.p_product_id) + ' · +' +
      args.p_packs * args.p_pack_size
  }
  if (name === 'stockwise_record_movement') {
    return (args.p_supplier_id ? t('Purchase') : t('Stock change')) + ' · ' +
      nameIn('products', args.p_product_id) + ' · ' +
      (args.p_type === 'Stock In' ? '+' : '−') + args.p_quantity
  }
  if (name === 'payments') {
    return [t('Payment'), money(args.values.amount), nameIn('customers', args.values.customer_id)].join(' · ')
  }
  if (name === 'expenses' && kind === 'insert') {
    return [t('Expense'), t(args.values.category), money(args.values.amount)].join(' · ')
  }

  const texts = kind === 'insert' ? ADDED : kind === 'update' ? CHANGED : DELETED

  return t(texts[name], {
    name: args.values?.name ?? entry.about ?? (args.match?.id ? nameIn(name, args.match.id) : args.values?.category)
  })
}
