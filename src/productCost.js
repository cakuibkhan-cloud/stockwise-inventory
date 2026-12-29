// The purchase price exists after src/purchase_price.sql was run in Supabase
export function hasPurchasePrice(products) {
  return products.length === 0 || 'purchase_price' in products[0]
}

// False when the person decides not to save a price that loses money
export function confirmPrices(purchase, retail, wholesale) {
  const isBelow = price => price !== '' && price != null && Number(price) < Number(purchase)

  if (purchase === '' || purchase == null) return true

  const low = [isBelow(retail) && 'retail', isBelow(wholesale) && 'wholesale'].filter(Boolean)
  if (low.length === 0) return true

  return window.confirm(
    `The ${low.join(' and ')} sale price is lower than the purchase price (Rs. ${Number(purchase).toLocaleString('en-PK')}). ` +
    'You would lose money on every sale. Save anyway?'
  )
}

// The price of one item on a bill. typedPrice is what was typed for this sale;
// undefined means nothing was typed, so the price of the product is used.
export function salePriceOf(product, saleType, typedPrice) {
  const savedPrice = saleType === 'wholesale' ? product.wholesale_price : product.price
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
