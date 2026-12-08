# Design notes: what we kept, changed and why

The reference was a Mac cleaner (MacSweep). We borrowed its structure, not its content.

## What is great, and kept
- **One clear action.** A big gradient "Clean" button, with a line under it about what happens to the files.
- **The donut and the cards are linked.** Same colours, and hovering one highlights the other.
- **Dark, premium look** with violet accents, rounded cards, soft glow and smooth hover effects.
- **A status on each card**, so the user sees risk before acting.

## What we changed, and why
| Reference | Ours | Why |
|---|---|---|
| Headline in gigabytes ("16.7 GB cleanable") | Headline in pesos ("Save ₱190 a month") | Our value is a cheaper plan, not just free space. |
| Mac categories (System Cache, Dev Junk, Log Files) | Duplicates, Videos, Backups & archives, Installers, Old files, Other large files | These are the things that fill a business's Google Drive. |
| "SAFE" label on whole categories | VERIFIED, SUGGESTED, CHECK | Only exact duplicates are proven. AI suggestions are good guesses. We never call a guess "safe". |
| One button cleans "all safe items" | The button says exactly what it will move, split into verified, suggested and chosen-for-review | Never mislead about what will be deleted. |
| Anything marked needs-review is mixed in | Review files need an extra tick in the confirmation box | A second, deliberate step for the risky ones. |
| 9 sidebar pages | 4 pages: Dashboard, Review files, Storage plan, Trash & restore | Smaller product, simpler to learn. |
| Lock icons and "Upgrade to Pro" | Removed | We charge per cleanup, not by subscription. |
| Small grey and green text on dark | Brighter text, larger sizes, checked in both modes | Easier to read, especially on phones. |
| "Recoverable anytime" | "Restore here or in Drive until the trash is emptied" | Drive's trash empties after 30 days, so "anytime" would be untrue. |

## New in this version
- **Accounts.** Log in, and a three-step sign-up: Account, Your details, Connect Google Drive. The dashboard stays locked until Drive is connected.
- **Light and dark mode** button on every screen. The choice is remembered.
- Honest progress: an animated scan with the real steps in order (no fake percentages), and a real progress bar while files are moved.
- Toasts for success and errors, keyboard and screen-reader friendly, phone friendly sidebar.

## Not done yet
- React, Tailwind and Recharts, as in the original brief. The project is plain JavaScript on a small Node server, and the chart is drawn with SVG. Moving to React is possible later.
- Email confirmation and password reset (a good job for Resend, later).
- Deleting an account and its data from inside the app.

## Version 4 additions
- **Two sidebar dropdowns.** "Cloud cleanup" holds everything that already existed, plus Protection and History & restore. "Local cleanup" has its own Dashboard, Review files and Quarantine. Account sits below as a single link.
- **Local cleanup reuses the same look**: the same donut, cards, safety labels and confirmation box, with local categories (Duplicates, Installers, Temp & junk, Large files, Old files).
- **Honest wording for local files.** A browser cannot send files to the Recycle Bin, so we say "quarantine", and we say the space is freed only when the quarantine is deleted. Very large files compared by sampling are labelled "Suggested", never "Verified".
- **Permanent actions ask you to type a word** (deleting a quarantine, deleting an account). Everything else is reversible.
