# Beta installation and configuration — 1.0.8-beta.3

Expense Pilot is a free self-hosted application with a separately versioned native iPhone client. The backend runs as a Docker service on Unraid, Windows/macOS Docker Desktop, Linux or another Docker host. Keep the server running for remote access. The phone retains local drafts during outages. Beta 1.0.8-beta.3 supports direct Share Sheet uploads to the Receipt Inbox with the iOS build 30 companion. Use a separate beta container and a test workspace. Direct upload requires a supported HTTPS connection and an eligible remembered owner session. If it is unavailable, use the existing staged import. Stable 1.0.7 does not support direct upload. Back up your beta data before upgrading. The unified Vehicles workspace is retained. See the [stable guide](https://github.com/ChrisK0007/Expense-Pilot/blob/main/docs/public-release.md) for production installation defaults.

## Street maps in beta.3

Open **Vehicles → Drives → Needs review → Review drive** and select **Show street map** once. Saved journeys with a route have **View route** in the daily details. The split tool uses the same map. Zoom in and drag the map or use the arrow keys, then choose **Fit route** to see the entire drive. Purple shows GPS sections and orange shows planned or estimated sections. Gaps remain separate. The map does not change distances or add missing roads.

Street maps are off until enabled. This browser remembers the choice per account when local storage is available. **Hide street map** turns them off. While enabled, the browser requests the visible map images from `https://tile.openstreetmap.org`. Tile coordinates reveal the area on screen. The provider also sees the browser's IP address and site origin. Expense Pilot draws the GPS track locally and sends no trip fields or GPS point list to the tile provider. If the images cannot load, the route remains available for review. No API key or database migration is needed from beta.2.

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). When operating a public or high-traffic installation, review the [tile usage policy](https://operations.osmfoundation.org/policies/tiles/).

## Drive drafts

Use iOS build 35 or later for automatic drive backups. The signed-in owner can restore backed-up drives on another device or open **Vehicles → Drives → Needs review**. Recorded route segments and estimated sections are saved with trip details. Raw GPS readings and device credentials stay on the phone. Verify the route, purpose and allocation before confirming. Until confirmation, drafts stay out of journey exports, mileage totals and deductions. Discarding a draft removes the server copy and the change syncs to connected devices. Database backups may retain earlier copies.

Installations upgrading from beta.1 add two tables for WFH plans and drive drafts. Back up the data volume first. Restore that copy with the earlier image if reverting.

## Unraid installation

The Community Apps listing uses stable. For beta, use the [manual template instructions](guide.md#first-install-on-unraid) from this branch with a separate name, port and data folder.

Before installing, create the persistent folder from the Unraid terminal:

```bash
mkdir -p /mnt/user/appdata/expense-pilot-beta/data
chown 99:100 /mnt/user/appdata/expense-pilot-beta/data
chmod 770 /mnt/user/appdata/expense-pilot-beta/data
```

Use image `ghcr.io/chrisk0007/expense-pilot:beta`, host port 8787, and map that folder to `/data`. Leave Setup token blank for token-free owner setup, or choose a random token of at least 24 characters. AI settings are configured in the app. Open `http://YOUR-SERVER-IP:8787` on your trusted network and create the owner account. Public images do not require a GitHub login. Enable Autostart after installation.

For an additional installation, change the container name, host port and appdata folder together. Never share a data folder with another running container.

## New portable installation

1. Install Docker (Docker Desktop using Linux containers on Windows/macOS). Download the [beta Compose file](https://raw.githubusercontent.com/ChrisK0007/Expense-Pilot/beta/compose.public.yaml) into a dedicated folder.
2. Optionally create `.env` to customise the installation. Set `SETUP_TOKEN=` to a unique random value of at least 24 characters if you want protected first-run owner creation, or leave it blank/unset for token-free setup. Optionally set `IMAGE=ghcr.io/chrisk0007/expense-pilot:1.0.8-beta.3` to pin this beta release.
3. Run `docker compose -f compose.public.yaml up -d`.
4. Open `http://localhost:8788`. Enter your name, email and a password of at least 12 characters. The setup token field appears only when a token is configured. Sign in, then open **Settings → Workspace → Workspace setup**. Create the owner account before exposing the server remotely.
5. Set business details if you issue invoices, choose AI or manual entry under **Settings → Receipts & AI**. Configure email, bank feeds and other features only when needed.

The portable file uses a Docker named volume, avoiding host-path permissions on Windows/macOS. The existing Unraid templates and `compose.yaml`/`compose.registry.yaml` keep their existing mounts and configuration; do not switch an existing installation to an empty volume. Multiple installations need separate data volumes and ports, plus unique setup tokens if configured. Never share the same data volume between stable and beta.

The published server image is currently Linux AMD64. This Compose file selects that platform explicitly; Apple silicon and other ARM Docker hosts need AMD64 emulation. Native ARM images and host-specific installation tests remain release follow-up work. Ollama's companion image chooses its own available native platform.

The default port binds only to the host's loopback interface. For trusted LAN access, set `BIND_ADDRESS=0.0.0.0` and configure the host firewall. For access from a phone away from home use a VPN or a properly configured HTTPS reverse proxy. Do not expose unencrypted HTTP to the internet. Set `COOKIE_SECURE=true` when using HTTPS, and set `TRUSTED_PROXIES` to the proxy's address or network so sign-in limits apply per visitor. The native app requires a direct Expense Pilot endpoint and does not bypass an external SSO wall or invalid TLS certificate.

## Receipt AI modes

**No AI** is the default when no legacy Ollama environment is present. Manual entry, receipt storage, invoices and tracking continue to work. Existing `OLLAMA_URL`/`OLLAMA_MODEL` settings are preserved until the owner explicitly saves settings in the application.

**Local Ollama:** start the optional companion with `docker compose -f compose.public.yaml --profile local-ai up -d`. Download a vision model explicitly, for example `docker compose -f compose.public.yaml exec ollama ollama pull gemma3:4b`. Choose Local Ollama and that model in Settings. The companion is reachable inside the Docker network at `http://ollama:11434`; it has no public host port. This generic profile uses CPU by default. Existing hardware-accelerated Ollama services can instead use the existing/remote mode; GPU configuration remains with that service. Model downloads need internet and adequate storage/memory. Choosing a model in Expense Pilot does not download it.

**Existing / remote Ollama:** enter the base URL of the existing service and an installed vision model. An existing `ollama-intel-gpu` container can be used through this mode. An optional bearer key supports authenticated proxies; use a direct endpoint without redirects. Public endpoints require HTTPS; trusted LAN/Docker endpoints can use HTTP.

**Cloud AI:** choose OpenAI or Anthropic, enter your API key and exact vision-capable model ID, and explicitly agree to provider processing and charges. Keys are encrypted server-side and never returned to the client. Changing destination clears the saved key. API usage is billed by the provider; a consumer chat subscription is separate. No automatic provider fallback is performed. **Test saved connection & load models** lists available models without sending a receipt or generating a response; it does not prove image support. All AI output stays a draft for review. OpenAI requests disable response storage; the provider's other retention policies still apply.

## Email copies

In **Settings → Email delivery**, **Send me a copy by default** controls the starting preference. It is off for new installations. **Copy email address (optional)** can be left blank to use your account email. Every invoice, quote, manual reminder, payment receipt and statement send window has a **Send me a copy** checkbox that applies only to that email. Automatic reminders follow the saved default. Copies use BCC with the same message and PDF attachments; clients do not see the copy address. Invitations and SMTP test messages are excluded. A rejected copy is recorded as a warning without retrying an already-delivered client email. Issuing an invoice without sending email produces no copy.

## Backup and restore

**Settings → Data & privacy → Download full backup / restore guide** creates a consistent database snapshot plus receipt originals and the key needed to decrypt saved credentials. It requires your current password and authenticator/recovery code when enabled. The ZIP is not encrypted: store it privately. Host `.env`, reverse-proxy configuration and earlier archives are separate. The existing `backup.sh` full host backup remains available and is useful for regular scheduled host backups. Large backups that exceed the container's temporary storage should use that host helper.

### Automatic backups

Expense Pilot also makes a backup every night at 02:30 in the workspace timezone (`BACKUP_TIME`) and keeps the newest seven (`BACKUP_KEEP`; `0` turns this off). If the server was off at that time, it catches up later the same day; a failed attempt retries hourly, up to three times. Each archive uses exactly the same format as the download above. Before an archive is kept, its database snapshot must pass SQLite's integrity and foreign-key checks, and every file in the completed ZIP is read back and checked against its SHA-256 checksum before older archives are removed. Failed validation leaves the existing backups in place. Compression runs after the database write reservation is released. **Settings → Data & privacy** shows the last successful backup, any failure reason, and a **Back up now** button.

Archives are written to `/data/backups/<installation-id>` by default. A mounted `/backups` or an explicit `BACKUP_DIR` also gets a separate installation subfolder, so containers sharing a destination cannot prune each other’s archives. The local `backup-id` is deliberately excluded from portable ZIP and host-helper backups; restored installations get a new backup identity. Do not copy that file when cloning a data folder. That protects against a damaged database but not against losing the disk, so mount a separate folder at `/backups` on another disk if you can (the Unraid template has an **Automatic backups** path; Compose has a commented example). The folder must be writable by UID 99 / GID 100. Archives contain your records, receipts and the credential key, unencrypted, with owner-only file permissions. To restore one, use the `expense-pilot-auto-*.zip` file with the restore command below exactly as you would a downloaded backup. The `backup.sh` host helper skips `data/backups`.

Restore a downloaded ZIP into a **new empty data volume** with the application stopped. Keep the old volume as rollback. For example, create `expense-pilot-restored` using `docker volume create expense-pilot-restored`, then run:

```
docker run --rm --mount type=volume,source=expense-pilot-restored,target=/data --mount type=bind,source=/absolute/path/expense-pilot-backup.zip,target=/backup.zip,readonly --entrypoint python ghcr.io/chrisk0007/expense-pilot:1.0.8-beta.3 restore_backup.py /backup.zip
```

Use the full host path to your downloaded file (Docker Desktop may ask to share that folder). The restore command validates the manifest, checksums, allowed paths, database integrity, migration checksums and complete receipt inventory before installing the data. It refuses a nonempty destination. Use this version or a compatible newer image, then configure the service to mount the restored volume, supply the original deployment settings and start it. Sign in again; restored login sessions are revoked. Never restore while another container writes to the target volume. Host-helper `.tar.gz` archives use the separate restore process in `architecture.md`.

Before upgrading, back up and retain the previous image version. Then run `docker compose -f compose.public.yaml pull` and `docker compose -f compose.public.yaml up -d`, or update the selected Unraid container. Numbered migrations run transactionally. An older image refuses a database with newer migrations; roll back using the matching older backup and image together. Stable remains on its own release channel.

## Privacy and account lifecycle

The `/privacy` page explains storage, optional AI/email/bank services, GPS/address lookup, phone permissions and deletion. It is available before login and linked from Settings. The operator must review this information against their own hosting and backup practices.

Account deletion requires a current password, 2FA when enabled and an exact confirmation phrase. An owner deletes the **entire shared workspace**, including other accounts, settings, receipts and financial records. A tax agent deletes their own login while the owner's records remain. Earlier exports, messages, backups and other devices are separate. Export anything you need first. Deletion is never performed by an update.

## iPhone companion

The optional iPhone app has its own testing and release schedule. Server alerts refresh directly when it connects; no shared push relay is required. Docker updates do not update the installed phone app. Developers can find the upload and compatibility contract in the [architecture guide](architecture.md#mobile-api-compatibility).

## Workspace timezone

New owner setup suggests the browser or iPhone timezone. Confirm it for your workspace. Existing installations retain **Australia/Brisbane** until the owner changes **Settings → Workspace → Workspace timezone**. The setting applies to all accounts and devices and handles daylight saving automatically. It is independent of the Docker host's location and `TZ` variable; travelling with a phone does not change it. Refresh other connected devices after changing the setting.

Invoices, recurring drafts, reminders, budget date defaults, bank-feed sync ranges and tax-period progress use the workspace date. Saved invoice/expense/budget dates are never rewritten. Absolute event times stay in UTC; the audit table remains explicitly labelled UTC. Trip records retain their capture timezone, including offline iOS drafts and old Brisbane trips. Odometer entry uses workspace time and asks you to resolve repeated daylight-saving hours; nonexistent local times are rejected. Use a current compatible iPhone test build for timezone-aware native screens; see the companion repository for its current version.

The app remains Australian-focused: AUD, DD/MM/YYYY input, July–June financial years and Australian tax/allowance rules remain unchanged. Choosing another timezone does not select another country's accounting rules.

## Settings and optional setup

On the first sign-in after owner creation, the setup guide covers the workspace, expense capture, banking, invoicing and account protection. Optional steps can be skipped. To pick up where you left off, open **Settings → Workspace setup → Setup guide**. After a server update, **What’s new** opens once for each existing account and remains available beside the version number.

Settings is grouped into Workspace, Receipts & AI, Business & email, Bank feeds, Access & security, and Data & privacy. The topic buttons jump to each section. Features are personal preferences; timezone, AI and business configuration are shared owner-managed settings. Backup downloads are optional and are not setup checklist items. They do not schedule automatic backups.

The stable v1.0.6 Unraid template uses `:latest` and has no Ollama fields; the beta branch keeps its own `:beta` template. Existing containers keep their saved Unraid configuration when the image is updated. Save your AI configuration in the app before removing legacy `OLLAMA_URL` / `OLLAMA_MODEL` variables. Existing environment settings remain supported until you save in-app AI settings. If you still run v1.0.1, upgrade the image before adopting the optional-token and in-app AI setup described here.

`SETUP_TOKEN` is optional in stable v1.0.2 and the current beta. If set, the exact value (at least 24 characters) is required; an invalid or short configured token does not bypass protection. If blank/unset, the first person to reach the setup page can create the owner. Complete setup on a trusted network before exposing the server remotely. Existing logins and records are unaffected by removing the token. Initial owner creation remains locked once any account exists. An intentional full workspace deletion makes first-run setup available again.

## Source and licence downloads

Open **Source & licences** at login or in Settings → Data & privacy. The container serves its matching application source and build scripts, licence notices and version/checksum manifest without needing a GitHub account. Receipt files, financial records, credentials and Git history are excluded. Installation/help links use the build revision where available, otherwise the matching stable or beta branch.

### Request logging and public quote links

Public quote links are bearer credentials: anyone with the full link can use it.
The application and bundled Gunicorn configuration redact quote URLs in Python
access and error logs, including URL-encoded links in referrers or query strings.
Normal request methods, status codes and timing remain available. Existing links
continue to work; this update does not remove historical logs.

A separate reverse proxy, CDN, WAF or monitoring service logs requests before the
application can sanitize them. Configure each layer separately. For example, in
Nginx's `http` context, map the normalized path to a safe logging value and use a
format that excludes query strings, referrers and other client-controlled headers:

```nginx
map $uri $expense_log_path {
    default $uri;
    ~*^/quote/ /quote/[REDACTED];
}
log_format expense_private '$remote_addr [$time_local] "$request_method $expense_log_path $server_protocol" $status $body_bytes_sent $request_time';
```

Select `access_log /var/log/nginx/expense-access.log expense_private;` in the
appropriate server block. Do not also log `$request`, `$request_uri`, `$args` or
`$http_referer` for this service. Check inherited and secondary access logs too.
Nginx error logs have a separate format and may include request URLs: review that
sink and any tracing/error collection, and use an appropriate suppression or
sanitization policy for quote traffic. Validate with a synthetic link through your
actual proxy, including failed requests and PDF downloads, before relying on it.
These examples are guidance, not an automatic deployment configuration change.

Anonymous discovery exposes only product/API compatibility and setup bootstrap
information. Authenticated users retain the workspace information they need.
Source, licence and About pages remain accessible; this is not a claim that the
software or its version cannot be identified by other means.
