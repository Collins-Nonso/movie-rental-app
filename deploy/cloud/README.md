# Movie Shop cloud preview — Lessons 70–72

This is an **IP-restricted HTTPS demonstration**, not public production. It uses a separate database, private media storage, and reviewed GHCR image digests. All OPay and external verification-email credentials are rejected in this mode. Existing local/staging deployments remain unchanged. Do not import real customer data, movies you do not own or have permission to stream, or live wallet/payment records.

## 70: CI and registry

After pushing the lesson commit, open your GitHub repository → **Actions → Movie Shop CI and scanned images**. The verify job checks private-file paths, Python deployment tests, Trivy secret scan, locked npm dependencies/audits, all existing backend suites against a fresh single-node MongoDB replica set on the runner (NOT Atlas), frontend unit tests, production build and 93 Playwright browser scenarios. FFmpeg is installed in CI.

Only main-branch runs after verification build native AMD64 and ARM64 images, scan backend/web/Caddy images, upload reports, and publish to GHCR. No cloud, database or OPay secrets are needed for GitHub Actions. Repository must permit GitHub Actions and package publishing; the workflow requests only necessary permissions. GitHub-hosted CI is free on public repositories; private repositories have usage limits. Review your allowance before running repeatedly.

Open the matching image job and download its **trivy-arm64** report artifact (or amd64 on x86). The gate blocks any CRITICAL and fixable HIGH CVEs; all HIGH/CRITICAL findings are reported, including unfixed HIGH, which still need review before deployment. If blocked, update affected dependencies/base images and rerun; do not bypass the gate. Secret-scan results are not uploaded; inspect suspected matches locally, never print actual secrets. This gate does not prove the images are vulnerability-free. The scan is a snapshot in time.

After the chosen architecture job passes and reports are reviewed, download **release-arm64** (or release-amd64) from the same successful workflow run. Extract it: it contains release-<arch>.json with the commit and three immutable registry digests. Use this file only from your trusted run. Container images are published under `ghcr.io/collins-nonso/movie-rental-app-{backend,web,edge}`. GitHub Packages default visibility may be private. Keep the source private if desired; the deployer works with private packages after read-only authentication. No automatic SSH or public deployment occurs on push.

## 71: Free/low-cost cloud and subdomain

Recommended: Oracle Cloud Infrastructure (OCI) Always Free A1 Flex Arm VM if eligible and capacity is available. As reviewed on 24 Dec 2026, Oracle documents 1,500 OCPU-hours and 9,000 GB-hours monthly for A1 (roughly 2 OCPUs / 12 GB always-free). Free compute capacity may be unavailable or idle VMs reclaimed. Check **Always Free Eligible** and cost estimate before creating resources. Do not upgrade or accept paid resources unintentionally. If unavailable, keep your local Docker staging and wait for capacity, or use an affordable Ubuntu 24.04 VPS with at least 2 vCPU and 4 GB RAM (prefer 6–12 GB for FFmpeg); no provider is guaranteed free. Do not use ephemeral free serverless filesystem for movie uploads.

Reference: https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm

### A. Provision the VM (OCI Console)

1. Create an Oracle Cloud account if eligible; select a home region with the Always Free offer and understand any signup/verification requirements.
2. Compute → Instances → Create instance. Name `movie-shop-demo`. Choose Canonical Ubuntu 24.04 Arm64, Always Free eligible, `VM.Standard.A1.Flex`, 1–2 OCPU and 6–12 GB RAM within remaining allowance (2 OCPU/12 GB recommended if available). Choose boot storage within remaining Always Free block-volume allowance (e.g. 60–80 GB if sufficient). Keep budget/usage alerts. Avoid paid load balancers or extra volumes. The price estimate must be acceptable to you.
3. Public subnet, public IPv4, internet gateway. Use SSH public key, never a password-only SSH login. If creating a new key from Windows PowerShell:
   ```powershell
   ssh-keygen -t ed25519 -f "$HOME\.ssh\movie-shop-oci"
   Get-Content "$HOME\.ssh\movie-shop-oci.pub"
   ```
   Add **only** the .pub key to the console. Protect the private key.
