terraform {
  required_version = ">= 1.12.0"

  backend "oci" {}

  required_providers {
    oci = {
      source  = "oracle/oci"
      version = "~> 7.0"
    }
  }
}

provider "oci" {
  tenancy_ocid     = var.tenancy_ocid
  user_ocid        = var.user_ocid
  fingerprint      = var.fingerprint
  private_key_path = var.private_key_path
  region           = var.region
}

locals {
  compartment_id = var.compartment_ocid != "" ? var.compartment_ocid : var.tenancy_ocid
  domain_name    = "${var.duckdns_domain}.duckdns.org"
}

data "oci_identity_availability_domains" "available" {
  compartment_id = local.compartment_id
}

data "oci_core_images" "ubuntu_arm" {
  compartment_id           = local.compartment_id
  operating_system         = "Canonical Ubuntu"
  operating_system_version = "24.04"
  shape                    = "VM.Standard.A1.Flex"
  state                    = "AVAILABLE"
  sort_by                  = "TIMECREATED"
  sort_order               = "DESC"
}

resource "oci_core_vcn" "campus" {
  compartment_id = local.compartment_id
  cidr_block     = "10.20.0.0/16"
  display_name   = "ntnu-campus-vcn"
  dns_label      = "ntnucampus"
}

resource "oci_core_internet_gateway" "campus" {
  compartment_id = local.compartment_id
  vcn_id         = oci_core_vcn.campus.id
  display_name   = "ntnu-campus-internet-gateway"
  enabled        = true
}

resource "oci_core_route_table" "public" {
  compartment_id = local.compartment_id
  vcn_id         = oci_core_vcn.campus.id
  display_name   = "ntnu-campus-public-routes"

  route_rules {
    destination       = "0.0.0.0/0"
    destination_type  = "CIDR_BLOCK"
    network_entity_id = oci_core_internet_gateway.campus.id
  }
}

resource "oci_core_security_list" "public" {
  compartment_id = local.compartment_id
  vcn_id         = oci_core_vcn.campus.id
  display_name   = "ntnu-campus-public-rules"

  ingress_security_rules {
    protocol = "6"
    source   = var.ssh_allowed_cidr

    tcp_options {
      min = 22
      max = 22
    }
  }

  dynamic "ingress_security_rules" {
    for_each = toset(["80", "443", "9443"])
    content {
      protocol = "6"
      source   = "0.0.0.0/0"

      tcp_options {
        min = tonumber(ingress_security_rules.value)
        max = tonumber(ingress_security_rules.value)
      }
    }
  }

  egress_security_rules {
    protocol    = "all"
    destination = "0.0.0.0/0"
  }
}

resource "oci_core_subnet" "public" {
  compartment_id             = local.compartment_id
  vcn_id                     = oci_core_vcn.campus.id
  cidr_block                 = "10.20.1.0/24"
  display_name               = "ntnu-campus-public-subnet"
  dns_label                  = "campus"
  route_table_id             = oci_core_route_table.public.id
  security_list_ids          = [oci_core_security_list.public.id]
  prohibit_public_ip_on_vnic = false
}

resource "oci_core_instance" "campus" {
  compartment_id      = local.compartment_id
  availability_domain = data.oci_identity_availability_domains.available.availability_domains[0].name
  display_name        = "ntnu-campus-game"
  shape               = "VM.Standard.A1.Flex"

  shape_config {
    ocpus         = 2
    memory_in_gbs = 12
  }

  source_details {
    source_type             = "image"
    source_id               = data.oci_core_images.ubuntu_arm.images[0].id
    boot_volume_size_in_gbs = 50
  }

  create_vnic_details {
    subnet_id        = oci_core_subnet.public.id
    assign_public_ip = true
    hostname_label   = "ntnucampus"
  }

  metadata = {
    ssh_authorized_keys = trimspace(var.ssh_public_key)
    user_data = base64encode(templatefile("${path.module}/cloud-init.yaml.tftpl", {
      domain_name = local.domain_name
    }))
  }

  lifecycle {
    prevent_destroy = true
    ignore_changes  = [source_details]
  }
}

# Persistent block volume for the SQLite database.
#
# The database must outlive the instance and every redeploy. Keeping it on a
# separate volume means a new image, a container restart, or even instance
# replacement cannot destroy player accounts or world data.
resource "oci_core_volume" "data" {
  compartment_id      = local.compartment_id
  availability_domain = data.oci_identity_availability_domains.available.availability_domains[0].name
  display_name        = "ntnu-campus-data"
  size_in_gbs         = 50

  lifecycle {
    prevent_destroy = true
  }
}

resource "oci_core_volume_attachment" "data" {
  attachment_type = "paravirtualized"
  instance_id     = oci_core_instance.campus.id
  volume_id       = oci_core_volume.data.id
  device          = "/dev/oracleoci/oraclevdb"
}

output "public_ip" {
  description = "Public IPv4 address used by the GitHub Actions deployment job."
  value       = oci_core_instance.campus.public_ip
}

output "game_url" {
  description = "HTTPS URL configured for the game."
  value       = "https://${local.domain_name}"
}

output "duckdns_domain" {
  description = "DuckDNS label updated to point at the VM during deployment."
  value       = var.duckdns_domain
}
