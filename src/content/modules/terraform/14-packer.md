---
title: "Packer : construire des images immuables en HCL2"
description: "Fabriquer des images machine et conteneur reproductibles avec Packer : sources qemu, docker et amazon-ebs, provisioners shell et Ansible, variables, et pipeline de golden images consommées par Terraform."
track: terraform
order: 14
kind: lesson
level: avance
duration: 40
objectives:
  - "Expliquer l'intérêt d'une golden image par rapport à la configuration au démarrage"
  - "Écrire un template Packer HCL2 avec plugins, sources, build, provisioners et post-processors"
  - "Choisir un builder (docker, qemu, amazon-ebs) selon la cible"
  - "Décrire un pipeline qui construit, teste, publie puis fait consommer l'image par Terraform"
prerequisites:
  - terraform/12-terraform-cloud-public
sources:
  - title: "Packer — le parcours"
    url: "https://www.stephane-robert.info/docs/infra-as-code/provisionnement/packer/parcours/"
    author: "Stéphane Robert"
  - title: "Packer — documentation officielle"
    url: "https://developer.hashicorp.com/packer/docs"
  - title: "Packer — HCL templates"
    url: "https://developer.hashicorp.com/packer/docs/templates/hcl_templates"
  - title: "Infrastructure as Code — le parcours"
    url: "https://www.stephane-robert.info/docs/infra-as-code/parcours/"
    author: "Stéphane Robert"
videos:
  - title: "Packer tutoriel (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+packer"
    channel: "Xavki"
    lang: fr
  - title: "HashiCorp Packer tutorial (search)"
    url: "https://www.youtube.com/results?search_query=hashicorp+packer+tutorial+hcl2"
    lang: en
quiz:
  - q: "Quel avantage principal une golden image apporte-t-elle par rapport à un long script cloud-init exécuté au démarrage ?"
    options: ["Elle est gratuite", "Démarrage rapide et prévisible : tout est installé et testé à la construction, rien ne dépend d'un dépôt de paquets au moment du scaling", "Elle évite d'utiliser Terraform", "Elle supprime le besoin de mises à jour"]
    answer: 1
    explain: "Une image préparée démarre en secondes et se comporte comme ce qui a été testé. Un script au démarrage peut échouer si un dépôt est indisponible, et rallonge chaque création d'instance."
  - q: "Quelle commande télécharge les plugins déclarés dans `required_plugins` ?"
    options: ["packer build", "packer init", "packer validate", "packer fmt"]
    answer: 1
    explain: "Comme terraform init, packer init installe les plugins (builders, provisioners) listés dans le bloc packer { required_plugins { … } }."
  - q: "Pour qu'un template amazon-ebs choisisse toujours la dernière image Ubuntu officielle, on utilise…"
    options: ["Un ID d'AMI en dur", "source_ami_filter avec des filtres de nom et owners = le compte de Canonical, most_recent = true", "Le tag latest", "Une variable d'environnement AMI_ID"]
    answer: 1
    explain: "source_ami_filter interroge les AMI publiées par le propriétaire de confiance et prend la plus récente. Restreindre owners évite de démarrer sur une AMI piégée publiée par un inconnu."
  - q: "Comment Terraform retrouve-t-il la dernière image produite par le pipeline Packer ?"
    options: ["En lisant le cache de Packer", "Par une data source (aws_ami avec filtre de nom ou de tag, most_recent) ou un identifiant publié par le pipeline", "En relançant Packer", "Impossible"]
    answer: 1
    explain: "Packer publie l'image avec un nom et des tags conventionnels ; Terraform la retrouve avec data aws_ami (ou un paramètre SSM, un manifest) et la référence dans le launch template."
---

## Le problème : des serveurs configurés au démarrage

Tu as vu deux façons de préparer une machine : la configurer **après** sa création (Ansible, cloud-init), ou démarrer d'une image **déjà prête**. La première est simple mais fragile : chaque nouvelle instance réinstalle les mêmes paquets, dépend des dépôts du moment et met plusieurs minutes à être opérationnelle. Lors d'un pic de charge, l'autoscaling attend. Et deux instances créées à un mois d'intervalle ne sont pas identiques.

L'**infrastructure immuable** répond autrement : on construit une **golden image** une fois, on la teste, on la versionne, et toutes les instances en démarrent. Pour changer quelque chose, on construit une nouvelle image et on remplace les instances. **Packer**, de HashiCorp, est l'outil de référence pour cela.

```text
  template Packer ─▶ packer build ─▶ VM temporaire ─▶ provisioners ─▶ image (AMI, qcow2, Docker)
                                                                           │
                       Terraform (data source « dernière image ») ─────────┘─▶ instances
```

