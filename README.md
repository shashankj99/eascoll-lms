# Eastern College of Engineering Library

This private library workspace opens at sign-in or the authenticated workspace. Accounts are provisioned from the server console.

## Local setup

Use a supported Node.js LTS release with SQLite 3.51.3 or newer. The app uses Node's built-in SQLite driver. Install dependencies with npm.

```sh
npm ci
openssl rand -base64 48
```

Create `.env.local` with the settings below. Replace the example secret with the generated value and keep it stable between restarts.

```dotenv
BETTER_AUTH_URL=http://localhost:3000
BETTER_AUTH_SECRET=replace-with-the-generated-secret
# Optional. The default is .data/library.sqlite.
# SQLITE_PATH=/absolute/path/to/library.sqlite
```

```sh
npm run db:migrate
npm run accounts -- create admin@example.edu application_admin "Library Administrator"
npm run dev -- --hostname 127.0.0.1
```

The account command prompts for a password. Open [localhost:3000](http://localhost:3000), sign in, and complete authenticator setup for either administrator role. Store the recovery codes securely. For local HTTP, open the exact origin configured in `BETTER_AUTH_URL`.

Valid roles are `application_admin`, `library_admin`, `teacher`, and `student`. Use `npm run accounts -- set-role <email> <role>` to change a role and `npm run accounts -- disable <email>` to deactivate an account. Both commands revoke existing sessions.

## Deployment

Keep the SQLite database on persistent local storage outside the web root. Run the migration with the runtime configuration before starting the service. Deploy behind an HTTPS reverse proxy with the Next.js origin bound to a private interface. Set `BETTER_AUTH_URL` to the exact HTTPS origin. The proxy must overwrite `X-Real-IP` with the trusted client address for authentication rate limiting. Keep the proxy and origin pointed at the same host name for sign-in.

Run `npm run lint` and `npm run build` before deployment. See [AGENTS.md](AGENTS.md) for the project context.

## Catalog and intake

Run `npm run db:migrate` after updating the app. Sign in as a Library Admin to add departments, then open **Catalog → Add book**. Enter a publisher ISBN manually or scan its barcode over HTTPS or localhost. Each copy needs its own accession number and shelf. For a book already in the catalog, use **Add copies** on its search result.

To enable metadata suggestions for ISBNs outside the local catalog, set `GOOGLE_BOOKS_API_KEY` to a server-side key with access to the Google Books API. Without a key, local ISBN lookup and manual intake are available.

## Checkout and returns

Run `npm run db:migrate` after updating the app. Open **Library operations** as a Library Admin or Application Admin. In **Borrowers**, register students by PU registration number and teachers by staff number. Borrowers can be registered without an email or sign-in account. Link an existing account to let that borrower see their history in **My loans**. Use the same form to assign a number to a borrower migrated from an earlier loan by including their existing sign-in email.

For checkout, start typing the accession and borrower numbers, select the matches, and review the due date calculated from the borrower’s loan settings. For returns, enter the accession prefix or select a borrower to find their open copies. Full numbers can be entered directly. Review the matched book and loan before confirming.

Open **Loan settings** to set the loan period, grace days, and daily fine in NPR for students and teachers. Both roles start with 14 calendar days, zero grace days, and a zero fine rate. New checkouts use the current settings for the borrower’s role and keep that policy version for the life of the loan. Existing loans retain their original due dates and accrue no new fines.

Loan dates and fines follow the Asia/Kathmandu calendar. The fine is the daily rate multiplied by the number of calendar days past the due date after subtracting grace days. A return records the final fine. Staff can review open overdues and assessed fines under **Overdue fines**. Members can see their own fines and loan history under **My loans**.

Run the calculation tests with `node --test tests/loan-policy.test.mts`.

## Fine payments and waivers

Run `npm run db:migrate` after updating the app. In **Overdue fines → Assessed fines**, open a fine to record a payment received by the library or waive its remaining balance. Payments can cover part or all of the balance. Waivers require a reason. The history records the amount, staff member, and time of each entry.

**My loans** shows the borrower's total remaining assessed balance and the amount remaining on each recent fine. Payable balances reflect recorded payments and waivers.

## Renewals and holds

Run `npm run db:migrate` after updating the app. Teachers and students with linked borrower records can request a renewal in **My loans** or place an edition hold in **Catalog**. **My requests** shows decisions, pickup deadlines, and active cancellations.

Library Admins manage both queues in **Library operations → Requests**. Approving a renewal extends the original due date by the loan period snapshotted at checkout. Older loans without a policy snapshot use the current period for their borrower type. A loan can be renewed once, while current, and only when another borrower has no active hold on the edition.

Holds are processed oldest first per edition. Marking a hold ready assigns the first available copy by accession and reserves it through the third following Kathmandu calendar day. Checkout of that copy to the intended borrower completes the hold. A canceled or expired hold releases its copy.

## Gmail email worker

Run `npm run db:migrate` before starting the worker. Run `npm run email:worker` as a separate supervised process on the same host as Next.js, using the same `SQLITE_PATH` and `BETTER_AUTH_URL`. The worker polls every 30 seconds and sends through `smtp.gmail.com` on port 465 with TLS.

Configure the dedicated Gmail account on the worker. Put these values in a protected environment or local `.env.local`.

- `GMAIL_SMTP_USER` is the sender email address.
- For OAuth, set `GMAIL_OAUTH_CLIENT_ID`, `GMAIL_OAUTH_CLIENT_SECRET`, and `GMAIL_OAUTH_REFRESH_TOKEN` for that sender. Gmail SMTP uses the `https://mail.google.com/` scope.
- If the account supports Google app passwords, set `GMAIL_SMTP_APP_PASSWORD` instead. Use an app password for the dedicated sender.
- `GMAIL_DAILY_LIMIT` optionally sets an application-side limit for accepted emails in a rolling 24-hour window. It defaults to 100. Set it within the actual account's sending quota.

The worker schedules one reminder per due date starting two Kathmandu calendar days before it, and one overdue notice per due date after it passes. It also sends pickup notices for ready holds. The recipient is the borrower's linked, active sign-in account. Returns, renewal changes, and expired or canceled pickups invalidate stale notices. Transient SMTP failures retry with increasing delays, up to five attempts. **Library operations → Email notifications** shows queued, accepted, failed and skipped emails without recipient addresses.

`npm run email:worker -- --once` runs a single scheduling and delivery cycle. It can send real messages when pointed at the live database. A crash after SMTP acceptance and before SQLite records success can result in a repeat delivery.

## Reports and CSV exports

Run `npm run db:migrate` after updating the app. Open **Library operations → Reports** as a Library Admin or Application Admin. Circulation covers checkouts, returns, and approved renewals in the selected Kathmandu date range. Inventory shows current copy states per department. An edition assigned to several departments counts in each department and once in the summary. Overdue loans and assessed fine balances reflect the current data.

**Export CSV** downloads up to 5,000 matching rows across all pages. The export uses the selected report and filters. Fine amounts are in NPR. Larger exports require narrower filters. Successful exports record the staff account, filters, row count, and time.

## Catalog and inventory tools

Run `npm run db:migrate` after updating the app. In **Catalog**, use **Manage** to edit an edition or change a copy’s status. Staff can mark copies lost, damaged, or withdrawn, or restore them to available. Copy status changes require a reason. A loan or ready hold has to be resolved before changing its copy’s inventory status.

**Bulk import** uses UTF-8 CSV with one row per copy. Download the template for the column names. Enter a title, accession, and shelf on every row. An empty condition defaults to good. Separate existing department names with `|`. Repeat the same edition metadata on its rows. Matching ISBNs and exact ISBN-free matches reuse existing editions. Conflicting metadata, ambiguous matches, or duplicate accessions prevent the entire import. The preview checks up to 500 rows and 256 KB per file before staff confirm the import.

**Stock checks** can cover one department or the whole library. A check snapshots copies that are available, damaged, or under repair at the start. Staff record accessions and review uncounted and unexpected copies. Finishing records missing copies for review. Counts and discrepancies are separate from inventory status changes.
