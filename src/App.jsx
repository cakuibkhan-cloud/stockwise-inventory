import { useState, useEffect } from 'react'
import './App.css'

function App() {
  const [activePage, setActivePage] = useState('Dashboard')

  // Product inventory
  const [products, setProducts] = useState(() => {
    const savedProducts = localStorage.getItem('stockwise-products')
    return savedProducts ? JSON.parse(savedProducts) : []
  })

  // Product form states
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [name, setName] = useState('')
  const [category, setCategory] = useState('')
  const [quantity, setQuantity] = useState('')
  const [price, setPrice] = useState('')
  const [searchTerm, setSearchTerm] = useState('')
// Category management
const [categories, setCategories] = useState(() => {
  const savedCategories = localStorage.getItem('stockwise-categories')
  return savedCategories ? JSON.parse(savedCategories) : []
})

const [newCategory, setNewCategory] = useState('')
const [editingCategory, setEditingCategory] = useState(null)
  // Stock movement form states
  const [selectedProduct, setSelectedProduct] = useState('')
  const [movementType, setMovementType] = useState('Stock In')
  const [movementQuantity, setMovementQuantity] = useState('')
  const [movementReason, setMovementReason] = useState('')

  // Stock movement history
  const [stockMovements, setStockMovements] = useState(() => {
    const savedMovements = localStorage.getItem('stockwise-movements')
    return savedMovements ? JSON.parse(savedMovements) : []
  })

  useEffect(() => {
    localStorage.setItem('stockwise-products', JSON.stringify(products))
  }, [products])

  useEffect(() => {
    localStorage.setItem('stockwise-movements', JSON.stringify(stockMovements))
  }, [stockMovements])
// Save categories automatically
useEffect(() => {
  localStorage.setItem(
    'stockwise-categories',
    JSON.stringify(categories)
  )
}, [categories])

  function resetForm() {
    setName('')
    setCategory('')
    setQuantity('')
    setPrice('')
    setEditingId(null)
    setShowForm(false)
  }

  function addProduct(event) {
    event.preventDefault()

    if (!name.trim() || !category.trim() || quantity === '' || price === '') {
      return
    }

    const productData = {
      name: name.trim(),
      category: category.trim(),
      quantity: Number(quantity),
      price: Number(price)
    }

    if (editingId !== null) {
      setProducts(products.map(product =>
        product.id === editingId ? { ...product, ...productData } : product
      ))
    } else {
      setProducts([...products, { id: Date.now(), ...productData }])
    }

    resetForm()
  }

  function editProduct(product) {
    setName(product.name)
    setCategory(product.category)
    setQuantity(String(product.quantity))
    setPrice(String(product.price))
    setEditingId(product.id)
    setShowForm(true)
    setActivePage('Products')
  }

  function recordStockMovement(event) {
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

    setProducts(products.map(item =>
      item.id === product.id ? { ...item, quantity: updatedQuantity } : item
    ))

    setStockMovements([
      ...stockMovements,
      {
        id: Date.now(),
        date: new Date().toLocaleString(),
        productName: product.name,
        type: movementType,
        quantity: amount,
        reason: movementReason.trim()
      }
    ])

    setMovementQuantity('')
    setMovementReason('')
    setSelectedProduct('')
  }
  // Add a new category
  function addCategory() {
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

    setCategories([
      ...categories,
      {
        id: Date.now(),
        name: categoryName
      }
    ])

    setNewCategory('')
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

  const menuItems = ['Dashboard', 'Products', 'Categories', 'Stock Management', 'Reports', 'Settings']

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
              {activePage === 'Stock Management' && 'Record and review stock movements.'}
              {!['Dashboard', 'Products', 'Stock Management'].includes(activePage) &&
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
                  <input
                    type="text"
                    placeholder="Category"
                    value={category}
                    onChange={event => setCategory(event.target.value)}
                    required
                  />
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
                            onClick={() => {
                              const confirmDelete = window.confirm(
                                `Are you sure you want to delete ${product.name}?`
                              )
                              if (confirmDelete) {
                                setProducts(products.filter(item => item.id !== product.id))
                              }
                            }}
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

                <button type="submit">Record Stock Movement</button>
              </form>
            )}

            <h3>Stock Movement History</h3>
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Product</th>
                  <th>Movement</th>
                  <th>Quantity</th>
                  <th>Reason</th>
                </tr>
              </thead>
              <tbody>
                {stockMovements.length === 0 ? (
                  <tr><td colSpan="5">No stock movements recorded yet.</td></tr>
                ) : (
                  [...stockMovements].reverse().map(movement => (
                    <tr key={movement.id}>
                      <td>{movement.date}</td>
                      <td>{movement.productName}</td>
                      <td>{movement.type}</td>
                      <td>{movement.quantity}</td>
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
                </tr>
              </thead>

              <tbody>
                {categories.length === 0 ? (
                  <tr>
                    <td>No categories added yet.</td>
                  </tr>
                ) : (
                  categories.map(category => (
                    <tr key={category.id}>
                      <td>{category.name}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </section>
        )}


        {['Reports', 'Settings'].includes(activePage) && (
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
