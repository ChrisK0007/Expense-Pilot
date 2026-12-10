# User guide and operations

This branch documents **beta 1.0.7-beta.18**. For fresh installs and setup, AI or backup controls, see [installation and configuration](public-release.md). For stable 1.0.6, see the [stable guide](https://github.com/ChrisK0007/Expense-Pilot/blob/main/docs/guide.md).

For release changes, see [the changelog](CHANGELOG.md); for help, see [support](../SUPPORT.md). The [documentation index](README.md) links to setup, bank feeds and release maintenance.

## Security and supported accounts

Expense Pilot is for sole traders and people tracking employment expenses. Supported logins are the owner and invited tax agents (read-only by default, optional read/write). Employee invitations and sign-in are removed. Existing employee accounts are disabled and hidden from access management; historical financial records and attribution remain available to the owner. Tax-agent access follows the selected sharing scope. Legacy role checks elsewhere in this repository support those historical records only.

Website and supported iPhone sessions expire after 30 days without authenticated activity. Using the app renews the server session and persistent cookie. Explicit sign-out, password/security changes and account disabling still revoke access. Use Sign out on a shared computer. After upgrading from a release with the old 12-hour browser expiry, an already-expired session needs one fresh sign-in. Pending 2FA sign-ins are also revoked on logout. Password attempts are limited per account and per source address, including concurrent requests. PDF parsing runs in a child process limited to 256 MiB, 8 CPU seconds and a 15-second wall timeout. Images are restricted to JPEG/PNG/WebP and 25 megapixels.

Use HTTPS and set `COOKIE_SECURE=true` for secure-only cookies and HSTS. The existing local HTTP mode remains compatible with LAN setup, but it is unencrypted; the sign-in screen now warns about it. Do not port-forward 8788 directly to the internet. A VPN or HTTPS reverse proxy is required for remote use. Source address limits ignore forwarding headers unless the proxy is trusted. Behind a reverse proxy or tunnel, set `TRUSTED_PROXIES` to the proxy's address or network (for example `172.18.0.2`); otherwise every visitor shares the proxy's limit and repeated failed sign-ins from anyone block sign-in for everyone for 15 minutes. Only list addresses you control, and keep the container port unreachable except through the proxy where possible.

Back up your appdata before updating the container. Existing expenses, receipts, trips and invoices are preserved. An already installed iPhone app works with this server update; no Xcode reinstall is required for server security fixes.

---

## iPhone companion — testing

The native iPhone app is developed separately and remains in testing. It is optional; the Docker server and browser interface can be installed and used without it. Follow the companion repository's current signing/TestFlight instructions if you already have testing access. A Docker update does not install or update the phone app.

## Expense allocations and feature preferences

- Split one expense between employment and business, with personal use calculated as the remainder. For example, a $100 receipt at 30% employment and 20% business records $30 and $20, with 50% personal. Percentages must be whole numbers and cannot total more than 100%. Reviewed allocations feed each corresponding tax forecast total. Refunds and reimbursements keep the same treatment; rounding reconciles to the combined allocated amount.
- Existing expenses retain their previous allocations. CSV exports append separate employment/business/personal percentages and employment/business AUD allocations. Split records appear in both relevant report filters without duplicating the receipt.
- Document inbox sits directly below Dashboard. Business, Tracking, Income and Reports open compact popup menus with keyboard and mobile support.
- Settings → Features saves choices per login, across devices. The Employment expenses only preset hides business tools, vehicles, bank imports and the tax forecast; individual switches can restore them. Records, permissions and tax calculations are preserved. Existing data remains available in expense reports.
- Receipt currency is a compact editable field. AUD is the default unless extraction detects another currency. Edits save with the draft or expense; foreign amounts still require the actual AUD amount paid.
- Replaced the repeated “Private · AUD” labels with “Totals in AUD”. This is a display currency label, not a privacy setting or currency converter.

Update a beta Unraid container using `ghcr.io/chrisk0007/expense-pilot:beta`, keeping its own `/data` mount. Use the image tag for the channel you intend to run. Refresh the browser after updating.

---

## Invitations, authenticator 2FA and receipt entry

- Typed dates automatically become **DD/MM/YYYY** when you leave the field. Accepted examples: `8/10/2026`, `8-10-26`, `08.10.2026`, `081026`, `08102026` and `2026-10-08`. Two-digit years mean 2000–2099. Impossible dates and missing years are rejected; month/day order is never guessed.
- **Settings → Receipts & AI → Home base & receipt sorting:** search a suburb, city, area or postcode and select a suggestion. Nearby suburbs are recognised from the bundled Australian location list using an adjustable **50 km default local radius**. A preview shows the number of included suburbs and examples. Keep extra local names only for exceptions. Existing recognised bases such as Sunshine Coast work without re-entering every suburb. Coordinates are approximate suburb or area centres; choose a suburb for a more precise base. Unknown, ambiguous or unrecognised overseas locations stay in the inbox for manual review. Foreign currency alone does not prove a foreign location. All suggested overnight trips still require review and acceptance.
- **Settings → Access & security → Account invitations:** save the URL people use to access Expense Pilot. Configure **Email delivery** with SMTP under **Business & email**. Then **Tax agent access → Invite tax agent** sends an invitation with a generated temporary password, valid for **48 hours**. No manually entered initial password is required. The new person must replace it before accessing records. Failed or uncertain email delivery is shown against the person; **Resend invitation** generates a replacement and invalidates the old password. Existing accounts keep their passwords.
- **Settings → Access & security → Two-factor authentication:** enter your current password, scan the QR code with a TOTP authenticator (for example Microsoft Authenticator, Google Authenticator or 1Password), then enter its six-digit code. Save the ten recovery codes shown once after setup. Every code works once. Future sign-ins require the password and an authenticator or recovery code. Each account enables 2FA individually, including read-only tax agents; the owner can see 2FA status under Tax agent access.
- QR codes are generated locally. Authenticator secrets are encrypted using the persisted `session.key`; recovery codes are stored only as hashes. Enabling/disabling 2FA and changing passwords revoke other sessions. Reused authenticator codes are rejected and failed attempts are limited. Keep the server clock accurate and retain `session.key` in backups.
- Lost phone: use an unused recovery code to sign in. To replace your authenticator, disable 2FA with your password and a fresh recovery/authenticator code, then set it up again. If all recovery methods are lost, use the existing terminal recovery command (`python reset_password.py` inside the container); it now offers an explicit 2FA reset. It also clears a pending temporary-password requirement. Disabled accounts stay disabled.

Australian location data attribution and age are recorded in `server/datasets/README.md` and `server/datasets/LICENSE-au-suburbs.txt`. No external geocoding account, API key or receipt-location upload is needed. This lookup helps organise receipts; it does not decide overnight eligibility or tax deductibility.


## Features

- Client records, branded PDF invoices and quotes, payments and income exports.
- Your own SMTP email account, editable message templates and delivery history.
- Saved services, billable time and recurring invoice drafts.
- Separate Employment, Business and Personal expenses, percentage allocation and reimbursements.
- CommBank, Macquarie and American Express account labels; mapped CSV imports and duplicate detection.
- Receipt photos and PDFs; optional configured AI extraction into a draft you review before saving.
- Separate overnight spending with linked breakfast/lunch/dinner/incidentals, allowance records and comparison estimates.
- Monthly, quarterly or yearly category budgets, vehicle odometer records and vehicle-method comparison estimates.
- Owner and tax-agent logins, with per-agent Read only / Read & write permissions.
- Owner-selected tax-agent financial years and supporting documents, with a focused tax-preparation workspace.
- Financial-year CSV exports, activity history, password changes and account disabling.
- Persistent SQLite database, Docker health check and backup helper.

The app records actual expenses, allocations and invoice payments. It calculates invoice GST when you enable GST registration; overnight and vehicle comparisons are estimates for review. It does not determine tax deductibility, calculate expense GST/BAS, lodge returns or reconcile bank balances. Allowance thresholds are not automatic deductions. Imported purchases and transfers start Personal / To review until you categorise them. Credits in bank CSVs are skipped; record expense refunds manually as negative amounts.

## GitHub and Docker updates

Use `:latest` for stable or `:beta` for a separate testing installation. Public images can be pulled without a GitHub account or registry token. Back up before updating, preserve the existing `/data` mount and refresh your browser afterwards. See [release channels and rollback](releases.md) for versioned images and upgrade guidance.

## First install on Unraid

Prepare the data folder from the Unraid terminal (adjust the path if you use a different appdata share):

```bash
mkdir -p /mnt/user/appdata/expense-pilot-beta/data
chown 99:100 /mnt/user/appdata/expense-pilot-beta/data
chmod 770 /mnt/user/appdata/expense-pilot-beta/data
```

After Community Apps approval, search Apps for Expense Pilot and install it. Until then, use the manual template instructions below. You do not need to download the application source or run prepare.sh for a registry-image installation.

### Unraid Docker page

The beta template is supplied in `deploy/unraid/expense-pilot.xml`. Copy it to `/boot/config/plugins/dockerMan/templates-user/my-expense-pilot.xml`, then go to **Docker → Add Container** and select the Expense Pilot template. Set:

| Setting | Value |
| --- | --- |
| Repository | `ghcr.io/chrisk0007/expense-pilot:beta` |
| Network | Bridge |
| Web port | Host 8787 → container 8788 |
| Appdata | `/mnt/user/appdata/expense-pilot-beta/data` → `/data` |
| Setup token | Optional; blank, or a random value of at least 24 characters |
| Secure cookie | `false` for LAN HTTP setup; `true` when using HTTPS |

The template keeps the database and receipts outside the image. Replace `<server-ip>` below with your Unraid server’s LAN IP address. Open `http://<server-ip>:8787`, create your owner login (enter a setup token only if configured). Complete owner setup before exposing the server remotely. No default password is provided. Enable **Autostart** for the container in Unraid.

When a tested image is published, use the normal Unraid Docker update controls to pull it. Keep the `/data` mapping unchanged. Back up before updating.

### Docker Compose alternative

Do not run this at the same time as the Unraid template installation. Add this line to your generated `.env`:

```text
IMAGE=ghcr.io/chrisk0007/expense-pilot:1.0.6-beta.1
```

Then:

```bash
docker compose -f compose.registry.yaml pull
docker compose -f compose.registry.yaml up -d
```

To update, run the same two commands. To roll back after a migration, stop the container and restore the backup made with the matching older image into a separate data directory. Changing only `IMAGE` does not undo migrations. Keep the current data intact until the restored installation is verified; see [backup architecture](architecture.md#backups).

### Build locally instead

To build the checked-out source locally:

```bash
docker compose up -d --build
```

`compose.yaml` builds the source; `compose.registry.yaml` pulls the published image. Use only one installation method.

## AI receipt reading

Open **Settings → Receipts & AI → Configure receipt AI**. No AI keeps manual receipt entry available. Local Ollama uses an optional companion service; Existing / remote Ollama connects to an installed vision model on your own endpoint; Cloud AI uses your own OpenAI or Anthropic API key with explicit consent to provider processing and charges. There is no automatic fallback between providers. See [AI modes](public-release.md#receipt-ai-modes) for setup and model download commands.

The Ollama address must be reachable from inside the app container; `localhost` means that container itself. Legacy `OLLAMA_URL` / `OLLAMA_MODEL` values remain supported until you save in-app AI settings. New templates do not require these fields. Selecting a model does not download it.

Extraction runs when you choose **Read with AI** or enable **Read with AI after upload** during capture. Text PDFs can supply extracted text; scanned PDFs and photos supply images. PDF processing is limited to eight pages and uploads to 12 MB. Review suggested amounts, currency, dates, allocation and any trip match before acceptance. Foreign amounts require the actual AUD amount paid. Read the server's **Privacy & data** page for the configured services' data handling.

## Access

| Role | Access |
| --- | --- |
| Owner | All records, invoicing, clients, SMTP settings, imports, people and reports |
| Tax agent | View shared tax records; optionally adjust ordinary-expense classification and annual equipment amounts |

Tax agents have a dedicated workspace for shared tax records. Choose years and supporting documents in **Settings → Tax agent access → Sharing**; new and upgraded accounts start with no shared years. Read & write permits bounded tax adjustments, not operational banking or billing. Sharing and permission changes apply on the next request. Disable revokes sessions; **Remove account** permanently removes the login while retaining financial records and history. Invitations use configured SMTP, expire after 48 hours and require a new password. Each agent manages their own password and 2FA. See [tax-agent access](tax-agent-access.md).

For terminal-only recovery:

```bash
docker exec -it expense-pilot python /app/reset_password.py
```

## Backup

```bash
cd /mnt/user/appdata/expense-pilot
bash backup.sh /mnt/user/backups/expense-pilot
```

An owner-only full backup is available as a download under **Settings → Data & privacy** and a [verified restore guide](public-release.md#backup-and-restore). A download is optional and does not schedule backups.

The host script discovers the container’s actual `/data` mount, stops it if running, backs up the database, receipts, signing key and `.env` (when present), then restores its previous running state. SMTP passwords are encrypted using the backed-up session key; financial records and receipt files are not encrypted at rest; keep the appdata share and backups private. When using the Unraid template, its environment fields are stored in the Unraid template, so back up the boot-device configuration too. A generated `.env` does not automatically update those GUI fields.

## Billing and your own email

1. Open **Settings → Business profile & branding**. Enter your trading name, ABN, contact details and default terms. Set payment instructions under **Invoice & quote defaults**. Enable GST only if your business is registered. A logo and brand colour are supported. Invoice and quote numbering have separate configurable prefixes.
2. Open **Settings → Email delivery (SMTP)**. Enter your provider's SMTP hostname, port, username, password/app password, sender name/address and optional reply-to address. Choose STARTTLS (usually port 587) or SSL/TLS (usually port 465). Save, then use **Send test email** to send one message to your saved sender address.
3. Add billing contacts in **Clients**. Client payment terms are applied to new invoices.
4. Choose **Invoices → New invoice** or **Quotes → New quote**. Add line items, quantities, rates, discounts and GST treatment. Save a draft, inspect it and download the PDF.
5. **Issue & email** opens a recipient, subject and message preview. Nothing is sent until you click **Send email**. The PDF is attached. **Send me a copy** is optional on each send: it starts from your saved email preference, and changing it here affects only this message. You can also **Issue without email** and send the downloaded file yourself.
6. Record deposits or partial/full payments when received. Overdue balances are highlighted. **Send reminder** opens an editable manual reminder. **Email payment receipt** uses the partial-payment or paid-in-full template and attaches the recorded payments and remaining balance. The payment form can also open a receipt preview after saving; cancelling the email keeps the payment.
7. Mark an issued quote accepted, then **Convert to invoice**. Each quote can have one linked invoice; deleting the invoice releases the quote for another conversion.

### Email details

The app supports authenticated SMTP and TLS-enabled SMTP relays. It does not read your inbox and does not currently implement Gmail/Microsoft OAuth sign-in. An OAuth-only mailbox needs provider-supported SMTP access or a suitable relay. Use the sender address your provider permits. Provider-specific hostnames and app passwords come from your email provider; do not enter credentials into GitHub or chat.

SMTP passwords are encrypted in the database and never returned to the browser. A blank password field keeps the saved password; **Remove the saved SMTP password** clears it. Back up the whole data folder including `session.key`: this key is needed to decrypt the password after a restore. This protects the database value, not against someone with access to both the database and its key.

**Settings → Email delivery (SMTP)** has **Send me a copy by default**. It is off on new installations; existing preferences are retained. Leave **Copy email address (optional)** blank to use your account email, or enter a preferred destination. The send window lets you override this default for invoices, quotes, manual reminders, payment receipts and statements. Automatic reminders follow the saved default. Copies use BCC; invitations and SMTP test messages are excluded.

**Settings → Email templates** has Invoices, Quotes, Reminders, Receipts, Statements and Signature tabs. Each message has separate subject/body text, insertable fields and a sample preview. Templates start with the supplied reference wording; **Use default wording** restores a tab's defaults before saving. Existing custom invoice/quote wording is preserved. Invoice and quote notes/payment terms stay under **Invoice & quote defaults**.

Fields include `{kind}`, `{number}`, `{client}`, `{business}`, `{total}`, `{balance}`, `{due_date}`, `{full_name}`, `{latest_payment}` and `{date_range}` where relevant. Client contact name falls back to the client business name; full name uses the owner's profile; latest payment excludes reversed records. The default manual reminder avoids saying overdue before the due date has passed.

Paste a formatted signature into the Signature editor. Supported fonts, colours, table layouts, spacing and links are retained; scripts and unsupported styles are removed. HTTPS photos and social icons remain linked to their original URLs in both the saved signature and outgoing emails. Pasted image widths are retained and heights follow the original proportions, so photos are not stretched. The image URLs must remain publicly accessible, and recipients may need to allow remote images in their email app. A failed image stays linked and is identified in the editor; select it and use Add image to upload a replacement if preferred. Add image and clipboard image files still create embedded images (up to 2 MB before fitting to 300 × 600 px, under 100 KB after fitting). Up to three images are supported. Paste the original formatted signature again to switch previously embedded images to their original links; their old URLs were not saved. Save email templates to keep changes. A plain-text alternative is included. Signatures apply to client billing emails, not invitations or SMTP test messages. You can omit the signature in an individual send preview.

**Settings → Automatic reminders** is off by default. The owner can enable reminders for a chosen number of days before due, on the due date, and up to six overdue dates. Only issued, unpaid invoices with a client email are eligible. **Reminder options** on an invoice allows an individual pause. Dates use the workspace timezone; the container checks once per minute. Each scheduled date is claimed once across workers/restarts; missed days are not sent as a batch after downtime. Failed/uncertain sends are not automatically retried. Pause the schedule before changing templates if you do not want scheduled sends during editing.

**Clients → Statement** offers all invoices and payments for a date range or all outstanding invoices as at today. The dated ledger includes opening balance, period invoices/payments, running balance and closing balance. Draft/void invoices and reversed payment records are excluded. Statements use the currently recorded information, so correcting/deleting past records can change a historical statement. Both forms can be downloaded as PDFs; the owner can preview and email them, with separate statement delivery history. Changes to statement data after the email preview require reloading before sending.

Each outgoing document has a delivery history. **Sent / mail server accepted** means SMTP accepted the message, not proof that the recipient read or received it. A timeout during delivery is marked uncertain and blocks an accidental retry. Check your provider's logs, then use **Confirm delivery status** to reconcile it. A pending delivery can be reconciled after five minutes if a process restart interrupted it.

### Billing records and access

- Business and client details are copied into each draft. Editing and saving the draft refreshes those details. Issued line items and business/client details are locked, so changing a client address or business name does not rewrite old invoices. Stable v1.0.2 allows the invoice number to be amended separately.
- Tax agents see issued, non-void invoices and in-year payments relevant to shared financial years. Quotes, drafts, internal client notes, contact management, operational billing and email settings remain unavailable to agents.
- Invoices use AUD. Line amounts and GST are rounded to cents with decimal arithmetic. Prices may include GST, exclude GST or carry no GST; individual GST-free lines and percentage discounts are supported.
- Payments are records of money already received. They do not charge a card, transfer funds or issue refunds. A mistaken payment record can be reversed with a reason. An unpaid issued document can be voided; its history remains available. **Delete invoice** permanently removes the invoice and its payment, wording and email history after confirmation. Payment totals and income reports update, linked time is released, the original quote returns to Accepted, and recurring schedules continue. In v1.0.2, permanent deletion makes that number available for the next automatically numbered invoice; when several are available the most recently deleted is used first. Voiding does not release the number. This applies to deletions made after upgrading to 1.0.2. Pending or uncertain email delivery must be resolved first. Credit notes and actual refund processing are not yet implemented.
- **Services & prices** keeps common line items ready to use. In v1.0.2, choose **Edit** to update a saved description, unit price or GST treatment. Changes apply when the service is next added to an invoice or quote; existing lines retain their saved values.
- **Billable time** records client, date, work, hours and rate. Select unbilled entries for one client to create an invoice. Linked entries cannot be billed twice. Deleting or voiding an invoice releases linked time.
- **Make recurring** creates weekly, fortnightly, monthly, quarterly or yearly schedules. The container checks once per minute and generates drafts only, never emails. Missed dates are caught up after a restart, at most 24 occurrences per schedule per pass. Month-end dates retain their original day where possible. Paused schedules require a current/future date when resumed. Changing the original invoice does not change the saved schedule; pause it and create a replacement to change its contents.
- **Income report** exports recorded invoice receipts for a chosen period, including proportional GST on partial payments. Reversed payment records are excluded. It is not a complete BAS or profit-and-loss statement; unrelated income, GST on expenses, bank reconciliation and tax estimates are not included.

### Update an existing Unraid installation

Back up first:

```bash
cd /mnt/user/appdata/expense-pilot
bash backup.sh /mnt/user/backups/expense-pilot
```

Use **Docker → Check for Updates → Update** for `expense-pilot`. Keep the same repository, port and `/data` mapping. Refresh your browser after the update and confirm the version in Settings matches the selected beta image (currently **1.0.7-beta.18**).

New database tables are created automatically on startup. Existing users, expenses, trips, receipts, setup configuration and session key are preserved. No additional container variables are required for billing or email: configure them inside the app. Existing source copies on appdata do not need replacing for the registry-image installation; pull the image through Unraid.

### Review recurring charges, transfers and invoices

- In **Expenses → Recurring expenses**, set a merchant, bank account, repeat interval, expected amount and expense allocations. Review due payments against posted charges. The posted amount is used and an existing matching purchase is linked when available. A payment awaiting a charge stays outside your expense totals.
- In **Bank accounts → Transfers**, select the outgoing and incoming transactions for a transfer or card repayment. Both must be posted AUD entries on different accounts for the same amount. You can unpair them from the same screen.
- From a reviewed business expense, choose **Bill to client**. In the client’s draft invoice, choose **Add billable expense**. The line stays linked to the expense and is reserved to one invoice.

### Review overnight deductions and annual handover

Open **Spending & allowances** on an overnight trip. Choose an Australian locality or overseas country and confirm the salary band for the ATO lookup. Overseas meal rates are shown as daily amounts. Partial overseas meal days require review. The ATO amount is a record-keeping reference when a qualifying employer allowance covers the expense. Confirm the supported actual costs to include them in the forecast. Changes to reviewed trip spending require another confirmation.

For employment trips, enter the employer and choose the ATO salary band directly, or enter annual salary excluding allowances to find it. Save the band as the default for that employer and financial year. New trips can reuse it, with a trip-specific override. A reviewed payslip with an explicitly stated annual base salary can suggest the band. Previously saved trip comparisons retain their recorded band.

In **Reports → Annual handover**, save the figures reviewed with your tax agent. Later changes to recorded amounts and tracked records appear against the last saved revision. Download the handover ZIP for the current registers and saved revision history.

### Feature comparison and current boundaries

The billing workflows were informed by [Rounded's feature list](https://rounded.com.au/features) and [invoicing overview](https://rounded.com.au/features/invoicing), with an original interface and implementation. This version adds the core client, quote, invoice, payment and email workflows, not every Rounded feature.

Not yet provided: Stripe/PayPal card checkout and fee surcharges, automatic recurring sending, multi-currency billing, client portals/online quote acceptance, credit notes, expense rebilling, a running time stopwatch, recurring expenses, BAS preparation or automatic HELP/Medicare surcharge calculations.

## Verification

The GitHub workflow builds the Docker image and gates publication on the original expense tests, billing/access/SMTP/upgrade regression tests, and real-browser desktop/mobile workflows. All SMTP calls in automated tests are mocked; browser tests never send mail. See the repository Actions tab for the build outcome for your installed image.

A clean test copy of the original database structure is upgraded in tests, checking that existing expenses, receipt bytes and session key survive. The browser workflow exercises setup, client and business forms, invoice GST, issue/partial payment, PDF download, agent permissions, employment income, tax forecasts, receipt preview, separate meals, income report, quote conversion, recurring draft setup, and SMTP password retention. Real delivery through your own provider still requires the in-app test after you enter your settings.

Local PDF generation is checked with a single-page and multiple-page invoice. Actual bank-export samples and real Ollama extraction still require deployment checks.

For manual integration testing after a local build:

```bash
docker build -t expense-pilot:test .
docker run --rm --entrypoint python -v "$PWD/tests/server:/app/tests/server:ro" -v "$PWD/scripts:/app/scripts:ro" expense-pilot:test -m unittest discover -s tests/server -v
```

Expense Pilot is an original implementation, not affiliated with Rounded.


## Container memory and icon

The supplied 1 GB memory cap is a starting guardrail for the application. Ollama is a separate service and needs its own model-dependent resources. A hard cap does not reserve 1 GB; it bounds how much this container may consume. Keep the cap unless observed out-of-memory events or large concurrent PDF workloads justify raising it. Browser CI runs with `--memory 1g --memory-swap 1g` and captures peak memory as evidence, not a production capacity guarantee.

The Community Apps template uses the public project icon:

```text
https://raw.githubusercontent.com/ChrisK0007/Expense-Pilot/main/server/static/expense-pilot-logo.png
```

Existing installations may keep their working local icon at `file:///mnt/user/appdata/expense-pilot-beta/data/expense-pilot-logo.png`. Container startup still creates this file when missing. For a different appdata location, adjust the local URL accordingly. To change an existing template, open **Docker → expense-pilot → Edit → Advanced View → Icon URL**, paste the URL and Apply. Image updates do not replace saved Unraid template settings.

This is the container-list icon. Your invoice business logo is separately set in **Settings → Business profile & branding**. The current template's `--memory 1g` extra parameter controls memory; change it to `--memory 2g` only if your workload needs it.


## Development and backup options

See [architecture and backups](architecture.md) for development commands, numbered migrations, custom backup mounts and restore guidance. Run installation commands from the repository root.

## Vehicles

**Drives** opens when you select **Vehicles**. Choose a day to review, classify, merge or split journeys. Use **Log journey** to add a drive manually. Open **Journey history** to search across dates, vehicles and workspaces.

**Vehicle details & costs** contains vehicle profiles, odometer logs, fuel and linked vehicle expenses. Under **Reports**, download a mileage PDF for a selected vehicle and period, export journeys as CSV or compare logbook and cents-per-kilometre estimates.

### Vehicle running costs

Open **Vehicles → Vehicle details & costs → Running costs** on a vehicle. Set the report dates or download the expense and fuel rows to CSV. Use **Add fuel** to create an expense with fill-up details, or choose **Record as a fuel fill-up** while reviewing a vehicle receipt in Inbox or editing the expense. Receipt AI suggests the printed litres and purchase time. Expense Pilot estimates the odometer from the last actual reading in the vehicle’s **Odometer log** and synced drives up to the fill-up. Check the values, enter the fuel-only amount and choose **Full** or **Partial**. Use a dashboard reading when drive timing is ambiguous. Enter the fill-up time in your workspace timezone when the receipt time is unavailable or needs adjusting.

Running costs use the recorded unreimbursed expense amounts, excluding purchase costs, parking and tolls. Set a cost type such as Servicing under **Vehicles → Reports → Compare vehicle methods → Cost settings**. Cost per kilometre uses expenses between the first and last measured odometer dates shown on the report. Fuel economy uses complete full-to-full intervals and includes the intervening partial fill-ups.

## Online quote acceptance

Set the client-accessible HTTPS address in **Settings → User access** and configure **Email delivery**. Open a current quote, select **Email quote** (or **Issue & email**) and leave the online acceptance link selected. The client can review the quote, download its PDF and accept it by entering their name and confirming authorisation. An unaccepted link expires at the end of the quote’s validity date in your workspace timezone. After acceptance the link remains available until you convert the quote to an invoice. Sending a new link replaces the previous one, and **Disable acceptance link** removes client access.

Open the quote to review the recorded name, time and contact email. The notification bell shows recent acceptances. Enable quote-acceptance emails in notification settings if you want an email alert. Select **Convert to invoice** to create a draft invoice for review. The draft uses your default invoice payment instructions if the quote has none. To remove an accepted quote, open it and select **Delete quote**. This removes the acceptance and invalidates the client link.

## Overview year comparison

Choose **Allocated expenses**, **Business expenses**, **Employment expenses**, **Business income** or **Employment income** under **Show**. The same measure appears in the chart and **View monthly figures**. Financial years run from July to June, and Year to date compares the same elapsed period in each year.

Expense charts use the saved business and employment shares. Personal, reimbursed and overnight costs are excluded. Recorded invoice receipts exclude GST. Employment pay appears in the month of payment. Annual income statements are listed separately in the financial-year full-year view.

## Billing navigation, reminders and deleting expenses

Invoices, Quotes, Clients and Recurring invoices share a top navigation bar. Services & prices and Billable time also use that menu. Choose Invoices or Quotes to return to a document list. Email settings opens the message templates/signature, SMTP delivery and reminder settings. Set document notes and default payment instructions under **Invoice & quote defaults**. When editing an invoice, select **Use default payment instructions** to replace that invoice’s saved instructions.

The owner can switch automatic reminders on or off while creating an invoice or directly in any invoice’s details. The preference is saved for drafts, issued invoices and recurring-generated invoices. Editing or duplicating a draft preserves it. When making a recurring schedule, select whether its generated invoices allow reminders; each generated invoice can then be changed individually.

Settings → Automatic invoice reminders controls the shared sending switch and dates. Choose a reminder before the due date, on the due date, and up to six separate days after it. The summary shows the schedule. Switching global sending off keeps the schedule saved. An invoice must also allow reminders, be issued, and have an unpaid balance and client email address. Dates use the workspace timezone. Changing the schedule can make an existing invoice eligible to send today; drafts, paid invoices and voided invoices are skipped.

Deleting a saved expense now also deletes its attached receipt, saved draft, extraction data and cached previews. It is removed from Expenses, Document inbox and the reports that use those records. The confirmation describes this permanent removal. Existing backup archives are not rewritten. A linked PocketSmith source transaction remains ignored in the bank history so syncing does not recreate the deleted expense.


## Invoice numbers and custom reminders

On a new invoice, choose the client before saving. The selection sets the billing contact and payment terms. If you recover a draft saved before this change, confirm its client again.

Leave **Invoice number (optional)** blank to use the sequence. New automatic numbers follow the highest issued numeric invoice number, skipping numbers reserved by saved drafts. Removing an issued invoice keeps its place in the sequence. A discarded draft can release its number if the sequence has not advanced past it. Issuing a higher numeric manual invoice moves the sequence forward. Existing saved drafts keep their assigned number.

A manual number uses the invoice prefix from the business profile, typically `INV-`. Enter `250` or `INV-250` to save `INV-250` with the default prefix. Use up to 50 characters including the prefix. If you edit an issued invoice, review and reissue it before sending another copy.

When recording a payment, check **Payment receipt preview**. It updates using the entered amount, date, and reference alongside earlier payments. Open the full PDF to review all pages. On a manual invoice, quote, receipt, reminder, or statement email, **Email preview** updates with the message, sender, recipient, BCC, signature, and attachments. Check the PDF alongside the message before sending.

Open an invoice's **Reminder options** to set a custom schedule and individual subject/message templates for before/on-due, overdue and manual reminders. Insert fields and preview the message using that invoice's values. Turn an override off to follow the latest shared settings. The shared signature remains included and automatic sending must still be enabled in Settings. Duplicates and newly created recurring schedules copy the invoice's reminder choices; each resulting invoice can be customised independently. Renumbering does not resend a reminder already attempted for the same due date and day.

Trust only the actual forwarding proxy addresses. Do not trust an entire Docker subnet just because the proxy is on it. A trusted proxy must replace or append the real client address in `X-Forwarded-For`. If Docker NAT makes direct clients and the tunnel appear as the same gateway IP, first restrict the app port to the proxy or use a dedicated proxy network; trusting that gateway while allowing direct connections would let those clients forge their address. Leave `TRUSTED_PROXIES` blank until the forwarding path is verified.


## Saved merchants and payees

Open **Expenses → Saved merchants** to search names from existing expenses. Use **Add expense** beside a merchant to start with its name filled in. The expense and Inbox forms also suggest saved names as you type, and recognised receipt or bank names use the preferred spelling.

Use **Edit names** to set a preferred name or add a bank or receipt description as an alternate. Existing expenses under an alternate name then group under the preferred name in **Reports → Group by → Merchant / payee**. Source descriptions and receipt originals remain available.

## Document inbox and payslips

Use **Document inbox → Capture documents**, or **Employment income → Upload payslip / statement**. JPEG, PNG, WebP and PDFs (up to 8 pages) use the existing 12 MB upload limit. Select the document type if known. Uploading and reading only create drafts.

All unfiled documents appear in one Inbox list. **Save changes** keeps your edits with the original in the Inbox. Use **Save expense**, **Save employment income** or **Save home-office bill** to file the document. On a desktop, hover over the preview to magnify small print. The inline arrows turn PDF pages beside the form, and the full preview remains available.

Review a payslip’s employer, payment date, gross taxable pay and PAYG tax withheld. Use this pay’s amounts, not YTD or net pay, and exclude employer super. Missing or ambiguous figures stay blank. Confirm the amounts in AUD before saving. The original can be viewed from Employment income. Use an annual income statement instead of payslips for the same pay; select its tax year ending 30 June. Existing overlapping records must be reviewed first. Legacy manual totals may need their type updated before importing more pay. Duplicate detection uses the entered employer name; check differently spelled employer names yourself.

Text payslips with explicit labels can be read locally. Complex layouts, photos and scans use your configured AI provider; with AI disabled, enter unsupported documents manually. Payroll originals are sensitive: the upload screen states when extraction sends a document to the configured provider. No extraction result becomes income until reviewed and saved. Tax returns and other reference-only files still belong in **Reports → Documents**.

For a covered home-office bill, select **File as → Home-office bill evidence**, choose its cost type, confirm it was personally incurred and not reimbursed, then save. It is classified immediately, with no separate allocated deduction. Existing allocated expenses still need review through the Home office linking flow.

## Matching receipt expenses to bank feeds

Sync PocketSmith first. The inbox looks for posted AUD purchases with the same amount, a recognisable merchant and a date within three days. A unique match appears under **Bank account / transaction** and is linked when you save. If it is already represented by an expense without a document, the original attaches to that expense and its existing financial details are retained. A missing match falls back to Cash / other; multiple matches require an explicit choice. Pending items, transfers, credits, foreign-currency feeds, ignored items and changed/missing source transactions are excluded from automatic matching. These can still be reviewed through the existing bank-feed workflow.

For older records, open **Bank accounts → Match previous expenses → Review suggested matches**. Filter by account, check the selected expense/transaction pairs and apply them. The preview checks up to 2,000 unmatched expenses and only offers unique matches in both directions. It does not create expenses or change their amounts/allocations. If anything changes during review, refresh the preview. Explicit Cash / other choices are excluded. Bank matching reads the local synced ledger and never sends changes to PocketSmith.
