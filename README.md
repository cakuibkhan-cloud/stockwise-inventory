
# StockWise

A responsive inventory management application built with React and Vite.

## Features

- Product inventory management
- Add, edit and delete products
- Product search
- Stock In and Stock Out management
- Stock movement history
- Dashboard with inventory statistics
- Category management

## Technology

- React
- Vite
- JavaScript
- CSS
- Supabase (database and login)

## Development

Install dependencies:

```bash
npm install
```

Set up the database by running these files in the Supabase SQL Editor, in order:

1. `src/new_features.sql`
2. `src/safe_stock_updates.sql` (required for sales, returns, purchases and stock changes)
3. `src/expenses.sql` (required for the Expenses page)
4. `src/purchase_price.sql` (purchase prices and profit)
5. `src/pack_sizes.sql` (products bought and sold in packs)

Start the development server:

```bash
npm run dev
```

Build for production:

```bash
npm run build
```
