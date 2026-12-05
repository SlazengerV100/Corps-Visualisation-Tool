variable "tenant_id" {
  description = "Entra tenant that owns the subscription, so Terraform signs in to it rather than whichever tenant az login last used."
  type        = string
}

variable "subscription_id" {
  description = "Azure subscription to deploy into."
  type        = string
}

variable "environment" {
  description = "Environment the resources belong to, used in their names. Must match the selected workspace."
  type        = string
}

variable "location" {
  description = "Azure region for every resource."
  type        = string
  default     = "newzealandnorth"
}

variable "environment_label" {
  description = "Names a non-production environment, such as Test, on the app's pages so nobody mistakes it for the live one. Leave unset in production."
  type        = string
  default     = null
}

variable "auth_client_id" {
  description = "Application (client) ID of the Entra app registration users sign in through."
  type        = string
}

variable "auth_client_secret" {
  description = "Client secret of the Entra app registration users sign in through."
  type        = string
  sensitive   = true
}