## Installer et les commandes de base

```bash
brew install packer              # ou dépôt APT/RPM HashiCorp
packer version

packer init .                    # installe les plugins déclarés
packer fmt .                     # formate les fichiers .pkr.hcl
packer validate .                # vérifie le template
packer build .                   # construit
packer build -var "app_version=1.2.0" -only='docker.relay' .
```

Les fichiers se nomment `*.pkr.hcl` (et `*.pkrvars.hcl` pour les valeurs). Le langage est le même HCL que Terraform : variables, locals, fonctions. Packer est lui aussi passé sous licence BUSL en 2023 ; il n'existe pas d'équivalent aussi répandu côté OpenTofu, mais les images produites sont consommées indifféremment par Terraform ou OpenTofu.

## Anatomie d'un template

```hcl
# relay.pkr.hcl

packer {
  required_plugins {
    docker = {
      source  = "github.com/hashicorp/docker"
      version = ">= 1.0.0"
    }
  }
}

variable "app_version" {
  type    = string
  default = "1.0.0"
}

locals {
  build_date = formatdate("YYYYMMDD-hhmm", timestamp())
}

source "docker" "relay" {
  image  = "python:3.12-slim"
  commit = true
  changes = [
    "ENV PORT=8080",
    "ENV APP_VERSION=${var.app_version}",
    "WORKDIR /app",
    "EXPOSE 8080",
    "USER 10001",
    "CMD [\"python\", \"-m\", \"relay\"]",
  ]
}

build {
  name    = "relay"
  sources = ["source.docker.relay"]

  provisioner "file" {
    source      = "../workspace/relay/"
    destination = "/app"
  }

  provisioner "shell" {
    inline = [
      "pip install --no-cache-dir -r /app/requirements.txt",
      "useradd --uid 10001 --no-create-home relay",
    ]
  }

  post-processor "docker-tag" {
    repository = "relay-packer"
    tags       = [var.app_version, local.build_date]
  }
}
```

Les blocs :

| Bloc | Rôle |
|---|---|
| `packer { required_plugins }` | Plugins et versions, installés par `packer init` |
| `source` | **Où** et **à partir de quoi** construire (builder + image de base) |
| `build` | Assemble une ou plusieurs sources avec des étapes |
| `provisioner` | Ce qu'on exécute dans la machine temporaire (`shell`, `file`, `ansible`…) |
| `post-processor` | Ce qu'on fait de l'artefact (tag, push, manifest, compression) |

> [!NOTE]
> Pour une image de conteneur, un Dockerfile reste l'outil naturel. Le builder `docker` de Packer est surtout utile pour **réutiliser les mêmes provisioners** (par exemple un rôle Ansible) entre une image VM et une image conteneur, ou pour s'exercer gratuitement.

## Les builders principaux

| Builder | Cible | Coût pour s'exercer |
|---|---|---|
| `docker` | Image de conteneur | Gratuit, local |
| `qemu` | Image disque qcow2/raw (KVM, Proxmox, OpenStack) | Gratuit, local (Linux avec KVM conseillé) |
| `amazon-ebs` | AMI AWS | Instance temporaire facturée pendant le build + stockage du snapshot |
| `googlecompute`, `azure-arm` | Images GCP, Azure | Idem |
| `scaleway`, `openstack` | Images Scaleway, OVHcloud | Idem |

### qemu : une image VM en local

```hcl
source "qemu" "ubuntu" {
  iso_url          = "https://cloud-images.ubuntu.com/noble/current/noble-server-cloudimg-amd64.img"
  iso_checksum     = "file:https://cloud-images.ubuntu.com/noble/current/SHA256SUMS"
  disk_image       = true
  disk_size        = "8G"
  format           = "qcow2"
  accelerator      = "kvm"
  headless         = true
  ssh_username     = "ubuntu"
  ssh_password     = "packer"
  ssh_timeout      = "10m"
  cd_files         = ["./cloud-init/meta-data", "./cloud-init/user-data"]
  cd_label         = "cidata"
  shutdown_command = "sudo shutdown -P now"
  output_directory = "output-ubuntu"
}
```

On part d'une image cloud officielle, un petit `user-data` cloud-init définit le mot de passe temporaire utilisé par Packer pour se connecter en SSH, puis les provisioners s'exécutent. Le mot de passe n'existe que pendant le build : un provisioner final doit le désactiver.

### amazon-ebs : une AMI

