# Infrastructure

Terraform for the Azure resources that host Corps Analytics. Each environment lives in one resource group in New Zealand North, in its own subscription and tenant.

| Resource | Purpose |
| ------ | ------ |
| Resource group `rg-corpsinsights-<environment>` | Holds every resource below. |
| Storage account and `data` Azure Files share | Holds the CSV exports. The app reads them as plain files. |
| Container Apps environment `cae-corpsinsights-<environment>` | Hosts the app. It has no Log Analytics workspace, so logs are streamed only. |
| Container app `ca-corpsinsights-<environment>` | Runs the published image with the `data` share mounted read-only at `/data`. It scales to zero when idle and starts on the first request. |
| Managed identity `id-corpsinsights-deploy-<environment>` | What GitHub Actions signs in as to deploy new images. |

The container app only accepts requests from the IP ranges in `allowed_ip_ranges`.

## Prerequisites

| Pre-requisite | Version |
| ------ | ------ |
| Terraform | ^1.14 |
| Azure CLI | any |

Sign in with `az login --tenant <tenant ID>` for the environment's tenant before running Terraform.

## Setup

For each environment:

1. Make a copy of [`example.tfvars`](example.tfvars) named after the environment, for example `dev.tfvars`, in this folder.
1. Complete the fields with the following description:

    | Variable | Description |
    | ------ | ------ |
    | environment | The environment's name, used in resource names. Must match the workspace name. |
    | tenant_id | The Entra tenant that owns the subscription. |
    | subscription_id | The Azure subscription to deploy into. |
    | location | Optional. Defaults to `newzealandnorth`. |
    | allowed_ip_ranges | CIDR ranges allowed to reach the app, keyed by a name for each rule, for example `{ home = "203.0.113.4/32" }`. At least one is required. |

1. Run `terraform init`, then `terraform workspace new <environment>`.

After the first apply, create a GitHub environment with the same name under **Settings → Environments**, and add these environment variables so GitHub Actions can deploy:

| Variable | Value |
| ------ | ------ |
| `AZURE_CLIENT_ID` | `terraform output deploy_client_id` |
| `AZURE_TENANT_ID` | The `tenant_id` from the variable file. |
| `AZURE_SUBSCRIPTION_ID` | The `subscription_id` from the variable file. |

For `prod`, also add yourself as a required reviewer, so nothing deploys there without your approval.

State is kept locally and contains the storage account keys, so never commit it. The repository is public.

## Deploying the app

Every pull request builds the image without publishing it. Every push to `main` publishes an image tagged with the commit SHA, and the Deploy workflow updates the `dev` container app to it. Terraform ignores the app's image after the app is created, which uses the `latest` tag.

To deploy to `prod`, roll back, or deploy any earlier image, run the **Deploy** workflow from the Actions tab with the environment and the full SHA of that commit.

## Applying infrastructure changes

Always apply from the `main` checkout (not a branch), making sure that the latest changes have been pulled.

1. Sign in to the environment's tenant, and run `terraform workspace select <environment>`.
1. Run `terraform plan -var-file=<environment>.tfvars -out=tfplan` and review the plan. Look out for any resource it would replace or destroy.
1. Run `terraform apply tfplan`.
1. Run `terraform output app_url` for the app's address.

If your IP address changes, update `allowed_ip_ranges` and apply again.

## Data

Upload the CSV exports to the root of the `data` share, for example:

```sh
az storage file upload-batch --account-name stcorpsinsightsdev --destination data --source <path to data folder>
```

The app reads the data once at start-up and refuses to start if a file is missing. After changing the data, restart the app so it reads the new files:

```sh
az containerapp revision restart --name ca-corpsinsights-dev --resource-group rg-corpsinsights-dev --revision <revision name>
```

## Logs

Logs are not stored anywhere, to avoid the cost of a Log Analytics workspace. You can only stream them live, which is free, and anything printed while you're not streaming is lost:

```sh
az containerapp logs show --name ca-corpsinsights-dev --resource-group rg-corpsinsights-dev --follow
```

Add `--type system` to see platform events, such as image pulls and failed starts.
