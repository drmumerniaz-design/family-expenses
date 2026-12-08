# Family Expenses

A simple, private, cloud-based app for a family to record daily **inflows** (income) and **outflows** (expenses).
Works on any phone or computer browser and can be added to the home screen like an app.

**Built with:** React + Vite (website), Supabase (database + logins), Recharts (charts), hosted on Vercel.

## Features
- Add / edit / delete entries: date, inflow or outflow, amount, category, cash/bank/card, note
- Each entry records which family member added it
- Dashboard: month inflow, outflow and balance; spending by category (donut chart); 6‑month trend; spending by member
- Entries list grouped by day with filters (type, category, member, search) and **CSV export** for Excel
- Manage categories (add, rename, archive, delete) and family settings (family name, currency)
- Invite‑only: nobody outside the family can sign up or see the data

---

## Setup (one time, about 30 minutes)

### 1. Supabase (database)
1. Create a project at [supabase.com](https://supabase.com), choosing the region closest to you. Save the database password.
2. **SQL Editor → New query**: paste all of [`supabase/schema.sql`](supabase/schema.sql), then click **Run**.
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

Each person should open **More → My name** and set the name shown on their entries.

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
- **Backups:** Export each month as CSV from the **Entries** screen and keep the files, for example in Google Drive.
- **The anon key is safe in the website:** access is protected by the Row‑Level Security rules in `schema.sql`. Only invited, logged‑in family members can read or write data.
