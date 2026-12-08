---
title: "Le réseau dans le cloud : VPC, sous-réseaux, routage, NAT et pare-feu"
description: "Concevoir un réseau cloud : VPC et découpage CIDR, sous-réseaux publics et privés, tables de routage, Internet Gateway et NAT, security groups contre NACL, peering et accès privé aux services managés."
track: cloud
order: 3
kind: lesson
level: intermediaire
duration: 45
objectives:
  - "Découper un VPC en sous-réseaux publics et privés répartis sur plusieurs zones"
  - "Expliquer ce qui rend un sous-réseau public : la route vers une Internet Gateway"
  - "Choisir entre NAT Gateway, instance NAT, IPv6 ou endpoints privés pour l'accès sortant"
  - "Comparer security groups (stateful) et NACL (stateless) et écrire des règles au moindre privilège"
  - "Relier des réseaux par peering, transit ou endpoints privés en connaissant leurs limites"
prerequisites:
  - cloud/01-cloud-fondamentaux
sources:
  - title: "Le cloud de A à Z — le parcours"
    url: "https://www.stephane-robert.info/docs/cloud/parcours/"
    author: "Stéphane Robert"
  - title: "Outscale — le parcours"
    url: "https://www.stephane-robert.info/docs/cloud/outscale/parcours/"
    author: "Stéphane Robert"
  - title: "AWS — How Amazon VPC works"
    url: "https://docs.aws.amazon.com/vpc/latest/userguide/how-it-works.html"
  - title: "Google Cloud — VPC overview"
    url: "https://cloud.google.com/vpc/docs/vpc"
videos:
  - title: "AWS VPC expliqué (recherche)"
    url: "https://www.youtube.com/results?search_query=aws+vpc+subnet+nat+gateway+explication"
    lang: fr
  - title: "AWS VPC beginner to pro (search)"
    url: "https://www.youtube.com/results?search_query=aws+vpc+tutorial+subnets+route+tables+nat"
    lang: en
quiz:
  - q: "Qu'est-ce qui rend un sous-réseau AWS « public » ?"
    options: ["Son nom", "Sa table de routage contient une route 0.0.0.0/0 vers une Internet Gateway", "Il a un security group ouvert", "Il est dans la première zone"]
    answer: 1
    explain: "Public n'est pas un attribut : c'est une conséquence du routage. Une instance doit en plus avoir une IP publique pour être joignable."
  - q: "Une instance d'un sous-réseau privé doit télécharger des paquets sur Internet sans être joignable depuis Internet. Que faut-il ?"
    options: ["Une Internet Gateway attachée directement à l'instance", "Une route 0.0.0.0/0 vers une NAT (gateway ou instance) placée dans un sous-réseau public", "Un VPC peering", "Une NACL qui autorise tout"]
    answer: 1
    explain: "La NAT traduit les connexions sortantes et n'accepte pas de connexions entrantes non sollicitées. Elle vit dans un sous-réseau public, la route des sous-réseaux privés pointe vers elle."
  - q: "Tu autorises le port 443 en entrée dans une NACL, mais les réponses ne reviennent pas au client. Pourquoi ?"
    options: ["Les NACL sont stateful", "Les NACL sont stateless : il faut aussi autoriser le trafic de retour vers les ports éphémères en sortie", "Le security group bloque", "Le port 443 est réservé"]
    answer: 1
    explain: "Une NACL évalue chaque paquet indépendamment. Contrairement aux security groups, elle n'autorise pas automatiquement la réponse : il faut une règle sortante vers 1024-65535."
  - q: "Les VPC A et B sont appairés, ainsi que B et C. A peut-il joindre C via B ?"
    options: ["Oui, le peering est transitif", "Non, le peering n'est pas transitif : il faut un peering A-C ou un hub de transit", "Seulement en IPv6", "Oui si les CIDR se chevauchent"]
    answer: 1
    explain: "Le peering relie exactement deux réseaux. Pour un maillage plus large, on utilise un Transit Gateway (AWS), Network Connectivity Center (GCP) ou un hub (Azure Virtual WAN)."
---

## Le problème : tout exposer ou tout bloquer

Une base de données joignable depuis Internet, un serveur d'application avec SSH ouvert au monde, ou au contraire une application qui ne peut pas télécharger ses mises à jour parce que « le réseau bloque » : ce sont les erreurs de réseau cloud les plus courantes. Le réseau virtuel du cloud reprend les notions classiques (adresses, routes, pare-feu) mais les expose comme des ressources que tu crées en code. Bien le dessiner dès le début évite des migrations douloureuses.

## Le VPC et son plan d'adressage

