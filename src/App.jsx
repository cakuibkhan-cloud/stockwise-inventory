import { useState, useEffect } from 'react'
import { supabase } from './supabase'
import './App.css'
import './responsive.css'
import './animations.css'
import { MenuIcon, CardIcon } from './icons'
import Reports from './Reports'
import Sales from './Sales'
import Returns from './Returns'
import LowStockAlerts from './LowStockAlerts'
import Customers from './Customers'
import Purchases from './Purchases'
import SalesHistory from './SalesHistory'
import AlertBanner from './AlertBanner'
import BusinessCards from './BusinessCards'
import { expiryState } from './stockStatus'
import { printDocument } from './receipt'

const NEW_CATEGORY = '__new__'

// A product counts as low stock when its quantity is at or below this number
const LOW_STOCK_LIMIT = 10

function App() {
  const [activePage, setActivePage] = useState('Dashboard')

  // Authentication
  const [session, setSession] = useState(null)
  const [isResettingPassword, setIsResettingPassword] = useState(
    window.location.hash.includes('type=recovery')
  )
  const [newPassword, setNewPassword] = useState('')
  const [resetMessage, setResetMessage] = useState('')
  const [authLoading, setAuthLoading] = useState(true)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loginError, setLoginError] = useState('')
  const [loginLoading, setLoginLoading] = useState(false)
  const [loginMessage, setLoginMessage] = useState('')

  useEffect(() => {
    supabase.auth.getSession().then(({ data, error }) => {
      if (error) {
        console.error('Session error:', error.message)
      }

      setSession(data?.session ?? null)
      setAuthLoading(false)
    })

    const { data: { subscription } } =
      supabase.auth.onAuthStateChange((event, session) => {
        if (event === 'PASSWORD_RECOVERY') {
          setIsResettingPassword(true)
        }

        setSession(session)
        setAuthLoading(false)
      })

    return () => subscription.unsubscribe()
  }, [])

  // Login function
  async function handleLogin(event) {
    event.preventDefault()
    setLoginError('')
    setLoginLoading(true)

    const { error } = await supabase.auth.signInWithPassword({
      email,
      password
    })

    if (error) {
      setLoginError(error.message)
    }

    setLoginLoading(false)
  }

  // Send a password reset email
  async function handleForgotPassword() {
    setLoginError('')
    setLoginMessage('')

    if (!email.trim()) {
      setLoginError('Enter your email address above first, then click Forgot password.')
      return
    }

    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: window.location.origin
    })

    if (error) {
      setLoginError(error.message)
      return
    }

    setLoginMessage('Password reset link sent. Check your email, including the spam folder.')
  }

  async function handlePasswordReset(event) {
    event.preventDefault()
    setResetMessage('')

    if (newPassword.length < 6) {
      setResetMessage('Password must be at least 6 characters.')
      return
    }

    const { error } = await supabase.auth.updateUser({
      password: newPassword
    })

    if (error) {
      setResetMessage(error.message)
      return
    }

    setResetMessage('Password updated successfully! You can now sign in.')
    setNewPassword('')
    setIsResettingPassword(false)
  }

  // Sign out function
  async function handleLogout() {
    const { error } = await supabase.auth.signOut()

    if (error) {
      alert(error.message)
    }
  }

  // Product inventory
  const [products, setProducts] = useState([])
  const [productsLoading, setProductsLoading] = useState(true)

  // Product form states
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState(null)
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

  // Category management (stored in Supabase)
  const [categories, setCategories] = useState([])
  const [newCategory, setNewCategory] = useState('')
  const [editingCategory, setEditingCategory] = useState(null)
  const [editingCategoryName, setEditingCategoryName] = useState('')

  // Stock movement form states
  const [selectedProduct, setSelectedProduct] = useState('')
  const [movementType, setMovementType] = useState('Stock In')
  const [movementQuantity, setMovementQuantity] = useState('')
  const [movementReason, setMovementReason] = useState('')
  const [customerName, setCustomerName] = useState('')
  const [saleType, setSaleType] = useState('retail')

  // Stock movement history (stored in Supabase)
  const [stockMovements, setStockMovements] = useState([])
  const [receiptSelection, setReceiptSelection] = useState([])
  const [customers, setCustomers] = useState([])
  const [payments, setPayments] = useState([])
  const [suppliers, setSuppliers] = useState([])

  // Load products from Supabase
  async function loadProducts() {
    setProductsLoading(true)

    const { data, error } = await supabase
      .from('products')
      .select('*')
      .order('created_at', { ascending: false })

    if (error) {
      console.error('Error loading products:', error.message)
      alert('Unable to load products: ' + error.message)
    } else {
      setProducts(data)
    }

    setProductsLoading(false)
  }

  // Load categories from Supabase
  async function loadCategories() {
    const { data, error } = await supabase
      .from('categories')
      .select('*')
      .order('created_at', { ascending: true })

    if (error) {
      console.error('Error loading categories:', error.message)
      alert('Unable to load categories: ' + error.message)
    } else {
      setCategories(data)
    }
  }

  // Load stock movements from Supabase
  async function loadStockMovements() {
    const { data, error } = await supabase
      .from('stock_movements')
      .select('*')
      .order('created_at', { ascending: false })

    if (error) {
      console.error('Error loading stock movements:', error.message)
      alert('Unable to load stock movements: ' + error.message)
    } else {
      setStockMovements(data)
    }
  }

  // Load customers from Supabase
  async function loadCustomers() {
    const { data, error } = await supabase
      .from('customers')
      .select('*')
      .order('name', { ascending: true })

    if (error) {
      alert('Unable to load customers: ' + error.message)
    } else {
      setCustomers(data)
    }
  }

  // Load customer payments from Supabase
  async function loadPayments() {
    const { data, error } = await supabase
      .from('payments')
      .select('*')
      .order('created_at', { ascending: false })

    if (error) {
      alert('Unable to load payments: ' + error.message)
    } else {
      setPayments(data)
    }
  }

  // Load suppliers from Supabase
  async function loadSuppliers() {
    const { data, error } = await supabase
      .from('suppliers')
      .select('*')
      .order('name', { ascending: true })

    if (error) {
      alert('Unable to load suppliers: ' + error.message)
    } else {
      setSuppliers(data)
    }
  }

  // Load all data whenever a user session is available
  useEffect(() => {
    if (session) {
      loadProducts()
      loadCategories()
      loadStockMovements()
      loadCustomers()
      loadPayments()
      loadSuppliers()
    }
  }, [session])

  function resetForm() {
    setName('')
    setCategory('')
    setQuantity('')
    setPrice('')
    setWholesalePrice('')
    setNewProductCategory('')
    setBatchNo('')
    setExpiryDate('')
    setEditingId(null)
    setShowForm(false)
  }

  // Fill the form with a product's details for editing
  function editProduct(product) {
    setEditingId(product.id)
    setName(product.name)
    setCategory(product.category)
    setQuantity(product.quantity)
    setPrice(product.price)
    setWholesalePrice(product.wholesale_price ?? '')
    setBatchNo(product.batch_no || '')
    setExpiryDate(product.expiry_date || '')
    setShowForm(true)
    setActivePage('Products')
  }

  // Delete a product from Supabase
  async function deleteProduct(product) {
    const confirmDelete = window.confirm(
      `Are you sure you want to delete ${product.name}?`
    )

    if (!confirmDelete) return

    const { error } = await supabase
      .from('products')
      .delete()
      .eq('id', product.id)

    if (error) {
      alert('Unable to delete product: ' + error.message)
      return
    }

    await loadProducts()
  }

  // Add or update product in Supabase
  async function addProduct(event) {
    event.preventDefault()

    let categoryName = category.trim()

    // Create the new category first if "New Category" was chosen
    if (category === NEW_CATEGORY) {
      categoryName = newProductCategory.trim()

      if (!categoryName) {
        alert('Please enter the new category name.')
        return
      }

      const existing = categories.find(
        item => item.name.toLowerCase() === categoryName.toLowerCase()
      )

      if (existing) {
        categoryName = existing.name
      } else {
        const { error: categoryError } = await supabase
          .from('categories')
          .insert([{ name: categoryName }])

        if (categoryError) {
          alert('Unable to save category: ' + categoryError.message)
          return
        }

        await loadCategories()
      }
    }

    if (!name.trim() || !categoryName || quantity === '' || price === '') {
      return
    }

    const productData = {
      name: name.trim(),
      category: categoryName,
      quantity: Number(quantity),
      price: Number(price),
      wholesale_price: wholesalePrice === '' ? null : Number(wholesalePrice),
      batch_no: batchNo.trim() || null,
      expiry_date: expiryDate || null
    }

    let error

    if (editingId !== null) {
      const result = await supabase
        .from('products')
        .update(productData)
        .eq('id', editingId)

      error = result.error
    } else {
      const result = await supabase
        .from('products')
        .insert([productData])

      error = result.error
    }

    if (error) {
      alert('Unable to save product: ' + error.message)
      return
    }

    await loadProducts()
    resetForm()
  }

  // Record stock movement (updates product quantity and saves history in Supabase)
  async function recordStockMovement(event) {
    event.preventDefault()

    const product = products.find(item => item.id === Number(selectedProduct))
    const amount = Number(movementQuantity)

    if (!product || !Number.isFinite(amount) || amount <= 0) {
      alert('Please select a product and enter a valid quantity.')
      return
    }

    if (movementType === 'Stock Out' && amount > product.quantity) {
      alert('Not enough stock available!')
      return
    }

    if (movementType === 'Stock Out' && saleType === 'wholesale' && product.wholesale_price == null) {
      alert('This product has no wholesale price. Please set it on the Products page first.')
      return
    }

    const salePrice =
      saleType === 'wholesale'
        ? Number(product.wholesale_price)
        : product.price

    const updatedQuantity = movementType === 'Stock In'
      ? product.quantity + amount
      : product.quantity - amount

    const { error: updateError } = await supabase
      .from('products')
      .update({ quantity: updatedQuantity })
      .eq('id', product.id)

    if (updateError) {
      alert('Unable to update stock: ' + updateError.message)
      return
    }

    const { error: movementError } = await supabase
      .from('stock_movements')
      .insert([
        {
          product_id: product.id,
          type: movementType,
          quantity: amount,
          unit_price: movementType === 'Stock Out' ? salePrice : null,
          sale_type: movementType === 'Stock Out' ? saleType : null,
          customer_name: customerName.trim() || null,
          recorded_by: session?.user?.email || null,
          reason: movementReason.trim()
        }
      ])

    if (movementError) {
      alert('Stock was updated, but the history could not be saved: ' + movementError.message)
    }

    await loadProducts()
    await loadStockMovements()

    setMovementQuantity('')
    setMovementReason('')
    setCustomerName('')
    setSaleType('retail')
    setSelectedProduct('')
  }

  // Add a new category to Supabase
  async function addCategory() {
    const categoryName = newCategory.trim()

    if (!categoryName) {
      alert('Please enter a category name.')
      return
    }

    const alreadyExists = categories.some(
      category => category.name.toLowerCase() === categoryName.toLowerCase()
    )

    if (alreadyExists) {
      alert('This category already exists.')
      return
    }

    const { error } = await supabase
      .from('categories')
      .insert([{ name: categoryName }])

    if (error) {
      alert('Unable to save category: ' + error.message)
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

  // Print a separate receipt for the ticked rows of one type
  function printSelected(type) {
    const selected = stockMovements
      .filter(movement => receiptSelection.includes(movement.id) && movement.type === type)
      .sort((a, b) => new Date(a.created_at) - new Date(b.created_at))

    if (selected.length === 0) {
      alert('Tick at least one ' + type + ' row first.')
      return
    }

    const isSale = type === 'Stock Out'

    const lines = selected.map(movement => {
      const product = products.find(item => item.id === movement.product_id)
      const unitPrice = Number(movement.unit_price ?? (product ? product.price : 0))

      return {
        name: product ? product.name : 'Deleted product',
        quantity: movement.quantity,
        unitPrice,
        amount: movement.quantity * unitPrice
      }
    })

    const customerNames = [...new Set(
      selected.map(movement => movement.customer_name).filter(Boolean)
    )]

    const printed = printDocument({
      title: isSale ? 'Sale Receipt' : 'Stock In Receipt',
      number: (isSale ? 'R-' : 'SI-') + Math.max(...selected.map(movement => movement.id)),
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
    setEditingCategory(item.id)
    setEditingCategoryName(item.name)
  }

  function cancelEditCategory() {
    setEditingCategory(null)
    setEditingCategoryName('')
  }

  // Rename a category (also updates the products that use it)
  async function saveCategory(item) {
    const newName = editingCategoryName.trim()

    if (!newName) {
      alert('Please enter a category name.')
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
      alert('This category already exists.')
      return
    }

    const { error } = await supabase
      .from('categories')
      .update({ name: newName })
      .eq('id', item.id)

    if (error) {
      alert('Unable to rename category: ' + error.message)
      return
    }

    const { error: productError } = await supabase
      .from('products')
      .update({ category: newName })
      .eq('category', item.name)

    if (productError) {
      alert('Category renamed, but its products could not be updated: ' + productError.message)
    }

    await loadCategories()
    await loadProducts()
    cancelEditCategory()
  }

  // Delete a category (only when no product uses it)
  async function deleteCategory(item) {
    const productsUsingCategory = products.filter(
      product => product.category === item.name
    ).length

    if (productsUsingCategory > 0) {
      alert(
        `Cannot delete "${item.name}" because ${productsUsingCategory} product(s) use it. ` +
        'Change those products to another category first.'
      )
      return
    }

    const confirmDelete = window.confirm(
      `Are you sure you want to delete the category "${item.name}"?`
    )

    if (!confirmDelete) return

    const { error } = await supabase
      .from('categories')
      .delete()
      .eq('id', item.id)

    if (error) {
      alert('Unable to delete category: ' + error.message)
      return
    }

    await loadCategories()
  }

  // Today's summary for the Dashboard
  const todayKey = new Date().toLocaleDateString('en-CA')
  const isToday = dateString => new Date(dateString).toLocaleDateString('en-CA') === todayKey
  const movementValue = movement => movement.quantity * Number(movement.unit_price ?? 0)
  const sumValues = list => list.reduce((sum, movement) => sum + movementValue(movement), 0)

  const todaysMovements = stockMovements.filter(movement => isToday(movement.created_at))
  const todaySalesList = todaysMovements.filter(movement => movement.type === 'Stock Out')
  const todayReturnsList = todaysMovements.filter(movement => movement.type === 'Return')

  const todaySales = sumValues(todaySalesList)
  const todayReturns = sumValues(todayReturnsList)
  const todayCreditSales = sumValues(todaySalesList.filter(movement => movement.payment_type === 'Credit'))
  const todayCreditReturns = sumValues(todayReturnsList.filter(movement => movement.payment_type === 'Credit'))
  const todayPayments = payments
    .filter(payment => isToday(payment.created_at))
    .reduce((sum, payment) => sum + Number(payment.amount), 0)
  const todayCashCollected =
    (todaySales - todayCreditSales) - (todayReturns - todayCreditReturns) + todayPayments
  const negativeStockCount = products.filter(product => product.quantity < 0).length

  const totalProducts = products.length

  const stockValue = products.reduce(
    (total, product) => total + product.quantity * product.price,
    0
  )

  const lowStock = products.filter(
    product => product.quantity > 0 && product.quantity <= LOW_STOCK_LIMIT
  ).length

  const outOfStock = products.filter(product => product.quantity === 0).length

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
      return product.quantity > 0 && expiryState(product) === 'expired'
    }
    if (statusFilter === 'soon') {
      return product.quantity > 0 && expiryState(product) === 'soon'
    }

    return true
  })

  const menuItems = [
    'Dashboard',
    'Products',
    'Categories',
    'Sales',
    'Sales History',
    'Returns',
    'Customers',
    'Purchases',
    'Stock Management',
    'Reports',
    'Settings'
  ]

  // Authentication loading screen
  if (authLoading) {
    return (
      <div className="auth-screen">
        <div className="auth-card">
          <h2>StockWise</h2>
          <p>Checking your login...</p>
        </div>
      </div>
    )
  }

  // Password reset screen
  if (isResettingPassword) {
    return (
      <div className="auth-screen">
        <div className="auth-card">
          <h1>StockWise</h1>
          <h2>Set a New Password</h2>
          <p>Enter your new password below.</p>

          <form onSubmit={handlePasswordReset}>
            <input
              type="password"
              placeholder="New Password"
              value={newPassword}
              onChange={event => setNewPassword(event.target.value)}
              minLength={6}
              required
            />

            {resetMessage && (
              <p style={{ color: '#dc2626' }}>{resetMessage}</p>
            )}

            <button type="submit">
              Update Password
            </button>
          </form>
        </div>
      </div>
    )
  }

  // Login screen
  if (!session) {
    return (
      <div className="auth-screen">
        <div className="auth-card">
          <h1>StockWise</h1>
          <h2>Welcome Back</h2>
          <p>Sign in to access your inventory.</p>

          <form onSubmit={handleLogin}>
            <input
              type="email"
              placeholder="Email Address"
              value={email}
              onChange={event => setEmail(event.target.value)}
              required
            />

            <input
              type="password"
              placeholder="Password"
              value={password}
              onChange={event => setPassword(event.target.value)}
              required
            />

            {loginError && (
              <p style={{ color: '#dc2626' }}>{loginError}</p>
            )}

            {loginMessage && (
              <p style={{ color: '#16a34a' }}>{loginMessage}</p>
            )}

            <button type="submit" disabled={loginLoading}>
              {loginLoading ? 'Signing in...' : 'Sign In'}
            </button>

            <button
              type="button"
              onClick={handleForgotPassword}
              style={{ background: 'none', color: '#2563eb', padding: '10px 0' }}
            >
              Forgot password?
            </button>
          </form>
        </div>
      </div>
    )
  }

  // Main StockWise dashboard
  return (
    <div className="app">
      <aside className="sidebar">
        <h2>StockWise</h2>

        <nav>
          {menuItems.map(item => (
            <p
              key={item}
              className={activePage === item ? 'active' : ''}
              onClick={() => {
                setActivePage(item)
                if (item !== 'Products') resetForm()
              }}
            >
              <MenuIcon name={item} />
              {item}
            </p>
          ))}
        </nav>
      </aside>

      <main className="main-content">
        <header>
          <div>
            <h1>{activePage}</h1>
            <p>
              {activePage === 'Dashboard' && 'Welcome to your inventory overview.'}
              {activePage === 'Products' && 'Manage your products and inventory.'}
              {activePage === 'Categories' && 'Manage your product categories.'}
              {activePage === 'Reports' && 'Daily, weekly and monthly stock summaries.'}
              {activePage === 'Sales' && 'Sell items to a customer and print the receipt.'}
              {activePage === 'Sales History' && 'All invoices, with reprint.'}
              {activePage === 'Returns' && 'Return or exchange items from a past sale.'}
              {activePage === 'Customers' && 'Customer accounts, credit balances and payments.'}
              {activePage === 'Purchases' && 'Record stock bought from suppliers.'}
              {activePage === 'Stock Management' && 'Record and review stock movements.'}
              {!['Dashboard', 'Products', 'Categories', 'Stock Management', 'Reports', 'Sales', 'Sales History', 'Returns', 'Customers', 'Purchases'].includes(activePage) &&
                `${activePage} section is coming soon.`}
            </p>
          </div>

          {(activePage === 'Dashboard' || activePage === 'Products') && (
            <button
              onClick={() => {
                if (activePage === 'Dashboard') setActivePage('Products')
                if (showForm) resetForm()
                else {
                  resetForm()
                  setShowForm(true)
                }
              }}
            >
              {showForm ? 'Close Form' : '+ Add Product'}
            </button>
          )}

          <LowStockAlerts
            products={products}
            limit={LOW_STOCK_LIMIT}
            onRestock={product => {
              resetForm()
              setActivePage('Stock Management')
              setSelectedProduct(String(product.id))
              setMovementType('Stock In')
            }}
          />

          <button type="button" onClick={handleLogout}>
            Sign Out
          </button>
        </header>

        <AlertBanner products={products} limit={LOW_STOCK_LIMIT} />

        <div key={activePage} className="animate-in">
          {activePage === 'Dashboard' && (
            <>
              <section className="stats">
                <div className="stat-card">
                  <CardIcon title="Total Products" />
                  <h3>Total Products</h3>
                  <h2>{totalProducts}</h2>
                </div>
                <div className="stat-card">
                  <CardIcon title="Total Stock Value" />
                  <h3>Total Stock Value</h3>
                  <h2>Rs. {stockValue.toLocaleString('en-PK')}</h2>
                </div>
                <div className="stat-card">
                  <CardIcon title="Low Stock Items" />
                  <h3>Low Stock Items</h3>
                  <h2>{lowStock}</h2>
                </div>
                <div className="stat-card">
                  <CardIcon title="Out of Stock" />
                  <h3>Out of Stock</h3>
                  <h2>{outOfStock}</h2>
                </div>
              </section>

              <h3 style={{ margin: '10px 0 15px' }}>Today</h3>
              <section className="stats">
                <div className="stat-card">
                  <CardIcon title="Sales" />
                  <h3>Sales</h3>
                  <h2>Rs. {todaySales.toLocaleString('en-PK')}</h2>
                </div>
                <div className="stat-card">
                  <CardIcon title="Returns" />
                  <h3>Returns</h3>
                  <h2>Rs. {todayReturns.toLocaleString('en-PK')}</h2>
                </div>
                <div className="stat-card">
                  <CardIcon title="Net Sales" />
                  <h3>Net Sales</h3>
                  <h2>Rs. {(todaySales - todayReturns).toLocaleString('en-PK')}</h2>
                </div>
                <div className="stat-card">
                  <CardIcon title="Credit Given" />
                  <h3>Credit Given</h3>
                  <h2>Rs. {(todayCreditSales - todayCreditReturns).toLocaleString('en-PK')}</h2>
                </div>
                <div className="stat-card">
                  <CardIcon title="Payments Received" />
                  <h3>Payments Received</h3>
                  <h2>Rs. {todayPayments.toLocaleString('en-PK')}</h2>
                </div>
                <div className="stat-card">
                  <CardIcon title="Cash Collected" />
                  <h3>Cash Collected</h3>
                  <h2>Rs. {todayCashCollected.toLocaleString('en-PK')}</h2>
                </div>
              </section>

              <BusinessCards products={products} stockMovements={stockMovements} />

              {negativeStockCount > 0 && (
                <p style={{ color: '#dc2626', fontWeight: 'bold' }}>
                  Warning: {negativeStockCount} product(s) have negative stock. Please check the Products page.
                </p>
              )}
            </>
          )}

          {activePage === 'Products' && (
            <>
              {showForm && (
                <section className="products form-section tab-panel-enter">
                  <h2>{editingId !== null ? 'Edit Product' : 'Add New Product'}</h2>
                  <form onSubmit={addProduct}>
                    <input
                      type="text"
                      placeholder="Product Name"
                      value={name}
                      onChange={event => setName(event.target.value)}
                      required
                    />
                    <select
                      value={category}
                      onChange={event => setCategory(event.target.value)}
                      required
                    >
                      <option value="">Select Category</option>
                      {category && category !== NEW_CATEGORY &&
                        !categories.some(item => item.name === category) && (
                          <option value={category}>{category}</option>
                      )}
                      {categories.map(item => (
                        <option key={item.id} value={item.name}>{item.name}</option>
                      ))}
                      <option value={NEW_CATEGORY}>+ New Category</option>
                    </select>

                    {category === NEW_CATEGORY && (
                      <input
                        type="text"
                        placeholder="New category name"
                        value={newProductCategory}
                        onChange={event => setNewProductCategory(event.target.value)}
                        required
                      />
                    )}
                    <input
                      type="number"
                      placeholder="Quantity"
                      min="0"
                      value={quantity}
                      onChange={event => setQuantity(event.target.value)}
                      required
                    />
                    <input
                      type="number"
                      placeholder="Unit Price (PKR)"
                      min="0"
                      step="0.01"
                      value={price}
                      onChange={event => setPrice(event.target.value)}
                      required
                    />
                    <input
                      type="number"
                      placeholder="Wholesale Price (PKR, optional)"
                      min="0"
                      step="0.01"
                      value={wholesalePrice}
                      onChange={event => setWholesalePrice(event.target.value)}
                    />
                    <input
                      type="text"
                      placeholder="Batch No (optional)"
                      value={batchNo}
                      onChange={event => setBatchNo(event.target.value)}
                    />
                    <input
                      type="date"
                      title="Expiry date (optional)"
                      value={expiryDate}
                      onChange={event => setExpiryDate(event.target.value)}
                      style={{ color: '#1e293b', background: 'white' }}
                    />
                    <button type="submit">
                      {editingId !== null ? 'Update Product' : 'Save Product'}
                    </button>
                    <button type="button" onClick={resetForm}>Cancel</button>
                  </form>
                </section>
              )}

              <section className="products">
                <h2>Products Inventory</h2>
                <input
                  type="text"
                  placeholder="Search by product name or category..."
                  value={searchTerm}
                  onChange={event => setSearchTerm(event.target.value)}
                  className="search-input"
                />

                <div className="filter-pills">
                  <span
                    className="filter-indicator"
                    style={{ transform: `translateX(${['all', 'low', 'out', 'expired', 'soon'].indexOf(statusFilter) * 100}%)` }}
                  />
                  {[['all', 'All'], ['low', 'Low'], ['out', 'Out'], ['expired', 'Expired'], ['soon', 'Expiring']].map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      className={statusFilter === value ? 'active' : ''}
                      onClick={() => setStatusFilter(value)}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <table>
                  <thead>
                    <tr>
                      <th>Product</th>
                      <th>Category</th>
                      <th>Quantity</th>
                      <th>Retail Price</th>
                      <th>Wholesale Price</th>
                      <th>Batch / Expiry</th>
                      <th>Value</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {products.length === 0 ? (
                      <tr><td colSpan="9">No products added yet.</td></tr>
                    ) : filteredProducts.length === 0 ? (
                      <tr><td colSpan="9">No matching products found.</td></tr>
                    ) : (
                      filteredProducts.map(product => (
                        <tr key={product.id}>
                          <td>{product.name}</td>
                          <td>{product.category}</td>
                          <td>{product.quantity}</td>
                          <td>Rs. {product.price.toLocaleString('en-PK')}</td>
                          <td>
                            {product.wholesale_price != null
                              ? 'Rs. ' + Number(product.wholesale_price).toLocaleString('en-PK')
                              : '-'}
                          </td>
                          <td>
                            {product.batch_no ? 'Batch ' + product.batch_no : '-'}
                            {product.expiry_date && (
                              <>
                                <br />
                                {'Exp ' + new Date(product.expiry_date).toLocaleDateString('en-GB')}
                              </>
                            )}
                          </td>
                          <td>
                            Rs. {(product.quantity * product.price).toLocaleString('en-PK')}
                          </td>
                            <td>
                            <div className="status-stack">
                            <span className={'badge ' + (product.quantity === 0 ? 'badge-grey' : product.quantity <= LOW_STOCK_LIMIT ? 'badge-amber' : 'badge-green')}>
                              {product.quantity === 0
                                ? 'Out of Stock'
                                : product.quantity <= LOW_STOCK_LIMIT
                                  ? 'Low Stock'
                                  : 'In Stock'}
                                                       </span>
                            {expiryState(product) === 'expired' && (
                              <><span style={{ color: '#dc2626' }}><span className="badge-expired-dot" />Expired</span></>
                            )}
                            {expiryState(product) === 'soon' && (
                              <><span className="badge-soon-glow soon-badge">Expiring soon</span></>
                            )}
                            </div>
                          </td>
                          <td>
                            <div
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: '10px',
                                flexWrap: 'wrap',
                                minWidth: '155px'
                              }}
                            >
                              <button
                                type="button"
                                onClick={() => editProduct(product)}
                                aria-label={`Edit ${product.name}`}
                                title="Edit product"
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  gap: '7px',
                                  background: '#2563eb',
                                  color: '#ffffff',
                                  padding: '9px 14px',
                                  borderRadius: '7px',
                                  fontSize: '13px',
                                  fontWeight: '600',
                                  whiteSpace: 'nowrap',
                                  minWidth: '82px',
                                  boxShadow: '0 1px 3px rgba(0,0,0,0.12)'
                                }}
                              >
                                Edit
                              </button>

                              <button
                                type="button"
                                onClick={() => deleteProduct(product)}
                                aria-label={`Delete ${product.name}`}
                                title="Delete product"
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  gap: '7px',
                                  background: '#dc2626',
                                  color: '#ffffff',
                                  padding: '9px 14px',
                                  borderRadius: '7px',
                                  fontSize: '13px',
                                  fontWeight: '600',
                                  whiteSpace: 'nowrap',
                                  minWidth: '88px',
                                  boxShadow: '0 1px 3px rgba(0,0,0,0.12)'
                                }}
                              >
                                Delete
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </section>
            </>
          )}

          {activePage === 'Stock Management' && (
            <section className="products form-section">
              <h2>Stock Management</h2>
              <p>Record incoming and outgoing stock.</p>

              {products.length === 0 ? (
                <p>Please add a product before recording stock movements.</p>
              ) : (
                <form onSubmit={recordStockMovement}>
                  <select
                    value={selectedProduct}
                    onChange={event => setSelectedProduct(event.target.value)}
                    required
                  >
                    <option value="">Select Product</option>
                    {products.map(product => (
                      <option key={product.id} value={product.id}>
                        {product.name} (Available: {product.quantity})
                      </option>
                    ))}
                  </select>

                  <select
                    value={movementType}
                    onChange={event => setMovementType(event.target.value)}
                  >
                    <option value="Stock In">Stock In</option>
                    <option value="Stock Out">Stock Out</option>
                  </select>

                  {movementType === 'Stock Out' && (
                    <select
                      value={saleType}
                      onChange={event => setSaleType(event.target.value)}
                    >
                      <option value="retail">Retail sale</option>
                      <option value="wholesale">Wholesale sale</option>
                    </select>
                  )}

                  <input
                    type="number"
                    placeholder="Enter Quantity"
                    min="1"
                    step="1"
                    value={movementQuantity}
                    onChange={event => setMovementQuantity(event.target.value)}
                    required
                  />

                  <input
                    type="text"
                    placeholder="Reason (e.g. Purchase, Sale, Damage)"
                    value={movementReason}
                    onChange={event => setMovementReason(event.target.value)}
                    required
                  />

                  <input
                    type="text"
                    placeholder="Customer Name (optional)"
                    value={customerName}
                    onChange={event => setCustomerName(event.target.value)}
                  />

                  <button type="submit">Record Stock Movement</button>
                </form>
              )}

              <h3>Stock Movement History</h3>

              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginBottom: '15px' }}>
                <button
                  type="button"
                  onClick={() => printSelected('Stock Out')}
                  disabled={selectedSaleCount === 0}
                  style={{ opacity: selectedSaleCount === 0 ? 0.5 : 1 }}
                >
                  Print Sale Receipt ({selectedSaleCount})
                </button>

                <button
                  type="button"
                  onClick={() => printSelected('Stock In')}
                  disabled={selectedStockInCount === 0}
                  style={{
                    background: '#0f766e',
                    opacity: selectedStockInCount === 0 ? 0.5 : 1
                  }}
                >
                  Print Stock In Receipt ({selectedStockInCount})
                </button>
              </div>

              <table>
                <thead>
                  <tr>
                    <th>Receipt</th>
                    <th>Date</th>
                    <th>Product</th>
                    <th>Movement</th>
                    <th>Quantity</th>
                    <th>Unit Price</th>
                    <th>Sale Type</th>
                    <th>Customer</th>
                    <th>Recorded By</th>
                    <th>Reason</th>
                  </tr>
                </thead>
                <tbody>
                  {stockMovements.length === 0 ? (
                    <tr><td colSpan="10">No stock movements recorded yet.</td></tr>
                  ) : (
                    stockMovements.map(movement => (
                      <tr key={movement.id}>
                        <td>
                          <input
                            type="checkbox"
                            checked={receiptSelection.includes(movement.id)}
                            onChange={() => toggleReceiptSelection(movement.id)}
                            style={{ width: 'auto', padding: 0 }}
                          />
                        </td>
                        <td>{new Date(movement.created_at).toLocaleString()}</td>
                        <td>
                          {products.find(product => product.id === movement.product_id)?.name
                            ?? 'Deleted product'}
                        </td>
                        <td>
                          {movement.type}
                          {movement.type === 'Stock Out' && movement.sale_type
                            ? ' (' + movement.sale_type + ')'
                            : ''}
                        </td>
                        <td>{movement.quantity}</td>
                        <td>
                          {movement.unit_price !== null && movement.unit_price !== undefined
                            ? 'Rs. ' + Number(movement.unit_price).toLocaleString('en-PK')
                            : '-'}
                        </td>
                        <td>{movement.sale_type || '-'}</td>
                        <td>{movement.customer_name || '-'}</td>
                        <td>{movement.recorded_by ? movement.recorded_by.split('@')[0] : '-'}</td>
                        <td>{movement.reason}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </section>
          )}

          {activePage === 'Categories' && (
            <section className="products form-section">
              <h2>Categories Management</h2>

              <form
                onSubmit={event => {
                  event.preventDefault()
                  addCategory()
                }}
              >
                <input
                  type="text"
                  placeholder="Enter category name"
                  value={newCategory}
                  onChange={event => setNewCategory(event.target.value)}
                  required
                />

                <button type="submit">Add Category</button>
              </form>

              <h3>Available Categories</h3>

              <table>
                <thead>
                  <tr>
                    <th>Category Name</th>
                    <th>Products</th>
                    <th>Actions</th>
                  </tr>
                </thead>

                <tbody>
                  {categories.length === 0 ? (
                    <tr>
                      <td colSpan="3">No categories added yet.</td>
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
                                border: '1px solid #cbd5e1',
                                borderRadius: '8px',
                                background: 'white',
                                color: '#1e293b',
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
                            <>
                              <button type="button" onClick={() => saveCategory(item)}>
                                Save
                              </button>
                              <button
                                type="button"
                                onClick={cancelEditCategory}
                                style={{ background: '#64748b', marginLeft: '8px' }}
                              >
                                Cancel
                              </button>
                            </>
                          ) : (
                            <>
                              <button type="button" onClick={() => startEditCategory(item)}>
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteCategory(item)}
                                style={{ background: '#dc2626', marginLeft: '8px' }}
                              >
                                Delete
                              </button>
                            </>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </section>
          )}

          {activePage === 'Sales' && (
            <Sales
              products={products}
              customers={customers}
              userEmail={session?.user?.email}
              onSaleSaved={async () => {
                await loadProducts()
                await loadStockMovements()
              }}
            />
          )}

          {activePage === 'Sales History' && (
            <SalesHistory products={products} stockMovements={stockMovements} />
          )}

          {activePage === 'Returns' && (
            <Returns
              products={products}
              stockMovements={stockMovements}
              userEmail={session?.user?.email}
              onSaved={async () => {
                await loadProducts()
                await loadStockMovements()
              }}
            />
          )}

          {activePage === 'Customers' && (
            <Customers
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
              products={products}
              suppliers={suppliers}
              stockMovements={stockMovements}
              userEmail={session?.user?.email}
              onSaved={async () => {
                await loadProducts()
                await loadSuppliers()
                await loadStockMovements()
              }}
            />
          )}

          {activePage === 'Reports' && (
            <Reports
              products={products}
              stockMovements={stockMovements}
              categories={categories}
            />
          )}

          {activePage === 'Settings' && (
            <section className="products">
              <h2>{activePage}</h2>
              <p>This section will be developed later.</p>
            </section>
          )}
        </div>
      </main>
    </div>
  )
}

export default App