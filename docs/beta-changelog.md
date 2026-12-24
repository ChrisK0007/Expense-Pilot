# 1.0.8-beta.3

- Choose **Show street map** in Review drive to see streets behind the route. The same control works in **View route** on saved journeys and in **Split selected**.
- Zoom, pan or fit the route. GPS and estimated sections keep their colours and recording gaps stay separate.
- Street maps are optional. The browser remembers the choice per account. OpenStreetMap receives requests for images of the visible area. The route remains usable if the images fail to load.
- Update pypdf to 7.2.0 for [CVE-2026-150312](https://github.com/py-pdf/pypdf/security/advisories/GHSA-vxwm-8m4v-3m2w), reported by the dependency audit.
- No database changes from beta.2.

# 1.0.8-beta.2

- Back up completed drives from build 35, restore the route on another device and review it on the web or in the app. Drafts stay separate from posted mileage.
- Plan future WFH hours and confirm actual hours later. Both features add database tables. Save a full backup before upgrading.
- Remove Pillow ImageMath and its native arithmetic module from the Docker runtime. Both container checks verify this mitigation for CVE-2026-137940. The targeted audit exception is tied to Pillow 13.0.0 pending a fixed release.

# 1.0.8-beta.1

- Starts the next beta series after stable 1.0.7. This replaces beta.22 on the moving beta channel; the previously published numbered image is retained.
- Includes the same direct receipt upload support for iOS build 30. No application logic or schema changes from 1.0.7-beta.22.

# 1.0.7-beta.22

- With Expense Pilot iOS build 30, share an original receipt photo or PDF directly to the server Receipt Inbox on a supported HTTPS connection.
- Device grants only allow Inbox uploads and expire after 24 hours. Safe retries avoid duplicate receipts. If direct upload is unavailable, use the existing staged import.
- No new database migrations. Test on a separate beta instance before using direct upload with live receipts.

# 1.0.7-beta.21

- Review overnight trips day by day with out-of-pocket spending, travel allowances and ATO reasonable amounts shown separately.
- Record allowance coverage, employer-provided meals, and reimbursements without counting them as deductible spending.
- Review evidence requirements against the applicable ATO benchmark. The benchmark does not raise or cap the amount actually spent.

# 1.0.7-beta.20

- Saving an invoice draft keeps its PDF preview open. Review the persisted draft and use Issue without email from the same view.
- Newly issued invoices show no red DUE badge. Overdue and Paid in Full badges remain, as do due dates and reminders.
- Copied and recurring invoice drafts flag payment instructions that differ from current defaults without rewriting saved instructions or issued documents.
- Annual handover revisions can flag equipment receipt and confirmed annual-record changes separately from deduction totals. Existing evidence sharing is unchanged.
- No new database migration over beta.19. The stable 1.0.6 migration regression uses a disposable populated SQLite database.

# 1.0.7-beta.19

Receipt and document readers now accept encrypted PDFs that open without a password and allow content copying. Separate messages explain opening passwords and copying restrictions. Original PDFs are preserved.

# 1.0.7-beta.18

Rounded invoice payment badges, grey headings and opt-in owner-private online document-view alerts. See docs/document-views.md for privacy, expiry and detection limits.

# Beta changelog

Prerelease changes, newest first. Entries describe the version at the time; use the [stable changelog](CHANGELOG.md) and [release channels](releases.md) for current stable information.

The 1.0.6-beta.1–1.0.6-beta.19 series was promoted to [stable 1.0.6](release-notes/1.0.6.md).

## 1.0.7-beta.17 — Vehicles and drive review (2026-12-08)

- Vehicles now opens on Drives, where you can log a journey, review the selected day or search journey history. Existing Drive review bookmarks open this tab.
- Use Vehicle details & costs for vehicle profiles, odometer readings, fuel and expenses. Open Reports for mileage PDFs, journey CSVs and vehicle method comparisons.

## 1.0.7-beta.16 — Web password recovery and Docker verification (2026-12-08)

- Web password resets require a verified mailbox and an enrolled authenticator or unused recovery code. Owners also verify their own second factor when requesting a tax-agent reset. Accounts without 2FA can use terminal recovery.
- Fix verification of published Docker beta images and update the installation instructions.

## 1.0.7-beta.15 — Cryptographic dependency refresh (2026-12-05)

- Update server and optional push-relay cryptography from 50.0.2 to 51.0.1. Existing credential formats, encryption keys, sessions and records remain unchanged; no migration or key rotation.
- Refresh the existing Python 3.12 base during CI, audit both requirements, and verify old-library synthetic encrypted credentials and relay signing before the normal API/browser gates.
- This server beta does not update stable, iOS or a live installation. Existing publication workflows remain unchanged.

## 1.0.7-beta.14 — Manual overnight costs and currency review (2026-11-30)

- Add opt-in reviewed currency conversion across manual expenses, receipt review and overnight costs, with frozen snapshots, separate bank AUD and correction history. See [coverage and limitations](currency-conversion.md).

- Add **Log actual cost (no receipt)** to domestic and overseas trip cards and spending reviews. Record meals, incidentals, accommodation, transport or other actual costs without an attachment; notes and foreign-currency details are optional.
- Save actual costs to the existing expense ledger as **To review**, with AUD totals, structured reviewed conversion snapshots and compatible legacy foreign-payment notes. Retrying the same save uses the existing durable request reference; a matching recorded cost prompts a duplicate warning.
- Keep allowances, reasonable-amount comparisons and explicit claim review separate. Logging without a receipt does not establish substantiation eligibility. Migration m042 adds conversion provenance, history and a public-rate cache without revaluing existing records.
- Server beta release only; the native integration remains a separate draft for the larger iOS update.

## 1.0.7-beta.13 — Recovery, passive protection and fuel provenance (2026-11-27)

- Recover through a verified SMTP mailbox with short-lived single-use links, normal password validation and existing MFA. Owners can initiate tax-agent recovery after reauthentication; successful recovery revokes sessions without changing roles or MFA. Terminal recovery remains available.
- Review passive decoy events in owner Security settings. Monitoring is the default; optional temporary source blocking includes authentication exemptions and owner unblock controls.
- Preserve estimated, confirmed-dashboard and unknown fuel readings through save/reopen, reports and CSV. Historical readings remain unknown; only explicitly confirmed readings contribute to fuel economy.
- Add migrations m039–m041. See [requirements and limitations](beta13-recovery-protection.md). No FY26–27 tax forecast changes or iOS release.

## 1.0.7-beta.12 — Account protection and Australian dates (2026-11-17)

- Enter odometer and drive-split dates as DD/MM/YYYY, with separate time inputs and the calendar retained. Drive splits use the workspace timezone and require an explicit choice for repeated DST times. Active sessions and recent sign-ins use Australian date formatting in the workspace timezone.
- Verify mailbox ownership from Settings → Security using a short-lived, single-use emailed code. Existing accounts, sessions and recovery remain available; unverified addresses are labelled honestly.
- Apply durable per-account and anonymous-source API quotas, retain authentication-specific limits, reject malformed JSON envelopes and cross-site browser mutations, and require exact password inputs.
- Harden setup email and uploaded-reference validation, disable application debugging explicitly, redact labelled credentials in Python logs, and exclude signing credentials and private files from build/source bundles.
- Add migration m038 without rewriting historical migrations or records. See [security controls and deployment requirements](security-controls.md).

## 1.0.7-beta.11 — Security and privacy (2026-11-15)

- Improve session privacy and request logging while preserving setup, sign-in and client compatibility.

## 1.0.7-beta.10 — Fuel receipt prefill and billing fixes (2026-11-15)

- Read the printed litres and time from a fuel receipt and estimate the fill-up odometer from an actual reading and synced journeys. Confirm the figures and whether the tank is full or partial before saving.
- An unaccepted quote link expires at the end of its validity date. Accepted quotes remain viewable until converted or deleted. An accepted quote can be deleted before conversion.
- Apply default payment instructions to invoices converted from quotes without payment details. Return the saved default to the iPhone app and let users apply it while editing an invoice.
- Clear paid-invoice alerts and other activity from the notification bell. Dismissals are saved per account.

## 1.0.7-beta.9 — Vehicle running costs and billing (2026-11-15)

- Open a vehicle’s Running costs report to see recorded fuel spend, operating costs, cost per kilometre, and fuel economy between full tanks. Link fill-up details to the original expense, and export the report to CSV.
- Include an online acceptance link when emailing a current quote. Clients can view or download the quote, enter their name and accept it. The owner can see the acceptance and convert the quote to a draft invoice.
- Select a client explicitly on new invoices. Preview receipts before recording a payment and review the full message and PDF when sending billing emails. Numeric manual invoices advance the automatic sequence when issued.

## 1.0.7-beta.8 — Expanded year comparison (2026-11-15)

- Compare combined expense allocations, business expenses, employment expenses, business income or employment income on Overview. The selected measure also appears in View monthly figures.
- Chart employment pay by payment date and show annual income statements separately in the full financial-year view. Clarify that the expense chart excludes overnight costs.

## 1.0.7-beta.7 — Payslip review and clearer amounts (2026-11-14)

- Show the payment financial year when reviewing or editing payslips. Flag pay periods that cross 30 June and keep current pay distinct from year-to-date figures.
- Place Inbox directly below Overview. Give Recent invoices two dashboard columns on desktop and readable rows on phones.
- Show a badge next to partially allocated expenses. Hover, focus or tap it to see the allocated amount and any employment/business split.

## 1.0.7-beta.6 — Saved merchants and workspace spacing (2026-11-12)

- Reuse saved merchant and payee names in new expenses and receipt reviews. Add alternate names for bank descriptions and group the Expense report by the preferred name. Migration m032 seeds the directory from existing expenses.
- Restore even padding inside Overview cards, with more room for long labels and totals.
- Separate the Category budgets, Recurring expenses and Bank transfers sections. Let headings and actions wrap on narrower screens.

## 1.0.7-beta.5 — Inbox review, setup and billing contacts (2026-11-12)

- Combine unfiled documents in one Inbox. Save edits in place, magnify the original on hover and browse multipage PDFs beside the form.
- Show release notes once per user after an update. Reopen them from **What’s new** beside the version number.
- Guide new owners through workspace preferences, expense capture, banking, invoicing and account protection.
- Reuse a saved ATO salary band by employer and financial year. Confirm a suggested band from the annual base salary on a reviewed payslip, or choose a band directly.
- Store phone numbers and multiple billing contacts per client. Select the recipient per invoice and preserve issued invoice snapshots.
- Remove the **Recent expenses** card from Overview. This update applies migration m031.

## 1.0.7-beta.4 — Actual-cost claims and expense review (2026-11-11)

- Keep Expenses and Bank accounts navigation visible on their subpages. Remove Drive tools from Vehicles and show reviewed ordinary business allocations on Overview.
- Compare actual costs and fixed rate in Home office. Link bills, assess employment and business usage, and use logged hours for electricity calculations.
- Look up overnight reasonable amounts by trip date, locality or country and salary band. Review and confirm actual eligible trip costs before they enter the forecast.
- Review recurring expense drafts against posted bank charges and pair transfers and credit-card repayments across accounts.
- Link billable business expenses to invoice lines and save revisions of reviewed annual handover figures.
- Migration m030 adds storage for the new workflows. Take a full backup before updating the beta container.

## 1.0.7-beta.3 — Complete server page design (2026-11-11)

- Extend the shared page layout to banking, deductions, drives, vehicles, Home office, overnight spending, income, reports, documents, adviser questions and the tax forecast.
- Include every billing destination: invoices, quotes, clients, recurring invoices, services and prices, billable time, branding and email settings. Give quotes their own status summary and add search to the client, service and time registers.
- Review bank transactions alongside the feed, view supporting documents alongside their register and answer adviser questions beside the linked record.
- Bring invoice and quote editing into a consistent two-column workspace with the actual PDF preview. Keep existing payment, reminder, draft recovery, evidence and record controls.
- Adapt record tables to labelled cards on mobile while retaining their underlying table semantics, controls and data. Both appearance themes use the shared palette.
- Refresh the receipt queue before reporting a reprocessing result, so a failed AI read can be retried immediately.

## 1.0.7-beta.2 — Web workspace redesign (2026-11-10)

- Align the web sidebar and mobile tabs with the iOS app, with related destinations grouped under Workspace, Tracking, Income and Records.
- Put quick actions, key figures and items needing attention at the top of Overview. The year comparison, financial-year forecast, income and expense breakdowns, invoice balances and allocation figures remain available.
- Group Inbox items into Ready for review and Draft. On desktop, review the original alongside its details and use Save & next to continue through the ready queue.
- Bring expense search, filters and totals together. Group Settings by account, workspace, browser and server administration.

## 1.0.7-beta.1 — Mileage estimates and WFH sync (2026-11-10)

This starts the 1.0.7 prerelease series with the application changes first published as `1.0.6-beta.21`.

- Native mileage PDFs can use the selected financial year's cents-per-kilometre rate or a logbook percentage based on saved settings or recorded trips and odometer readings. The annual kilometre cap is shared across work and business use of the same vehicle. Agreed reimbursement is reported separately.
- Work-from-home schedules and skipped dates sync across the owner's devices. One selected device receives reminders.
- Migration m029 adds storage for WFH schedules. The Docker tags for this prerelease are `:beta` and `:1.0.7-beta.1`.

## 1.0.6-beta.19 — Simpler deductions and refined workspace (2026-11-03)

- Full-page invoice and quote editing with automatic draft recovery, conflict detection and an optional live preview rendered from the actual PDF. Saving does not issue or email the invoice; paid invoices remain locked.
- Classic, Modern and Compact invoice layouts, font and brand-colour choices, logo upload and optional quantity, unit, rate, reference and client-address display. Saved documents retain their snapshots until edited and saved.
- Quantity types such as Hours, Days, Flight tests and Kilometres, including saved services and recurring invoice lines.
- Optional supporting PDFs, JPGs and PNGs with invoice emails, including existing receipts. Only selected files are sent. Up to five files, 10 MB each and 20 MB combined. Invoice PDFs remain included automatically; automated reminders do not inherit supporting files.
- Separate owner email and notification-bell preferences. Enabling email starts with future events; existing activity is not emailed as a backlog. Client reminders, security sign-in alerts and phone push preferences remain separate.
- Calendar-year or July–June financial-year chart comparisons, full-year or matched year-to-date views and saved dashboard section visibility. Future months are blank in YTD views.
- Recognised equipment purchases automatically show a suggested deduction with purchase date, useful-life planning estimate and use percentages prefilled. Advanced choices are under **Adjust deduction**. Saved annual business rules are reused; general depreciation is the fallback until eligible simplified-depreciation settings are selected. Special assets can be saved for accountant review without being claimed as ordinary expenses.
- Deductions includes receipt capture and existing receipt links. Existing imported and accountant-entered annual figures are preserved. Automated values remain estimates for review, not lodged tax-return claims.
- Direct navigation to invoices, clients, bank accounts and deductions; inline Tracking and Income groups; settings show one topic at a time. Quotes, services, recurring invoices and time stay within invoice navigation; Budgets stays under Expenses.

Migration 28 adds owner preferences, recoverable draft buffers, supporting-file storage and notification delivery records. No existing financial records are rewritten.

## 1.0.6-beta.18 — Optional email copies (2026-11-03)

- Add a Send me a copy checkbox to invoice, quote, manual reminder, payment receipt and statement send windows. Start from the saved default and allow an override for this email without changing future sends.
- Make the default and optional copy address clearer in Email delivery. A blank address uses the owner's account email. New installations default to no copy; existing preferences and automatic-reminder behaviour are retained.
- Validate the choice before queuing, preserve duplicate-send protection, and avoid copying the owner twice when they are already the recipient. Invitations and SMTP test messages remain excluded.
- Wait for the issued invoice view in the existing browser test before opening Edit, removing a timing race in release checks. No database migration or iPhone build is required.

## 1.0.6-beta.17 — Linked signatures and image proportions (2026-11-03)

- Keep pasted HTTPS signature images linked to their original URLs in the editor, saved signature and outgoing emails. Remove the server image downloader; uploaded and clipboard image files remain embedded.
- Preserve pasted sizing and spacing during insertion, retain image widths, and use natural proportions instead of conflicting fixed width/height pairs. Keep linked social icons at their pasted size.
- Allow HTTPS images through the browser image policy while retaining script, connection and other restrictions. Suppress referrers on linked signature images, remove unsafe image schemes/credentials and retain owner-only editing.
- Identify linked images that cannot load; keep Add image as a replacement option. Existing embedded signatures still work; repaste the original to use its original links. No database migration or iPhone build is required.

## 1.0.6-beta.16 — Hosted signature images (2026-11-03)

- Import public HTTPS images when pasting a formatted email signature, including hosted photos and linked social icons. Preserve supported layout, links and image sizes, and embed the downloaded image bytes in outgoing email.
- Show progress while importing and prevent saving an unfinished paste. Keep a per-image explanation when a host refuses access, requires sign-in, times out or returns an unsupported file; retain Add image replacement.
- Bound download size, time and redirects; validate public destinations and pin connections to checked addresses while preserving TLS hostname checks. Previewing, saving and sending a saved signature never downloads remote images again.
- Existing saved signatures remain unchanged. Repaste the original formatted signature to recover images that older versions replaced with placeholders. No database migration or iPhone build is required.

## 1.0.6-beta.15 — Simpler deductions and receipt linking (2026-11-01)

- Put the annual deduction and remaining value first. Keep methods, rates, history, disposal and calculation details under Advanced details, with fewer repeated confirmations.
- Reuse a linked purchase's date, cost and use percentages. Offer a suggested treatment, an already-completed write-off, or a record for the accountant to finish. Suggest useful life for supported tablets/laptops; leave unsupported lives for review.
- Choose annual tax settings once per year and save annual amounts directly. Preserve existing tax rules, history, GST adjustments, use splits and double-claim protections.
- Simplify schedule review with a financial-year selector, per-asset summary and explicit Fully claimed this year option. Infer the opening value only for a purchase acquired in that year; older assets still need their remaining value. Never infer a write-off solely from an amount pooled.
- Link an inbox receipt, upload an original, or connect a matching existing expense after a deduction is created. Receipt changes preserve deduction figures; linking a purchase excludes its ordinary claim. Unlinking returns the original to Document inbox without removing the deduction or purchase link.
- Apply migration m027 without altering saved deductions. Preserve tax-agent shared-year restrictions and the owner iPhone API; no iPhone build is required.

## 1.0.6-beta.14 — Expense organisation and equipment automation (2026-10-31)

- Add editable expense category names across the web workspace and CSV export. Stable internal category identities preserve existing expenses, receipt items, budgets and rules, including special meal handling. Older mobile clients can continue using the original names.
- Display expense tools directly above Expenses and add accessible ascending/descending sorting to Expense, Date, Workspace, Category, Status and Amount headings. Amounts sort numerically, with current filters retained.
- Suggest equipment treatment inside expense and receipt review using confirmed usage and annual tax settings. Check the full asset cost before allocation; distinguish general depreciation, employee immediate deductions, eligible sole-trader instant write-off and cases needing review. Applying a suggestion atomically creates a linked equipment record and prevents a duplicate ordinary deduction.
- Add saved tax settings per financial year and recognise the permanent $20,000 small-business threshold from 1 July 2026 under current legislation. Retain existing confirmed setups when settings change.
- Import depreciation schedules from PDF/image through the configured AI provider or locally from CSV. Save originals first, read in the background, review all figures, preserve original tax cost and reported opening/closing values, carry PC/DV balances forward, and retain fully written-off assets without repeat claims. Reject partial extractions, inconsistent balances and matching existing assets. See [scope and usage](equipment-calculations.md).
- Update pypdf to 6.21.4 to address the dependency audit’s newly reported PDF resource-exhaustion vulnerabilities.
- Apply migration m026 without changing existing records or the owner iPhone API. No iPhone build is required.

## 1.0.6-beta.13 — Focused tax access and daily workflow improvements (2026-10-30)

- Replace the Needs attention sidebar item with a top-right notification bell, showing actionable items and a link to the full queue.
- Allow simultaneous Employment, Business and Personal workspace filters on Expenses. Mixed-use records appear once if any selected allocation matches.
- Give tax agents a separate tax-preparation workspace with owner-selected financial years and supporting documents. Default to no shared years, including existing accounts. Enforce the boundary on APIs, originals, questions and exports; hide personal spending, full bank feeds, private routes, drafts, contacts and operational settings.
- Restrict Read & write agents to shared ordinary-expense classification and annual equipment adjustments. Owner corrections remain necessary for original income, billing and specialist expense treatments.
- Add permanent tax-agent account removal with email confirmation, immediate session revocation and preservation of financial records and history.
- Add reviewed automatic equipment schedules, eligible immediate deductions, GST-adjusted cost, private-use periods, annual use changes, carry-forward balances and reasoned overrides. Confirmed history remains fixed. See [calculation scope and sources](equipment-calculations.md).
- Accept formatted signature paste with supported fonts, colours, table layouts, links and clipboard images. Sanitize before insertion, embed images in outgoing mail, and flag unavailable images for replacement.
- Keep the invoice calendar open while changing months in Safari; preserve keyboard focus and existing due-date rules.
- Finish in-flight background requests before signing out so a late response cannot invalidate the next sign-in session.
- Apply migration m025 without changing the owner iPhone API. No iPhone build is required. See [tax-agent sharing](tax-agent-access.md) before granting access after the update.

## 1.0.6-beta.12 — Simpler reviews and invoice corrections (2026-10-30)

- Put Needs attention below Dashboard; reserve it for actionable exceptions. Respect valid phone drive classifications and keep ordinary unmatched bank transactions in Bank accounts.
- Automatically link clear existing-expense matches after bank sync, including receipts filed before the transaction arrived. Surface ambiguous matches and changed linked sources without altering expense amounts.
- Move optional review tools into Bank accounts, Expenses, Employment income, Vehicles and Reports. Keep adviser questions; explain the distinction between import validation and optional cross-payslip checks.
- Remove IMAP email intake and the encrypted external backup service. Operators manage external appdata backups on Unraid. Existing originals, local backups and offline recovery of beta.11 encrypted archives remain available.
- Add accessible calendar popups to AU date fields while retaining typed dates. Invoice due dates follow issue dates and payment terms until explicitly overridden; the choice persists when reopened.
- Replace invoice wording/number actions with one Edit form. Issued invoices can be corrected and reissued, with previous revisions retained. Fully paid invoices are locked; partial payments constrain client, date and minimum total. Pending amendments pause reminders and payment recording until reissued.
- Display month, year and amount on comparison chart hover, keyboard focus and touch.
- Apply migration m024 without changing the iPhone API. Regression coverage includes migration adoption, invoice revisions, both matching arrival orders, focused attention, retired services and desktop/mobile calendar/chart workflows.

## 1.0.6-beta.11 — Review workflows and sign-in alerts (2026-10-30)

- Add Needs attention and Review tools, with invoice/payslip/purchase/refund bank reconciliation, partial and combined payments, stale-preview protection and reversal history.
- Add editable merchant rules, suggestions from repeated reviewed allocations, preview/apply/undo, and receipt line itemisation feeding allocations, budgets, reports and exports.
- Add source-text evidence highlights, missing/inconsistent figure flags, payslip period/YTD checks and non-posting annual statement comparisons.
- Add daily drive review, bulk classification, conservative merge/split and undo; preserve recording gaps and uploaded journey identities.
- Add an equipment register, explicit annual depreciation and disposal review, excluding linked capital purchases from ordinary forecast deductions.
- Add record-linked adviser questions and a branded annual handover ZIP with registers, outstanding items, originals and checksums.
- Add opt-in IMAP attachment intake into drafts, and encrypted copies to an operator-mounted external destination with isolated restore tests.
- Add successful new-IP sign-in email alerts, grouped/capped delivery, history and browser/app session revocation. Existing SMTP configuration is required.
- Apply migration m023 while preserving prior records and the iPhone API. No iPhone build is included. See [Review tools](review-tools.md) for setup, limits and recovery steps.

## 1.0.6-beta.10 — Payslip columns and branded reports (2026-10-28)

- Read the supported Pay Slip Components layout locally, including wrapped employer names, payment/period dates and separate current-pay/YTD columns. Reconcile gross earnings, PAYG, net and super totals; subtract explicitly listed salary-sacrifice super from taxable pay. Unrecognised or inconsistent layouts retain the existing AI/manual review path.
- Stop mistaking the payroll SG (super guarantee) row for a Singapore-dollar marker. Real SGD and SG$ currency markers remain supported.
- Let successful rereads fill previously blank employment draft fields while retaining manual corrections, zero values and notes. Show the salary-sacrifice calculation during review. Extraction still never files income automatically.
- Add the Expense Pilot logo to every WFH and mileage PDF page, with the app’s purple headings/table headers and neutral text, rules and alternating rows. Keep report calculations, evidence and pagination unchanged.
- No database migration or iPhone build. Tests use synthetic payroll fixtures; private source documents are not distributed.

## 1.0.6-beta.9 — Faster payslip extraction with Ollama (2026-10-28)

- Read complete, explicitly labelled current-pay text payslips locally even when AI is enabled. Keep YTD and ambiguous amounts out of current-pay fields. All extracted figures still require review before saving income.
- Retain partial local fields with a visible review warning if AI is unavailable; keep manual drafts and original documents. Scanned or unsupported documents still report a clear failure when no local fields are available.
- Use a shorter employment-document prompt, disable Ollama thinking and cap generated output at 2,048 tokens. Reject truncated responses. Allow Ollama reads up to five minutes; cloud-provider and connection-test limits remain unchanged.
- No database migration, provider switch or iPhone build.

## 1.0.6-beta.8 — Reliable payslip reading behind a proxy (2026-10-27)

- Read uploaded documents in bounded background jobs and poll progress with short requests, so slow AI reads do not hold a browser request open across the proxy timeout. Apply this to capture, individual retries, bulk reprocessing and employment-document review.
- Reuse an active read for repeated clicks; preserve original documents and manual drafts after failures. Interrupted reads can be retried from Document inbox, including after a container restart. The standard single-worker deployment handles at most two reads at once.
- Replace raw JSON parsing errors from HTML gateway pages with useful messages and HTTP status. Retry temporary progress-check failures without repeating the upload or AI request. Report AI timeouts explicitly and recover the review button after a failed read.
- Recheck permissions and filed/deleted documents before saving extracted suggestions. Extraction still never writes employment income or expense records. No database migration or AI-provider change.

## 1.0.6-beta.7 — Document inbox, payslips and bank matching (2026-10-27)

- Make notes optional for manual WFH sessions and reviewed imports. Existing notes, original reports and history are retained.
- Rename Receipt inbox to **Document inbox**. Add payslip and annual income-statement review, with automatic gross/PAYG extraction using the configured AI provider. Explicitly labelled text payslips can be read locally without AI. Keep uncertain fields blank and YTD figures separate; require review before saving income.
- Link each employment original to its income record, prevent simultaneous expense/income filing, check duplicate and overlapping pay, and block annual statements that would overlap the same employer’s recorded pay. Deleting income returns its original to the inbox. Keep originals in full backups.
- File covered home-office bills directly from the inbox, choosing the cost type and confirming personal payment. New evidence is unallocated, with no extra percentage or separate bill deduction.
- Suggest bank matches from already-synced posted AUD purchases, using exact amounts, recognisable merchants and dates within three days. Link on filing; reuse a matching existing expense where possible. Ambiguity needs review, and explicit Cash / other choices remain excluded from later automatic matching.
- Add **Bank accounts → Match previous expenses**, with a preview, account filter and selected-match confirmation. Match only unique pairs and recheck all selected records under a write lock before applying any changes.
- Add migration m022 for employment document links, pay periods, record versions and explicit cash choices. Earlier migrations remain unchanged. Back up before updating; an older image requires its matching pre-update backup.

## 1.0.6-beta.6 — WFH import and document previews (2026-10-27)

- Import WFH Logbook Australia PDFs and Expense Pilot diary CSVs through a review screen. Choose Employment or Business, complete missing work descriptions, and check dates, breaks and session timezones before saving.
- Reject partial PDF extraction, invalid hours and overlapping sessions. Skip existing or previously removed imports, including retries after a lost response. Selected sessions save together or not at all.
- Preserve the original report in Documents and retain original logged/updated timestamps and source values in import history. Imported sessions link to their source; PDF logbooks distinguish source timestamps from Expense Pilot import timestamps. No monetary totals from a report are imported and claim settings are unchanged.
- View documents inside Expense Pilot: PDF page navigation and zoom, images, plain-text Word/TXT previews and cell-value Excel/CSV previews. Downloads retain original bytes. Password-protected or unsupported previews provide a download fallback.
- Keep each new success notification visible for its full duration when messages arrive close together.
- Process previews locally with bounded resources and authenticated owner/tax-agent access. No document content goes to an external viewer or AI service. No new schema migration.

## 1.0.6-beta.5 — Fixed-rate home office, printable logbooks and documents (2026-10-27)

- Simplify Home office to the fixed-rate method. Remove actual-cost selection, method comparisons and the optional employee standard-deduction comparison. Existing actual-cost settings and records are retained; the claim stays pending until fixed-rate confirmations are reviewed and saved.
- Add bill evidence directly without entering use percentages. Save the receipt, expense and classification safely with retry protection; new evidence has no separate allocated deduction. Existing expense allocations remain unchanged, while covered bills are excluded from duplicate forecast deductions. Separate assessed equipment and other costs outside the hourly rate retain their existing checks.
- Download a WFH logbook PDF with the financial-year summary, employment/business hours, monthly totals, session times, breaks, creation/update timestamps, work notes and evidence checklist. Clearly distinguish estimated deductions, pending claims and amounts included in the forecast.
- Download a mileage PDF for a vehicle, date range and workspace, with distance summaries and monthly journey details. Include routes, purposes, saved odometer readings, use percentages and an optional user-entered reimbursement rate. Never invent missing odometer readings or apply reimbursement amounts to the tax forecast.
- Add **Reports → Documents** for tax returns, private health statements and other supporting files, with titles, categories, optional financial years, notes, search, downloads and duplicate detection. Keep these files out of claims, income and receipt AI processing. Apply owner/tax-agent permissions and retain originals in manual and automatic backups.
- Keep vehicle actions disabled while records load, so an early click cannot be lost before the form is ready.
- Add migration m021 for document metadata without changing the twenty released migrations. Preserve CSV exports, allowances and audit history. No iPhone build. Take a full backup before updating; rollback needs its matching backup because older images do not recognise m021.

## 1.0.6-beta.4 — Clearer home office and verified automatic backups (2026-10-27)

- Replace the long Home office dashboard with a compact claim/hour summary and separate Hours, Bills & receipts, Claim and Allowances views. Remember the selected view on reload. Keep method comparisons and optional tax guidance expandable; only show the checks for the selected method in claim settings. Preserve calculations, records, permissions and existing migrations.
- Add nightly automatic backups at 02:30 workspace time, keeping seven (`BACKUP_TIME`, `BACKUP_KEEP`; zero disables). Verify the database snapshot and read every completed ZIP member back against its checksum before rotating older backups. Pin receipt originals before releasing the brief database reservation; compression runs without a write lock. Isolate archives by a local installation ID. Settings → Data & privacy shows the last result and offers **Back up now**.
- Add opt-in `TRUSTED_PROXIES` for per-visitor sign-in limits behind a verified reverse proxy. Default behaviour stays unchanged; trust exact proxy addresses and restrict direct access before enabling.
- Reuse Docker cache metadata carried in the published beta image, without creating an Actions cache or additional build artifacts. Refresh dependency layers on the first build each UTC day and pull the current base; stable builds remain uncached.
- Keep dependency source archives bundled with the application. No FUSE/storage warnings, repository-wide reformat or new database migration in this release.

## 1.0.6-beta.3 — Home office (2026-10-27)

- Add Home office under Tracking, with separate employment and sole-trader hours, breaks, workspace timezone and an edit history. Reject overlapping sessions, stale edits and accidental duplicate retries.
- Compare fixed-rate and actual-cost deductions by financial year. One annual method prevents covered running costs being claimed again through the ordinary expense forecast. Missing confirmations or evidence leave the selected deduction pending.
- Link original expense bills, preserve spending and use percentages, and require an assessed amount for equipment/depreciation and occupancy. Reimbursements are excluded.
- Record employer allowances, with an explicit choice about whether they are already included in gross pay. Annual salary overrides replace the recorded total.
- Export the diary, bills, calculations, allowances and relevant edit history to CSV. Tax agents can view/export; editing follows their existing permissions.
- Show an optional employee standard-deduction comparison separately from the forecast. This beta does not calculate a final tax return, depreciation schedules or GST/BAS.
- Add migration m020 without altering existing data or the 19 released migrations. Full backups retain home-office records and attachments. SQLite 3.54.1 and database health checks remain included.

See the [Home office guide](home-office.md). Take a full backup before updating. An older image cannot open a database after m020; rollback requires the matching pre-update backup.

## 1.0.6-beta.2 — SQLite reliability (2026-10-27)

- Build and pin SQLite 3.54.1, including the upstream WAL-reset corruption fix. Verify the downloaded source checksums and the library version/source ID actually loaded by Python.
- Preserve existing databases, receipts, credentials and all 19 migrations. This updates the database engine; it does not repair an already-corrupt file or replace user records.
- Check HTTP availability and database structure in the Docker health check. Missing or malformed databases report unhealthy without automatic repair. Checks have a bounded execution time and include active WAL data.
- Retain the matching SQLite source, build command, notices and version in the downloadable dependency bundles.
- Update Pillow to 13.0.0 and pypdf to 6.21.2 to resolve the existing dependency audit findings; receipt, image and invoice workflows remain covered by the release checks.
- Test the upgrade from Debian SQLite, retained records, backup integrity and a deliberately damaged session table. Reduce temporary browser evidence retention to 3 days.

Take a full backup before updating. Keep any recovery snapshot until a fresh backup has been verified and the repaired application's records and receipt attachments have been checked. Stable remains v1.0.5; WFH development is not included in this reliability release.

## 1.0.6-beta.1 — Stable source packaging sync (2026-10-18)

- Bring the v1.0.5 dependency source packaging, publication checks and documentation into beta.
- Keep beta images separate from latest and use a distinct Unraid name, port and data folder.
- No application database migration or iPhone release.

Publication verification: [run 39089596737](https://github.com/ChrisK0007/Expense-Pilot/actions/runs/39089596737) passed after correcting the browser test to wait for the invoice view before closing its dialog. Application behavior is unchanged by that test correction.

## 1.0.4-beta.2

- Add source and licence links at login, in the sidebar and in Settings, with version-matched application source downloadable directly from the container.
- Package build scripts, checksums, dependency versions and available third-party licence notices without workspace data or Git history.
- Make installation/help links follow the installed build revision or release channel.
- Refresh the release checklist and document pending GitHub history/image cleanup, repository settings and dependency-source distribution checks. Stable remains 1.0.3.

## 1.0.4-beta.1

- Use the maintainer’s GitHub username in project and container copyright notices.
- Replace the local Ollama test address with a generic private network example. No application behaviour or database schema changes are included.

## 1.0.3-beta.1

- Bring the website session fix from stable v1.0.3 into beta: authenticated activity renews the browser cookie and server session for 30 days of inactivity instead of forcing sign-in after 12 hours.
- Preserve expiry, logout, password/2FA revocation and account permissions; no database migration is added.
- Include the approved AGPL licence/copyright and licence image metadata.

## 1.0.2-beta.13

- Show split expense allocations as separate purple Employment and green Business badges, with capitalised labels, in expense tables and recent expenses.

## 1.0.2-beta.12

- Add revocable persistent iPhone sessions with a rolling 30-day inactivity deadline. Browser sessions retain their existing lifetime.
- Preserve explicit sign-out, password/2FA revocation and account/server isolation.

## 1.0.2-beta.11

- Add per-device notification preferences and server event/review support for the iPhone test app.
- Current iPhone builds read server alerts directly while connected; a shared push relay is not part of the standard self-hosted setup.

## 1.0.2-beta.10

- Sync saved drive addresses between iPhones signed in to the same server account.
- Version each address, retain deletion tombstones and acknowledge repeated changes safely; concurrent edits require an explicit choice.
- Keep address collections private to each login, including tax agents, and preserve them in server backups.

## 1.0.2-beta.9

- Simplify Settings into fixed topic groups with clear email, receipt AI, security and data controls, consistent spacing and mobile navigation.
- Remove Ollama fields from the beta Unraid template; configure AI in the app while retaining existing environment compatibility.
- Make SETUP_TOKEN optional. A configured token remains enforced, and first-owner creation still closes after setup. Hide the token field when not required.
- Remove backups from the workspace setup checklist. Optional downloads remain under Data & privacy.

## 1.0.2-beta.8

- Add an owner-managed workspace timezone in setup and Settings; suggest the browser's timezone on new installs and retain Brisbane on upgrades.
- Apply regional dates and daylight saving to invoices, reminders, recurring drafts, budgets, bank-sync date windows, tax-period progress and vehicle logs.
- Share the timezone with native iOS and retain each recorded trip's timezone for safe offline upload after a setting change.
- Use workspace time for odometer entry and bank-feed timestamps; reject daylight-saving gaps and explicitly resolve repeated clock times.
- Preserve saved calendar dates and UTC timestamps. AUD, Australian financial years and tax rules are unchanged.

## 1.0.2-beta.7

- Add No AI, local Ollama, existing/remote Ollama and cloud API modes with encrypted keys, connection testing and explicit cloud consent. Preserve legacy Ollama configuration.
- Add client-email BCC copies and consistent dashboard invoice status labels.
- Add portable Docker deployment, setup checklist, public server discovery/API compatibility and privacy/account controls.
- Add authenticated full backup download and verified restore into an empty volume.
- Make mobile expense/receipt uploads idempotent with deletion tombstones.

## 1.0.2-beta.6

- Retain reviewed iPhone route maps on the server and acknowledge exact retry-safe uploads before phone cleanup.
- Preserve deletion receipts so delayed retries cannot recreate deleted journeys; alphabetise expense categories.

## 1.0.2-beta.5

- Support native invoice creation and separate overnight spending/allowance comparisons for the iPhone test app.
- Keep overnight spending separate from the ordinary expense forecast.

## 1.0.2-beta.4

- Give web pages bookmarkable URLs; preserve the page through refresh/sign-in and support browser Back/Forward, including shared billing pages and tax agent settings.
- Add monthly, quarterly and yearly category budgets with a selectable starting month, full-period spending totals, date ranges, duration editing and copying of the previous period.
- Preserve existing monthly budgets and API compatibility with iPhone 0.5.0. Add migration, financial-period and desktop/mobile navigation regressions.

## 1.0.2-beta.3

- Add category budgets and comparison estimates for vehicle cents-per-kilometre and logbook methods.
- Retain vehicle cost receipts and representative logbook inputs for review.

## 1.0.2-beta.2

- Add dated vehicle odometer readings and estimates based on recorded journey distances, with account and retry protection.

## 1.0.2-beta.1

- Edit saved service descriptions, prices and GST treatment from Services & prices. Existing invoice and quote line items keep their saved values.
- Reuse the most recently permanently deleted invoice number for the next automatically numbered invoice, then any other available deleted numbers. Voiding keeps the number reserved. Add a custom number when creating an invoice or change a saved invoice number, with duplicate and concurrent-edit protection.
- Customise automatic reminder dates and due-date, overdue and manual reminder email wording per invoice. Preview messages using the invoice's details, inherit shared settings when overrides are off, and carry preferences into duplicates and recurring drafts. The shared automatic sending switch remains the master control.
- Standardise service labels and shared business navigation, including Billable time. Improve settings spacing, dialog layout, mobile buttons, theme colours and keyboard focus.
- Migration m009 preserves existing records and reminder delivery claims when numbers change. Number reuse applies to invoices deleted after this upgrade. Back up beta data before updating; rollback requires its matching pre-upgrade backup. Stable remains v1.0.1.

## 1.0.1-beta.4

- Add Clients to the shared business page navigation and retain that menu on the Clients page. Shorten All invoices and All quotes to Invoices and Quotes.
- Fix PocketSmith sync rejecting null transfer markers as an unsupported transaction status. Treat unset markers consistently, retaining category transfer protection, while preserving explicit transaction flags and pending-transaction checks. Give invalid status and transfer fields separate errors; failed syncs still leave prior imports intact.
- Cover nullable feed data and client navigation in backend and desktop/mobile browser regressions. Beta only; stable remains v1.0.0.

## 1.0.1-beta.3

- Keep the billing navigation on invoices, quotes, recurring invoices and line item templates, with direct routes back to both document lists. Replace the Wording defaults tab with an Email settings menu for templates, signature, SMTP delivery and reminders.
- Add reminder switches when creating or viewing any invoice, including drafts and invoices generated by recurring schedules. Preserve each preference through draft edits and duplication, and let a new recurring schedule choose the preference for its generated invoices. Global sending settings still apply.
- Make automatic reminder settings clearer with separate before-due, due-date and overdue controls, individual follow-up day fields, a live schedule summary, sender details and links to reminder wording and delivery settings.
- Permanently delete an expense’s attached receipt, draft, extraction details, original file and cached previews. Deleted receipts no longer return to the inbox, and in-flight AI or PDF rendering cannot recreate them. Update the deletion confirmation to describe the removal.
- Add backend and browser regression coverage. Beta only; stable remains v1.0.0.

## 1.0.1-beta.2

- Add an owner-configured PocketSmith bank feed with an encrypted developer key, account discovery and mapping, manual sync and optional hourly syncing. Bank authorisation remains in PocketSmith.
- Add a bank transaction review queue with receipt/CSV expense suggestions, explicit matching, new expenses and expense refunds, ignore/restore controls and links to accepted expenses. New expenses default to Personal / To review.
- Preserve source transaction identities across repeated syncs, block pending transactions and transfers from becoming expenses, and flag changed or missing source transactions without overwriting linked expenses. Failed syncs leave the ledger unchanged.
- Add migration m008, bank-feed integration tests and desktop/mobile browser coverage. Beta only; stable remains v1.0.0.

## 1.0.1-beta.1

- Start the beta development channel from the v1.0.0 feature set, with a prerelease version and isolated `beta` Docker tag.
