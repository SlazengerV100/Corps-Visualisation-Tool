terraform {
  required_version = ">= 1.14"

  required_providers {
    azurerm = {
      source  = "hashicorp/azurerm"
      version = "~> 5.10"
    }
    azapi = {
      source  = "Azure/azapi"
      version = "~> 2.14"
    }
  }

  backend "azurerm" {
    container_name   = "tfstate"
    key              = "corpsinsights.tfstate"
    use_azuread_auth = true
  }
}

provider "azurerm" {
  features {}
  tenant_id                      = var.tenant_id
  subscription_id                = var.subscription_id
  resource_providers_to_register = var.register_resource_providers ? ["Microsoft.App", "Microsoft.ManagedIdentity"] : []
}

provider "azapi" {
  tenant_id       = var.tenant_id
  subscription_id = var.subscription_id
}

locals {
  workload           = "corpsinsights"
  github_repository  = "SlazengerV100/Corps-Visualisation-Tool"
  auth_secret_name   = "microsoft-provider-authentication-secret"
  state_container_id = "${azurerm_resource_group.main.id}/providers/Microsoft.Storage/storageAccounts/st${local.workload}state${var.environment}/blobServices/default/containers/tfstate"
}

resource "azurerm_resource_group" "main" {
  name     = "rg-${local.workload}-${var.environment}"
  location = var.location

  lifecycle {
    precondition {
      condition     = var.environment == terraform.workspace
      error_message = "environment must match the selected workspace, so one environment's variables never apply to another's state. Run terraform workspace select ${var.environment}, or pass that environment's variable file."
    }
  }
}

resource "azurerm_storage_account" "data" {
  name                     = "st${local.workload}${var.environment}"
  resource_group_name      = azurerm_resource_group.main.name
  location                 = azurerm_resource_group.main.location
  account_kind             = "StorageV2"
  account_tier             = "Standard"
  account_replication_type = "LRS"

  min_tls_version                 = "TLS1_2"
  https_traffic_only_enabled      = true
  allow_nested_items_to_be_public = false
}

resource "azurerm_storage_share" "data" {
  name               = "data"
  storage_account_id = azurerm_storage_account.data.id
  quota              = 1
}

resource "azurerm_container_app_environment" "main" {
  name                = "cae-${local.workload}-${var.environment}"
  resource_group_name = azurerm_resource_group.main.name
  location            = azurerm_resource_group.main.location

  workload_profile {
    name                  = "Consumption"
    workload_profile_type = "Consumption"
  }
}

resource "azurerm_container_app_environment_storage" "data" {
  name                         = azurerm_storage_share.data.name
  container_app_environment_id = azurerm_container_app_environment.main.id
  account_name                 = azurerm_storage_account.data.name
  share_name                   = azurerm_storage_share.data.name
  access_key                   = azurerm_storage_account.data.primary_access_key
  access_mode                  = "ReadOnly"
}

resource "azurerm_container_app" "main" {
  name                         = "ca-${local.workload}-${var.environment}"
  resource_group_name          = azurerm_resource_group.main.name
  container_app_environment_id = azurerm_container_app_environment.main.id
  revision_mode                = "Single"
  workload_profile_name        = "Consumption"

  secret {
    name  = local.auth_secret_name
    value = var.auth_client_secret
  }

  template {
    min_replicas = 0
    max_replicas = 1

    container {
      name   = local.workload
      image  = "ghcr.io/slazengerv100/corps-visualisation-tool:latest"
      cpu    = 0.25
      memory = "0.5Gi"

      env {
        name  = "DATA_FOLDER"
        value = "/data"
      }

      env {
        name  = "AUTH_PROVIDER"
        value = "easy-auth"
      }

      volume_mounts {
        name = "data"
        path = "/data"
      }
    }

    volume {
      name         = "data"
      storage_name = azurerm_container_app_environment_storage.data.name
      storage_type = "AzureFile"
    }
  }

  ingress {
    external_enabled = true
    target_port      = 8080

    traffic_weight {
      latest_revision = true
      percentage      = 100
    }

    dynamic "ip_security_restriction" {
      for_each = nonsensitive(toset(keys(var.allowed_ip_ranges)))

      content {
        name             = ip_security_restriction.key
        action           = "Allow"
        ip_address_range = var.allowed_ip_ranges[ip_security_restriction.key]
      }
    }
  }

  lifecycle {
    ignore_changes = [template[0].container[0].image]
  }
}

