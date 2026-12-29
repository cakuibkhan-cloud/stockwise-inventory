import { t } from './language'

// Stock is always counted in single units. A product with a pack size can also
// be bought and sold by the pack; a pack is then changed into units.

const round = value => Math.round(value * 100) / 100

// The pack columns exist after src/pack_sizes.sql was run in Supabase
export function hasPacks(products) {
  return products.length === 0 || 'pack_size' in products[0]
}

// Units in one pack, or 0 when the product is not sold in packs
export const packSizeOf = product => Number(product?.pack_size) || 0

// "1 unit" or "5 units". translate is t, or fill for English on printed papers.
const plural = (count, word, translate = t) =>
  count === 1 ? translate('1 ' + word) : translate('{n} ' + word + 's', { n: count })

// 43 units in packs of 10: "4 packs + 3 units"
export function packsText(units, packSize) {
  const packs = Math.floor(units / packSize)
  const loose = units % packSize

  if (packs === 0) return plural(loose, 'unit')
  return plural(packs, 'pack') + (loose > 0 ? ' + ' + plural(loose, 'unit') : '')
}

// Stock of a product: "43", or "43 (4 packs + 3 units)"
export function stockText(product) {
  const packSize = packSizeOf(product)

  return packSize > 0 && product.quantity >= packSize
    ? product.quantity + ' (' + packsText(product.quantity, packSize) + ')'
    : String(product.quantity)
}

// Units in one pack of a saved movement, or 0 when it was not made in packs
export function movementPack(movement) {
  const packSize = Number(movement.pack_size) || 0
  return packSize > 0 && movement.quantity % packSize === 0 ? packSize : 0
}

// Quantity of a saved movement: "20", or "2 packs of 10"
export function movementQuantity(movement, translate = t) {
  const packSize = movementPack(movement)
  if (packSize === 0) return String(movement.quantity)

  const packs = movement.quantity / packSize
  return packs === 1
    ? translate('1 pack of {size}', { size: packSize })
    : translate('{n} packs of {size}', { n: packs, size: packSize })
}

// One line of a receipt. units and unitPrice are per single unit; with a pack
// size the line shows the number of packs and the price of a pack.
export function receiptLine(name, units, unitPrice, packSize) {
  return {
    name: packSize > 0 ? name + ' (pack of ' + packSize + ')' : name,
    quantity: packSize > 0 ? units / packSize : units,
    units,
    unitPrice: packSize > 0 ? round(unitPrice * packSize) : unitPrice,
    amount: round(units * unitPrice)
  }
}