4. In OCI network security group/security list rules, allow ingress TCP 22 from your current public IPv4/32 only; 80 and 443 from 0.0.0.0/0 for ACME and HTTPS. Remove any unnecessarily broad SSH rule and do not expose 5000, 8080, 27017 or Docker API. Keep required egress for HTTPS, DNS and Atlas TLS traffic. The provider network rules are essential; Docker-published ports can bypass host UFW rules. Do not disable the host firewall. Check with your provider if public-IP or egress charges apply.
5. Find your Windows public IPv4 (can change with network/ISP). Retrieve the VM's public IPv4 from OCI Console. Add the VM's egress public IP/32 to Atlas Network Access (not 0.0.0.0/0). Create a dedicated Atlas user with readWrite on `movie_shop_cloud_demo` only; use a URI selecting that database. Keep your existing test and staging credentials separate.

### B. Free hostname and trusted TLS

Visit https://www.duckdns.org/ and sign in. Choose an available label, e.g. `collins-movieshop` (availability not checked), set the IPv4 to the VM's public IP, clear stale IPv6 data for this IPv4-only deployment. Do not share your Duck DNS token. In Windows PowerShell:
```powershell
$domain = Read-Host "Your Duck DNS hostname (e.g. chosen-name.duckdns.org)"
Resolve-DnsName $domain -Type A
```
Confirm the result matches the VM public IPv4; DNS may take time. If the public IP changes, update Duck DNS and Atlas access. Caddy obtains/renews a public certificate automatically when DNS and ports 80/443 are correct. No purchased domain or paid TLS certificate required. Duck DNS is a free third-party subdomain, not domain ownership. Caddy enforces a single allowed public IPv4 for web/API traffic; others receive 403 after TLS. The allowlist is additional preview protection, not a substitute for account authentication.

### C. Install Docker on the VM

From Windows PowerShell (use your actual VM address):
```powershell
$vm = Read-Host "OCI VM public IPv4"
ssh -i "$HOME\.ssh\movie-shop-oci" "ubuntu@$vm"
```
Confirm SSH host fingerprint using the provider/console before trusting it. Run on Ubuntu:
```bash
sudo apt update
sudo apt upgrade -y
sudo apt install -y ca-certificates curl git python3 gnupg
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc
sudo tee /etc/apt/sources.list.d/docker.sources >/dev/null <<EOF_DOCKER
Types: deb
URIs: https://download.docker.com/linux/ubuntu
Suites: $(. /etc/os-release && echo "${UBUNTU_CODENAME:-$VERSION_CODENAME}")
Components: stable
Architectures: $(dpkg --print-architecture)
Signed-By: /etc/apt/keyrings/docker.asc
EOF_DOCKER
sudo apt update
sudo apt install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo usermod -aG docker "$USER"
exit
```
Reconnect SSH. Docker group access is root-equivalent; grant only to your trusted operator account. Verify:
```bash
id -u                 # expected 1000 for Ubuntu user
uname -m              # aarch64 on OCI A1
docker version
docker compose version
df -h
```
Reference: https://docs.docker.com/engine/install/ubuntu/

### D. Deploy the approved release

On VM, clone your repository; if private, configure a read-only SSH deploy key with GitHub and use the SSH clone URL. Verify GitHub's SSH fingerprints. Never embed tokens in clone URLs.
```bash
git clone https://github.com/Collins-Nonso/movie-rental-app.git
cd movie-rental-app
```
On Windows, extract the release artifact from the matching Actions job; transfer just the JSON file to the VM:
```powershell
# Set these to actual extracted file and VM IP.
$release = Join-Path $HOME "Downloads\release-arm64\release-arm64.json"
scp -i "$HOME\.ssh\movie-shop-oci" $release "ubuntu@${vm}:~/release-arm64.json"
```
On the VM:
```bash
cd ~/movie-rental-app
COMMIT=$(python3 -c 'import json,pathlib; print(json.loads((pathlib.Path.home()/"release-arm64.json").read_text())["commit"])')
git fetch origin main
git switch --detach "$COMMIT"
python3 deploy/cloud/cloud.py prepare ~/release-arm64.json
```
Use the exact free hostname, certificate contact email, your Windows public IPv4 and a separate cloud-demo Atlas URI. The script checks the commit, architecture, repository, digest syntax, database name, HTTPS preview configuration and Git ignore rules. It generates a new random JWT access secret, stores the URI/access secret in mode 0600 host files, and will not overwrite existing secrets. These files are not encrypted at rest; protect the VM. No secret goes to GitHub or Docker build context.