```hcl
source "amazon-ebs" "relay" {
  region        = "eu-west-3"
  instance_type = "t3.micro"
  ssh_username  = "ubuntu"
  ami_name      = "relay-${var.app_version}-${local.build_date}"

  source_ami_filter {
    filters = {
      name                = "ubuntu/images/hvm-ssd-gp3/ubuntu-noble-24.04-amd64-server-*"
      virtualization-type = "hvm"
      root-device-type    = "ebs"
    }
    owners      = ["099720109477"] # Canonical
    most_recent = true
  }

  tags = {
    app        = "relay"
    version    = var.app_version
    base_ami   = "{{ .SourceAMI }}"
    managed_by = "packer"
  }
}
```

Packer crée une instance temporaire, une paire de clés et un groupe de sécurité éphémères, provisionne, arrête l'instance, crée l'AMI puis **nettoie tout**. Interrompu brutalement (Ctrl+C deux fois), il peut laisser une instance qui tourne : vérifie la console.

> [!WARNING]
> Une AMI conserve un **snapshot EBS facturé** au Go-mois. Un pipeline qui construit une image par commit en accumule vite des centaines. Mets en place une politique de rétention (garder les N dernières, désenregistrer les autres et supprimer leurs snapshots).

## Les provisioners

**shell** pour les étapes simples :

```hcl
provisioner "shell" {
  environment_vars = ["DEBIAN_FRONTEND=noninteractive"]
  execute_command  = "sudo -E sh -eux '{{ .Path }}'"
  scripts          = ["scripts/base.sh", "scripts/hardening.sh"]
}
```

**ansible** pour réutiliser tes rôles (plugin `github.com/hashicorp/ansible`) :

```hcl
provisioner "ansible" {
  playbook_file   = "../ansible/relay.yml"
  user            = "ubuntu"
  extra_arguments = ["--extra-vars", "relay_version=${var.app_version}"]
}
```

Le provisioner `ansible` lance Ansible **depuis la machine de build** vers la VM temporaire via SSH. La variante `ansible-local` exécute Ansible dans la VM (il doit y être installé). C'est le meilleur des deux mondes : la logique de configuration reste dans des rôles testés, et elle est exécutée une fois, à la construction.

Termine toujours par un nettoyage : caches de paquets, clés SSH d'hôte (`/etc/ssh/ssh_host_*`), `machine-id`, historique shell, identifiants temporaires.

## Le pipeline de golden images

```text
 commit (template, rôles) ─▶ packer fmt/validate ─▶ packer build
        ─▶ tests de l'image (démarrer une instance, Goss/InSpec/curl /healthz)
        ─▶ scan de vulnérabilités (Trivy sur l'image ou le système de fichiers)
        ─▶ publication (tag, nom versionné, partage entre comptes)
        ─▶ Terraform : nouvelle version dans dev, puis promotion
```

Côté Terraform, la consommation est une simple data source :

```hcl
data "aws_ami" "relay" {
  most_recent = true
  owners      = ["self"]

  filter {
    name   = "tag:app"
    values = ["relay"]
  }

  filter {
    name   = "tag:version"
    values = [var.relay_version]
  }
}

resource "aws_launch_template" "relay" {
  name_prefix   = "relay-"
  image_id      = data.aws_ami.relay.id
  instance_type = "t3.micro"
}
```

Un changement d'image modifie le launch template ; un *instance refresh* de l'autoscaling group remplace alors progressivement les instances. Filtrer sur une **version explicite** plutôt que sur « la plus récente » rend le déploiement reproductible et la promotion entre environnements contrôlable.

Rebâtis aussi les images **périodiquement** (chaque semaine, par exemple), même sans changement applicatif, pour intégrer les correctifs de sécurité de la distribution.

## Pièges fréquents

> [!CAUTION]
> - **Secrets cuits dans l'image** : une clé d'API copiée pendant le build est lisible par quiconque peut démarrer l'image. Les secrets s'injectent au démarrage (gestionnaire de secrets, rôle IAM), jamais au build.
> - **Image de base non épinglée** : `most_recent` sans filtre de propriétaire peut sélectionner une image publiée par n'importe qui.
> - **Builds non reproductibles** : `apt-get upgrade` sans contrôle donne des images différentes chaque jour ; trace au moins les versions installées dans un manifest.

## À retenir

- Une golden image déplace la configuration du démarrage vers la construction : démarrage rapide, comportement testé, aucune dérive.
- Un template Packer = plugins, sources (builders), build, provisioners, post-processors ; `packer init`, `validate`, `build`.
- `docker` et `qemu` permettent de s'exercer gratuitement ; `amazon-ebs` produit des AMI (build et snapshots facturés).
- Réutilise tes rôles Ansible comme provisioners, et ne cuis jamais de secret dans une image.
- Terraform consomme l'image par une data source filtrée sur une version explicite, puis la promotion suit le même chemin que le code.
