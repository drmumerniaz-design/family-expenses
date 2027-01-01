# Family Expenses

Separate, private account books for each family member. Everyone signs in on their own phone and sees only their own records.

**Built with:** React + Vite (website), Supabase (database + logins), hosted on Vercel.

## Features
- **Dashboard:** money in hand today, the month so far, and every ledger's balance as a simple trial balance
- **Entries:** spent, received, or moved between accounts; entries are voided, not deleted, and can be restored
- **Accrual accounting:** an expense can be paid now, left outstanding (it is charged and added to the head's payable account), or met from an advance (the head's prepaid account). Paying a due or paying in advance moves money without charging the expense twice
- **Period closing:** assets, liabilities and capital carry forward; income and expense heads close each month into 3100 Accumulated surplus, with an income and expenditure statement for the month, quarter and year
- **Receivables and journal entries:** income can be earned before it is received; a journal entry debits and credits any account for refunds and corrections
- **Account codes:** 1001-1199 cash and bank, 1201-1999 other assets, 2001-2999 liabilities, 3000 opening balances, 4001-4999 income, 5001-5999 expenses
- **Accounts:** assets (cash and bank, plus other assets such as money lent or investments) and liabilities (loans, cards) with opening balances; income and expense heads with monthly budgets
- **Month closing:** locks that month and all earlier ones in your books, enforced by the database
- **Reports:** summary, ledger statement, month by month, trial balance, balance sheet and journal, each downloadable to Excel
- **Backup:** one file saved to the phone that can restore everything, plus an automatic read-only copy for use without internet
- **Separate books:** entries, accounts, heads, budgets, closed months, reports and backups belong to one login. The database enforces this, not only the screens
- **Invite-only:** nobody can sign up by themselves

---

## Setup (one time, about 30 minutes)

### 1. Supabase (database)
1. Create a project at [supabase.com](https://supabase.com), choosing the region closest to you. Save the database password.
2. **SQL Editor → New query**: paste all of [`supabase/setup.sql`](supabase/setup.sql), then click **Run**. It stops by itself if entries are already recorded.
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
- **The anon key is safe in the website:** access is protected by the Row‑Level Security rules in `setup.sql`. Only invited, logged‑in family members can read or write data.
