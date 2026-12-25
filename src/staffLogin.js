// Staff sign in with a username, which is stored as an address on this domain
const LOGIN_DOMAIN = '@stockwise-login.example.com'

export const STAFF_MIN = 4
export const ADMIN_MIN = 8

export const isStaffEmail = email => (email || '').endsWith(LOGIN_DOMAIN)

// The administrator types a real email address, staff type a username
export function toLoginEmail(identifier) {
  return identifier.includes('@') ? identifier : identifier + LOGIN_DOMAIN
}

export function minLengthFor(role) {
  return role === 'administrator' ? ADMIN_MIN : STAFF_MIN
}

// Supabase does not accept very short passwords, so a short staff password gets
// this fixed ending when it is saved and again at every login. It adds no
// secrecy. Never change it: staff with a short password could not sign in.
const SHORT_ENDING = '-Stockwise#1'

export function toStoredPassword(password) {
  return password.length < ADMIN_MIN ? password + SHORT_ENDING : password
}
