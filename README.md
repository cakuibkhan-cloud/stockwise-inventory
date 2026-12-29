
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
- Works without internet and saves the entries when it is back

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
6. `src/offline_mode.sql` (working without internet)

Start the development server:

```bash
npm run dev
```

Build for production:

```bash
npm run build
```

## Working without internet

Entries made without internet are kept in the browser of that computer. When the
internet is back they are saved in the database by themselves, in the same order
and each one only once.

- Run `src/offline_mode.sql` first. Without it, nothing can be saved offline.
- Open the app once with internet on every computer, and stay signed in.
- The built version also opens without internet. It needs an `https` address
  or `localhost`.
- Signing in, users, passwords and shop settings need internet.
- A receipt printed without internet has a number such as `OFF-K7-12`. Sales
  History shows it below the normal invoice number.
- Clearing the browser data deletes entries that are not saved yet.
