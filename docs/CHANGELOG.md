# Changelog

Stable Docker release history starts at **v1.0**, listed in release order. The current stable image is **v1.0.7**. The iPhone app is versioned separately and remains in testing.

Prerelease changes are recorded separately in the [beta changelog](beta-changelog.md).

## v1.0 — Initial stable release

Published version and image tag: `1.0.0`.

- Establish the stable Docker channel on `main` with `latest` and numbered images, plus a separate `beta` channel for testing.
- Track Employment, Business and Personal expenses, split allocations, receipt originals and reviewed receipt drafts.
- Manage clients, quotes, invoices, payments, recurring drafts, saved services, email templates and automatic reminders.
- Organise overnight trips and meals, import bank CSVs and export records for review.
- Provide owner and tax-agent access, authenticator 2FA, account recovery and host backup tools.
- Gate published images with server and browser checks; preserve the existing data directory and database format.
- Maintain the optional iPhone companion in its own repository with independent versions.

## v1.0.1

- Promote all changes tested through v1.0.1-beta.4 to the stable channel. Publish `1.0.1` and update `latest`.
- Add PocketSmith bank feeds with encrypted credentials, manual/hourly sync, transaction review, expense matching and duplicate protection, including the nullable transfer flag fix.
- Keep shared navigation across Invoices, Quotes, Clients, Recurring invoices and Line item templates; provide Email settings and clearer automatic reminder controls, including a switch on each invoice.
- Permanently remove accepted expenses and their attached receipts together so deleted records cannot return to the draft inbox.
- Upgrade existing v1.0.0 databases with migration m008 while preserving existing records and settings. PocketSmith stays disconnected until configured. Back up the existing `/data` directory before upgrading; returning to v1.0.0 requires its matching backup.

## v1.0.2 — Stable Docker release (2026-10-17)

Promotes the tested 1.0.2-beta.1–beta.13 server changes to stable. The iPhone app remains independently versioned and in testing.

- Editable saved services and invoice numbers, reuse of permanently deleted invoice numbers, per-invoice reminder wording and email copies.
- Monthly, quarterly and yearly budgets; vehicle logbook and cents-per-kilometre comparison; separate overnight spending.
- Browser page URLs, clearer settings, consistent allocation labels and colours.
- Optional setup token, in-app AI modes, workspace timezone, full backups, restore and account privacy controls.
- Saved-address sync, drive timing/route support, longer-lived mobile sessions and server notification polling support.
- Docker-first documentation, support forms and installation defaults now target stable.

Back up the complete data directory before upgrading from 1.0.1. Startup applies migrations m009–m019. Keep the existing `/data` mount; legacy AI environment settings remain supported. Rollback requires the matching old backup and image. No iOS build is released by this update.

## v1.0.3 — Website sign-in persistence (2026-10-18)

- Replace the website’s fixed 12-hour sign-in expiry with a rolling 30-day inactivity period, matching the iPhone session policy. Authenticated activity renews both the server deadline and browser cookie.
- Preserve immediate sign-out, password/2FA revocation, account disabling, tax-agent permissions and the five-minute 2FA challenge. Expired or revoked sessions cannot be renewed.
- Include the AGPL licence and copyright notice in the container and label the image licence.

No database migration is added. If your old website session has already expired, sign in once after updating. Private browsing, cleared cookies and external sign-in gateways can still end a browser session.

## v1.0.4 — Source access and release preparation (2026-10-18)

- Promote the changes tested in 1.0.4-beta.1 and 1.0.4-beta.2 to stable.
- Use the maintainer's GitHub username in copyright notices and a generic local-network example in tests.
- Add Source & licences links at login, in the sidebar and in Settings. Download the matching application source, build scripts, checksums and available dependency licence notices directly from the container.
- Point installation/help links to the installed build revision or matching release channel.
- Update release documentation and cleanup guidance. At the time of v1.0.4, repository/package visibility and dependency-source distribution were still release-preparation tasks.

No database migration is added. Back up the existing data directory, update the image, keep the same `/data` mapping and refresh the browser. Existing settings, receipts and sessions are retained. The iPhone app remains in testing and is not updated by this release.

## v1.0.5 — Public Docker release packaging (2026-10-18)

- Build from the cleaned repository and synthetic test fixtures.
- Retain and verify dependency source archives alongside application sources, notices and inventory; expose downloads without requiring GitHub access.
- Refresh Debian runtime packages and stop builds if source collection or archive verification fails.
- Prepare the Unraid Community Apps profile, public icon and installation metadata. Listing remains subject to Unraid review.
- Attach source packages, inventories and checksums to numbered stable GitHub releases.

No database migration is added. Preserve the existing data volume and back up before updating. The image is larger because dependency sources accompany it. The iPhone app remains in testing.

## v1.0.6 — Refined workspace and simpler deductions (2026-11-03)

Promotes the complete tested 1.0.6-beta.1–beta.19 series to stable.

- Simplify equipment deductions with automatic treatment suggestions, purchase details and use splits, saved annual rules, schedule import and receipt linking after creation. Retain accountant-entered figures and guard against duplicate ordinary deductions.
- Add full-page invoice and quote editing, recoverable drafts, actual PDF previews, three branded layouts, quantity types, selected supporting attachments and optional email copies. Keep paid invoices locked; retain earlier issued revisions.
- Support pasted formatted signatures with linked HTTPS images and natural proportions.
- Refine navigation and topic-based settings, use the notification bell for actionable exceptions, and add owner notification preferences and calendar/financial-year dashboard comparisons.
- Improve Document inbox with background reads, local payslip extraction, retry recovery, bank matching and retained originals.
- Add fixed-rate home-office diaries and reviewed imports, supporting tax documents, branded WFH and mileage PDFs, and verified nightly local backups.
- Limit tax agents to selected financial years and supporting tax records; add permanent account removal and new-IP sign-in alerts.
- Add multiple workspace filters, renamed categories, sortable expenses, calendar popups with Safari fixes and due dates that follow payment terms until overridden.
- Update the SQLite runtime and audited dependencies, preserving matching source archives and licence downloads.

Back up the complete data directory before upgrading. Startup applies migrations m020–m028 from stable 1.0.5; beta.19 already has these migrations. Keep the existing `/data` mount. After upgrading from stable 1.0.5, select the financial years to share with existing tax agents. Rollback requires the matching previous image and backup. The optional iPhone app is not updated by this release.

## v1.0.7 — Overnight review, invoicing and vehicle workflows (2026-12-20)

- Review actual overnight spending, employer allowances and ATO evidence benchmarks by day. Reference amounts never replace or cap actual expenses. Record domestic and overseas costs, including reviewed currency conversions.
- Save invoice drafts without losing their PDF preview and issue from the same view. Newly issued invoices have no red DUE badge; OVERDUE and PAID IN FULL remain. First interactive online-view alerts for quotes and invoices are optional.
- Use one Vehicles workspace for drives, vehicles, running costs and reports; review fuel receipt and odometer information. Work with one receipt Inbox and saved merchants.
- Track equipment receipt/evidence changes separately from deduction changes in annual handovers. PDF readers preserve originals and respect copying restrictions.
- Web password recovery requires a verified mailbox, enrolled second factor and configured mail delivery. The owner can initiate a tax-agent reset without removing the agent’s own security controls. Terminal recovery remains available.

See [installation, migration and rollback](release-notes/1.0.7.md).
