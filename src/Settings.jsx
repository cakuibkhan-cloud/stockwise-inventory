
import { useEffect, useState } from 'react'
import ActionButton from './ActionButton'
import BackgroundSettings from './BackgroundSettings'
import { supabase } from './supabase'
import { loadShopSettings, useOffline } from './offline'
import MouseTrailSettings from './MouseTrailSettings'
import { SETTINGS_TABS } from './settingsTabs'
import { ADMIN_MIN, isStaffEmail, minLengthFor, toStoredPassword } from './staffLogin'
import './settings.css'

// Messages are plain text when they must stay, such as a problem to fix.
// done('Saved.') makes a message that goes away by itself.
const done = text => ({ text })
const textOf = message => message.text ?? message

function useHideWhenDone(message, setMessage) {
  useEffect(() => {
    if (!message.text) return

    const timer = setTimeout(() => setMessage(''), 4000)
    return () => clearTimeout(timer)
  }, [message, setMessage])
}

const ROLE_OPTIONS = [
  { value: 'administrator', label: 'Administrator' },
  { value: 'stock_operator', label: 'Stock Operator' },
  { value: 'viewer', label: 'Viewer' },
]

function roleLabel(role) {
  return ROLE_OPTIONS.find(item => item.value === role)?.label || role
}

