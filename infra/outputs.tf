output "storage_account_name" {
  description = "Storage account holding the CSV data share."
  value       = azurerm_storage_account.data.name
}

output "data_share_name" {
  description = "Azure Files share the backend reads its CSV exports from."
  value       = azurerm_storage_share.data.name
}

output "deploy_client_id" {
  description = "Client ID of the identity GitHub Actions deploys as, for the AZURE_CLIENT_ID repo variable."
  value       = azurerm_user_assigned_identity.deploy.client_id
}

output "tenant_id" {
  description = "Tenant of the deploy identity, for the AZURE_TENANT_ID repo variable."
  value       = azurerm_user_assigned_identity.deploy.tenant_id
}

output "app_url" {
  description = "Public URL of the container app, reachable only from the allowed IP ranges."
  value       = "https://${azurerm_container_app.main.ingress[0].fqdn}"
}
