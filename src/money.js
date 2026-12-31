// Amounts on the screen. The fixed space (\u00a0) keeps "Rs." and the number
// together, so that an amount never breaks into two lines.
const rupees = value =>
  'Rs.\u00a0' + Number(value).toLocaleString('en-PK', { maximumFractionDigits: 2 })

export const money = rupees

// For amounts that can be a loss: "− Rs. 500"
export const signedMoney = value =>
  (value < 0 ? '−\u00a0' : '') + rupees(Math.abs(Number(value)))