function Settings({ userEmail, onSettingsSaved, theme, onThemeChange, menuPosition, onMenuPositionChange }) {
  const [tab, setTab] = useState('shop')
  const { online } = useOffline()
  const [form, setForm] = useState(null)
  // The settings as they are in the database, without unsaved typing
  const [saved, setSaved] = useState(null)
  const [message, setMessage] = useState('')

  const [passwords, setPasswords] = useState({
    current: '',
    next: '',
    confirm: '',
  })

  const [passwordMessage, setPasswordMessage] = useState('')
  const [busy, setBusy] = useState(false)

  const [users, setUsers] = useState([])
  const [usersLoading, setUsersLoading] = useState(true)
  const [userMessage, setUserMessage] = useState('')
  const [userBusy, setUserBusy] = useState(false)

  const [newUser, setNewUser] = useState({
    username: '',
    password: '',
    role: 'viewer',
  })

  const [editingUser, setEditingUser] = useState(null)
  const [resetUser, setResetUser] = useState(null)
  const [resetPassword, setResetPassword] = useState('')

  // Load shop settings
  useEffect(() => {
    let mounted = true

    async function loadSettings() {
      const { data, error } = await loadShopSettings()

      if (!mounted) return

      if (error) {
        setMessage('Unable to load settings: ' + error.message)
      } else {
        setForm(data)
        setSaved(data)
      }
    }

    loadSettings()

    return () => {
      mounted = false
    }
  }, [])

  useHideWhenDone(message, setMessage)
  useHideWhenDone(passwordMessage, setPasswordMessage)
  useHideWhenDone(userMessage, setUserMessage)

  // Call the secure Supabase Edge Function
  async function manageUsers(payload) {
    const { data, error } = await supabase.functions.invoke(
      'stockwise-manage-users',
      { body: payload }
    )

    if (error) {
      // Try to retrieve the actual server response.
      if (error.context instanceof Response) {
        try {
          const details = await error.context.clone().json()

          if (details?.message) {
            throw new Error(details.message)
          }

          throw new Error(JSON.stringify(details))
        } catch (readError) {
          if (
            readError instanceof Error &&
            readError.message !== error.message
          ) {
            throw readError
          }
        }
      }

      throw new Error(
        error.message || 'Unable to contact the user management service.'
      )
    }

    if (!data) {
      throw new Error('The server returned an empty response.')
    }

    if (!data.message) {
      throw new Error('Unexpected response from the user management service.')
    }

    return data
  }

  // Load all users
  async function loadUsers() {
    setUsersLoading(true)

    try {
      const result = await manageUsers({ action: 'list' })
      setUsers(result.users || [])
    } catch (error) {
      setUserMessage('Unable to load users: ' + error.message)
    } finally {
      setUsersLoading(false)
    }
  }

  useEffect(() => {
    if (online) loadUsers()
  }, [online])

  // Shop settings fields
  const change = event => {
    const { name, value } = event.target
    setForm(previous => ({ ...previous, [name]: value }))
  }

  // Password fields
  const changePasswordField = event => {
    const { name, value } = event.target
    setPasswords(previous => ({ ...previous, [name]: value }))
  }

  // Open another tab; what was typed stays, old messages go
  function openTab(view) {
    setTab(view)
    if (saved) setMessage('')
    setPasswordMessage('')
    if (!usersLoading && users.length > 0) setUserMessage('')
  }

  // Save the Shop Details tab
  function saveShop() {
    if (!form.shop_name?.trim()) {
      return setMessage('Enter the shop name.')
    }

    return saveSettings({
      shop_name: form.shop_name.trim(),
      shop_phone: form.shop_phone,
      shop_address: form.shop_address,
      receipt_footer: form.receipt_footer,
    })
  }

  // Save the Alert Limits tab
  function saveAlerts() {
    const low = Number(form.low_stock_limit)
    const days = Number(form.expiry_days)

    if (
      form.low_stock_limit === '' || form.expiry_days === '' ||
      ![low, days].every(n => Number.isInteger(n) && n >= 0)
    ) {
      return setMessage('Alert limits must be whole numbers, 0 or more.')
    }

    return saveSettings({ low_stock_limit: low, expiry_days: days })
  }

  async function saveSettings(values) {
    setBusy(true)
    setMessage('')

    const { error } = await supabase
      .from('app_settings')
      .update(values)
      .eq('id', 1)
      .select()
      .single()

    setBusy(false)

    if (error) {
      return setMessage('Unable to save: ' + error.message)
    }

    setMessage(done('Settings saved.'))
    setSaved({ ...saved, ...values })
    setForm(previous => ({ ...previous, ...values }))

    if (onSettingsSaved) {
      onSettingsSaved({ ...saved, ...values })
    }
  }

  // Change Administrator password
  async function changePassword() {
    const { current, next, confirm } = passwords

    if (!current) {
      return setPasswordMessage('Enter your current password.')
    }

    if (next.length < ADMIN_MIN) {
      return setPasswordMessage('Use at least 8 characters.')
    }

    if (next !== confirm) {
      return setPasswordMessage('The new passwords do not match.')
    }

    setBusy(true)
    setPasswordMessage('')

    const check = await supabase.auth.signInWithPassword({
      email: userEmail,
      password: isStaffEmail(userEmail) ? toStoredPassword(current) : current,
    })

    if (check.error) {
      setBusy(false)
      return setPasswordMessage(
        'The current password could not be confirmed: ' + check.error.message
      )
    }

    const { error } = await supabase.auth.updateUser({
      password: next,
    })

    setBusy(false)

    if (error) {
      return setPasswordMessage('Unable to change the password: ' + error.message)
    }

    setPasswords({
      current: '',
      next: '',
      confirm: '',
    })

    setPasswordMessage(done('Password changed successfully.'))
  }

  // Create new user
  async function createUser(event) {
    event.preventDefault()

    const username = newUser.username.trim().toLowerCase()

    if (!/^[a-z0-9._-]{3,30}$/.test(username)) {
      return setUserMessage(
        'Username must be 3–30 characters using letters, numbers, dots, underscores or hyphens.'
      )
    }

    const minLength = minLengthFor(newUser.role)

    if (newUser.password.length < minLength) {
      return setUserMessage(`Password must contain at least ${minLength} characters.`)
    }

    setUserBusy(true)
    setUserMessage('')

    try {
      const result = await manageUsers({
        action: 'create',
        username,
        password: toStoredPassword(newUser.password),
        role: newUser.role,
      })

      setNewUser({
        username: '',
        password: '',
        role: 'viewer',
      })

      setUserMessage(done(result.message || 'User created successfully.'))
      await loadUsers()
    } catch (error) {
      setUserMessage('Unable to create user: ' + error.message)
    } finally {
      setUserBusy(false)
    }
  }

  // Edit user
  function startEditing(user) {
    setEditingUser({
      user_id: user.user_id,
      username: user.username || '',
      role: user.role,
    })

    setUserMessage('')
  }

  // Save username or role
  async function saveUserChanges(event) {
    event.preventDefault()

    if (!editingUser) return

    const before = users.find(user => user.user_id === editingUser.user_id)
    const becomesAdmin = editingUser.role === 'administrator' && before?.role !== 'administrator'

    setUserBusy(true)
    setUserMessage('')

    try {
      const result = await manageUsers({
        action: 'update',
        user_id: editingUser.user_id,
        username: editingUser.username,
        role: editingUser.role,
      })

      setEditingUser(null)
      const updated = result.message || 'User updated successfully.'
      // The advice for a new Administrator stays until it is read
      setUserMessage(becomesAdmin
        ? `${updated} This user is now an Administrator: reset their password to at least ${ADMIN_MIN} characters.`
        : done(updated))
      await loadUsers()
    } catch (error) {
      setUserMessage('Unable to update user: ' + error.message)
    } finally {
      setUserBusy(false)
    }
  }

  // Reset password
  async function saveResetPassword(event) {
    event.preventDefault()

    if (!resetUser) return

    const minLength = minLengthFor(resetUser.role)

    if (resetPassword.length < minLength) {
      return setUserMessage(`New password must contain at least ${minLength} characters.`)
    }

    setUserBusy(true)
    setUserMessage('')

    try {
      const result = await manageUsers({
        action: 'reset_password',
        user_id: resetUser.user_id,
        password: toStoredPassword(resetPassword),
      })

      setResetUser(null)
      setResetPassword('')
      setUserMessage(done(result.message || 'Password reset successfully.'))
    } catch (error) {
      setUserMessage('Unable to reset password: ' + error.message)
    } finally {
      setUserBusy(false)
    }
  }

  // Activate or deactivate account
  async function toggleUser(user) {
    const action = user.is_active ? 'deactivate' : 'activate'

    if (!window.confirm(
      `Are you sure you want to ${action} ${user.username}?`
    )) {
      return
    }

    setUserBusy(true)
    setUserMessage('')

    try {
      const result = await manageUsers({
        action: 'set_active',
        user_id: user.user_id,
        is_active: !user.is_active,
      })

      setUserMessage(done(result.message || 'Account status updated.'))
      await loadUsers()
    } catch (error) {
      setUserMessage('Unable to change account status: ' + error.message)
    } finally {
      setUserBusy(false)
    }
  }

  // Delete account
  async function deleteUser(user) {
    if (!window.confirm(
      `Permanently delete the account "${user.username}"? This cannot be undone.`
    )) {
      return
    }

    setUserBusy(true)
    setUserMessage('')

    try {
      const result = await manageUsers({
        action: 'delete',
        user_id: user.user_id,
      })

      setUserMessage(done(result.message || 'User deleted successfully.'))
      await loadUsers()
    } catch (error) {
      setUserMessage('Unable to delete user: ' + error.message)
    } finally {
      setUserBusy(false)
    }
  }

  // Common shop settings field
  const field = (label, name, type = 'text') => (
    <label>
      {label}
      <input
        type={type}
        name={name}
        min={type === 'number' ? 0 : undefined}
        value={form[name] ?? ''}
        onChange={change}
      />
    </label>
  )

  // Common Administrator password field. "new-password" keeps the browser from
  // filling in the saved login, also for the current password.
  const passwordField = (label, name, autoComplete) => (
    <label>
      {label}
      <input
        type="password"
        name={name}
        autoComplete={autoComplete}
        value={passwords[name]}
        onChange={changePasswordField}
      />
    </label>
  )

  return (
    <section className="settings">
      {!online && (
        <p className="settings-offline" role="status">
          There is no internet. Shop details, alert limits, users and passwords can only be changed when it is back.
        </p>
      )}

      <nav className="page-tabs" aria-label="Settings">
        {SETTINGS_TABS.map(item => (
          <button
            key={item.view}
            type="button"
            aria-pressed={tab === item.view}
            onClick={() => openTab(item.view)}
          >
            {item.label}
          </button>
        ))}
      </nav>

      {!form && (tab === 'shop' || tab === 'alerts') && (
        <p>{textOf(message) || 'Loading settings...'}</p>
      )}

      {/* APPEARANCE */}
      {tab === 'appearance' && <div className="settings-box">
        <h3>Appearance</h3>
        <p>Saved on this device only. Printed receipts stay black on white.</p>

        <div className="theme-options">
          {['light', 'dark'].map(value => (
            <button
              key={value}
              type="button"
              aria-pressed={theme === value}
              onClick={() => onThemeChange(value)}
            >
              {value === 'light' ? 'Light' : 'Dark'}
            </button>
          ))}
        </div>

        <h4>Menu position</h4>
        <p>On phones the menu is always at the top.</p>

        <div className="theme-options">
          {['left', 'top'].map(value => (
            <button
              key={value}
              type="button"
              aria-pressed={menuPosition === value}
              onClick={() => onMenuPositionChange(value)}
            >
              {value === 'left' ? 'Left side' : 'Top'}
            </button>
          ))}
        </div>
      </div>}

      {tab === 'appearance' && <BackgroundSettings />}

      {tab === 'trail' && <MouseTrailSettings />}

      {/* SHOP DETAILS */}
      {tab === 'shop' && form && <div className="settings-box">
        <h3>Shop details for receipts</h3>

        {field('Shop name', 'shop_name')}
        {field('Phone', 'shop_phone', 'tel')}
        {field('Address', 'shop_address')}
        {field('Receipt footer message', 'receipt_footer')}

        <ActionButton kind="save" onClick={saveShop} disabled={busy}>
          Save shop details
        </ActionButton>

        {message && <p role="status">{textOf(message)}</p>}
      </div>}

      {/* ALERT SETTINGS */}
      {tab === 'alerts' && form && <div className="settings-box">
        <h3>Alert limits</h3>

        {field('Low stock when quantity is at or below', 'low_stock_limit', 'number')}
        {field('Warn this many days before expiry', 'expiry_days', 'number')}

        <ActionButton kind="save" onClick={saveAlerts} disabled={busy}>
          Save alert limits
        </ActionButton>

        {message && <p role="status">{textOf(message)}</p>}
      </div>}

      {/* ADMINISTRATOR PASSWORD */}
      {tab === 'password' && <div className="settings-box">
        <h3>Change your password</h3>

        {passwordField('Current password', 'current', 'new-password')}
        {passwordField('New password', 'next', 'new-password')}
        {passwordField('Confirm new password', 'confirm', 'new-password')}

        <ActionButton kind="save" onClick={changePassword} disabled={busy}>
          Change password
        </ActionButton>

        {passwordMessage && <p role="status">{textOf(passwordMessage)}</p>}
      </div>}

      {/* USER MANAGEMENT */}
      {tab === 'users' && <div className="settings-box user-management">
        <h3>User Management</h3>

        <p>
          Create and manage individual StockWise accounts.
          Staff members will sign in using their username and password.
        </p>

        <h4>Create New User</h4>

        <form onSubmit={createUser}>
          <label>
            Username
            <input
              type="text"
              name="new-staff-name"
              autoComplete="off"
              value={newUser.username}
              onChange={event =>
                setNewUser(previous => ({
                  ...previous,
                  username: event.target.value,
                }))
              }
              placeholder="e.g. shopworker01"
              minLength={3}
              maxLength={30}
              required
            />
          </label>

          <label>
            Password
            <input
              type="password"
              name="new-staff-password"
              // Stops the browser from filling in the saved login of the Administrator
              autoComplete="new-password"
              value={newUser.password}
              onChange={event =>
                setNewUser(previous => ({
                  ...previous,
                  password: event.target.value,
                }))
              }
              placeholder={`At least ${minLengthFor(newUser.role)} characters`}
              minLength={minLengthFor(newUser.role)}
              required
            />
          </label>

          <label>
            Role
            <select
              value={newUser.role}
              onChange={event =>
                setNewUser(previous => ({
                  ...previous,
                  role: event.target.value,
                }))
              }
            >
              <option value="viewer">Viewer</option>
              <option value="stock_operator">Stock Operator</option>
              <option value="administrator">Administrator</option>
            </select>
          </label>

          <ActionButton kind="addUser" type="submit" disabled={userBusy}>
            {userBusy ? 'Please wait...' : 'Create User'}
          </ActionButton>
        </form>

        <hr />

        <div className="user-list-heading">
          <h4>Existing Users</h4>

          <ActionButton kind="refresh" small
            onClick={() => {
              setUserMessage('')
              loadUsers()
            }}
            disabled={usersLoading || userBusy}
          >
            Refresh
          </ActionButton>
        </div>

        {usersLoading && <p>Loading users...</p>}

        {!usersLoading && users.length === 0 && (
          <p>No users found.</p>
        )}

        {!usersLoading && users.map(user => (
          <div className="managed-user" key={user.user_id}>
            <div className="managed-user-info">
              <strong>
                {user.username || 'Administrator email account'}
              </strong>

              <span>{roleLabel(user.role)}</span>

              <span className={user.is_active ? 'user-active' : 'user-inactive'}>
                {user.is_active ? 'Active' : 'Inactive'}
              </span>
            </div>

            <div className="managed-user-actions">
              <ActionButton kind="edit" small
                onClick={() => startEditing(user)}
                disabled={userBusy || !user.username}
              >
                Edit
              </ActionButton>

              <ActionButton kind="password" small
                onClick={() => {
                  setResetUser(user)
                  setResetPassword('')
                  setUserMessage('')
                }}
                disabled={userBusy || !user.username}
              >
                Reset Password
              </ActionButton>

              <ActionButton kind="power" small
                onClick={() => toggleUser(user)}
                disabled={userBusy || !user.username}
              >
                {user.is_active ? 'Deactivate' : 'Activate'}
              </ActionButton>

              <ActionButton kind="delete" small
                onClick={() => deleteUser(user)}
                disabled={userBusy || !user.username}
              >
                Delete
              </ActionButton>
            </div>

            {editingUser?.user_id === user.user_id && (
              <form onSubmit={saveUserChanges} className="user-edit-form">
                <h4>Edit User</h4>

                <label>
                  Username
                  <input
                    type="text"
                    autoComplete="off"
                    value={editingUser.username}
                    onChange={event =>
                      setEditingUser(previous => ({
                        ...previous,
                        username: event.target.value,
                      }))
                    }
                    minLength={3}
                    maxLength={30}
                    required
                  />
                </label>

                <label>
                  Role
                  <select
                    value={editingUser.role}
                    onChange={event =>
                      setEditingUser(previous => ({
                        ...previous,
                        role: event.target.value,
                      }))
                    }
                  >
                    {ROLE_OPTIONS.map(role => (
                      <option key={role.value} value={role.value}>
                        {role.label}
                      </option>
                    ))}
                  </select>
                </label>

                <ActionButton kind="save" type="submit" disabled={userBusy}>
                  Save Changes
                </ActionButton>

                <ActionButton kind="cancel"
                  onClick={() => setEditingUser(null)}
                  disabled={userBusy}
                >
                  Cancel
                </ActionButton>
              </form>
            )}

            {resetUser?.user_id === user.user_id && (
              <form onSubmit={saveResetPassword} className="user-edit-form">
                <h4>Reset password for {user.username}</h4>

                <label>
                  New Password
                  <input
                    type="password"
                    autoComplete="new-password"
                    value={resetPassword}
                    onChange={event => setResetPassword(event.target.value)}
                    placeholder={`At least ${minLengthFor(user.role)} characters`}
                    minLength={minLengthFor(user.role)}
                    required
                  />
                </label>

                <ActionButton kind="save" type="submit" disabled={userBusy}>
                  Save New Password
                </ActionButton>

                <ActionButton kind="cancel"
                  onClick={() => setResetUser(null)}
                  disabled={userBusy}
                >
                  Cancel
                </ActionButton>
              </form>
            )}
          </div>
        ))}

        {userMessage && <p role="status">{textOf(userMessage)}</p>}
      </div>}
    </section>
  )
}

export default Settings