If the three GHCR packages are public, skip login. For private packages use a GitHub classic PAT with only read:packages (plus required account/package access). Do not put it in shell history or in the repository. In the same SSH session:
```bash
read -rsp "GHCR read-only token: " GHCR_TOKEN; echo
printf '%s' "$GHCR_TOKEN" | docker login ghcr.io -u Collins-Nonso --password-stdin
unset GHCR_TOKEN
```
Docker may store the credential in its private config; logout after pulling. Deploy:
```bash
python3 deploy/cloud/cloud.py up
python3 deploy/cloud/cloud.py admin
docker logout ghcr.io  # if you logged in
```
Expected: healthy backend and web, running edge; cert provisioning can take a short time. Admin creation prompts for a new password via stdin without printing it. Do not reuse local or staging credentials. To update the allowed IP when your ISP changes, first update OCI SSH rule and then run `python3 deploy/cloud/cloud.py allow-ip` from SSH. Do not add an unrestricted preview CIDR.

Architecture: Browser HTTPS -> Caddy (80/443, direct proxy to API) -> internal Nginx frontend and private Node backend. Atlas is remote TLS. Backend private media and Caddy certificates use named volumes. No app container publishes its own host port.

### E. External smoke and manual verification

From Windows repo root:
```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\deploy\cloud\Test-Cloud.ps1 -Domain $domain
Start-Process "https://$domain"
```
Check login, admin dashboard, System health, movie upload and poster, customer registration, free rental with a small **authorized** test clip, secure playback/seek, invoices, logout, and that payment initiation is unavailable. Test mobile width. Test from a different network (outside the IPv4 allowlist) returns 403; do not disable the gate. These manual browser checks are not performed by the smoke script.

Troubleshooting on VM:
```bash
python3 deploy/cloud/cloud.py status
docker logs --tail 30 movie-shop-cloud-backend-1
docker logs --tail 30 movie-shop-cloud-edge-1
df -h
```
Do not share credentials, headers or raw sensitive logs. For cert errors verify DNS A record, OCI ingress and host firewall; never bypass TLS validation. If preview denied check your current public IPv4 and direct routing (no extra reverse proxy/CDN). If MongoDB readiness fails verify Atlas egress-IP access, isolated user/URI and system DNS. Do not open MongoDB to everyone.

## 72: Backups and disaster recovery

Atlas free-cluster built-in backup subscriptions may incur a charge; use this manual encrypted logical backup for the small demo. This is not point-in-time recovery. A VM can be reclaimed/lost; keep an encrypted off-host copy. Disk usage can grow quickly from video and temporary plaintext backup files. Aim for sufficient free space for multiple copies of media and archive; small authorized fixtures only.

### A. Consistent backup (short planned downtime)
On the VM:
```bash
cd ~/movie-rental-app
export GPG_TTY=$(tty)
docker pull mongo:8.0
docker run --rm mongo:8.0 mongodump --version
docker run --rm mongo:8.0 mongorestore --version
python3 deploy/cloud/cloud.py stop-backend
python3 deploy/cloud/backup.py create
python3 deploy/cloud/cloud.py start-backend
```
The script refuses backup while the cloud backend is running. Stop **all other writers** to this demo database too. MongoDB TTL expiry can still alter counts; failed checks require retry. The backup contains the cloud demo database, private-media tar, collection counts, media inventory and SHA-256 payload checksums, no URI or JWT secret. It checks all referenced media sizes, encrypts the archive via GPG AES-256 (strong separate passphrase prompted via pinentry), removes its temporary plaintext work on normal completion, and prints the encrypted file path and ciphertext checksum. Keep the passphrase separately. A crash may leave a private temporary plaintext directory; inspect safely, do not publish it. The backend remains stopped until you explicitly restart it.

