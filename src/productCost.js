import { t } from './language'

// The purchase price exists after src/purchase_price.sql was run in Supabase
export function hasPurchasePrice(products) {
  return products.length === 0 || 'purchase_price' in products[0]
}

// False when the person decides not to save a price that loses money
export function confirmPrices(purchase, retail, wholesale, isPack = false) {
  const isBelow = price => price !== '' && price != null && Number(price) < Number(purchase)

  if (purchase === '' || purchase == null) return true

  const low = [isBelow(retail) && t('Retail'), isBelow(wholesale) && t('Wholesale')].filter(Boolean)
  if (low.length === 0) return true

  const values = {
    types: low.join(' + '),
    price: Number(purchase).toLocaleString('en-PK', { maximumFractionDigits: 2 })
  }

  return window.confirm(isPack
    ? t('Pack price lower than the purchase price of a pack (Rs. {price}): {types}. You would lose money on every sale. Save anyway?', values)
    : t('Sale price lower than the purchase price (Rs. {price}): {types}. You would lose money on every sale. Save anyway?', values)
  )
}

// The saved price of one unit or one pack. A pack without its own price costs
// as much as its units together, but wholesale never more than a retail pack.
// Empty (null) when there is no price.
export function savedPriceOf(product, saleType, inPacks) {
  const isWholesale = saleType === 'wholesale'
  const unitPrice = isWholesale ? product.wholesale_price : product.price
  if (!inPacks) return unitPrice

  const packPrice = isWholesale ? product.pack_wholesale_price : product.pack_price
  if (packPrice != null) return packPrice
  if (unitPrice == null) return null

  const unitsTogether = Math.round(unitPrice * product.pack_size * 100) / 100
  return isWholesale && product.pack_price != null
    ? Math.min(unitsTogether, Number(product.pack_price))
    : unitsTogether
}

// The price of one item (a unit or a pack) on a bill. typedPrice is what was
// typed for this sale; undefined means that the saved price is used.
export function salePriceOf(product, saleType, typedPrice, inPacks = false) {
  const savedPrice = savedPriceOf(product, saleType, inPacks)
  const priceInput = typedPrice ?? savedPrice ?? ''
  const price = Number(priceInput)
  const missingPrice = priceInput === '' || !Number.isFinite(price) || price < 0

  return {
    savedPrice,
    priceInput,
    missingPrice,
    unitPrice: missingPrice ? 0 : Math.round(price * 100) / 100
  }
}
