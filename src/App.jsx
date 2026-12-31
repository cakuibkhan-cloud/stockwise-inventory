import { useState, useEffect, useRef } from 'react'
import ActionButton from './ActionButton'
import { supabase } from './supabase'
import {
  currentStock, loadRole, loadShopSettings, loadTable, movementNumber, save, signedIn, signedOut, startSession, useOffline
} from './offline'
import OfflineBar from './OfflineBar'
import './App.css'
import './responsive.css'
import './animations.css'
import Sidebar from './Sidebar'
import { ADMIN_ONLY, VIEW_ONLY } from './lockReasons'
import Reports from './Reports'
import Sales from './Sales'
import Returns from './Returns'
import LowStockAlerts from './LowStockAlerts'
import Customers from './Customers'
import Purchases from './Purchases'
import SalesHistory from './SalesHistory'
import Dashboard from './Dashboard'
import ItemTable from './ItemTable'
import { money } from './money'
import { expiryState, isNonSale } from './stockStatus'
import { printDocument, setShopDetails } from './receipt'
import { confirmPrices, hasPurchasePrice } from './productCost'
import { hasPacks, movementPack, movementQuantity, packSizeOf, packsText, receiptLine, stockText } from './packs'
import { isStaffEmail, toLoginEmail, toStoredPassword } from './staffLogin'
import Settings from './Settings'
import StaffSettings from './StaffSettings'
import AuthLayout from './AuthLayout'
import Expenses from './Expenses'
import ThemeToggle from './ThemeToggle'
import LanguageToggle from './LanguageToggle'
import { useTheme } from './theme'
import { useMenuPosition } from './menuPosition'
import { t, useLanguage } from './language'
import './language.css'
import './topMenu.css'

const NEW_CATEGORY = '__new__'
const roundPrice = value => Math.round(Number(value) * 100) / 100

// Reasons on the Stock Adjustments page. A count correction can go either way.
const COUNT_CORRECTION = 'Count correction'
const ADJUSTMENTS = [
  { reason: 'Damaged', label: 'Damaged (removes stock)', type: 'Stock Out' },
  { reason: 'Lost', label: 'Lost (removes stock)', type: 'Stock Out' },
  { reason: 'Own use', label: 'Own use (removes stock)', type: 'Stock Out' },
  { reason: 'Stock found', label: 'Stock found (adds stock)', type: 'Stock In' },
  { reason: COUNT_CORRECTION, label: 'Count correction (sets stock to your count)' }
]

