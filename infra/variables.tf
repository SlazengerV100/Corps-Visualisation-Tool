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

variable "register_resource_providers" {
  description = "Whether to register the resource providers the resources need. GitHub Actions turns this off, as its identities can't act on the whole subscription."
  type        = bool
  default     = true
}

variable "allowed_ip_ranges" {
  description = "CIDR ranges allowed to reach the app, keyed by rule name. Every other address is refused."
  type        = map(string)
  sensitive   = true

  validation {
    condition     = length(var.allowed_ip_ranges) > 0
    error_message = "At least one range is required, or ingress would be open to everyone."
  }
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
