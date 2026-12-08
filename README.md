<<<<<<< HEAD
# Storage Cleaner (version 4.0)

Log in, connect your Google Drive, and clean up in two places: your **cloud** storage (Google Drive) and your **computer** (a folder you choose). Everything is moved, never deleted, until you say so.

## What is in this version

**Public website:** the home page (`/`) introduces Storage Cleaner. Use **Log in** (`/login`) or **Sign up** (`/signup`) for authentication, then choose **Go to App** (`/app`) to open the existing dashboard. Logging in returns to the home page; incomplete sign-ups continue through the existing profile and Google Drive setup.

**Cloud cleanup** (sidebar dropdown): Dashboard, Review files, Protection, History & restore, Storage plan.
**Local cleanup** (sidebar dropdown): Dashboard, Review files, Quarantine.
**Account:** edit your details, change your password, download your data, disconnect Drive, delete your account and data.

- **History:** every cleanup is saved in Supabase, so Restore still works after a restart or a log-out.
- **Protection:** mark folders "never touch" and add words (like contract or payroll) that always send a file to review. Protected files are never flagged or sent to the AI. Built-in words: contract, agreement, payroll, tax, invoice, receipt, passport, confidential, audit, legal.
- **Email confirmation and password reset** through Supabase (needs email sending set up, see below).
- **Local cleanup** runs entirely in your browser on a folder you pick (Chrome or Edge on a computer). Nothing is uploaded and no AI is used. Files go to a quarantine folder inside the folder you picked. Space is freed only when you delete a quarantine.

## Set up

1. Supabase: you already have a project. Open **SQL Editor**, paste `supabase/upgrade_v4.sql`, click **Run**. (A brand-new project runs `supabase/schema.sql` instead. Never run both.)
2. Copy your existing `.env` into this folder. Nothing new is required. `GOOGLE_API_KEY` is no longer used. See `.env.example` for the optional `EMAIL_CONFIRMATION`.
3. In Supabase, **Authentication > URL Configuration**: set **Site URL** to your app address (`http://localhost:3000` while testing) and add the same address, with `/**` on the end, to **Redirect URLs**. Email links come back to this address.
4. Email sending (needed for confirmation and reset): Supabase's built-in email service is limited, and as far as I know only sends to your own team's addresses. For real users, set up your own email service (for example Resend) under **Authentication > Emails / SMTP Settings**. Resend's SMTP values are host `smtp.resend.com`, port 465, user `resend`, and your Resend API key as the password. The sender address must be on a domain you have verified with Resend. Until this is done, set `EMAIL_CONFIRMATION=off` in `.env` so people can still sign up.
5. Run `node server.js` (or `npm start`) and open http://localhost:3000.

## Settings

| Setting | Purpose |
|---|---|
| SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_SECRET_KEY | Your Supabase project. The secret key is server-only. Never share it |
| TOKEN_ENCRYPTION_KEY | Encrypts saved Google tokens. Keep the same one, or everyone must reconnect Drive |
| GEMINI_API_KEY, GEMINI_MODEL, GEMINI_FALLBACK_MODEL | The AI step for cloud scans |
| GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET | "Connect Google Drive" |
| EMAIL_CONFIRMATION | on (default) or off |
| INVITE_CODE | Sign-up needs this code. Required on a public address, or set ALLOW_OPEN_SIGNUP=1 |
| BASE_URL | The public address once deployed |
| TRUST_PROXY | Set to 1 behind a host's proxy |

## Local cleanup: what a website can and cannot do

- It works on **a folder you choose** (Downloads, Desktop, Documents, a work folder). The browser asks permission each time.
- It **cannot** reach system folders, Windows Temp or browser caches. A website is not allowed to. A desktop app would be needed for those.
- A website **cannot use the Recycle Bin**, so files go to a `_StorageCleaner_Quarantine` folder inside the folder you chose, with a list of where each came from. Restore puts them back. "Delete permanently" is the only step that frees space, and it needs a typed confirmation.
- Exact copies are found by comparing file content. Files over 128 MB are checked by sampling, so they are only "Suggested", never "Verified".
- Works in Google Chrome and Microsoft Edge on a computer. Not Firefox, Safari or phones.

## Good to know

- The cleanup history stores file names and paths (they can be client data). Deleting your account removes them. The download button in Account shows what is kept.
- Existing accounts are not affected by email confirmation. It applies to new sign-ups.
- While the Google app is in Testing, Google allows 100 test users and expires Drive access after 7 days. The app notices and asks people to reconnect.
- Sessions are kept in memory on one server. Restarting signs everyone out, but saved data stays. Run only one copy.
- Run `npm test`, then work through QA_CHECKLIST.md before each demo or deploy.
=======
# Storage-Cleaner
>>>>>>> ecfad30dabc5703cf8ffd6b1c99ffdcd7d1708a5