Un **VPC** (*Virtual Private Cloud* ; VNet chez Azure) est un réseau privé isolé, défini par une plage CIDR privée (RFC 1918) :

```text
VPC 10.20.0.0/16  (65 536 adresses)
├── public-a   10.20.0.0/24     zone a   ← load balancer, NAT
├── public-b   10.20.1.0/24     zone b
├── private-a  10.20.10.0/24    zone a   ← applications
├── private-b  10.20.11.0/24    zone b
├── data-a     10.20.20.0/24    zone a   ← bases de données
└── data-b     10.20.21.0/24    zone b
```

Règles de conception :

- **Choisis une plage qui ne chevauche rien** : ni tes autres VPC, ni le réseau de l'entreprise, ni le VPN. Deux réseaux qui se chevauchent ne pourront jamais être reliés simplement.
- **Prévois large** : un `/16` par VPC et des `/24` (ou plus) par sous-réseau. Agrandir après coup est pénible.
- **Un sous-réseau par zone et par rôle** (public, privé, données) pour la haute disponibilité.
- Chez AWS, **5 adresses par sous-réseau** sont réservées (réseau, routeur, DNS, réservée, broadcast).

En Terraform, `cidrsubnet` calcule le découpage :

```hcl
locals {
  azs = ["eu-west-3a", "eu-west-3b"]
}

resource "aws_subnet" "private" {
  count             = length(local.azs)
  vpc_id            = aws_vpc.main.id
  availability_zone = local.azs[count.index]
  cidr_block        = cidrsubnet(aws_vpc.main.cidr_block, 8, 10 + count.index) # 10.20.10.0/24, 10.20.11.0/24
}
```

> [!NOTE]
> Chez AWS, un VPC est **régional** et un sous-réseau est **zonal**. Chez GCP, le VPC est **global** et chaque sous-réseau est **régional** (il couvre toutes les zones de la région). Le raisonnement reste le même, seule la granularité change.

## Le routage : ce qui rend un sous-réseau public

Chaque sous-réseau est associé à une **table de routage**. La route `local` (le CIDR du VPC) existe toujours : tout le VPC communique en interne.

| Table | Route | Cible | Effet |
|---|---|---|---|
| publique | `10.20.0.0/16` | local | Trafic interne |
| publique | `0.0.0.0/0` | Internet Gateway | Accès Internet entrant et sortant (si IP publique) |
| privée | `10.20.0.0/16` | local | Trafic interne |
| privée | `0.0.0.0/0` | NAT Gateway | Sortant uniquement |
| données | `10.20.0.0/16` | local | Aucun accès Internet |

Un sous-réseau est **public** parce que sa table contient une route par défaut vers une **Internet Gateway (IGW)**. L'IGW est gratuite, redondante, et ne fait que la traduction entre IP privée et IP publique d'une instance. Une instance d'un sous-réseau public n'est joignable que si elle a **aussi** une IP publique.

## L'accès sortant : NAT et alternatives

