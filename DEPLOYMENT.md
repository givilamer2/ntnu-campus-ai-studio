# Oracle Cloud GitOps deployment

After the one-time setup below, every push to `t3` type-checks and builds the app, publishes a private ARM64 API image and the selected game image (current custom build, vendored AI Studio Firebase build, or configured prebuilt Firebase image) to GHCR, applies Terraform, and rolls them out to the Oracle VM. Terraform provisions the VM and network, cloud-init installs Docker and Caddy, and GitHub Actions performs deployments. Ansible is unnecessary for this single-instance setup.

## What this provisions

- One Ubuntu 24.04 ARM VM (`VM.Standard.A1.Flex`, 2 OCPUs, 12 GB RAM, 50 GB boot volume).
- A VCN, public subnet, internet gateway, and ingress rules for SSH, HTTP, and HTTPS.
- Docker Engine, Caddy HTTPS reverse proxy, an API container, a separate static game container, and a lightweight Beszel monitor hub/agent.
- Caddy routes `/api/*` to the API, `/ws*` to the API in custom mode, and everything else to the game container. It also exposes Beszel at `https://<domain>:9443/` with Beszel’s built-in login.
- Immutable API and game image tags based on the commit SHA, with rollback to the previous pair if the health check fails.
- A replaceable API container backed by a dedicated 50 GB data volume. Shared game state lives in SQLite on that volume (`/var/lib/ntnu-campus/db/campus.sqlite`), so it survives container replacement and redeploys.

The VM uses the 2 OCPU / 12 GB Always Free A1 allocation. Oracle capacity and free-tier eligibility vary by region and account; confirm the selected resources in the OCI console before applying. Always Free resources can be reclaimed if Oracle deems an instance idle.

## One-time setup

### 1. Create the OCI state bucket

GitHub Actions uses Terraform 1.12 or later and its native OCI backend to keep state in Object Storage, with state locking. This is separate from Terraform's infrastructure resources, so create the bucket before the first deployment. In the [OCI Console](https://cloud.oracle.com/), go to **Storage & Databases → Object Storage & Archive Storage → Buckets** and create a private Standard bucket named `ntnu-campus-tfstate` in `eu-amsterdam-1`. Enable bucket versioning for state recovery. In **Object Storage → Overview**, note the namespace; it is required by Terraform.

The OCI user used by GitHub Actions needs permission to read, create, inspect, and delete objects in this bucket, in addition to the compute, boot-volume, and network permissions needed for deployment. Prefer a dedicated group and compartment-scoped policy over using a tenancy-wide administrator. The bucket must remain available while the VM is managed.

### 2. Create OCI and SSH keys

In the OCI Console, open your Terraform user's **API Keys** and add an API signing key. Use an **unencrypted PEM key** for this non-interactive GitHub Actions workflow. Upload the public key to OCI, note its fingerprint, and store the private PEM in Google Secret Manager as `ntnu-oci-private-key` (see [docs/GCP_SECRET_MANAGER.md](./docs/GCP_SECRET_MANAGER.md)). Do not paste it into chat or commit it. The Terraform compartment defaults to your tenancy root; `OCI_COMPARTMENT_OCID` can be omitted unless using another compartment.

Create a separate SSH keypair for the VM. The public half is the `SSH_PUBLIC_KEY` repository variable and the private half is stored in Google Secret Manager as `ntnu-deploy-ssh-key`. GitHub-hosted runner IPs change, so `SSH_ALLOWED_CIDR` must be `0.0.0.0/0` unless using a fixed self-hosted runner. The VM disables SSH password and root login, and the workflow pins its host key.

The OCI region defaults to `eu-amsterdam-1`; Terraform selects an availability domain automatically.

### 3. Get a free hostname

