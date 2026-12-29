import { SHOP_CONTACT, SHOP_NAME } from './receipt'
import { show } from './exportReport'
import { t } from './language'

// WhatsApp on Windows does not open with a link of more than about 2,000
// characters, and WhatsApp adds some of its own to ours
const LONGEST_LINK = 1800

// The number the way WhatsApp needs it: 0300-1234567 becomes 923001234567.
// Empty when it is not a full number.
export function whatsappNumber(phone) {
  const text = String(phone ?? '').trim()
  let digits = text.replace(/\D/g, '')

  if (digits.startsWith('00')) digits = digits.slice(2)
  else if (digits.startsWith('0')) digits = '92' + digits.slice(1)
  else if (digits.length === 10 && digits.startsWith('3') && !text.startsWith('+')) digits = '92' + digits

  // +92 (0)300 1234567
  if (digits.startsWith('920')) digits = '92' + digits.slice(3)
  if (digits.startsWith('92') && digits.length !== 12) return ''

  return digits.length >= 10 && digits.length <= 15 ? digits : ''
}

export const whatsappLink = (text, phone) =>
  `https://wa.me/${whatsappNumber(phone)}?text=${encodeURIComponent(text)}`

// Opens WhatsApp with the message written; it is sent when the user presses
// Send there. Without a number WhatsApp asks who to send it to.
export function openWhatsApp(text, phone) {
  window.open(whatsappLink(text, phone), '_blank', 'noopener')
}

// Payment reminder for a customer, in the language of the app
export function reminderText(customerName, balance) {
  return [
    t('Assalam-o-Alaikum {name},', { name: customerName }),
    '',
    t('This is a payment reminder from {shop}.', { shop: SHOP_NAME }),
    t('Your balance on {date}: {amount}', {
      date: new Date().toLocaleDateString('en-GB'),
      amount: show(balance, 'money')
    }),
    '',
    t('If you have already paid, please ignore this message. Thank you.'),
    ...(SHOP_CONTACT ? [SHOP_CONTACT] : [])
  ].join('\n').replace(/[\u2068\u2069]/g, '')
}

// A report as a short message. Only sections with "say", which turns a row
// into a line of text, are in it.
function shortReport(report, mostRows) {
  const notes = [report.date]
  const lines = [`*${SHOP_NAME}*`, `${report.title}, ${report.date}`]

  report.sections.filter(section => section.say).forEach(({ title, note, rows, total, say, whole }) => {
    // "and 1 more" would take the place of the row itself
    const shown = whole || rows.length === mostRows + 1 ? rows : rows.slice(0, mostRows)
    lines.push('', `*${title}*`)

    // The same note is often on several sections
    if (note && !notes.some(text => text.startsWith(note))) lines.push(note)
    notes.push(note ?? '')

    if (rows.length === 0) lines.push('Nothing in these dates')
    lines.push(...shown.map(say))
    if (rows.length > shown.length) lines.push(`and ${rows.length - shown.length} more`)
    if (total && rows.length > 1) lines.push(say(total))
  })

  return lines.join('\n')
}

// As many rows of each table as fit in one message
export function reportText(report) {
  let mostRows = 15
  let text = shortReport(report, mostRows)

  while (mostRows > 0 && whatsappLink(text).length > LONGEST_LINK) {
    mostRows -= 1
    text = shortReport(report, mostRows)
  }

  return text
}
