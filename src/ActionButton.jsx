import {
  BookOpen, Check, HandCoins, KeyRound, LogOut, MessageCircle, Pencil, Plus, Power, Printer, RefreshCw,
  Trash2, Undo2, UserPlus, X
} from 'lucide-react'
import Locked from './Locked'
import './buttons.css'

// Icon and look of every kind of button. Looks:
// main (strong blue), soft (light blue), danger (red), plain (grey outline),
// whatsapp (green)
const KINDS = {
  add: [Plus, 'main'],
  addUser: [UserPlus, 'main'],
  save: [Check, 'main'],
  pay: [HandCoins, 'main'],
  whatsapp: [MessageCircle, 'whatsapp'],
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

// locked: the reason why this role may not use the button, or empty if it may
function ActionButton({ kind, small = false, type = 'button', locked = '', children, ...rest }) {
  const [Icon, look] = KINDS[kind]

  const button = (
    <button type={type} className={`btn btn-${look}${small ? ' btn-small' : ''}`} {...rest} {...(locked && { disabled: true, title: undefined })}>
      <Icon aria-hidden="true" />
      {children}
    </button>
  )

  return locked ? <Locked reason={locked}>{button}</Locked> : button
}

export default ActionButton
