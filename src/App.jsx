import { useState, useEffect } from 'react'
import { supabase } from './supabase'
import './App.css'
import Reports from './Reports'

const NEW_CATEGORY = '__new__'

// Shown at the top of printed receipts - change these to your shop's details
const SHOP_NAME = 'Shahab Traders'
const SHOP_CONTACT = '+923440005622'

// Makes text safe to place inside the receipt's HTML
function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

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
  const [newProductCategory, setNewProductCategory] = useState('')
  const [searchTerm, setSearchTerm] = useState('')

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

  // Stock movement history (stored in Supabase)
  const [stockMovements, setStockMovements] = useState([])
  const [receiptSelection, setReceiptSelection] = useState([])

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

  // Load all data whenever a user session is available
  useEffect(() => {
    if (session) {
      loadProducts()
      loadCategories()
      loadStockMovements()
    }
  }, [session])

  function resetForm() {
    setName('')
    setCategory('')
    setQuantity('')
    setPrice('')
    setNewProductCategory('')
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
      price: Number(price)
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
          unit_price: movementType === 'Stock Out' ? product.price : null,
          customer_name: customerName.trim() || null,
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

  // Print one receipt for all ticked Stock Out rows
  function printReceipt() {
    const selected = stockMovements
      .filter(movement => receiptSelection.includes(movement.id))
      .sort((a, b) => new Date(a.created_at) - new Date(b.created_at))

    if (selected.length === 0) {
      alert('Select at least one Stock Out row to print a receipt.')
      return
    }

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

    const grandTotal = lines.reduce((sum, line) => sum + line.amount, 0)
    const receiptNumber = 'R-' + Math.max(...selected.map(movement => movement.id))
    const saleDate = new Date(selected[selected.length - 1].created_at).toLocaleString('en-GB')
    const customerNames = [...new Set(
      selected.map(movement => movement.customer_name).filter(Boolean)
    )]
    const money = value => 'Rs. ' + value.toLocaleString('en-PK')

    const rowsHtml = lines.map(line => `
      <tr>
        <td>${escapeHtml(line.name)}</td>
        <td class="num">${line.quantity}</td>
        <td class="num">${money(line.unitPrice)}</td>
        <td class="num">${money(line.amount)}</td>
      </tr>`).join('')

    const receiptWindow = window.open('', '_blank', 'width=420,height=640')

    if (!receiptWindow) {
      alert('Please allow pop-ups for this site to print the receipt.')
      return
    }

    receiptWindow.document.write(`<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>Receipt ${receiptNumber}</title>
<style>
  @page { margin: 0; }
  body { font-family: Arial, sans-serif; font-size: 13px; color: #000; max-width: 300px; margin: 0 auto; padding: 10mm 6mm; }
  h1 { font-size: 18px; text-align: center; margin: 0 0 4px; }
  .center { text-align: center; }
  .small { font-size: 11px; color: #444; }
  hr { border: none; border-top: 1px dashed #000; margin: 10px 0; }
  table { width: 100%; border-collapse: collapse; }
  th { text-align: left; font-size: 11px; border-bottom: 1px solid #000; padding: 4px 0; }
  td { padding: 4px 0; vertical-align: top; }
  .num { text-align: right; }
  .total { font-size: 15px; font-weight: bold; }
</style>
</head>
<body>
  <h1>${escapeHtml(SHOP_NAME)}</h1>
  ${SHOP_CONTACT ? `<div class="center small">${escapeHtml(SHOP_CONTACT)}</div>` : ''}
  <hr />
  <div class="small">Receipt No: ${receiptNumber}</div>
  <div class="small">Date: ${saleDate}</div>
  ${customerNames.length ? `<div class="small">Customer: ${escapeHtml(customerNames.join(', '))}</div>` : ''}
  <hr />
  <table>
    <thead>
      <tr><th>Item</th><th class="num">Qty</th><th class="num">Price</th><th class="num">Amount</th></tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>
  <hr />
  <table><tr class="total"><td>Total</td><td class="num">${money(grandTotal)}</td></tr></table>
  <hr />
  <div class="center">Thank you for your purchase!</div>
</body>
</html>`)

    receiptWindow.document.close()
    receiptWindow.focus()
    setTimeout(() => receiptWindow.print(), 300)
    setReceiptSelection([])
  }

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

  const totalProducts = products.length

  const stockValue = products.reduce(
    (total, product) => total + product.quantity * product.price,
    0
  )

  const lowStock = products.filter(
    product => product.quantity > 0 && product.quantity <= 10
  ).length

  const outOfStock = products.filter(product => product.quantity === 0).length

  const filteredProducts = products.filter(product =>
    product.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    product.category.toLowerCase().includes(searchTerm.toLowerCase())
  )

  const menuItems = [
    'Dashboard',
    'Products',
    'Categories',
    'Stock Management',
    'Reports',
    'Settings'
  ]

  // Authentication loading screen
  if (authLoading) {
    return (
      <div className="auth-screen">
        <div className="auth-card">
          <h2>📦 StockWise</h2>
          <p>Checking your login...</p>
        </div>
      </div>
    )
  }

  // Login screen
   // Password reset screen
  if (isResettingPassword) {
    return (
      <div className="auth-screen">
        <div className="auth-card">
          <h1>📦 StockWise</h1>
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
          <h1>📦 StockWise</h1>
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
        <h2>📦 StockWise</h2>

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
              {activePage === 'Stock Management' && 'Record and review stock movements.'}
              {!['Dashboard', 'Products', 'Categories', 'Stock Management', 'Reports'].includes(activePage) &&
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

          <button type="button" onClick={handleLogout}>
            Sign Out
          </button>
        </header>

        {activePage === 'Dashboard' && (
          <section className="stats">
            <div className="stat-card">
              <h3>Total Products</h3>
              <h2>{totalProducts}</h2>
            </div>
            <div className="stat-card">
              <h3>Total Stock Value</h3>
              <h2>Rs. {stockValue.toLocaleString('en-PK')}</h2>
            </div>
            <div className="stat-card">
              <h3>Low Stock Items</h3>
              <h2>{lowStock}</h2>
            </div>
            <div className="stat-card">
              <h3>Out of Stock</h3>
              <h2>{outOfStock}</h2>
            </div>
          </section>
        )}

        {activePage === 'Products' && (
          <>
            {showForm && (
              <section className="products form-section">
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

              <table>
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>Category</th>
                    <th>Quantity</th>
                    <th>Unit Price</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {products.length === 0 ? (
                    <tr><td colSpan="6">No products added yet.</td></tr>
                  ) : filteredProducts.length === 0 ? (
                    <tr><td colSpan="6">No matching products found.</td></tr>
                  ) : (
                    filteredProducts.map(product => (
                      <tr key={product.id}>
                        <td>{product.name}</td>
                        <td>{product.category}</td>
                        <td>{product.quantity}</td>
                        <td>Rs. {product.price.toLocaleString('en-PK')}</td>
                        <td>
                          {product.quantity === 0
                            ? 'Out of Stock'
                            : product.quantity <= 10
                              ? 'Low Stock'
                              : 'In Stock'}
                        </td>
                        <td>
                          <button type="button" onClick={() => editProduct(product)}>
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteProduct(product)}
                            style={{ background: '#dc2626', marginLeft: '8px' }}
                          >
                            Delete
                          </button>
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

            <button
              type="button"
              onClick={printReceipt}
              disabled={receiptSelection.length === 0}
              style={{
                marginBottom: '15px',
                opacity: receiptSelection.length === 0 ? 0.5 : 1
              }}
            >
              Print Receipt ({receiptSelection.length} selected)
            </button>

            <table>
              <thead>
                <tr>
                  <th>Receipt</th>
                  <th>Date</th>
                  <th>Product</th>
                  <th>Movement</th>
                  <th>Quantity</th>
                  <th>Unit Price</th>
                  <th>Customer</th>
                  <th>Reason</th>
                </tr>
              </thead>
              <tbody>
                {stockMovements.length === 0 ? (
                  <tr><td colSpan="8">No stock movements recorded yet.</td></tr>
                ) : (
                  stockMovements.map(movement => (
                    <tr key={movement.id}>
                      <td>
                        {movement.type === 'Stock Out' && (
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
                          ?? 'Deleted product'}
                      </td>
                      <td>{movement.type}</td>
                      <td>{movement.quantity}</td>
                      <td>
                        {movement.unit_price !== null && movement.unit_price !== undefined
                          ? 'Rs. ' + Number(movement.unit_price).toLocaleString('en-PK')
                          : '-'}
                      </td>
                      <td>{movement.customer_name || '-'}</td>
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
      </main>
    </div>
  )
}

export default App