function App() {
  const [theme, setTheme] = useTheme()
  const [menuPosition, setMenuPosition] = useMenuPosition()
  const [language, setLanguage] = useLanguage()
  const [activePage, setActivePage] = useState('Dashboard')
  const { online, version, entries: offlineEntries } = useOffline()
  const [shopSettings, setShopSettings] = useState(null)

  const LOW_STOCK_LIMIT = shopSettings?.low_stock_limit ?? 10
  const EXPIRY_DAYS = shopSettings?.expiry_days ?? 90

  function applySettings(data) {
    setShopDetails(data)
    setShopSettings(data)
  }

  async function loadSettings() {
    const { data, error } = await loadShopSettings()

    if (!error) applySettings(data)
    else console.error('Error loading shop settings:', error.message)
  }

  // Authentication and role states
  const [session, setSession] = useState(null)
  const [userRole, setUserRole] = useState(null)
  const [roleLoading, setRoleLoading] = useState(true)
  const [roleError, setRoleError] = useState('')
  const sessionUserId = useRef(null)
  const verifiedUserId = useRef(null)

  const [isResettingPassword, setIsResettingPassword] = useState(
    window.location.hash.includes('type=recovery')
  )
  const [newPassword, setNewPassword] = useState('')
  const [resetMessage, setResetMessage] = useState('')
  const [authLoading, setAuthLoading] = useState(true)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loginError, setLoginError] = useState('')
  const [loginLoading, setLoginLoading] = useState(false)
  const [loginMessage, setLoginMessage] = useState('')

  const isAdmin = userRole === 'administrator'
  const isOperator = userRole === 'stock_operator'
  const canOperate = isAdmin || isOperator

  // Get the current authentication session
  useEffect(() => {
    let mounted = true

    // Supabase repeats the sign-in event whenever the browser tab is opened
    // again. Only a different user resets the role, so open work is not lost.
    function applySession(newSession) {
      const userId = newSession?.user?.id ?? null

      if (userId !== sessionUserId.current) {
        sessionUserId.current = userId
        setUserRole(null)
        setRoleError('')
        setRoleLoading(Boolean(newSession))
      }

      setSession(newSession)
      setAuthLoading(false)
    }

    async function getInitialSession() {
      const newSession = await startSession()

      if (mounted) applySession(newSession)
    }

    getInitialSession()

    const {
      data: { subscription }
    } = supabase.auth.onAuthStateChange((event, newSession) => {
      if (event === 'PASSWORD_RECOVERY') {
        setIsResettingPassword(true)
      }

      // Without internet an old session can be missing here; startSession
      // decides then
      if (event === 'INITIAL_SESSION' && !newSession) return

      if (event === 'SIGNED_OUT') signedOut()

      applySession(newSession)
    })

    return () => {
      mounted = false
      subscription.unsubscribe()
    }
  }, [])

  // Load and verify the signed-in user's StockWise role
  useEffect(() => {
    let cancelled = false

    async function loadUserRole() {
      if (!session?.user?.id) {
        verifiedUserId.current = null
        setUserRole(null)
        setRoleError('')
        setRoleLoading(false)
        return
      }

      // A user who is already verified is checked again in the background
      const isRecheck = verifiedUserId.current === session.user.id

      if (!isRecheck) {
        setRoleLoading(true)
        setRoleError('')
        setUserRole(null)
      }

      const { data, error } = await loadRole(session.user.id)

      if (cancelled) return

      if (error) {
        console.error('Role loading error:', error.message)

        // Keep working if only the background check failed (e.g. no internet)
        if (isRecheck) return

        setRoleError(
          t('We could not verify your StockWise account permissions. Please sign out and try again.')
        )
        setRoleLoading(false)
        return
      }

      // Set again below only if the role is still valid
      verifiedUserId.current = null

      if (!data) {
        setUserRole(null)
        setRoleError(
          t('This account has not been assigned a StockWise role. Please contact the Administrator.')
        )
        setRoleLoading(false)
        return
      }

      if (!data.is_active) {
        setUserRole(null)
        setRoleError(
          t('This StockWise account is inactive. Please contact the Administrator.')
        )
        setRoleLoading(false)
        return
      }

      const allowedRoles = [
        'administrator',
        'stock_operator',
        'viewer'
      ]

      if (!allowedRoles.includes(data.role)) {
        setUserRole(null)
        setRoleError(
          t('This account has an unrecognized role. Please contact the Administrator.')
        )
        setRoleLoading(false)
        return
      }

      verifiedUserId.current = session.user.id
      await signedIn(session.user, data.role)
      if (cancelled) return

      setUserRole(data.role)
      setRoleLoading(false)
    }

    loadUserRole()

    return () => {
      cancelled = true
    }
    // Checked again when the internet is back
  }, [session, online])

  
  // Login function - supports Administrator email and staff username
  async function handleLogin(event) {
    event.preventDefault()
    setLoginError('')
    setLoginMessage('')
    setLoginLoading(true)

    try {
      const identifier = email.trim().toLowerCase()

      if (!identifier) {
        setLoginError(t('Please enter your email address or username.'))
        return
      }

      // Administrator uses their real email.
      // Staff use their username with the internal login domain.
      const loginEmail = toLoginEmail(identifier)
      const isStaff = isStaffEmail(loginEmail)

      let { error } = await supabase.auth.signInWithPassword({
        email: loginEmail,
        password: isStaff ? toStoredPassword(password) : password
      })

      // An older password of 6 or 7 characters may be saved exactly as typed
      if (error && isStaff && [6, 7].includes(password.length)) {
        ({ error } = await supabase.auth.signInWithPassword({ email: loginEmail, password }))
      }

      if (error) {
        setLoginError(t('Login failed:') + ' ' + error.message)
      }
    } catch (error) {
      setLoginError(
        error.message || t('An unexpected login error occurred.')
      )
    } finally {
      setLoginLoading(false)
    }
  }


  // Send a password reset email
  async function handleForgotPassword() {
    setLoginError('')
    setLoginMessage('')

    if (!email.trim()) {
      setLoginError(
        t('Enter your email address above first, then click Forgot password.')
      )
      return
    }

    const { error } = await supabase.auth.resetPasswordForEmail(
      email.trim(),
      {
        redirectTo: window.location.origin
      }
    )

    if (error) {
      setLoginError(error.message)
      return
    }

    setLoginMessage(
      t('Password reset link sent. Check your email, including the spam folder.')
    )
  }

  async function handlePasswordReset(event) {
    event.preventDefault()
    setResetMessage('')

    if (session && !isAdmin) {
      setResetMessage(t('Only the Administrator can change passwords.'))
      return
    }

    if (newPassword.length < 6) {
      setResetMessage(t('Password must be at least 6 characters.'))
      return
    }

    const { error } = await supabase.auth.updateUser({
      password: newPassword
    })

    if (error) {
      setResetMessage(error.message)
      return
    }

    setResetMessage(t('Password updated successfully! You can now sign in.'))
    setNewPassword('')
    setIsResettingPassword(false)
  }

  // Sign out function
  async function handleLogout() {
    if (!online) {
      alert(t('There is no internet. You could not sign in again before it is back, so please sign out later.'))
      return
    }

    const waiting = offlineEntries.length

    if (waiting > 0 && !window.confirm(
      t('Entries that are not saved in the database yet: {n}. They stay on this computer until you sign in here again. Sign out now?', { n: waiting })
    )) return

    const { error } = await supabase.auth.signOut()

    if (error) {
      alert(error.message)
    }
  }

  // Product inventory
  const [products, setProducts] = useState([])

  // Every role sees purchase prices, also a Viewer; only the Administrator sees profit
  const showCost = hasPurchasePrice(products)
  const showProfit = isAdmin && hasPurchasePrice(products)

  // Packs can be used after pack_sizes.sql was run
  const canUsePacks = hasPacks(products)

  // Product form states
  const [packSize, setPackSize] = useState('')
  const [packPrice, setPackPrice] = useState('')
  const [packWholesalePrice, setPackWholesalePrice] = useState('')
  const [purchasePrice, setPurchasePrice] = useState('')
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [originalQuantity, setOriginalQuantity] = useState(0)
  const [name, setName] = useState('')
  const [category, setCategory] = useState('')
  const [quantity, setQuantity] = useState('')
  const [price, setPrice] = useState('')
  const [wholesalePrice, setWholesalePrice] = useState('')
  const [newProductCategory, setNewProductCategory] = useState('')
  const [batchNo, setBatchNo] = useState('')
  const [expiryDate, setExpiryDate] = useState('')
  const [searchTerm, setSearchTerm] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')

  // Category management
  const [categories, setCategories] = useState([])
  const [newCategory, setNewCategory] = useState('')
  const [editingCategory, setEditingCategory] = useState(null)
  const [editingCategoryName, setEditingCategoryName] = useState('')

  // Stock adjustment form states
  const [selectedProduct, setSelectedProduct] = useState('')
  const [adjustmentReason, setAdjustmentReason] = useState('')
  const [adjustmentQuantity, setAdjustmentQuantity] = useState('')
  const [adjustmentNote, setAdjustmentNote] = useState('')
  const [adjusting, setAdjusting] = useState(false)

  // Product chosen with a Restock button, opened on the Purchases page
  const [restock, setRestock] = useState({ productId: '', request: 0 })

  // Stock movement history and related data
  const [stockMovements, setStockMovements] = useState([])
  const [receiptSelection, setReceiptSelection] = useState([])
  const [customers, setCustomers] = useState([])
  const [payments, setPayments] = useState([])
  const [suppliers, setSuppliers] = useState([])
  const [expenses, setExpenses] = useState([])
  const [expensesError, setExpensesError] = useState(null)

  // Load products from Supabase
  async function loadProducts() {
    const { data, error } = await loadTable('products', 'created_at', false)

    if (error) {
      console.error('Error loading products:', error.message)
      alert(t('Unable to load products:') + ' ' + error.message)
    } else {
      setProducts(data || [])
    }
  }

  // Load categories from Supabase
  async function loadCategories() {
    const { data, error } = await loadTable('categories', 'created_at', true)

    if (error) {
      console.error('Error loading categories:', error.message)
      alert(t('Unable to load categories:') + ' ' + error.message)
    } else {
      setCategories(data || [])
    }
  }

  // Load stock movements from Supabase
  async function loadStockMovements() {
    const { data, error } = await loadTable('stock_movements', 'created_at', false)

    if (error) {
      console.error('Error loading stock movements:', error.message)
      alert(t('Unable to load stock movements:') + ' ' + error.message)
    } else {
      setStockMovements(data || [])
    }
  }

  // Load customers from Supabase
  async function loadCustomers() {
    const { data, error } = await loadTable('customers', 'name', true)

    if (error) {
      alert(t('Unable to load customers:') + ' ' + error.message)
    } else {
      setCustomers(data || [])
    }
  }

  // Load customer payments from Supabase
  async function loadPayments() {
    const { data, error } = await loadTable('payments', 'created_at', false)

    if (error) {
      alert(t('Unable to load payments:') + ' ' + error.message)
    } else {
      setPayments(data || [])
    }
  }

  // Load suppliers from Supabase
  async function loadSuppliers() {
    const { data, error } = await loadTable('suppliers', 'name', true)

    if (error) {
      alert(t('Unable to load suppliers:') + ' ' + error.message)
    } else {
      setSuppliers(data || [])
    }
  }

  // Load shop expenses. A problem is shown on the Expenses page only, so the
  // rest of the app keeps working before expenses.sql has been run.
  async function loadExpenses() {
    const { data, error } = await loadTable('expenses', 'expense_date', false)

    setExpensesError(error)
    if (!error) setExpenses(data || [])
  }

  // Load shop settings
  useEffect(() => {
    if (session && userRole && !roleLoading) {
      loadSettings()
    }
  }, [session, userRole, roleLoading, version])

  // A page starts at its top, also when the last one was scrolled down
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [activePage])

  // Load business data only after the user's role is verified
  useEffect(() => {
    if (!session || !userRole || roleLoading) {
      setProducts([])
      setCategories([])
      setStockMovements([])
      setCustomers([])
      setPayments([])
      setSuppliers([])
      setExpenses([])
      setExpensesError(null)
      return
    }

    loadProducts()
    loadCategories()
    loadStockMovements()
    loadCustomers()
    loadPayments()
    loadSuppliers()
    if (canOperate) loadExpenses()
  }, [session, userRole, roleLoading, version])

  function resetForm() {
    setName('')
    setCategory('')
    setQuantity('')
    setPrice('')
    setPurchasePrice('')
    setWholesalePrice('')
    setPackSize('')
    setPackPrice('')
    setPackWholesalePrice('')
    setNewProductCategory('')
    setBatchNo('')
    setExpiryDate('')
    setEditingId(null)
    setShowForm(false)
  }

  // Fill the form with a product's details for editing
  function editProduct(product) {
    if (!canOperate) return

    setEditingId(product.id)
    setName(product.name)
    setCategory(product.category)
    setQuantity(product.quantity)
    setOriginalQuantity(product.quantity)
    setPrice(product.price)
    setPurchasePrice(product.purchase_price == null ? '' : roundPrice(product.purchase_price))
    setWholesalePrice(product.wholesale_price ?? '')
    setPackSize(product.pack_size ?? '')
    setPackPrice(product.pack_price ?? '')
    setPackWholesalePrice(product.pack_wholesale_price ?? '')
    setBatchNo(product.batch_no || '')
    setExpiryDate(product.expiry_date || '')
    setShowForm(true)
    setActivePage('Products')
  }

  // Delete a product from Supabase
  async function deleteProduct(product) {
    if (!isAdmin) {
      alert(t('Only the Administrator can delete products.'))
      return
    }

    const confirmDelete = window.confirm(
      t('Are you sure you want to delete {name}?', { name: product.name })
    )

    if (!confirmDelete) return

    const { error } = await save.remove('products', { id: product.id })

    if (error) {
      alert(t('Unable to delete product:') + ' ' + error.message)
      return
    }

    await loadProducts()
  }

  // Add or update product in Supabase
  async function addProduct(event) {
    event.preventDefault()

    if (!canOperate) {
      alert(t('You do not have permission to save products.'))
      return
    }

    let categoryName = category.trim()

    // Create the new category first if "New Category" was chosen
    if (category === NEW_CATEGORY) {
      categoryName = newProductCategory.trim()

      if (!categoryName) {
        alert(t('Please enter the new category name.'))
        return
      }

      const existing = categories.find(
        item => item.name.toLowerCase() === categoryName.toLowerCase()
      )

      if (existing) {
        categoryName = existing.name
      } else {
        const { error: categoryError } = await save.insert('categories', { name: categoryName })

        if (categoryError) {
          alert(t('Unable to save category:') + ' ' + categoryError.message)
          return
        }

        await loadCategories()
      }
    }

    if (!name.trim() || !categoryName || quantity === '' || price === '') {
      return
    }

    if (showCost && !confirmPrices(purchasePrice, price, wholesalePrice)) return

    // A unit out of a pack can cost Rs. 26.6666...; the form shows 26.67. Keep
    // the exact price when it was not changed.
    const savedCost = products.find(product => product.id === editingId)?.purchase_price
    const exactCost = purchasePrice === '' ? null
      : savedCost != null && roundPrice(savedCost) === Number(purchasePrice) ? Number(savedCost)
        : Number(purchasePrice)
    const unitsInPack = Number(packSize) || 0

    if (showCost && unitsInPack > 0 && exactCost !== null && !confirmPrices(
      roundPrice(exactCost * unitsInPack), packPrice, packWholesalePrice, true
    )) return

    const productData = {
      name: name.trim(),
      category: categoryName,
      price: Number(price),
      wholesale_price: wholesalePrice === '' ? null : Number(wholesalePrice),
      batch_no: batchNo.trim() || null,
      expiry_date: expiryDate || null
    }

    if (showCost && (purchasePrice !== '' || editingId !== null)) {
      productData.purchase_price = exactCost
    }

    if (canUsePacks && (unitsInPack > 0 || editingId !== null)) {
      const priceOrNull = value => unitsInPack === 0 || value === '' ? null : Number(value)

      productData.pack_size = unitsInPack || null
      productData.pack_price = priceOrNull(packPrice)
      productData.pack_wholesale_price = priceOrNull(packWholesalePrice)
    }

    let error

    if (editingId !== null) {
      const result = await save.update('products', { id: editingId }, productData)

      error = result.error

      // A changed quantity is saved as a stock correction, so it appears in
      // the history and does not undo sales made while the form was open
      const change = Number(quantity) - originalQuantity

      if (!error && change !== 0) {
        const { error: stockError } = await save.run('stockwise_record_movement', {
          p_product_id: editingId,
          p_type: change > 0 ? 'Stock In' : 'Stock Out',
          p_quantity: Math.abs(change),
          p_unit_price: change > 0 ? null : 0,
          p_reason: 'Stock correction'
        })

        if (stockError) {
          alert(t('The product details were saved, but the quantity was not changed:') + ' ' + stockError.message)
          await loadProducts()
          resetForm()
          return
        }
      }
    } else {
      const result = await save.insert('products', { ...productData, quantity: Number(quantity) })

      error = result.error
    }

    if (error) {
      alert(t('Unable to save product:') + ' ' + error.message)
      return
    }

    await loadProducts()
    if (editingId !== null) await loadStockMovements()
    resetForm()
  }

  // Record a stock adjustment (sales and purchases have their own pages)
  async function recordAdjustment(event) {
    event.preventDefault()

    if (!canOperate) {
      alert(t('You do not have permission to adjust stock.'))
      return
    }

    const product = products.find(item => item.id === Number(selectedProduct))
    const adjustment = ADJUSTMENTS.find(item => item.reason === adjustmentReason)
    const isCount = adjustmentReason === COUNT_CORRECTION
    const amount = Number(adjustmentQuantity)

    if (!product || !adjustment || adjustmentQuantity === '' ||
        !Number.isInteger(amount) || amount < (isCount ? 0 : 1)) {
      alert(t('Please select a product and a reason, and enter a valid whole number.'))
      return
    }

    setAdjusting(true)

    let type = adjustment.type
    let quantity = amount

    if (isCount) {
      // Compare the count with the newest quantity, not the one on the screen
      const { data: stockNow, error } = await currentStock(product.id)

      if (error) {
        alert(t('Unable to check the current stock:') + ' ' + error.message)
        setAdjusting(false)
        return
      }

      const change = amount - stockNow

      if (change === 0) {
        alert(t('The stock is already {n}. Nothing needs to change.', { n: amount }))
        await loadProducts()
        setAdjusting(false)
        return
      }

      type = change > 0 ? 'Stock In' : 'Stock Out'
      quantity = Math.abs(change)
    }

    const note = adjustmentNote.trim()

    // Stock removed here is not a sale: price 0 and no sale type
    const { error } = await save.run('stockwise_record_movement', {
      p_product_id: product.id,
      p_type: type,
      p_quantity: quantity,
      p_unit_price: type === 'Stock Out' ? 0 : null,
      p_reason: adjustmentReason + (note ? ': ' + note : '')
    })

    if (error) {
      alert(t('The adjustment was not saved:') + ' ' + error.message)
      await loadProducts()
      setAdjusting(false)
      return
    }

    await loadProducts()
    await loadStockMovements()

    setSelectedProduct('')
    setAdjustmentReason('')
    setAdjustmentQuantity('')
    setAdjustmentNote('')
    setAdjusting(false)
  }

  // Add a new category
  async function addCategory() {
    if (!canOperate) {
      alert(t('You do not have permission to add categories.'))
      return
    }

    const categoryName = newCategory.trim()

    if (!categoryName) {
      alert(t('Please enter a category name.'))
      return
    }

    const alreadyExists = categories.some(
      category => category.name.toLowerCase() === categoryName.toLowerCase()
    )

    if (alreadyExists) {
      alert(t('This category already exists.'))
      return
    }

    const { error } = await save.insert('categories', { name: categoryName })

    if (error) {
      alert(t('Unable to save category:') + ' ' + error.message)
      return
    }

    await loadCategories()
    setNewCategory('')
  }

  // Tick or untick a Stock Out row for the receipt
  function toggleReceiptSelection(id) {
    setReceiptSelection(current =>
      current.includes(id)
        ? current.filter(item => item !== id)
        : [...current, id]
    )
  }

  // Print a separate receipt for selected rows of one type
  function printSelected(type) {
    const selected = stockMovements
      .filter(movement => receiptSelection.includes(movement.id) && movement.type === type)
      .sort((a, b) => new Date(a.created_at) - new Date(b.created_at))

    if (selected.length === 0) {
      alert(t('Tick at least one {type} row first.', { type: t(type) }))
      return
    }

    const isSale = type === 'Stock Out'

    const lines = selected.map(movement => {
      const product = products.find(item => item.id === movement.product_id)
      const unitPrice = Number(movement.unit_price ?? (product ? product.price : 0))

      return receiptLine(
        product ? product.name : 'Deleted product',
        movement.quantity, unitPrice, movementPack(movement)
      )
    })

    const customerNames = [...new Set(
      selected.map(movement => movement.customer_name).filter(Boolean)
    )]

    const printed = printDocument({
      title: isSale ? 'Sale Receipt' : 'Stock In Receipt',
      number: movementNumber(isSale ? 'R-' : 'SI-', selected.map(movement => movement.id)),
      date: new Date(selected[selected.length - 1].created_at).toLocaleString('en-GB'),
      partyLabel: 'Customer',
      partyNames: customerNames,
      lines,
      showPrices: isSale
    })

    if (printed) {
      setReceiptSelection(current =>
        current.filter(id => !selected.some(movement => movement.id === id))
      )
    }
  }

  const selectedSaleCount = stockMovements.filter(
    movement => receiptSelection.includes(movement.id) && movement.type === 'Stock Out'
  ).length

  const selectedStockInCount = stockMovements.filter(
    movement => receiptSelection.includes(movement.id) && movement.type === 'Stock In'
  ).length

  // Start editing a category
  function startEditCategory(item) {
    if (!canOperate) return

    setEditingCategory(item.id)
    setEditingCategoryName(item.name)
  }

  function cancelEditCategory() {
    setEditingCategory(null)
    setEditingCategoryName('')
  }

  // Rename a category and update products using it
  async function saveCategory(item) {
    if (!canOperate) {
      alert(t('You do not have permission to edit categories.'))
      return
    }

    const newName = editingCategoryName.trim()

    if (!newName) {
      alert(t('Please enter a category name.'))
      return
    }

    if (newName === item.name) {
      cancelEditCategory()
      return
    }

    const alreadyExists = categories.some(
      other => other.id !== item.id && other.name.toLowerCase() === newName.toLowerCase()
    )

    if (alreadyExists) {
      alert(t('This category already exists.'))
      return
    }

    const { error } = await save.update('categories', { id: item.id }, { name: newName })

    if (error) {
      alert(t('Unable to rename category:') + ' ' + error.message)
      return
    }

    const { error: productError } = await save.update('products', { category: item.name }, { category: newName })

    if (productError) {
      alert(t('Category renamed, but its products could not be updated:') + ' ' + productError.message)
    }

    await loadCategories()
    await loadProducts()
    cancelEditCategory()
  }

  // Delete a category
  async function deleteCategory(item) {
    if (!isAdmin) {
      alert(t('Only the Administrator can delete categories.'))
      return
    }

    const productsUsingCategory = products.filter(
      product => product.category === item.name
    ).length

    if (productsUsingCategory > 0) {
      alert(
        t('Cannot delete "{name}" because {n} product(s) use it. Change those products to another category first.', {
          name: item.name, n: productsUsingCategory
        })
      )
      return
    }

    const confirmDelete = window.confirm(
      t('Are you sure you want to delete the category "{name}"?', { name: item.name })
    )

    if (!confirmDelete) return

    const { error } = await save.remove('categories', { id: item.id })

    if (error) {
      alert(t('Unable to delete category:') + ' ' + error.message)
      return
    }

    await loadCategories()
  }

  const filteredProducts = products.filter(product => {
    const matchesSearch =
      product.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      product.category.toLowerCase().includes(searchTerm.toLowerCase())

    if (!matchesSearch) return false

    if (statusFilter === 'low') {
      return product.quantity > 0 && product.quantity <= LOW_STOCK_LIMIT
    }

    if (statusFilter === 'out') return product.quantity <= 0

    if (statusFilter === 'expired') {
      return product.quantity > 0 && expiryState(product, EXPIRY_DAYS) === 'expired'
    }

    if (statusFilter === 'soon') {
      return product.quantity > 0 && expiryState(product, EXPIRY_DAYS) === 'soon'
    }

    return true
  })

  // Why this role may not use something. Empty means allowed.
  const operateLock = canOperate ? '' : VIEW_ONLY
  const adminLock = isAdmin ? '' : ADMIN_ONLY

  const menuItems = [
    'Dashboard',
    'Products',
    'Categories',
    'Sales',
    'Sales History',
    'Returns',
    'Customers',
    'Purchases',
    'Expenses',
    'Stock Adjustments',
    'Reports',
    'Settings'
  ]

  // Everyone sees all pages in the menu; these cannot be opened by every role
  const pageLocks = {
    Sales: operateLock,
    Returns: operateLock,
    Expenses: operateLock
  }

  const authTheme = { theme, onThemeChange: setTheme, language, onLanguageChange: setLanguage }

  // Authentication loading screen
  if (authLoading) {
    return <AuthLayout {...authTheme} title={t('One moment')} text={t('Checking your login...')} />
  }

  // Password reset screen. Only an Administrator may use the emailed link;
  // staff passwords are changed by the Administrator in Settings.
  if (isResettingPassword && session && roleLoading) {
    return <AuthLayout {...authTheme} title={t('One moment')} text={t('Checking your account permissions...')} />
  }

  if (isResettingPassword && session && !isAdmin) {
    return (
      <AuthLayout
        {...authTheme}
        title={t('Password not changed')}
        text={roleError || t('Only the Administrator can change passwords. Please ask them to set a new one for you.')}
      >
        <button
          type="button"
          onClick={async () => {
            await handleLogout()
            setIsResettingPassword(false)
          }}
        >
          {t('Sign out')}
        </button>
      </AuthLayout>
    )
  }

  if (isResettingPassword) {
    return (
      <AuthLayout {...authTheme} title={t('Set a new password')} text={t('Enter your new password below.')}>
        <form onSubmit={handlePasswordReset}>
          <label>
            {t('New password')}
            <input
              type="password"
              value={newPassword}
              onChange={event => setNewPassword(event.target.value)}
              autoComplete="new-password"
              minLength={6}
              required
            />
          </label>

          {resetMessage && <p className="auth-error" role="alert">{resetMessage}</p>}

          <button type="submit">{t('Update password')}</button>
        </form>
      </AuthLayout>
    )
  }

  // Login screen
  if (!session) {
    return (
      <AuthLayout {...authTheme} title={t('Sign in')} text={t('Use your email address or staff username.')}>
        <form onSubmit={handleLogin}>
          <label>
            {t('Email or username')}
            <input
              type="text"
              value={email}
              onChange={event => setEmail(event.target.value)}
              autoComplete="username"
              autoCapitalize="none"
              required
            />
          </label>

          <label>
            {t('Password')}
            <span className="auth-password">
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={event => setPassword(event.target.value)}
                autoComplete="current-password"
                aria-label={t('Password')}
                required
              />
              <button
                type="button"
                aria-label={showPassword ? t('Hide password') : t('Show password')}
                onClick={() => setShowPassword(current => !current)}
              >
                {showPassword ? t('Hide') : t('Show')}
              </button>
            </span>
          </label>

          {loginError && <p className="auth-error" role="alert">{loginError}</p>}
          {!online && <p className="auth-error" role="status">{t('There is no internet. You need it to sign in.')}</p>}
          {offlineEntries.length > 0 && (
            <p className="auth-error" role="status">
              {t('Entries that wait on this computer: {n}. They are saved when {email} signs in here.', {
                n: offlineEntries.length, email: [...new Set(offlineEntries.map(entry => entry.email))].join(', ')
              })}
            </p>
          )}
          {loginMessage && <p className="auth-success" role="status">{loginMessage}</p>}

          <button type="submit" disabled={loginLoading}>
            {loginLoading ? t('Signing in...') : t('Sign in')}
          </button>

          {email.includes('@') && (
            <button type="button" className="auth-link" onClick={handleForgotPassword}>
              {t('Forgot password?')}
            </button>
          )}
        </form>
      </AuthLayout>
    )
  }

  // Wait for the role check before showing the application
  if (roleLoading) {
    return <AuthLayout {...authTheme} title={t('One moment')} text={t('Checking your account permissions...')} />
  }

  // Account has no valid active role
  if (!userRole) {
    return (
      <AuthLayout
        {...authTheme}
        title={t('Access restricted')}
        text={roleError || t('Your account does not have access to StockWise.')}
      >
        <button type="button" onClick={handleLogout}>{t('Sign out')}</button>
      </AuthLayout>
    )
  }

  // Leave a page that this role is not allowed to use
  if (pageLocks[activePage]) {
    setActivePage('Dashboard')
  }

  // Main StockWise dashboard
  return (
    <div className="app">
      <Sidebar
        items={menuItems}
        locks={pageLocks}
        active={activePage}
        onSelect={item => {
          setActivePage(item)

          setRestock(current => ({ ...current, productId: '' }))

          if (item !== 'Products') resetForm()
        }}
      />

      <main className="main-content">
        <header>
          <div>
            <h1>{t(activePage)}</h1>
            <p>
              {activePage === 'Dashboard' && t('Welcome to your inventory overview.')}
              {activePage === 'Products' && t('Manage your products and inventory.')}
              {activePage === 'Categories' && t('Manage your product categories.')}
              {activePage === 'Reports' && t('Stock totals and sales reports.')}
              {activePage === 'Sales' && t('Sell items to a customer and print the receipt.')}
              {activePage === 'Sales History' && t('All invoices, with reprint.')}
              {activePage === 'Returns' && t('Return or exchange items from a past sale.')}
              {activePage === 'Customers' && t('Customer accounts, credit balances and payments.')}
              {activePage === 'Purchases' && t('Record stock bought from suppliers.')}
              {activePage === 'Expenses' && t('Rent, electricity, salaries and other shop bills.')}
              {activePage === 'Stock Adjustments' && t('Correct stock and review every stock change.')}
              {activePage === 'Settings' && (isAdmin ? t('Manage your shop settings and users.') : t('Choose your mouse trail.'))}
            </p>
            <small style={{ color: 'var(--muted)' }}>
              {t('Signed in as:')} {session?.user?.email} ({t(userRole.replace('_', ' '))})
            </small>
          </div>

          <div className="header-actions">
            <LanguageToggle language={language} onChange={setLanguage} />
            <ThemeToggle theme={theme} onChange={setTheme} />

            <LowStockAlerts
              onSeeAll={() => setActivePage('Products')}
              products={products}
              limit={LOW_STOCK_LIMIT}
              expiryDays={EXPIRY_DAYS}
              onRestock={canOperate ? product => {
                resetForm()
                setRestock(current => ({
                  productId: String(product.id),
                  request: current.request + 1
                }))
                setActivePage('Purchases')
              } : undefined}
            />

            <ActionButton kind="signOut" onClick={handleLogout}>
              {t('Sign Out')}
            </ActionButton>
          </div>
        </header>

        <OfflineBar isAdmin={isAdmin} userId={session.user.id} />

        <div key={activePage} className="animate-in">
          {activePage === 'Dashboard' && (
            <Dashboard
              products={products}
              stockMovements={stockMovements}
              payments={payments}
              customers={customers}
              lowStockLimit={LOW_STOCK_LIMIT}
              expiryDays={EXPIRY_DAYS}
              canOperate={canOperate}
              showProfit={showProfit}
              expenses={canOperate && !expensesError ? expenses : null}
              onOpen={page => {
                setActivePage(page)
                window.scrollTo(0, 0)
              }}
            />
          )}

          {activePage === 'Products' && (
            <>
              {canOperate && showForm && (
                <section className="products form-section tab-panel-enter">
                  <h2>{editingId !== null ? t('Edit Product') : t('Add New Product')}</h2>

                  <form className="labelled-form" onSubmit={addProduct}>
                    <label>
                      {t('Product name')}
  <input
                        type="text"
                        placeholder={t('Product Name')}
                        value={name}
                        onChange={event => setName(event.target.value)}
                        required
                      />
                    </label>

                    <label>
                      {t('Category')}
  <select
                        value={category}
                        onChange={event => setCategory(event.target.value)}
                        required
                      >
                        <option value="">{t('Select Category')}</option>
  
                        {category && category !== NEW_CATEGORY &&
                          !categories.some(item => item.name === category) && (
                            <option value={category}>{category}</option>
                        )}
  
                        {categories.map(item => (
                          <option key={item.id} value={item.name}>
                            {item.name}
                          </option>
                        ))}
  
                        <option value={NEW_CATEGORY}>{t('+ New Category')}</option>
                      </select>
                    </label>

                    {category === NEW_CATEGORY && (
                      <input
                        type="text"
                        placeholder={t('New category name')}
                        value={newProductCategory}
                        onChange={event => setNewProductCategory(event.target.value)}
                        required
                      />
                    )}

                    <label>
                      {t('Quantity')}
  <input
                        type="number"
                        placeholder={t('Quantity')}
                        min="0"
                        value={quantity}
                        onChange={event => setQuantity(event.target.value)}
                        required
                      />
                      {packSize !== '' && (
                        <small>
                          {t('Count single units, not packs')}
                          {Number(packSize) >= 2 && Number(quantity) > 0 &&
                            ': ' + packsText(Number(quantity), Number(packSize))}
                        </small>
                      )}
                    </label>

                    {canUsePacks && (
                      <label>
                        {t('Units in one pack')}
                        <input
                          type="number"
                          placeholder={t('Empty if not sold in packs')}
                          min="2"
                          step="1"
                          value={packSize}
                          onChange={event => setPackSize(event.target.value)}
                        />
                      </label>
                    )}

                    {showCost && (
                      <label>
                        {packSize !== '' ? t('Purchase price (one unit)') : t('Purchase price')}
                        <input
                          type="number"
                          placeholder={t('Rs. (what you pay for one)')}
                          min="0"
                          step="0.01"
                          value={purchasePrice}
                          onChange={event => setPurchasePrice(event.target.value)}
                        />
                      </label>
                    )}

                    <label>
                      {packSize !== '' ? t('Sale price of one unit (retail)') : t('Sale price (retail)')}
  <input
                        type="number"
                        placeholder="Rs."
                        min="0"
                        step="0.01"
                        value={price}
                        onChange={event => setPrice(event.target.value)}
                        required
                      />
                    </label>

                    <label>
                      {packSize !== '' ? t('Sale price of one unit (wholesale)') : t('Sale price (wholesale)')}
  <input
                        type="number"
                        placeholder={t('Rs. (optional)')}
                        min="0"
                        step="0.01"
                        value={wholesalePrice}
                        onChange={event => setWholesalePrice(event.target.value)}
                      />
                    </label>

                    {canUsePacks && packSize !== '' && [
                      ['Pack price (retail)', packPrice, setPackPrice],
                      ['Pack price (wholesale)', packWholesalePrice, setPackWholesalePrice]
                    ].map(([label, value, setValue]) => (
                      <label key={label}>
                        {t(label)}
                        <input
                          type="number"
                          placeholder={t('Rs. (empty: units × unit price)')}
                          min="0"
                          step="0.01"
                          value={value}
                          onChange={event => setValue(event.target.value)}
                        />
                      </label>
                    ))}

                    <label>
                      {t('Batch number')}
  <input
                        type="text"
                        placeholder={t('Batch No (optional)')}
                        value={batchNo}
                        onChange={event => setBatchNo(event.target.value)}
                      />
                    </label>

                    <label>
                      {t('Expiry date (optional)')}
  <input
                        type="date"
                        title={t('Expiry date (optional)')}
                        value={expiryDate}
                        onChange={event => setExpiryDate(event.target.value)}
                        style={{ color: 'var(--ink)', background: 'var(--surface)' }}
                      />
                    </label>

                    <div className="btn-row">
                      <ActionButton kind="save" type="submit">
                        {editingId !== null ? t('Update Product') : t('Save Product')}
                      </ActionButton>

                      <ActionButton kind="cancel" onClick={resetForm}>
                        {t('Cancel')}
                      </ActionButton>
                    </div>
                  </form>
                </section>
              )}

              <section className="products">
                <div className="list-head">
                  <h2>{t('Products Inventory')}</h2>
                  {!showForm && (
                    <ActionButton kind="add" locked={operateLock}
                      onClick={() => {
                        resetForm()
                        setShowForm(true)
                        window.scrollTo(0, 0)
                      }}
                    >
                      {t('Add Product')}
                    </ActionButton>
                  )}
                </div>

                <input
                  type="text"
                  placeholder={t('Search by product name or category...')}
                  value={searchTerm}
                  onChange={event => setSearchTerm(event.target.value)}
                  className="search-input"
                />

                <ItemTable
                  page="products"
                  className="many-columns"
                  head={
                    <div className="filter-pills">
                      <span
                        className="filter-indicator"
                        style={{
                          transform: `translateX(${['all', 'low', 'out', 'expired', 'soon'].indexOf(statusFilter) * 100}%)`
                        }}
                      />

                      {[
                        ['all', 'All'],
                        ['low', 'Low'],
                        ['out', 'Out'],
                        ['expired', 'Expired'],
                        ['soon', 'Expiring']
                      ].map(([value, label]) => (
                        <button
                          key={value}
                          type="button"
                          className={statusFilter === value ? 'active' : ''}
                          onClick={() => setStatusFilter(value)}
                        >
                          {t(label)}
                        </button>
                      ))}
                    </div>
                  }
                >
                  <table>
                    <thead>
                      <tr>
                        <th>{t('Product')}</th>
                        <th>{t('Category')}</th>
                        <th>{t('Quantity')}</th>
                        {showCost && <th>{t('Purchase Price')}</th>}
                        <th>{t('Sale Price Retail')}</th>
                        <th>{t('Sale Price Wholesale')}</th>
                        <th>{t('Batch / Expiry')}</th>
                        <th>{t('Value')}</th>
                        <th>{t('Status')}</th>
                        <th>{t('Actions')}</th>
                      </tr>
                    </thead>

                    <tbody>
                      {products.length === 0 ? (
                        <tr>
                          <td colSpan={showCost ? 10 : 9}>
                            {t('No products added yet.')}
                          </td>
                        </tr>
                      ) : filteredProducts.length === 0 ? (
                        <tr>
                          <td colSpan={showCost ? 10 : 9}>
                            {t('No matching products found.')}
                          </td>
                        </tr>
                      ) : (
                        filteredProducts.map(product => (
                          <tr key={product.id}>
                            <td>{product.name}</td>
                            <td>{product.category}</td>
                            <td>
                              {product.quantity}
                              {packSizeOf(product) > 0 && product.quantity > 0 && (
                                <small className="pack-note">{packsText(product.quantity, packSizeOf(product))}</small>
                              )}
                            </td>
                            {showCost && (
                              <td>
                                {product.purchase_price != null
                                  ? money(product.purchase_price)
                                  : '-'}
                              </td>
                            )}
                            <td>
                              {money(product.price)}
                              {packSizeOf(product) > 0 && product.pack_price != null && (
                                <small className="pack-note">
                                  {t('Pack of {size}', { size: product.pack_size })}: {money(product.pack_price)}
                                </small>
                              )}
                            </td>

                            <td>
                              {product.wholesale_price != null
                                ? money(product.wholesale_price)
                                : '-'}
                              {packSizeOf(product) > 0 && product.pack_wholesale_price != null && (
                                <small className="pack-note">
                                  {t('Pack of {size}', { size: product.pack_size })}: {money(product.pack_wholesale_price)}
                                </small>
                              )}
                            </td>

                            <td>
                              {product.batch_no && (
                                <div className="one-line">{t('Batch {batch}', { batch: product.batch_no })}</div>
                              )}
                              {product.expiry_date && (
                                <div className="one-line">
                                  {t('Exp {date}', { date: new Date(product.expiry_date).toLocaleDateString('en-GB') })}
                                </div>
                              )}
                              {!product.batch_no && !product.expiry_date && '-'}
                            </td>

                            <td>
                              {money(product.quantity * product.price)}
                            </td>

                            <td>
                              <div className="status-stack">
                                <span
                                  className={
                                    'badge ' +
                                    (product.quantity <= 0
                                      ? 'badge-grey'
                                      : product.quantity <= LOW_STOCK_LIMIT
                                        ? 'badge-amber'
                                        : 'badge-green')
                                  }
                                >
                                  {product.quantity <= 0
                                    ? t('Out of Stock')
                                    : product.quantity <= LOW_STOCK_LIMIT
                                      ? t('Low Stock')
                                      : t('In Stock')}
                                </span>

                                {expiryState(product, EXPIRY_DAYS) === 'expired' && (
                                  <span className="badge badge-red">
                                    <span className="badge-expired-dot" />
                                    {t('Expired')}
                                  </span>
                                )}

                                {expiryState(product, EXPIRY_DAYS) === 'soon' && (
                                  <span className="badge badge-amber badge-soon-glow">
                                    {t('Expiring soon')}
                                  </span>
                                )}
                              </div>
                            </td>

                            <td>
                              <div className="btn-row btn-stack">
                                <ActionButton kind="edit" small locked={operateLock}
                                  onClick={() => editProduct(product)}
                                  aria-label={t('Edit') + ' ' + product.name}
                                  title={t('Edit product')}
                                >
                                  {t('Edit')}
                                </ActionButton>

                                <ActionButton kind="delete" small locked={adminLock}
                                  onClick={() => deleteProduct(product)}
                                  aria-label={t('Delete') + ' ' + product.name}
                                  title={t('Delete product')}
                                >
                                  {t('Delete')}
                                </ActionButton>
                              </div>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </ItemTable>
              </section>
            </>
          )}

          {activePage === 'Stock Adjustments' && (
            <section className="products form-section">
              <h2>{t('Stock Adjustments')}</h2>
              <p>
                {t('For damage, loss, own use and count corrections. Use Sales for items you sell and Purchases for items you buy.')}
              </p>

              {canOperate && (
                products.length === 0 ? (
                  <p>{t('Please add a product before adjusting stock.')}</p>
                ) : (
                  <form onSubmit={recordAdjustment}>
                    <select
                      value={selectedProduct}
                      onChange={event => setSelectedProduct(event.target.value)}
                      required
                    >
                      <option value="">{t('Select Product')}</option>

                      {products.map(product => (
                        <option key={product.id} value={product.id}>
                          {t('{name} (Available: {stock})', { name: product.name, stock: stockText(product) })}
                        </option>
                      ))}
                    </select>

                    <select
                      aria-label={t('Reason')}
                      value={adjustmentReason}
                      onChange={event => setAdjustmentReason(event.target.value)}
                      required
                    >
                      <option value="">{t('Select Reason')}</option>
                      {ADJUSTMENTS.map(item => (
                        <option key={item.reason} value={item.reason}>{t(item.label)}</option>
                      ))}
                    </select>

                    <input
                      type="number"
                      placeholder={
                        t(adjustmentReason === COUNT_CORRECTION ? 'Quantity you counted' : 'Quantity') +
                        (packSizeOf(products.find(item => item.id === Number(selectedProduct))) > 0
                          ? ' ' + t('(single units, not packs)')
                          : '')
                      }
                      min={adjustmentReason === COUNT_CORRECTION ? '0' : '1'}
                      step="1"
                      value={adjustmentQuantity}
                      onChange={event => setAdjustmentQuantity(event.target.value)}
                      required
                    />

                    <input
                      type="text"
                      placeholder={t('Note (optional)')}
                      value={adjustmentNote}
                      onChange={event => setAdjustmentNote(event.target.value)}
                    />

                    <ActionButton kind="save" type="submit" disabled={adjusting}>
                      {adjusting ? t('Saving...') : t('Save Adjustment')}
                    </ActionButton>
                  </form>
                )
              )}

              {!canOperate && (
                <>
                  <p>{t('You have read-only access to stock movement history.')}</p>
                  <ActionButton kind="save" locked={operateLock}>{t('Save Adjustment')}</ActionButton>
                </>
              )}

              <h3>{t('Stock Movement History')}</h3>

              <ItemTable
                page="adjustments"
                className="many-columns"
                head={
                  <div className="btn-row">
                    <ActionButton kind="print"
                      onClick={() => printSelected('Stock Out')}
                      disabled={selectedSaleCount === 0}
                    >
                      {t('Print Sale Receipt')} ({selectedSaleCount})
                    </ActionButton>

                    <ActionButton kind="print"
                      onClick={() => printSelected('Stock In')}
                      disabled={selectedStockInCount === 0}
                    >
                      {t('Print Stock In Receipt')} ({selectedStockInCount})
                    </ActionButton>
                  </div>
                }
              >
                <table>
                  <thead>
                    <tr>
                      <th>{t('Receipt')}</th>
                      <th>{t('Date')}</th>
                      <th>{t('Product')}</th>
                      <th>{t('Movement')}</th>
                      <th>{t('Quantity')}</th>
                      <th>{t('Unit Price')}</th>
                      <th>{t('Sale Type')}</th>
                      <th>{t('Customer')}</th>
                      <th>{t('Recorded By')}</th>
                      <th>{t('Reason')}</th>
                    </tr>
                  </thead>

                  <tbody>
                    {stockMovements.length === 0 ? (
                      <tr>
                        <td colSpan="10">{t('No stock movements recorded yet.')}</td>
                      </tr>
                    ) : (
                      stockMovements.map(movement => (
                        <tr key={movement.id}>
                          <td>
                            {!isNonSale(movement) && (
                              <input
                                type="checkbox"
                                checked={receiptSelection.includes(movement.id)}
                                onChange={() => toggleReceiptSelection(movement.id)}
                                style={{ width: 'auto', padding: 0 }}
                              />
                            )}
                          </td>

                          <td>{new Date(movement.created_at).toLocaleString()}</td>

                          <td>
                            {products.find(product => product.id === movement.product_id)?.name
                              ?? t('Deleted product')}
                          </td>

                          <td>
                            {t(movement.type)}
                            {movement.type === 'Stock Out' && movement.sale_type
                              ? ' (' + t(movement.sale_type) + ')'
                              : ''}
                          </td>

                          <td>{movementQuantity(movement)}</td>

                          <td>
                            {movement.unit_price !== null && movement.unit_price !== undefined
                              ? money(movement.unit_price)
                              : '-'}
                          </td>

                          <td>{movement.sale_type ? t(movement.sale_type) : '-'}</td>
                          <td>{movement.customer_name || '-'}</td>
                          <td>
                            {movement.recorded_by
                              ? movement.recorded_by.split('@')[0]
                              : '-'}
                          </td>
                          <td>{t(movement.reason || '')}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </ItemTable>
            </section>
          )}

          {activePage === 'Categories' && (
            <section className="products form-section">
              <h2>{t('Categories Management')}</h2>

              {canOperate ? (
                <form
                  onSubmit={event => {
                    event.preventDefault()
                    addCategory()
                  }}
                >
                  <input
                    type="text"
                    placeholder={t('Enter category name')}
                    value={newCategory}
                    onChange={event => setNewCategory(event.target.value)}
                    required
                  />

                  <ActionButton kind="add" type="submit">{t('Add Category')}</ActionButton>
                </form>
              ) : (
                <ActionButton kind="add" locked={operateLock}>{t('Add Category')}</ActionButton>
              )}

              <ItemTable page="categories" head={<h3>{t('Available Categories')}</h3>}>
                <table>
                  <thead>
                    <tr>
                      <th>{t('Category Name')}</th>
                      <th>{t('Products')}</th>
                      <th>{t('Actions')}</th>
                    </tr>
                  </thead>

                  <tbody>
                    {categories.length === 0 ? (
                      <tr>
                        <td colSpan="3">
                          {t('No categories added yet.')}
                        </td>
                      </tr>
                    ) : (
                      categories.map(item => (
                        <tr key={item.id}>
                          <td>
                            {editingCategory === item.id ? (
                              <input
                                type="text"
                                value={editingCategoryName}
                                onChange={event => setEditingCategoryName(event.target.value)}
                                style={{
                                  padding: '10px',
                                  border: '1px solid var(--line-strong)',
                                  borderRadius: '8px',
                                  background: 'var(--surface)',
                                  color: 'var(--ink)',
                                  width: '100%'
                                }}
                              />
                            ) : (
                              item.name
                            )}
                          </td>

                          <td>
                            {products.filter(product => product.category === item.name).length}
                          </td>

                          <td>
                            {editingCategory === item.id ? (
                              <div className="btn-row">
                                <ActionButton kind="save" small
                                  onClick={() => saveCategory(item)}
                                >
                                  {t('Save')}
                                </ActionButton>

                                <ActionButton kind="cancel" small
                                  onClick={cancelEditCategory}
                                >
                                  {t('Cancel')}
                                </ActionButton>
                              </div>
                            ) : (
                              <div className="btn-row">
                                <ActionButton kind="edit" small locked={operateLock}
                                  onClick={() => startEditCategory(item)}
                                >
                                  {t('Edit')}
                                </ActionButton>

                                <ActionButton kind="delete" small locked={adminLock}
                                  onClick={() => deleteCategory(item)}
                                >
                                  {t('Delete')}
                                </ActionButton>
                              </div>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </ItemTable>
            </section>
          )}

          {activePage === 'Sales' && canOperate && (
            <Sales
              lowStockLimit={LOW_STOCK_LIMIT}
              products={products}
              customers={customers}
              onSaleSaved={async () => {
                await loadProducts()
                await loadStockMovements()
                await loadPayments()
              }}
            />
          )}

          {activePage === 'Sales History' && (
            <SalesHistory
              products={products}
              stockMovements={stockMovements}
              showProfit={showProfit}
              onRefresh={loadStockMovements}
            />
          )}

          {activePage === 'Returns' && canOperate && (
            <Returns
              products={products}
              stockMovements={stockMovements}
              onSaved={async () => {
                await loadProducts()
                await loadStockMovements()
              }}
            />
          )}

          {activePage === 'Customers' && (
            <Customers
              canOperate={canOperate}
              editLock={adminLock}
              customers={customers}
              payments={payments}
              stockMovements={stockMovements}
              products={products}
              userEmail={session?.user?.email}
              onSaved={async () => {
                await loadCustomers()
                await loadPayments()
              }}
            />
          )}

          {activePage === 'Purchases' && (
            <Purchases
              key={restock.request}
              initialProductId={restock.productId}
              canOperate={canOperate}
              products={products}
              suppliers={suppliers}
              stockMovements={stockMovements}
              onSaved={async () => {
                await loadProducts()
                await loadSuppliers()
                await loadStockMovements()
              }}
            />
          )}

          {activePage === 'Expenses' && canOperate && (
            <Expenses
              expenses={expenses}
              loadError={expensesError}
              deleteLock={adminLock}
              onSaved={loadExpenses}
            />
          )}

          {activePage === 'Reports' && (
            <Reports
              products={products}
              stockMovements={stockMovements}
              categories={categories}
              lowStockLimit={LOW_STOCK_LIMIT}
              expiryDays={EXPIRY_DAYS}
              showCost={showCost}
              showProfit={showProfit}
              expenses={canOperate && !expensesError ? expenses : null}
            />
          )}

          {activePage === 'Settings' && !isAdmin && <StaffSettings />}

          {activePage === 'Settings' && isAdmin && (
            <Settings
              userEmail={session?.user?.email}
              onSettingsSaved={applySettings}
              theme={theme}
              onThemeChange={setTheme}
              menuPosition={menuPosition}
              onMenuPositionChange={setMenuPosition}
            />
          )}
        </div>
      </main>
    </div>
  )
}

export default App