Copy the printed encrypted file from the VM to your Windows private backup folder or other trusted off-host storage using scp (enter the actual filename, never copy the unencrypted config folder):
```powershell
$backupName = Read-Host "Exact encrypted backup filename (movie-shop-demo-...tar.gpg)"
$backupDir = Join-Path $HOME "MovieShop-Encrypted-Backups"
New-Item -ItemType Directory -Force $backupDir | Out-Null
scp -i "$HOME\.ssh\movie-shop-oci" "ubuntu@${vm}:~/.movie-shop-backups/$backupName" $backupDir
Get-FileHash (Join-Path $backupDir $backupName) -Algorithm SHA256
```
Compare checksum with the VM output. Store at least two recent encrypted backups off-host. Keep the JWT access secret and other deployment credentials in a separate protected secrets store (not the archive). Restore drills require the backup decryption passphrase.

### B. Non-destructive restore drill

Create a **new**, empty Atlas database `movie_shop_restore_<suffix>`, e.g. `movie_shop_restore_dec24`, and a dedicated readWrite user only for that database (never the running demo database). Check available Atlas quota; the restore duplicates data and videos remain local. Run:
```bash
export GPG_TTY=$(tty)
python3 deploy/cloud/backup.py drill ~/.movie-shop-backups/<actual-encrypted-backup-filename>
```
Provide the restore-only Atlas URI and GPG passphrase. The script checks encryption/decryption, bundle checksum, refuses traversal/link entries, validates media inventory, refuses any non-empty target, remaps namespaces, restores without `--drop`, checks collection counts and media references and extracts media to temporary scratch. It does **not** modify the running app, its media volume or demo database. A failed partial restore stays isolated; use another new target rather than force-overwriting. TTL collections can differ if data expires during restore; investigate/report instead of ignoring the mismatch. Remove the drill database/user later only when verified and no longer needed.

For future real disaster recovery, provision a fresh isolated database and storage, restore and validate backups, revoke all old sessions/refresh tokens, rotate secrets, verify authorization/financial ledger and media against authoritative records, and switch traffic only after review. The drill intentionally does not automate a live restore or destructive database swap.

### C. Release update / rollback (image-only)

For a later compatible release, first take and verify an encrypted backup. Fetch approved commit, checkout exactly that release, transfer the corresponding release JSON, authenticate to private GHCR if needed:
```bash
git fetch origin main
git switch --detach <new-approved-commit>
python3 deploy/cloud/cloud.py switch-release ~/release-arm64.json
```
Run external smoke and manual verification again. If an image rollback is appropriate, checkout the previous approved commit using prior release metadata and run:
```bash
git switch --detach <previous-approved-commit>
python3 deploy/cloud/cloud.py rollback
```
This restores the recorded previous image digests and retains existing database and volumes, not a database rollback. Confirm backward compatibility first (irreversible schema/data changes require a separate recovery plan). A failed update stops rather than silently changing credentials or deleting data. Never use `docker compose down -v` for normal rollback or shutdown. `python3 deploy/cloud/cloud.py stop` stops all containers and retains data.

### Release boundary

This is a budget-friendly isolated preview, not a public service SLA or certification. Before customer launch: provider entitlement/costs and capacity review, shared rate limiting, resource quotas, async upload/transcoding, durable storage, monitoring/alerting, tested full recovery, privacy/legal review and lawful content licensing, actual production secrets manager, real-email verification setup, and OPay production onboarding/callback/reconciliation testing under a separately approved payment rollout. No OPay production payout support is claimed here. Free hosting is not guaranteed, and using real streaming traffic may exceed storage/bandwidth limits.
