# Setting up StockWise for a new customer

Every customer gets their own Supabase project. Their data is then never mixed
with another shop, and your own email address is nowhere in their system.

In the examples the shop is called `alishop`. Use a short name for each
customer, with small letters and no spaces.

## 1. Make the Supabase project

The customer does this with **their own email address**:

1. Make an account on supabase.com and a new project in it.
2. Choose the region nearest to the shop.
3. Keep the database password in a safe place. The app does not need it.
4. Invite you to their organization, so that you can do the next steps.

## 2. Make the tables

1. Open **SQL Editor** in the new project.
2. Paste all of `setup.sql` and run it. It is only for a new, empty project. If
   Supabase shows a warning first, because the file also has rules for deleting
   and for access, choose to run it.
3. The result must be "StockWise is ready". After an error nothing was made, so
   you can run it again. A second time it refuses and changes nothing.

## 3. Add the function for staff logins

1. Open **Settings > JWT Keys**. If the page offers **Start using JWT signing
   keys**, or the key marked **Current** uses HS256, change to the new signing
   keys first. With the old key the function refuses everybody.
2. Open **Edge Functions**, choose **Deploy a new function** and then **Via
   Editor**.
3. The name must be exactly `stockwise-manage-users`.
4. Replace all of the example code with the code from
   `stockwise-manage-users/index.ts` in this folder, and deploy it. Nothing in
   the code has to be changed, and it needs no keys from you.

Without this function the app works, but the Users tab in Settings does not.

## 4. Login settings

In **Authentication**:

1. Turn off new sign-ups. Only the Administrator should add users.
2. After step 7, put the address of the app in **Site URL** and in the
   **Redirect URLs**. "Forgot password" needs it.

## 5. Make the first Administrator

1. Open **Authentication > Users** and add a user with the **customer's email
   address** and a password of at least 8 characters. Mark the email as confirmed.
2. Put that email address in `first_administrator.sql` and run it in the SQL
   Editor. The result must show the email address with the role `administrator`.

The Administrator then adds the staff in the app: Settings > Users.

## 6. Build the app for this shop

1. In the customer's project, copy the **Project URL** and the **publishable
   key**. Never use the secret key: everybody who opens the app could read it.
2. Make a file `.env.alishop.local` next to `package.json`:

   ```
   VITE_SUPABASE_URL=the Project URL
   VITE_SUPABASE_PUBLISHABLE_KEY=the publishable key
   ```

3. Build:

   ```bash
   npx vite build --mode alishop --outDir dist/alishop
   ```

   The name after `--mode` must be the same as in the file name. If the file is
   missing, the build stops: otherwise the app would use the database of another
   shop.

The app for this shop is now in the folder `dist/alishop`. The file with the
address and key stays on your computer; Git ignores it.

## 7. Put the app online

Upload the folder `dist/alishop` to a web host such as Netlify or Cloudflare,
best with an account of the customer. The address must start with `https`, or
the app cannot open without internet. Then finish step 4.

## 8. Test it together with the customer

- [ ] Sign in as the Administrator. There must be no products or sales yet. If
      there are, the app uses the wrong database: stop and check step 6.
- [ ] Settings: shop name, phone, address and receipt footer.
- [ ] Settings > Users: add a Stock Operator and sign in with it.
- [ ] Add a category and a product, and record a purchase.
- [ ] Make a sale, print the receipt and make a return.
- [ ] Sign out, use "Forgot password" and see that the email arrives.
- [ ] Turn the internet off, make a sale, turn it on again. The sale must
      appear in Sales History.
- [ ] Remove the test entries before the shop starts.

## 9. Hand it over

1. The customer changes the Administrator password: Settings > My Password.
2. You leave their Supabase organization, or stay only if they want your help.
3. Do not give them your own login, your Supabase project or your GitHub account.

Tell the customer about the Supabase plan (seen in December 2026, check
supabase.com/pricing):

- The free plan makes **no automatic backups**, and pauses a project after
  about a week with little use.
- The Pro plan starts at $25 a month and keeps daily backups for 7 days. A shop
  that depends on the app should have backups.
- Emails such as "Forgot password" only go to members of the Supabase
  organization, at most 2 an hour, until an own email service (SMTP) is set up.
  This is enough if the Administrator uses the email address that owns the
  project.

## Later updates

- **New version of the app:** build again (step 6) and upload again (step 7),
  for every shop.
- **New SQL file:** run it in the project of every shop, before the new version
  of the app is uploaded.
- **Change in the function:** change `stockwise-manage-users/index.ts` in this
  folder as well, and deploy it in the project of every shop. Supabase keeps no
  older versions of code that is changed in its editor.

## Making setup.sql again

Do this after every change to the tables, rules or functions:

1. Run `read_structure.sql` in the SQL Editor of the project that works already.
   It only reads.
2. Choose **Export > Download CSV**. The one cell in it is the new structure. Its
   last line must be `-- END OF STRUCTURE`.
3. Make `setup.sql` from it, with the path of the file you downloaded:

   ```bash
   node customer-setup/make_setup.mjs "C:/Users/you/Downloads/the file.csv"
   ```

   This leaves out your shop name and adds the first row of the settings.
4. Try it in a new, empty project before you use it for a customer.

