// Run from the stockwise folder, after:  npm.cmd install lucide-react@0.475.0
const fs = require('fs')
const files = {}, eol = {}, problems = []

function load(f) {
  if (f in files) return
  const raw = fs.readFileSync('src/' + f, 'utf8')
  eol[f] = raw.includes('\r\n') ? '\r\n' : '\n'
  files[f] = raw.replace(/\r\n/g, '\n')
}

load('App.jsx')
load('BusinessCards.jsx')
load('animations.css')
if (files['App.jsx'].includes("from './icons'")) {
  console.log('Already applied. Nothing changed.')
  process.exit(0)
}

// Sidebar icons
if (!/\n\s*\{item\}\n\s*<\/p>/.test(files['App.jsx'])) problems.push('App.jsx: sidebar item not found')
files['App.jsx'] = files['App.jsx']
  .replace(/(\n\s*)\{item\}(\n\s*<\/p>)/, '$1<MenuIcon name={item} />$1{item}$2')
  .replace("import './animations.css'", "import './animations.css'\nimport { MenuIcon, CardIcon } from './icons'")
files['BusinessCards.jsx'] = "import { CardIcon } from './icons'\n" + files['BusinessCards.jsx']

// Coloured icon on every dashboard card
for (const f of ['App.jsx', 'BusinessCards.jsx']) {
  let count = 0
  files[f] = files[f].replace(/<div className="stat-card">(\s*)<h3>([^<]+)<\/h3>/g, (all, space, title) => {
    count++
    return `<div className="stat-card">${space}<CardIcon title="${title}" />${space}<h3>${title}</h3>`
  })
  if (!count) problems.push(f + ': no dashboard cards found')
}

files['animations.css'] += `
.menu-icon { width: 18px; height: 18px; margin-right: 10px; vertical-align: -4px; transition: transform var(--dur) var(--ease); }
.sidebar nav p:hover .menu-icon, .sidebar nav p.active .menu-icon { transform: scale(1.25) rotate(-8deg); }
.card-icon { display: inline-flex; padding: 10px; margin-bottom: 12px; border-radius: 12px; transition: transform var(--dur) var(--ease); }
.card-icon svg { width: 22px; height: 22px; }
.stat-card:hover .card-icon { transform: scale(1.18) rotate(-10deg); }
.stat-card { animation: rowIn var(--dur) var(--ease) backwards; border-top: 4px solid #2563eb; }
.stat-card:nth-child(2) { animation-delay: 60ms; }
.stat-card:nth-child(3) { animation-delay: 120ms; }
.stat-card:nth-child(4) { animation-delay: 180ms; }
.stat-card:nth-child(n+5) { animation-delay: 240ms; }
.stat-card:has(.tone-green) { border-top-color: #059669; }
.stat-card:has(.tone-amber) { border-top-color: #d97706; }
.stat-card:has(.tone-red) { border-top-color: #dc2626; }
.stat-card:has(.tone-purple) { border-top-color: #7c3aed; }
.tone-blue { background: #eff6ff; color: #2563eb; }
.tone-green { background: #ecfdf5; color: #059669; }
.tone-amber { background: #fffbeb; color: #d97706; }
.tone-red { background: #fef2f2; color: #dc2626; }
.tone-purple { background: #f5f3ff; color: #7c3aed; }
`

const icons = `import {
  LayoutDashboard, Package, Tags, ArrowLeftRight, ShoppingCart, FileText, Undo2, Users, Truck,
  BarChart3, Settings, Wallet, AlertTriangle, PackageX, Banknote, CreditCard, HandCoins,
  TrendingUp, Store, Receipt, CalendarClock
} from 'lucide-react'

const menu = {
  'Dashboard': LayoutDashboard, 'Products': Package, 'Categories': Tags,
  'Stock Management': ArrowLeftRight, 'Sales': ShoppingCart, 'Sales History': FileText,
  'Returns': Undo2, 'Customers': Users, 'Purchases': Truck, 'Reports': BarChart3, 'Settings': Settings
}

const cards = {
  'Total Products': [Package, 'blue'], 'Total Stock Value': [Wallet, 'green'],
  'Low Stock Items': [AlertTriangle, 'amber'], 'Out of Stock': [PackageX, 'red'],
  'Sales': [ShoppingCart, 'blue'], 'Returns': [Undo2, 'amber'], 'Net Sales': [TrendingUp, 'green'],
  'Credit Given': [CreditCard, 'purple'], 'Payments Received': [HandCoins, 'green'],
  'Cash Collected': [Banknote, 'green'], 'Retail Revenue': [Store, 'blue'],
  'Wholesale Revenue': [Truck, 'purple'], 'Avg Retail Sale': [Receipt, 'blue'],
  'Avg Wholesale Sale': [Receipt, 'purple'], 'Expiry Risk (retail value)': [CalendarClock, 'red']
}

export function MenuIcon({ name }) {
  const Icon = menu[name] || Package
  return <Icon className="menu-icon" aria-hidden="true" />
}

export function CardIcon({ title }) {
  const [Icon, tone] = cards[title] || [Package, 'blue']
  return <span className={'card-icon tone-' + tone}><Icon aria-hidden="true" /></span>
}
`

if (problems.length) {
  console.log('Nothing was changed:\n' + problems.join('\n'))
  process.exit(1)
}
fs.mkdirSync('backup-before-icons', { recursive: true })
for (const f in files) {
  fs.copyFileSync('src/' + f, 'backup-before-icons/' + f)
  fs.writeFileSync('src/' + f, files[f].replace(/\n/g, eol[f]))
  console.log('Updated src/' + f)
}
fs.writeFileSync('src/icons.jsx', icons)
console.log('Added src/icons.jsx. Originals are in backup-before-icons')