Une application en sous-réseau privé doit souvent sortir (mises à jour, API externes, registre d'images). Options :

| Solution | Coût | Pour |
|---|---|---|
| **NAT Gateway** managée | Facturée à l'heure + au Go traité, une par zone pour la HA | Production, zéro maintenance |
| **Instance NAT** (petite VM) | Prix d'une petite VM | Labs, petits budgets ; c'est à toi de la maintenir et de la rendre redondante |
| **Endpoints privés vers les services cloud** | Gateway endpoints S3/DynamoDB gratuits chez AWS ; interface endpoints facturés | Éviter que le trafic vers S3, ECR, etc. passe par la NAT |
| **IPv6 + Egress-only IGW** | Gratuit | Sortant IPv6 sans NAT |
| **Pas d'accès sortant du tout** | Gratuit | Sous-réseaux de données |

> [!WARNING]
> La NAT Gateway est le piège financier numéro un des labs : facturée dès sa création, même sans trafic, et en double ou en triple si tu en mets une par zone. Dans un lab gratuit, utilise des sous-réseaux publics avec un pare-feu strict, ou une instance NAT, et détruis tout à la fin.

## Pare-feu : security groups et NACL

| | Security group (SG) | Network ACL (NACL) |
|---|---|---|
| S'applique à | Interface réseau (instance, base, LB) | Sous-réseau entier |
| État | **Stateful** : la réponse est autorisée automatiquement | **Stateless** : il faut autoriser l'aller et le retour |
| Règles | Autorisations uniquement | Autorisations et refus, évaluées par numéro croissant |
| Sources | CIDR ou **autre security group** | CIDR uniquement |
| Usage typique | Le pare-feu principal, fin et applicatif | Garde-fou grossier (bloquer une plage, isoler un sous-réseau) |

La force des security groups : **référencer un autre groupe** plutôt qu'une IP. « La base accepte le 5432 depuis les membres du groupe `app` » reste vrai quand les instances changent d'IP.

```hcl
resource "aws_security_group" "app" {
  name   = "relay-app"
  vpc_id = aws_vpc.main.id
}

resource "aws_security_group" "db" {
  name   = "relay-db"
  vpc_id = aws_vpc.main.id
}

resource "aws_vpc_security_group_ingress_rule" "db_from_app" {
  security_group_id            = aws_security_group.db.id
  referenced_security_group_id = aws_security_group.app.id
  ip_protocol                  = "tcp"
  from_port                    = 5432
  to_port                      = 5432
}
```

Avec une NACL stateless, autoriser HTTPS entrant demande aussi une règle **sortante** vers les ports éphémères du client (1024-65535), sinon les réponses sont bloquées.

Chez les autres fournisseurs : GCP utilise des **règles de pare-feu au niveau du VPC** ciblant des tags réseau ou des comptes de service ; Azure des **Network Security Groups** associables à un sous-réseau ou à une interface, avec des *Application Security Groups* pour grouper par rôle.

> [!CAUTION]
> SSH (22) ou RDP (3389) ouvert sur `0.0.0.0/0` est scanné en quelques minutes. Préfère un accès sans port ouvert (AWS Systems Manager Session Manager, GCP IAP, Azure Bastion), ou à défaut restreins à ton IP en `/32`.

## Relier des réseaux

### Peering

Le **VPC peering** relie deux VPC (même compte, autre compte, voire autre région) par le réseau du fournisseur, en IP privées. Limites : pas de CIDR qui se chevauchent, **pas de transitivité** (A↔B et B↔C ne donnent pas A↔C), et il faut ajouter les routes dans chaque table.

### Hub de transit

Au-delà de quelques VPC, un **hub** centralise le routage : AWS Transit Gateway, GCP Network Connectivity Center, Azure Virtual WAN ou un VNet hub en *hub and spoke*. On y raccorde aussi le VPN site-à-site ou la liaison dédiée (Direct Connect, Cloud Interconnect, ExpressRoute) vers les datacenters de l'entreprise.

### Accès privé aux services managés

Par défaut, S3 ou une API cloud sont joints par leur **point de terminaison public**. Les **endpoints privés** les exposent avec une IP de ton VPC :

| Fournisseur | Service |
|---|---|
| AWS | Gateway endpoints (S3, DynamoDB, gratuits) et Interface endpoints / **PrivateLink** |
| GCP | Private Google Access, **Private Service Connect** |
| Azure | Service endpoints, **Private Endpoint** / Private Link |

Gains : le trafic ne sort pas sur Internet, on peut supprimer la route par défaut des sous-réseaux de données, et on peut restreindre une politique de bucket à « seulement depuis ce endpoint ».

## Le DNS dans le VPC

Chaque VPC dispose d'un résolveur interne. Les **zones DNS privées** (Route 53 private hosted zones, Cloud DNS private zones, Azure Private DNS) donnent des noms stables (`db.relay.internal`) à tes services, et sont indispensables aux endpoints privés, qui reposent sur la résolution d'un nom public vers une IP privée.

## Un modèle de départ

```text
               Internet
                  │
          ┌── Internet Gateway ──┐
          │                      │
   public-a (LB, NAT)      public-b (LB, NAT)
          │                      │
   private-a (relay)       private-b (relay)     SG app : 8080 depuis SG lb
          │                      │
   data-a (PostgreSQL)     data-b (réplica)      SG db : 5432 depuis SG app
                                                  aucune route Internet
```

Ce schéma à trois niveaux, sur deux zones, couvre la grande majorité des architectures web. Les modules communautaires (`terraform-aws-modules/vpc/aws`, par exemple) le génèrent en quelques lignes ; lis bien leurs options de NAT avant de les appliquer.

## À retenir

- Plan d'adressage sans chevauchement, large, un sous-réseau par zone et par rôle.
- Public = route `0.0.0.0/0` vers une Internet Gateway ; privé = sortie par NAT ou pas de sortie du tout.
- La NAT Gateway coûte même sans trafic : évite-la dans les labs, préfère les endpoints privés en production.
- Security groups stateful et référencés entre eux pour le filtrage fin ; NACL stateless en garde-fou.
- Peering non transitif ; au-delà de quelques réseaux, un hub de transit ; pour les services managés, des endpoints privés.