Cloudflare provides DNS hosting for domains you already own; it does not provide free domain registration. For the requested free hostname, sign in to [DuckDNS](https://www.duckdns.org/) and register the label `ntnucampus`. The game URL will be `https://ntnucampus.duckdns.org`. The workflow defaults to the `ntnucampus` label; set the `DUCKDNS_DOMAIN` repository variable only if you later choose a different label. It updates the IPv4 record to the VM's current public IP after each Terraform apply.

### 4. Add GitHub Actions settings

In the repository's [Settings → Secrets and variables → Actions](https://github.com/givilamer2/ntnu-campus-ai-studio/settings/secrets/actions), add these **repository variables**:

| Variable | Value |
| --- | --- |
| `OCI_REGION` | `eu-amsterdam-1` |
| `OCI_STATE_BUCKET` | `ntnu-campus-tfstate` |
| `OCI_NAMESPACE` | Namespace from the OCI Object Storage overview |
| `OCI_TENANCY_OCID` | Your tenancy OCID |
| `OCI_USER_OCID` | OCID of the Terraform API user |
| `OCI_FINGERPRINT` | Fingerprint of the uploaded OCI API key |
| `SSH_PUBLIC_KEY` | Public half of the VM deployment SSH keypair |
| `SSH_ALLOWED_CIDR` | `0.0.0.0/0` for GitHub-hosted runners |
| `OCI_COMPARTMENT_OCID` | Optional; omit to use the tenancy root |

Add these **Google Cloud variables** (used by Workload Identity Federation and Secret Manager):

| Variable | Value |
| --- | --- |
| `GCP_PROJECT_ID` | Google Cloud project ID |
| `GCP_WORKLOAD_IDENTITY_PROVIDER` | Full provider resource name from the bootstrap script |
| `GCP_SERVICE_ACCOUNT` | `ntnu-campus-deployer@<project>.iam.gserviceaccount.com` |

Create the four deployment values in Google Secret Manager:

- `ntnu-oci-private-key` — unencrypted RSA PEM private half of the OCI API signing key
- `ntnu-deploy-ssh-key` — private half of the VM deployment SSH keypair
- `ntnu-duckdns-token` — DuckDNS update token
- `ntnu-gemini-api-key` — Gemini API key for AI NPC dialogue

See [docs/GCP_SECRET_MANAGER.md](./docs/GCP_SECRET_MANAGER.md) for the one-command
Cloud Shell bootstrap and the console links.

Add these **repository secrets**:

- `SSH_HOST_KEY_FINGERPRINT`: add this after the first run creates the VM.
- The Gemini API key is stored as `ntnu-gemini-api-key` in Google Secret Manager
  (not a repository secret). NPCs answer only through Gemma 4; without the key the
  dialogue panel reports the missing key and NPCs stay silent.
- `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` (optional): Google sign-in.
- `APPLE_CLIENT_ID` plus either `APPLE_CLIENT_SECRET` or
  `APPLE_TEAM_ID` + `APPLE_KEY_ID` + `APPLE_PRIVATE_KEY` (optional): Apple sign-in.
- `RESEND_API_KEY` or `SMTP_URL` / `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` /
  `SMTP_PASS`, plus `MAIL_FROM` (optional): verification and password-reset email.
- `MONITOR_PASSWORD`: basic-auth password for the VM resource monitor.
  The deploy also writes the same value to the local, git-ignored
  `.monitor-credentials` file for the repository owner.

The deployment workflow is configured for the requested `ntnucampus` label. The repository is private, so the image is pushed to GHCR privately too. This repository was migrated from `givilamer2/NTNU-Campus`. Deployment credentials now live in Google Secret Manager; the workflow uses GitHub OIDC, so no long-lived Google service-account key is stored in GitHub. The workflow uses its short-lived `GITHUB_TOKEN` to publish and pull the image; after the first image is published, make sure the package grants this repository's Actions workflow access if prompted.

Set the `ntnu-duckdns-token` Secret Manager value before the first run. After Terraform creates the VM, the workflow reports its ED25519 host-key fingerprint and stops rather than connecting if `SSH_HOST_KEY_FINGERPRINT` is unset or does not match. Verify the fingerprint, save it as that repository secret, then rerun the workflow. From a trusted machine, you can inspect the host key with:

```bash
ssh-keyscan -t ed25519 <public-ip> 2>/dev/null > known_hosts
ssh-keygen -lf known_hosts -E sha256
```

Verify the fingerprint belongs to your new instance before saving it.

## SSH access

The `add-ssh-key.yml` workflow appends a public key to the live `ubuntu` user's
`authorized_keys` using the existing deploy key. It is idempotent and does not
change Terraform, cloud-init, the instance, or the data volume:

```bash
gh workflow run add-ssh-key.yml --ref main \
  -f public_key='ssh-ed25519 AAAA... you@example.com'
```

The owner key `givilamer2` was added this way (fingerprint
`SHA256:GfGPmhkjxxi3vCewGZenzKWIqmFvMaz75DmSadJ/6C8`). The live VM now has two
authorized keys: the deployment key and this owner key. If the instance is ever
replaced, add the key again or include it in the Terraform `SSH_PUBLIC_KEY`
value. Do not put SSH private keys in this workflow.

## Backups

Two layers protect the SQLite database:

1. The server writes a consistent `VACUUM INTO` snapshot to
   `/var/lib/ntnu-campus/db/backups/` every 24 hours and keeps 7 days by default
   (`BACKUP_INTERVAL_HOURS`, `BACKUP_RETENTION_DAYS`).
2. The `backup` job in `.github/workflows/deploy.yml` runs daily at 02:17 UTC
   and on demand, copies a snapshot off the VM with SSH/SCP, and uploads it to
   OCI Object Storage. It uses `OCI_BACKUP_BUCKET` when set, otherwise the
   existing `OCI_STATE_BUCKET`, under the `ntnu-campus-backups/` prefix.

```bash
gh workflow run deploy.yml --ref main -f backup_only=true
```

Admins can also create a snapshot from the Admin Control Center's
**World & Traffic** tab, or call `POST /api/admin/backup`.

## Optional sign-in and email

Google and Apple OAuth are self-hosted OIDC flows; no Firebase console is
involved. Register these redirect URIs with the providers:

- Google: `https://ntnucampus.duckdns.org/api/auth/google/callback`
- Apple: `https://ntnucampus.duckdns.org/api/auth/apple/callback`

Email delivery uses Resend when `RESEND_API_KEY` is set, otherwise SMTP. During
local development without either, the API returns a `devLink` so verification
and password reset are still testable. Production never returns the token to the
browser; links are logged server-side instead.

## Deploy and operate

Push a change to `main`, or run **Deploy to Oracle Cloud** from the Actions tab. The workflow type-checks and builds, publishes the API image and the selected game image, applies Terraform, pulls both images on the VM, replaces both containers, writes the Caddy route split, and checks the API, game root, and public HTTPS. On health-check failure it restores the prior API/game pair (or the previous single-container image during the first migration).

Useful VM commands:

```bash
docker ps
docker logs -f ntnu-campus-api
docker logs -f ntnu-campus-game
curl -fsS http://127.0.0.1:3001/api/health
curl -fsS http://127.0.0.1:3000/healthz
curl -fsS http://127.0.0.1:8090/api/beszel/first-run
docker logs -f ntnu-campus-monitor
sudo journalctl -u caddy -f
```

The API container is bound to localhost port 3001 and the game container to localhost port 3000; Caddy handles public HTTPS and WebSocket proxying on ports 80/443. Only the API mounts the database volume, so don't store durable application data in the game container — the SQLite database lives on the mounted data volume. Authentication, storage, and realtime sync are all served by the API; the game container is static. Gemini quotas or charges are separate from Oracle compute.

The deployed browser game uses the native `server/player-relay.ts`, not Nakama.
The local Nakama/PostgreSQL stack in `compose.yaml` remains an optional
development prototype and is not part of the production deployment.

To run that backend locally, copy `infra/nakama/.env.example` to the repository root as `.env`, replace the example database password, then run `docker compose up --build postgres nakama`. The database and Nakama HTTP/console ports are bound to loopback only. This does not start the browser app or connect it to Nakama.

## API and game are separate images

The runtime is intentionally split:

| Image | Built from | Contains | Public entry |
| --- | --- | --- | --- |
| API | `Dockerfile.api` | Bun/Express, auth, SQLite, WebSocket relay, admin, backups | `/api/*` and `/ws*` through Caddy |
| Game | `Dockerfile.game` | Current static Vite build served by nginx | Everything else through Caddy |
| AI Studio Firebase game | `Dockerfile.game.firebase` | AI Studio frontend in `firebase-game/` | Everything else through Caddy when `backend: firebase` |

The API image has no game bundle and runs with `SERVE_GAME=0`; the game image has no server code or database. The API is on `127.0.0.1:3001`; the game is on `127.0.0.1:3000`. Caddy is the only public listener. `infra/deploy-stack.sh` deploys the pair and owns the Caddy route split; it preserves the data volume and rolls both containers back together if startup or health checks fail.

### VM resource monitor

The deploy runs a lightweight **Beszel** hub and agent:

- Hub UI and history: `https://<domain>:9443/`
- Internal hub listener: `127.0.0.1:8090`
- Agent uses a shared Unix socket and a universal registration token
- Built-in email/password login, managed by Beszel
- Host CPU, memory, disk, network, load, and Docker container stats
- Persistent hub SQLite and agent data under `/var/lib/ntnu-campus/beszel*`
- No public Prometheus/Grafana/Loki stack, and no Glances

The admin panel in both game builds has a **VM Monitor** button that opens
`https://<current-hostname>:9443/`. It is only rendered inside the admin panel.

Beszel’s first user is created from:

- `MONITOR_EMAIL`: `givilamer2@gmail.com`
- `MONITOR_PASSWORD`: the repository secret

The same credentials are stored locally in the git-ignored
`.monitor-credentials` file. Keep `MONITOR_PASSWORD` stable after the first
deploy: Beszel stores the password hash in its SQLite database, so changing the
GitHub secret alone will not change the existing Beszel login.

Port `9443` is added to the OCI security list and the VM iptables rule in the
deploy workflow. If it is blocked, check both layers. Port `8090` is loopback
only.

### Switching between the custom backend and Firebase

The backend choice lives in one deployment config file:

```json
{
  "backend": "custom",
  "firebaseImage": ""
}
```

`config/game-backend.json` is the only place to change this. The normal `t3`
deploy reads it:

- `"backend": "custom"` (the current setting) builds the custom game from
  `Dockerfile.game`; it talks to the custom API at `/api` and `/ws`.
- `"backend": "firebase"` builds the AI Studio frontend from `firebase-game/`
  using `Dockerfile.game.firebase`. It talks to the AI Studio Firebase project
  directly. The API container is still deployed and remains at `/api`, so
  switching back is non-destructive.
- If `firebaseImage` is non-empty, the deploy uses that prebuilt image instead
  of building the `firebase-game/` frontend. This is the hook for the AI Studio build.

The `firebaseImage` value, when used, must be immutable, ARM64, and follow the
game contract (port 80 and SPA fallback at `/`), with a full-commit tag:

```json
{
  "backend": "firebase",
  "firebaseImage": "ghcr.io/OWNER/REPOSITORY:<full-commit-sha>-game"
}
```

Commit that one-line backend change and run the normal deploy. In Firebase mode
Caddy does not proxy `/ws` to the custom API; the AI Studio build is compiled
with `VITE_FIREBASE_ONLY=1` and uses Firestore. If the Firebase image is
in another GHCR package, grant this repository's Actions token read access to
that package.

The AI Studio frontend under `firebase-game/` is based on commit
`47424a60bb0f89e4f3bcc3cdaaa90ffecc7e924e`. Its Firebase project is
`gen-lang-client-0029156855`, Firestore database
`ai-studio-ntnulesundcampus-97b83679-ef01-4fda-9a1b-3156d6f079ea`. Firestore
guest reads/writes, the custom `/api` NPC/health calls, and the Google auth
popup were verified. Password sign-in is disabled on that project; Google
sign-in is enabled. Firebase accounts are separate from the custom SQLite
accounts.

For a local two-container run with a Caddy proxy:

```bash
docker compose -f compose.stack.yaml up --build
# open http://localhost:8080
```

The separate stack keeps local state in the `campus-data` volume. The older `compose.yaml` remains the optional Nakama prototype, not this app.

### Replacing the game later

The game contract is deliberately small:

- listen on container port `80`;
- serve the SPA at `/` with history fallback (any 2xx is treated as healthy);
- optionally serve `GET /healthz`; the current game image returns `ok`;
- leave `/api` and `/ws` to the proxy.

The AI Studio frontend is retained under `firebase-game/`, but production currently uses the custom backend. To use the Firebase frontend, set `config/game-backend.json` to `firebase`; to use a newer AI Studio build, update `firebase-game/` or publish it as an nginx image under the `-game` tag and set `firebaseImage`.

```bash
gh workflow run deploy-game.yml --ref main \
  -f game_image=ghcr.io/OWNER/REPOSITORY:<full-commit-sha>-game
```

The game-only workflow pulls the image, replaces only `ntnu-campus-game`, checks `/`, and leaves the API container, Caddy routes, and SQLite data untouched. If the new game fails its health check, the previous game container is restored. The full `deploy.yml` path remains the release path for both images together.

## Important

Terraform stores state and lock files in the OCI Object Storage bucket. Do not delete the bucket or its state while the infrastructure is in use. Confirm your Object Storage usage stays within OCI's free allowance; excess storage may incur charges. The VM has `prevent_destroy` enabled to avoid accidental replacement from an ordinary deploy; changing or destroying it requires an intentional Terraform configuration change.
