import {
  BookOpen, Check, HandCoins, KeyRound, LogOut, Pencil, Plus, Power, Printer, RefreshCw,
  Trash2, Undo2, UserPlus, X
} from 'lucide-react'
import './buttons.css'

// Icon and look of every kind of button. Looks:
// main (strong blue), soft (light blue), danger (red), plain (grey outline)
const KINDS = {
  add: [Plus, 'main'],
  addUser: [UserPlus, 'main'],
  save: [Check, 'main'],
  pay: [HandCoins, 'main'],
  edit: [Pencil, 'soft'],
  view: [BookOpen, 'soft'],
  print: [Printer, 'soft'],
  return: [Undo2, 'soft'],
  password: [KeyRound, 'soft'],
  delete: [Trash2, 'danger'],
  cancel: [X, 'plain'],
  refresh: [RefreshCw, 'plain'],
  power: [Power, 'plain'],
  signOut: [LogOut, 'plain']
}

function ActionButton({ kind, small = false, type = 'button', children, ...rest }) {
  const [Icon, look] = KINDS[kind]

  return (
    <button type={type} className={`btn btn-${look}${small ? ' btn-small' : ''}`} {...rest}>
      <Icon aria-hidden="true" />
      {children}
    </button>
  )
}

export default ActionButton
