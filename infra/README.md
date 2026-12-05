# Infrastructure

Terraform for the Azure resources that host Corps Analytics. Each environment lives in one resource group in New Zealand North, in its own subscription and tenant.

| Resource | Purpose |
| ------ | ------ |
| Resource group `rg-corpsinsights-<environment>` | Holds every resource below. |
| Storage account and `data` Azure Files share | Holds the CSV exports. The app reads them as plain files. |
| Container Apps environment `cae-corpsinsights-<environment>` | Hosts the app. It has no Log Analytics workspace, so logs are streamed only. |
| Container app `ca-corpsinsights-<environment>` | Runs the published image with the `data` share mounted read-only at `/data`. It scales to zero when idle and starts on the first request. |
| Managed identity `id-corpsinsights-app-<environment>` | What the container app runs as. The app registration trusts it, so the app can sign in to Microsoft Graph as the app registration, without a secret, to read signed-in users' profile photos. |
| Container app authentication (Easy Auth) | Sends anyone not signed in to the Microsoft sign-in page, through an Entra app registration created by hand. Configured with the `azapi` provider, as `azurerm` has no resource for it. |
| Managed identity `id-corpsinsights-deploy-<environment>` | What GitHub Actions signs in as to deploy new images. |

The container app accepts requests from anywhere, and only people assigned to the app registration can sign in. It runs at most one replica, which caps compute cost if someone floods it with requests.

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
    | environment_label | Optional. A label such as `Test` that the app shows on every page, so nobody mistakes the environment for the live one. Leave it out in production. |
    | auth_client_id | The app registration's Application (client) ID, from the step below. |
    | auth_client_secret | The app registration's client secret value, from the step below. Keep it only in the variable file, which is gitignored. |

1. In the Azure portal, under **Microsoft Entra ID → App registrations**, create the app registration people sign in through:

    | Setting | Value |
    | ------ | ------ |
    | Name | `Corps Insights` |
    | Supported account types | Single tenant only |
    | Redirect URI | Web, `https://<app address>/.auth/login/aad/callback`. For a new environment, add it once the first apply has created the app and `terraform output app_url` gives its address. |
    | Authentication → Settings → ID tokens | On |
    | Certificates & secrets | Add a client secret, and copy its value into `auth_client_secret`. Note its expiry: sign-in fails once it expires, until you add a new one and apply again. |
    | Certificates & secrets → Federated credentials | Add a credential for the **Managed Identity** scenario, choosing `id-corpsinsights-app-<environment>` (`terraform output app_identity_name`). For a new environment, add it once the first apply has created the identity. |
    | API permissions | Add Microsoft Graph's `ProfilePhoto.Read.All` application permission, alongside the delegated sign-in permissions already there. |

1. Under **Microsoft Entra ID → Enterprise applications**, open the same app. Under **Properties**, set **Assignment required** to **Yes**, and under **Users and groups**, assign each person who may use the app.

1. In the Azure portal, create a storage account to hold the environment's Terraform state:

    | Setting | Value |
    | ------ | ------ |
    | Resource group | `rg-corpsinsights-<environment>`. For a new environment, create it here too, then bring it into Terraform once the workspace exists with `terraform import -var-file=<environment>.tfvars azurerm_resource_group.main <resource group ID>`. |
    | Name | `stcorpsinsightsstate<environment>` |
    | Region | New Zealand North |
    | Primary service | Azure Blob Storage or Azure Data Lake Storage Gen 2 |
    | Redundancy | Locally-redundant storage (LRS) |
    | Security → Enable storage account key access | Off |
    | Security → Default to Microsoft Entra authorization in the Azure portal | On |
    | Data protection → Enable versioning for blobs | On |

1. In the new account, add a container named `tfstate`, and under **Access control (IAM)** give yourself the **Storage Blob Data Contributor** role. The role can take a few minutes to apply.
1. Make a copy of [`example.backend.hcl`](example.backend.hcl) named after the environment, for example `dev.backend.hcl`, and fill in the tenant and the storage account name.
1. Run `terraform init -backend-config=<environment>.backend.hcl`, then `terraform workspace new <environment>`.

After the first apply, create a GitHub environment with the same name under **Settings → Environments**, and add these environment variables so GitHub Actions can deploy:

| Variable | Value |
| ------ | ------ |
| `AZURE_CLIENT_ID` | `terraform output deploy_client_id` |
| `AZURE_TENANT_ID` | The `tenant_id` from the variable file. |
| `AZURE_SUBSCRIPTION_ID` | The `subscription_id` from the variable file. |

For `prod`, also add yourself as a required reviewer, so nothing deploys there without your approval.

Then an admin of the environment's tenant (a Global Administrator or Privileged Role Administrator) opens the app registration's **API permissions** and selects **Grant admin consent for \<tenant\>**. That grants every permission listed there on behalf of everyone, so nobody is asked to consent to anything when they sign in. Until it's granted, everyone's initials show in place of their photo.

Each environment's state lives in its own state storage account. It contains the data storage account's keys, so never commit it. The repository is public.

To move an environment's existing local state there, create the storage account and backend file as above, then run `terraform init -migrate-state -backend-config=<environment>.backend.hcl`. Check that a plan shows no changes before deleting the local state files.

## Deploying the app

Every pull request builds the image without publishing it. Every push to `main` publishes an image tagged with the commit SHA, and the Deploy workflow updates the `dev` container app to it. Terraform ignores the app's image after the app is created, which uses the `latest` tag.

To deploy to `prod`, roll back, or deploy any earlier image, run the **Deploy** workflow from the Actions tab with the environment and the full SHA of that commit.

## Applying infrastructure changes

Always apply from the `main` checkout (not a branch), making sure that the latest changes have been pulled.

1. Sign in to the environment's tenant. If you last worked on a different environment, run `terraform init -reconfigure -backend-config=<environment>.backend.hcl`.
1. Run `terraform workspace select <environment>`.
1. Run `terraform plan -var-file=<environment>.tfvars -out=tfplan` and review the plan. Look out for any resource it would replace or destroy.
1. Run `terraform apply tfplan`.
1. Run `terraform output app_url` for the app's address.

## Data

Upload the CSV exports to the root of the `data` share, for example:

```sh
az storage file upload-batch --account-name stcorpsinsightsdev --destination data --source <path to data folder>
```

The app reads the data once at start-up, showing a starting-up page meanwhile, and exits if a file is missing. After changing the data, restart the app so it reads the new files:

```sh
az containerapp revision restart --name ca-corpsinsights-dev --resource-group rg-corpsinsights-dev --revision <revision name>
```

## Logs

Logs are not stored anywhere, to avoid the cost of a Log Analytics workspace. You can only stream them live, which is free, and anything printed while you're not streaming is lost:

```sh
az containerapp logs show --name ca-corpsinsights-dev --resource-group rg-corpsinsights-dev --follow
```

Add `--type system` to see platform events, such as image pulls and failed starts.
