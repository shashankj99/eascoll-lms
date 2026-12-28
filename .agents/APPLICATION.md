# Application context

Eastern College of Engineering uses this private, single-college library management PWA. The root route sends signed-out users to sign-in and authenticated users to their authorized workspace. The product has no public landing page or self-registration.

## Accounts and permissions

| Role | Default scope |
| --- | --- |
| Application Admin | Has every application permission, including account provisioning, role and grant administration, college-wide configuration, audit review, and library operations. |
| Library Admin | Manage catalog, accessions, departments, member records, circulation, holds, fines, notices, library policies, and authorized reports. Cannot assign Application Admin privileges. |
| Teacher | Browse the shared catalog and see own loans, holds, and fines. Place holds and request renewals where policy permits. |
| Student | Same self-service scope as Teacher, with separately configurable loan, renewal, reservation, and fine policies. |

Define named permissions and resource scopes in a central policy. Accounts may hold explicit grants where the college needs delegation. Department membership supports classification and reporting. Department-limited staff access requires an explicit scope. Derive ownership from the session and audit grant changes.

## Catalog and circulation

- Identify student borrowers by PU registration number and teachers by staff number. Library Admins can register a borrower without an email or sign-in account. Linking an existing account enables self-service loan history.
- Maintain departments, subjects, shelf locations, editions, and physical copies. An edition holds shared metadata such as title, author, publisher, edition, year, ISBN and optional classification. Associate editions with multiple departments where relevant. A physical copy has its own unique accession number, shelf, condition, and inventory state. Retain historical links when records are archived.
- Support catalog search and filtering, bulk catalog/member import with preview and validation, duplicate review, acquisition and accessioning, stock checks, and marking copies lost, damaged, under repair, or withdrawn.
- Scan the publisher's EAN-13 book barcode during catalog intake. A book ISBN identifies a title, edition, and format. Copies of the same edition may share it. Look up the ISBN in the local catalog first, then use a provider such as Google Books to suggest editable metadata. Validate the ISBN checksum, offer manual ISBN or full metadata entry, and allow non-ISBN books. Review matches before saving. Use manually entered accession numbers for checkout and returns. Copy labels and copy scanning are outside the initial scope. [International ISBN Agency](https://www.isbn-international.org/content/what-isbn/10) · [GS1](https://support.gs1.org/support/solutions/articles/43000734333-what-is-isbn-) · [Google Books API](https://developers.google.com/books/docs/v1/using)
- Support issue, return, renewal, hold queue, pickup windows, and staff-reviewed exceptions. Check availability, eligibility, open holds, and borrowing limits on the server. Preserve circulation history and record exceptions with the actor and reason. Show members their current obligations and due dates.
- Borrowers with linked accounts can request a hold on an edition or one renewal on a current loan. Library Admins approve or decline renewals, prepare holds in queue order, and can cancel holds with a reason. A competing active hold prevents renewal. Checkout completes a ready hold for its intended borrower, and the reservation expires after the third following Kathmandu calendar day.
- Provide configurable loan length, renewal caps, simultaneous loans and holds, reminder timing, grace days, fine start thresholds, daily rates, caps, and library closure rules. Specify whether due dates and fines count calendar or open-library days. Apply a versioned rule to existing loans according to an explicit college policy. Use local calendar dates for due-day calculations and integer minor units for money. Record assessed fines, payments, waivers, and adjustments as auditable entries. Confirm rates, caps, counting rules, timezone, currency, and payment procedures with the college before production.
- The current circulation policy uses Kathmandu calendar days and NPR. A checkout keeps the loan period, grace days, and daily rate from the policy version in effect at issue. The rate applies to calendar days after the due date and grace period. Returns record the final assessed fine. Loans created before policy settings retain their recorded due dates and accrue no new fines.
- Email checkout and return confirmations, upcoming due reminders, overdue notices, and hold-ready alerts. Track delivery attempts for authorized staff.

## Analytics and reports

Provide an authorized analytics workspace with date range, department, member role, subject, and status filters where applicable. Support drill-down to authorized detail and CSV exports using the same definitions and filters as the screen.

| Area | Reports |
| --- | --- |
| Collection and inventory | Editions and copies by department, subject, shelf and state, acquisitions, available and loaned copies, lost, damaged or withdrawn stock, and missing accession or metadata records |
| Circulation and demand | Issues, returns, renewals, usage trends, popular and unused titles, unique borrowers, department and role breakdowns, hold demand, wait times, fulfillment, and expired pickups |
| Overdues and fines | Active overdues and aging, overdue rates, assessed, paid, waived and outstanding fines, balances, and adjustments |
| Operations | Member activity summaries, changes to policies and privileges, stock discrepancies, and notification delivery and failures |

Define each metric’s date basis, denominator and scope. Distinguish edition counts from copy counts and avoid double-counting overall totals when editions span departments. Apply the college's timezone to reporting boundaries and restrict personally identifiable drill-downs and exports to authorized operators.
