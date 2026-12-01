# Google Secret Manager setup

> This is already configured for this repository in Google Cloud project
> `mobile-app-dev-515016` (display name “NTNU Campus Oracle”). Keep this page
> for recreation, rotation, or migration.

The deploy workflow reads these secrets from Google Secret Manager:

- `ntnu-oci-private-key`
- `ntnu-deploy-ssh-key`
- `ntnu-duckdns-token`
- `ntnu-gemini-api-key` (Gemini API key for AI NPC dialogue)

GitHub authenticates with Workload Identity Federation, so no Google service-account JSON key is stored in GitHub.

## Links

- [Secret Manager](https://console.cloud.google.com/security/secret-manager)
- [Create a secret](https://console.cloud.google.com/security/secret-manager/create)
- [Service accounts](https://console.cloud.google.com/iam-admin/serviceaccounts/create)
- [Workload Identity pools](https://console.cloud.google.com/iam-admin/workload-identity-pools)
- [Create a Workload Identity pool](https://console.cloud.google.com/iam-admin/workload-identity-pools/create)
- [IAM](https://console.cloud.google.com/iam-admin/iam)
- [Cloud Shell](https://console.cloud.google.com/cloudshell)
- [GitHub Actions variables](https://github.com/givilamer2/NTNU-Campus-Oracle/settings/variables/actions)
- [GitHub Actions secrets](https://github.com/givilamer2/NTNU-Campus-Oracle/settings/secrets/actions)
- [Secret Manager pricing](https://cloud.google.com/secret-manager/pricing)
- [GitHub OIDC + Workload Identity Federation](https://cloud.google.com/iam/docs/workload-identity-federation-with-deployment-pipelines#github-actions)

## Fast path

1. Open [Cloud Shell](https://console.cloud.google.com/cloudshell).
2. Upload your four files to `~/ntnu-secrets/`:
   - `oci_api_key.pem`
   - `deploy_key`
   - `duckdns_token`
   - `gemini_api_key`
3. Run:

```bash
cd ~
git clone https://github.com/givilamer2/NTNU-Campus-Oracle.git
cd NTNU-Campus-Oracle
GCP_PROJECT_ID=your-project-id bash scripts/bootstrap-gcp-secrets.sh
```

4. Copy the printed values into the repository variables page.
5. Run the deploy workflow:

```bash
gh workflow run deploy.yml --ref main
```

The script creates the service account, the four secrets, and a GitHub OIDC
provider restricted to `refs/heads/main`. No long-lived Google key is stored in
GitHub.

## Manual path

If you prefer the console, create a service account with `Secret Manager Secret
Accessor`, create the four secrets, create a Workload Identity pool and GitHub
provider, bind the repository principal to the service account with `Workload
Identity User`, then add the three repository variables printed by the script.
