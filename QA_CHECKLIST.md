# QA checklist (run before each demo or deploy)

Automated: `npm test`. All three test files must pass. They cover the scan logic, Gemini retries, the page script, sign-up and log-in, saved Google connections, sessions, rate limits and file access.

The page test is not a real browser. Do these checks in a real browser, on a computer and on a phone.

## Accounts
- [ ] Log-in screen shows. Wrong password shows "Wrong username or password" for any username.
- [ ] Sign-up step 1 rejects a bad username, bad email, weak password, mismatched passwords and a wrong invite code.
- [ ] Step 2 will not continue until every required field and the tick box are filled.
- [ ] Step 3: the dashboard stays locked until Google Drive is connected. Cancelling on Google's screen returns to step 3 with a message.
- [ ] In Supabase, Table Editor > profiles shows the new row with the details, and no password anywhere. drive_connections shows a long scrambled token.
- [ ] Log out, then log in with the username, then again with the email. Both work and go straight to the dashboard.
- [ ] A second person on another device cannot see your files or sign-in.
- [ ] Disconnect Drive in the sidebar sends you back to step 3.

## Email and passwords
- [ ] Sign up with your own email: you reach "Check your email", and the message arrives. The link opens the app and says the email is confirmed.
- [ ] Logging in before confirming shows a message with "Send the email again".
- [ ] Forgot password: the email arrives, the link opens "Choose a new password", and the new password works. The same link does not work twice.
- [ ] A made-up email or username shows the same friendly message and sends nothing.

## Account
- [ ] Edit details saves and shows after a refresh. Change password works, and the old one stops working.
- [ ] Download my data gives a file with your details, rules and history, and no passwords or tokens.
- [ ] Delete my account asks for your password and DELETE. Afterwards you cannot log in, and in Supabase the profile, connection, history and rules rows are gone.

## Cloud history and protection
- [ ] After a cleanup, log out and back in (or restart the server). History & restore still lists it, and Restore works.
- [ ] Add a protected folder. Scan again: the files in it are skipped (a note says how many) and are never flagged.
- [ ] A file whose name has a flagged word shows "Needs your review", even if it is a duplicate.

## Local cleanup (Chrome or Edge on a computer)
- [ ] Sidebar: Cloud cleanup and Local cleanup open and close as dropdowns.
- [ ] In Firefox or on a phone, Local cleanup explains that the browser is not supported.
- [ ] Choose a TEST folder with a copied file, a .tmp file and an installer. Verified copies and junk are ticked, installers are not.
- [ ] Move to quarantine: the files leave their place and appear under Quarantine. Restore puts them back. A name clash is reported and nothing is overwritten.
- [ ] Delete permanently needs you to type DELETE, and then the space is free.
- [ ] Never run local cleanup on a folder you cannot afford to lose until you have tested on a copy.

## Look and feel
- [ ] The light and dark mode button works on the log-in screen and inside the app, and the choice is kept after a refresh.
- [ ] Readable and usable on a phone. The menu opens and closes. Nothing scrolls sideways.
- [ ] Works with only the keyboard (Tab, Enter, Space, Escape).

## Scan and review
- [ ] A bad link shows a message and sends nothing.
- [ ] A test folder with a duplicate, a large file and an old file is scanned. The duplicate is "Verified". Other flagged files show a reason.
- [ ] Hovering a donut slice highlights its card, and the middle of the donut shows its name and size.
- [ ] Include on a card ticks verified and suggested files only. Files that need review stay unticked.
- [ ] Review files: search, filter chips and Select all / Clear work. A file you cannot trash is disabled.
- [ ] If Gemini is busy, a note appears and files show for review. Scan again works.

## Clean and restore
- [ ] The confirmation box shows the right counts and sizes. If review files are included, the Move button stays off until you tick the box.
- [ ] A progress bar shows while files move. A success message appears. The files are in Google Drive's Trash.
- [ ] Trash & restore lists them. Restore puts them back in Drive.
- [ ] Space used in Drive drops only after the Drive trash is emptied (expected).

## Never
- [ ] Never test with a client's real files. Use sample files.
- [ ] The .env file, the secret key and the Google client secret are never shared, committed or put in a screenshot.
