# A.N. Mansion Accounts
Next.js + Neon + Vercel

## Setup
1. `npm install`
2. Create a Neon project, open SQL Editor, run `db/schema.sql`
3. Copy `.env.example` to `.env.local` and paste your Neon connection string
4. `npm run dev` then open http://localhost:3000

## Step 2: login
1. Run `npm install`
2. Run `db/002_login.sql` once in the Neon SQL Editor
3. Add `AUTH_SECRET` (32+ random characters) to `.env.local`
4. `npm run create-admin`, then `npm run dev`
