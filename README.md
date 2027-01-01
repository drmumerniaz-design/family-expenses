# Family Expenses

Separate, private account books for each family member. Everyone signs in on their own phone and sees only their own records.

**Built with:** React + Vite (website), Supabase (database + logins), hosted on Vercel.

## Features
- **Home:** money in hand on a banknote, where you stand as a T-account (assets on the left, liabilities and net worth on the right, drawn to scale), the month so far, the latest entries and the trial balance
- **Adding an entry:** an amount and a head are enough. The entry shows what will be debited and credited, and each balance before and after, before it is saved. *Undo* takes a saved entry back; *Save, add another* keeps going; a new head can be made on the spot
- **Entries:** searchable by word, amount, month, account or kind. Nothing is deleted: entries are voided, and can be restored
- **Accrual accounting:** an expense can be paid now, left outstanding (it is charged and added to the head's payable account), or met from an advance (the head's prepaid account). Paying a due or paying in advance moves money without charging the expense twice
- **Period closing:** assets, liabilities and capital carry forward; income and expense heads close each month into 3100 Accumulated surplus, with an income and expenditure statement for the month, quarter and year
- **Receivables and journal entries:** income can be earned before it is received; a journal entry debits and credits any account for refunds and corrections
- **Account codes:** 1001-1199 cash and bank, 1201-1999 other assets, 2001-2999 liabilities, 3000 capital, 3100 accumulated surplus, 4001-4999 income, 5001-5999 expenses
- **Accounts:** tap one to see its ledger with the running balance, its chart, and the entries that usually follow
- **Month closing:** locks that month and all earlier ones in your books, enforced by the database
- **Reports:** income and expenditure, balance sheet, trial balance, summary, month by month, outstanding and prepaid, ledger and journal, each on screen, in print and in Excel
- **Backup:** one file saved to the phone that can restore everything, plus an automatic read-only copy for use without internet
- **Separate books:** entries, accounts, heads, budgets, closed months, reports and backups belong to one login. The database enforces this, not only the screens
- **Invite-only:** nobody can sign up by themselves
- **Phone and computer:** light and dark, the phone's Back button works as expected, `N` starts a new entry on a computer

## How the code is arranged
| Where | What |
|---|---|
| `src/lib/core.js` | The accounting: every balance and report comes from here, in whole paisa |
| `src/lib/books.js` | Reading the database, the copy on the phone, backup and Excel files |
| `src/lib/view.js` | Wording, icons and groupings. Never works out a balance in its own way |
| `src/ui/` | The pieces the screens are made of: sheets, lists, choosers, charts, icons |
| `src/pages/` | One file for each screen |
| `src/styles.css` | The whole look, in light and dark |
| `supabase/` | `setup.sql` for a new database, and the steps an older one has been through |

Icons: [Phosphor](https://phosphoricons.com) (MIT). Typeface: [Archivo](https://github.com/Omnibus-Type/Archivo) (SIL Open Font License).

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

Each person should tap the round button with their initial, at the top right, and set their name under **Your name**.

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
- **Backups:** The free plan makes no automatic backups. Use **Backup and settings → Save backup to this phone** every week or two and keep a copy elsewhere, for example in Google Drive.
- **The anon key is safe in the website:** access is protected by the Row‑Level Security rules in `setup.sql`. Only invited, logged‑in family members can read or write data.
