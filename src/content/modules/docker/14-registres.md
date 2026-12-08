---
title: "Registres d'images : Docker Hub, GHCR, GitLab, Harbor et stratégie de tags"
description: "Choisir où stocker ses images et comment les nommer : quotas de Docker Hub, GHCR, registre GitLab, Harbor, tags semver et SHA Git, tags immuables, digests, miroirs et rétention."
track: docker
order: 14
kind: lesson
level: avance
duration: 40
objectives:
  - "Comparer Docker Hub, GHCR, le registre GitLab et Harbor selon le contexte"
  - "S'authentifier et pousser vers GHCR avec un jeton à portée minimale"
  - "Définir une stratégie de tags combinant semver, SHA Git et digests"
  - "Mettre en place immutabilité et rétention pour maîtriser coûts et risques"
  - "Interroger un registre via l'API OCI Distribution"
prerequisites:
  - "docker/04-images-couches"
  - "docker/07-dockerfile-avance"
sources:
  - title: "Le registre Distribution"
    url: "https://www.stephane-robert.info/docs/conteneurs/registres/distribution/"
    author: "Stéphane Robert"
  - title: "Docker Docs — Docker Hub usage and limits"
    url: "https://docs.docker.com/docker-hub/usage/"
  - title: "GitHub Docs — Working with the Container registry"
    url: "https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-container-registry"
  - title: "Harbor documentation"
    url: "https://goharbor.io/docs/"
  - title: "OCI Distribution Specification"
    url: "https://github.com/opencontainers/distribution-spec"
videos:
  - title: "Registre Docker privé (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+registry+docker+priv%C3%A9"
    channel: "Xavki"
    lang: fr
  - title: "Harbor container registry tutorial (search)"
    url: "https://www.youtube.com/results?search_query=harbor+container+registry+tutorial"
    lang: en
quiz:
  - q: "Ton pipeline construit le commit abc1234 en version 1.4.2. Quels tags publier ?"
    options: ["latest uniquement", "sha-abc1234, 1.4.2, 1.4 et 1 (les tags flottants étant déplacés vers cette image)", "Uniquement la date du jour", "dev"]
    answer: 1
    explain: "Le SHA trace l'origine exacte, 1.4.2 est immuable, 1.4 et 1 suivent la dernière version compatible. Le déploiement référence ensuite le digest ou le tag immuable."
  - q: "Qu'apporte une règle d'immutabilité des tags dans Harbor ou ECR ?"
    options: ["Elle accélère les pulls", "Un tag déjà poussé ne peut plus être réécrit : 1.4.2 désigne toujours le même contenu", "Elle chiffre les images", "Elle supprime les vieilles images"]
    answer: 1
    explain: "Sans immutabilité, un push accidentel ou malveillant peut remplacer une version déjà déployée. Le digest reste la garantie ultime côté client."
  - q: "Pourquoi les pulls anonymes depuis Docker Hub posent-ils problème en CI ?"
    options: ["Ils sont plus lents", "Ils sont soumis à des quotas par adresse IP, partagés par tous les jobs derrière la même IP, ce qui provoque des erreurs toomanyrequests", "Ils sont interdits", "Ils téléchargent des images différentes"]
    answer: 1
    explain: "Les runners partagés sortent souvent par la même IP. On s'authentifie, on utilise un miroir ou un cache pull-through, ou on reprend les images dans son propre registre."
  - q: "Quel en-tête HTTP renvoyé par un registre donne le digest d'un manifeste ?"
    options: ["ETag", "Docker-Content-Digest", "X-Image-Id", "Content-Type"]
    answer: 1
    explain: "Une requête HEAD sur /v2/<dépôt>/manifests/<tag> renvoie Docker-Content-Digest, utilisable pour épingler l'image sans la télécharger."
---

## Le problème de départ

Ton image est prête. Où la mettre ? Sur Docker Hub, ta CI tombe en panne un matin sur une erreur `toomanyrequests`. Sur GHCR, l'image est privée par défaut et le cluster n'arrive pas à la tirer. Six mois plus tard, le registre contient 4 000 tags `dev-*` et la facture de stockage grimpe. Et personne ne sait dire quel code exact tourne en production sous le tag `latest`. Le choix du registre et une discipline de tags évitent tout cela.

## Ce qu'est un registre

Un registre implémente l'**OCI Distribution Specification** : une API HTTP où l'on pousse et tire des manifestes et des blobs (couches, configs), adressés par digest. Les tags ne sont que des pointeurs mutables vers des manifestes. Tu peux interroger n'importe quel registre conforme avec `curl` :