resource "azapi_resource" "auth" {
  type      = "Microsoft.App/containerApps/authConfigs@2024-03-01"
  name      = "current"
  parent_id = azurerm_container_app.main.id

  body = {
    properties = {
      platform = {
        enabled = true
      }
      globalValidation = {
        unauthenticatedClientAction = "RedirectToLoginPage"
        redirectToProvider          = "azureactivedirectory"
      }
      identityProviders = {
        azureActiveDirectory = {
          enabled = true
          registration = {
            clientId                = var.auth_client_id
            clientSecretSettingName = local.auth_secret_name
            openIdIssuer            = "https://login.microsoftonline.com/${var.tenant_id}/v2.0"
          }
        }
      }
    }
  }
}

resource "azurerm_user_assigned_identity" "deploy" {
  name                = "id-${local.workload}-deploy-${var.environment}"
  resource_group_name = azurerm_resource_group.main.name
  location            = azurerm_resource_group.main.location
}

resource "azurerm_federated_identity_credential" "deploy" {
  name                      = "github-${var.environment}"
  user_assigned_identity_id = azurerm_user_assigned_identity.deploy.id
  audience                  = ["api://AzureADTokenExchange"]
  issuer                    = "https://token.actions.githubusercontent.com"
  subject                   = "repo:${local.github_repository}:environment:${var.environment}"
}

resource "azurerm_role_assignment" "deploy" {
  scope                = azurerm_resource_group.main.id
  role_definition_name = "Container Apps Contributor"
  principal_id         = azurerm_user_assigned_identity.deploy.principal_id
  principal_type       = "ServicePrincipal"
}

resource "azurerm_user_assigned_identity" "plan" {
  name                = "id-${local.workload}-plan-${var.environment}"
  resource_group_name = azurerm_resource_group.main.name
  location            = azurerm_resource_group.main.location
}

resource "azurerm_federated_identity_credential" "plan" {
  name                      = "github-pull-request"
  user_assigned_identity_id = azurerm_user_assigned_identity.plan.id
  audience                  = ["api://AzureADTokenExchange"]
  issuer                    = "https://token.actions.githubusercontent.com"
  subject                   = "repo:${local.github_repository}:pull_request"
}

resource "azurerm_role_assignment" "plan_read" {
  scope                = "/subscriptions/${var.subscription_id}"
  role_definition_name = "Reader"
  principal_id         = azurerm_user_assigned_identity.plan.principal_id
  principal_type       = "ServicePrincipal"
}

resource "azurerm_role_definition" "plan_list_secrets" {
  name        = "Terraform plan secret reader (${local.workload}-${var.environment})"
  scope       = azurerm_resource_group.main.id
  description = "Lists the keys and secrets Terraform reads while refreshing state for a plan."

  permissions {
    actions = [
      "Microsoft.Storage/storageAccounts/listKeys/action",
      "Microsoft.App/containerApps/listSecrets/action",
    ]
  }

  assignable_scopes = [azurerm_resource_group.main.id]
}

resource "azurerm_role_assignment" "plan_list_secrets" {
  scope              = azurerm_resource_group.main.id
  role_definition_id = azurerm_role_definition.plan_list_secrets.role_definition_resource_id
  principal_id       = azurerm_user_assigned_identity.plan.principal_id
  principal_type     = "ServicePrincipal"
}

resource "azurerm_role_assignment" "plan_state" {
  scope                = local.state_container_id
  role_definition_name = "Storage Blob Data Contributor"
  principal_id         = azurerm_user_assigned_identity.plan.principal_id
  principal_type       = "ServicePrincipal"
}

resource "azurerm_user_assigned_identity" "apply" {
  name                = "id-${local.workload}-apply-${var.environment}"
  resource_group_name = azurerm_resource_group.main.name
  location            = azurerm_resource_group.main.location
}

resource "azurerm_federated_identity_credential" "apply" {
  name                      = "github-${var.environment}"
  user_assigned_identity_id = azurerm_user_assigned_identity.apply.id
  audience                  = ["api://AzureADTokenExchange"]
  issuer                    = "https://token.actions.githubusercontent.com"
  subject                   = "repo:${local.github_repository}:environment:${var.environment}"
}

resource "azurerm_role_assignment" "apply" {
  scope                = "/subscriptions/${var.subscription_id}"
  role_definition_name = "Owner"
  principal_id         = azurerm_user_assigned_identity.apply.principal_id
  principal_type       = "ServicePrincipal"
}

resource "azurerm_role_assignment" "apply_state" {
  scope                = local.state_container_id
  role_definition_name = "Storage Blob Data Contributor"
  principal_id         = azurerm_user_assigned_identity.apply.principal_id
  principal_type       = "ServicePrincipal"
}
