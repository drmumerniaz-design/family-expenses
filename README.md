# Family Expenses

A private family account book: every member records spending, income and transfers from their own phone, with their own login.

**Built with:** React + Vite (website), Supabase (database + logins), hosted on Vercel.

## Features
- **Entries:** spent, received, or moved between accounts; each shows who added it and who last changed it. Entries are voided, not deleted, and can be restored
- **Accounts:** cash, bank, loans and cards with opening balances; income and expense heads with monthly budgets
- **Month closing:** locks that month and all earlier ones for everyone, enforced by the database
- **Reports:** summary, ledger statement, month by month, trial balance, balance sheet and journal, each downloadable to Excel
- **Backup:** one file saved to the phone that can restore everything, plus an automatic read-only copy for use without internet
- **Invite-only:** nobody outside the family can sign up or see the data

## Upgrading from version 1
Do these in order. Existing entries stay as they are.
1. In the version 1 app, export each month to CSV from **Entries** as a safety copy.
2. Supabase → **SQL Editor → New query**: paste all of [`supabase/upgrade-v2.sql`](supabase/upgrade-v2.sql) and click **Run**. Version 1 keeps working after this.
3. Merge the version 2 pull request. Vercel updates the website by itself.
4. In the app, open **Accounts** and set the opening balances of Cash in hand and Bank account.

Older entries marked cash or other are placed in Cash in hand; bank and card go to Bank account.

---

## Setup (one time, about 30 minutes)

### 1. Supabase (database)
1. Create a project at [supabase.com](https://supabase.com), choosing the region closest to you. Save the database password.
2. **SQL Editor → New query**: paste all of [`supabase/schema.sql`](supabase/schema.sql), then click **Run**. Do the same with [`supabase/upgrade-v2.sql`](supabase/upgrade-v2.sql).
3. **Authentication → Sign In / Providers**: turn **off** "Allow new users to sign up" and keep **Email** enabled.
4. **Project Settings → API** (or **Data API**): copy the **Project URL** and the **anon public** key.

### 2. Vercel (website)
1. Go to [vercel.com](https://vercel.com) and choose **Add New → Project**. Import this GitHub repository; the framework is detected as **Vite**.
2. Add **Environment Variables**:
   - `VITE_SUPABASE_URL` = your Project URL
   - `VITE_SUPABASE_ANON_KEY` = your anon public key
3. Click **Deploy**, then copy your site address (for example `https://family-expenses.vercel.app`).

### 3. Connect the two
In Supabase, go to **Authentication → URL Configuration**:
- **Site URL** = your Vercel address
- **Redirect URLs**: add your Vercel address too

### 4. Invite the family
In Supabase, go to **Authentication → Users → Invite user** and enter each person's email.
Each person opens the email link, sets a password, then **adds the app to their home screen**:
- iPhone (Safari): Share → *Add to Home Screen*
- Android (Chrome): ⋮ menu → *Add to Home screen*

Each person should open **Backup → Names** and set the name shown on their entries.

---

## Run on your own computer (optional)
```bash
cp .env.example .env.local   # then fill in the two values
npm install
npm run dev
```

## Good to know
- **Free tier:** Supabase and Vercel's free plans are more than enough for one family.
- **Inactivity pause:** Supabase pauses free projects after about a week of no use. If that happens, open the Supabase dashboard and click **Restore project**.
- **Backups:** The free plan makes no automatic backups. Use **Backup → Save backup to phone** every week or two and keep a copy elsewhere, for example in Google Drive.
- **The anon key is safe in the website:** access is protected by the Row‑Level Security rules in `schema.sql`. Only invited, logged‑in family members can read or write data.
