import {
  LayoutDashboard, Package, Tags, ArrowLeftRight, ShoppingCart, FileText, Undo2, Users, Truck,
  BarChart3, Settings, Wallet, AlertTriangle, PackageX, Banknote, CreditCard, HandCoins,
  TrendingUp, Store, Receipt, CalendarClock
} from 'lucide-react'

const menu = {
  'Dashboard': LayoutDashboard, 'Products': Package, 'Categories': Tags,
  'Stock Adjustments': ArrowLeftRight, 'Sales': ShoppingCart, 'Sales History': FileText,
  'Returns': Undo2, 'Customers': Users, 'Purchases': Truck, 'Expenses': Wallet, 'Reports': BarChart3, 'Settings': Settings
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