```bash
docker run -d --name registry -p 5000:5000 registry:2
docker pull alpine:3.20 && docker tag alpine:3.20 localhost:5000/lab/alpine:3.20
docker push localhost:5000/lab/alpine:3.20

curl -s http://localhost:5000/v2/lab/alpine/tags/list
curl -sI \
  -H 'Accept: application/vnd.oci.image.index.v1+json' \
  -H 'Accept: application/vnd.docker.distribution.manifest.list.v2+json' \
  -H 'Accept: application/vnd.oci.image.manifest.v1+json' \
  -H 'Accept: application/vnd.docker.distribution.manifest.v2+json' \
  http://localhost:5000/v2/lab/alpine/manifests/3.20 | grep -i docker-content-digest
```

Le registre de référence, **Distribution** (ex-`docker/distribution`, aujourd'hui projet CNCF), est celui qui tourne dans l'image `registry`. Il ne gère ni interface, ni utilisateurs fins, ni scan : d'où l'existence de solutions plus complètes. Les outils `skopeo` et `crane` manipulent les registres sans démon Docker (inspection, copie, listing de tags).

## Panorama des registres

| Registre | Type | Points forts | Points de vigilance |
|---|---|---|---|
| **Docker Hub** | SaaS | Images officielles, visibilité publique | Quotas de pulls, un seul dépôt privé sur l'offre gratuite |
| **GHCR** (`ghcr.io`) | SaaS lié à GitHub | Gratuit pour le public, intégré à Actions via `GITHUB_TOKEN`, droits hérités du dépôt | Images privées par défaut au premier push ; quotas de stockage pour le privé |
| **GitLab Container Registry** | SaaS ou auto-hébergé | Un registre par projet, variables `CI_REGISTRY*` prêtes en CI, politiques de nettoyage | Lié à l'instance GitLab |
| **Harbor** | Auto-hébergé, CNCF | Projets, RBAC, comptes robots, scan Trivy intégré, signature, réplication, immutabilité, rétention, proxy cache | À opérer toi-même (base, stockage, mises à jour) |
| **Registres cloud** (ECR, Artifact Registry, ACR, Scaleway, OVHcloud) | SaaS | IAM du cloud, proximité réseau des clusters | Coûts de stockage et de transfert |

## Docker Hub et ses limites

Docker Hub limite le nombre de pulls par période : de façon nettement plus stricte pour les clients **anonymes** (comptés par adresse IP) que pour les comptes authentifiés, et davantage encore pour les offres payantes. Les valeurs exactes ont changé plusieurs fois : vérifie la page officielle « Usage and limits » avant de dimensionner quoi que ce soit. Tu peux lire ton quota restant :

```bash
TOKEN=$(curl -s "https://auth.docker.io/token?service=registry.docker.io&scope=repository:ratelimitpreview/test:pull" | jq -r .token)
curl -sI -H "Authorization: Bearer $TOKEN" https://registry-1.docker.io/v2/ratelimitpreview/test/manifests/latest | grep -i ratelimit
```

Parades en CI et en production :

1. **S'authentifier** (`docker login`) dans chaque job, avec un jeton d'accès en lecture seule.
2. **Miroir / cache pull-through** : Harbor en mode proxy cache, ou `registry:2` configuré en proxy, déclaré dans `/etc/docker/daemon.json` (`"registry-mirrors": ["https://mirror.exemple.fr"]`). Attention, `registry-mirrors` ne s'applique qu'aux images Docker Hub.
3. **Reprendre les images de base** dans ton propre registre (`skopeo copy` ou `crane copy`) et ne référencer que celui-ci.

## GHCR en pratique

```bash
# Jeton GitHub (classic) avec le seul scope write:packages (read:packages pour tirer)
read -rs CR_PAT
echo "$CR_PAT" | docker login ghcr.io -u <ton-pseudo> --password-stdin
docker tag relay:dev ghcr.io/<ton-pseudo>/relay:0.3.0
docker push ghcr.io/<ton-pseudo>/relay:0.3.0
```

Le label `org.opencontainers.image.source` pointant vers ton dépôt rattache automatiquement le paquet au dépôt et lui fait hériter de ses droits. Dans GitHub Actions, pas de jeton personnel : `GITHUB_TOKEN` avec `permissions: packages: write` suffit. Pense à passer le paquet en **public** (Package settings) si un cluster doit le tirer sans authentification.

> [!CAUTION]
> `docker login` stocke les identifiants dans `~/.docker/config.json`, en base64 (donc en clair) si aucun *credential helper* n'est configuré. Sur un serveur partagé, utilise un helper (`docker-credential-pass`, `osxkeychain`, `secretservice`) et des jetons à portée et durée minimales.

## Une stratégie de tags

Les tags répondent à deux besoins différents : **tracer** (quel code est dans cette image ?) et **suivre** (je veux la dernière 1.4).

| Tag | Exemple | Mutable | Rôle |
|---|---|---|---|
| SHA Git court | `sha-abc1234` | Non (par convention) | Traçabilité exacte vers le commit |
| Version semver complète | `1.4.2` | Non | Release, référence de déploiement |
| Version mineure / majeure | `1.4`, `1` | Oui | Suivre les correctifs compatibles |
| Branche | `main`, `pr-42` | Oui | Environnements éphémères, revue |
| `latest` | `latest` | Oui | Commodité locale ; jamais en déploiement |

```bash
SHA=$(git rev-parse --short HEAD)
VERSION=1.4.2
IMG=ghcr.io/<ton-pseudo>/relay
docker buildx build \
  -t $IMG:sha-$SHA -t $IMG:$VERSION -t $IMG:1.4 -t $IMG:1 \
  --label org.opencontainers.image.revision=$(git rev-parse HEAD) \
  --label org.opencontainers.image.version=$VERSION \
  --push .
```

Pour le **déploiement**, référence un tag immuable, et idéalement le **digest** que le build a produit :

```bash
docker buildx imagetools inspect $IMG:$VERSION --format '{{json .Manifest.Digest}}'
# Dans un manifeste Kubernetes ou un compose de prod :
# image: ghcr.io/<ton-pseudo>/relay:1.4.2@sha256:...
```

Les actions `docker/metadata-action` (GitHub) ou les variables `CI_COMMIT_SHORT_SHA` et `CI_COMMIT_TAG` (GitLab) génèrent ces tags automatiquement ; tu les mettras en place dans la piste CI/CD.

## Immutabilité

Un tag semver qui peut être réécrit n'offre aucune garantie. Selon le registre :

- **Harbor** : règles d'immutabilité par projet et par motif (`*.*.*` immuable, `main` mutable).
- **ECR** : option `imageTagMutability=IMMUTABLE` (avec exclusions possibles selon les offres).
- **GHCR, Docker Hub** : pas d'immutabilité native ; compense par des droits de push restreints à la CI, et par l'épinglage par digest côté consommateurs.

Quel que soit le registre, la seule garantie côté client reste le digest. La signature (cosign) ajoute la preuve d'**origine** ; elle est traitée dans la piste sécurité.

## Rétention et nettoyage

Chaque push de branche ou de PR laisse des images : sans politique, le stockage croît indéfiniment. Règles typiques :

- garder toutes les versions semver ;
- garder les N derniers `sha-*` de `main` (par exemple 30) ;
- supprimer les tags `pr-*` après 14 jours ou à la fermeture de la PR ;
- supprimer les manifestes non tagués (images remplacées).

| Registre | Outil |
|---|---|
| Harbor | Politiques de rétention par projet + *garbage collection* planifiée |
| GitLab | *Cleanup policies* par projet (expressions régulières, âge, nombre) |
| GHCR | API REST ou action `actions/delete-package-versions` dans un workflow planifié |
| ECR | *Lifecycle policies* JSON |
| `registry:2` | Suppression par API (`DELETE` sur un digest, si activée) puis `registry garbage-collect` hors ligne |

> [!IMPORTANT]
> Supprimer un tag ne libère pas l'espace tant que le *garbage collector* du registre n'a pas supprimé les blobs orphelins. Et vérifie qu'aucun environnement ne référence encore un digest avant de le purger : un nœud qui redémarre et ne trouve plus son image, c'est un incident.

## Les pièges classiques

- **Le même tag `dev` poussé par chaque développeur** : impossible de savoir qui a écrasé quoi. Taguer par SHA.
- **Une image privée sur GHCR** que Kubernetes ne peut pas tirer : `ImagePullBackOff`. Il faut un `imagePullSecret` ou rendre le paquet public.
- **Le nom du registre oublié** : `docker push relay:1.0` tente de pousser vers `docker.io/library/relay`, refusé.
- **Copier une image multi-arch avec `docker pull` puis `docker push`** : seule l'architecture locale est republiée. Utilise `skopeo copy --all` ou `crane copy`.

## À retenir

- Un registre est une API OCI : tags mutables d'un côté, manifestes et blobs adressés par digest de l'autre.
- Authentifie-toi, utilise un miroir ou reprends tes images de base pour ne pas dépendre des quotas de Docker Hub.
- GHCR pour un projet GitHub, le registre GitLab pour un projet GitLab, Harbor quand il faut tout maîtriser chez soi.
- Publie `sha-<commit>` et la version semver, déploie par version immuable ou par digest, jamais `latest`.
- Une politique de rétention et un garbage collector évitent que le registre devienne une décharge.
