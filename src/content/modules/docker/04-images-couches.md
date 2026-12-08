---
title: "Images et couches : tags, digests et registres"
description: "Ce qu'est vraiment une image OCI : couches immuables, configuration, manifeste et index multi-architecture, tags mobiles contre digests, registres, pull et push, inspection avec history et dive."
track: docker
order: 4
kind: lesson
level: fondamental
duration: 35
objectives:
  - "Expliquer la différence entre une image et un conteneur en termes de couches"
  - "Distinguer un tag d'un digest et épingler une image par digest"
  - "Décomposer un nom d'image complet (registre, dépôt, tag)"
  - "Inspecter le contenu et l'historique d'une image avec docker history et dive"
  - "Pousser une image vers un registre local"
prerequisites:
  - "docker/03-lab-premiers-conteneurs"
sources:
  - title: "Parcours Docker"
    url: "https://www.stephane-robert.info/docs/conteneurs/moteurs-conteneurs/docker/parcours/"
    author: "Stéphane Robert"
  - title: "Le registre Distribution"
    url: "https://www.stephane-robert.info/docs/conteneurs/registres/distribution/"
    author: "Stéphane Robert"
  - title: "Docker Docs — Storage drivers et couches"
    url: "https://docs.docker.com/engine/storage/drivers/"
  - title: "OCI Image Format Specification"
    url: "https://github.com/opencontainers/image-spec"
  - title: "dive — explorer les couches d'une image"
    url: "https://github.com/wagoodman/dive"
videos:
  - title: "Images Docker et couches (recherche)"
    url: "https://www.youtube.com/results?search_query=docker+image+couches+layers+explication"
    lang: fr
  - title: "Docker image layers explained (search)"
    url: "https://www.youtube.com/results?search_query=docker+image+layers+explained"
    lang: en
quiz:
  - q: "Tu supprimes un fichier de 300 Mo dans une instruction RUN postérieure à celle qui l'a créé. La taille de l'image…"
    options: ["Diminue de 300 Mo", "Ne diminue pas : la couche d'origine contient toujours le fichier, la nouvelle couche ajoute seulement un whiteout", "Devient nulle", "Augmente de 600 Mo"]
    answer: 1
    explain: "Les couches sont immuables. Supprimer dans une couche ultérieure masque le fichier sans le retirer de la couche précédente. Il faut le créer et le supprimer dans la même instruction, ou utiliser un build multi-stage."
  - q: "Que désigne nginx sans autre précision ?"
    options: ["nginx:stable sur le registre local", "docker.io/library/nginx:latest", "ghcr.io/nginx/nginx:latest", "La dernière version compilée sur ta machine"]
    answer: 1
    explain: "Docker complète un nom court avec le registre docker.io, l'espace library (images officielles) et le tag latest."
  - q: "Pourquoi épingler une image par digest en production ?"
    options: ["C'est plus court à écrire", "Le digest identifie un contenu précis et immuable, alors qu'un tag peut être déplacé", "Les digests sont plus rapides à télécharger", "Les tags sont interdits en production"]
    answer: 1
    explain: "Un tag est une étiquette mobile : python:3.12 change à chaque correctif. Le digest sha256 est le hash du manifeste : même digest, même contenu, toujours."
  - q: "Quel objet permet à docker pull de choisir automatiquement la variante arm64 ou amd64 ?"
    options: ["Le Dockerfile", "L'index d'images (manifest list)", "Le fichier .dockerignore", "La couche de base"]
    answer: 1
    explain: "Un index OCI référence un manifeste par plateforme. Le client choisit celui qui correspond à son OS et à son architecture."
---

## Le problème de départ

Tu lances `docker pull python:3.12-slim` lundi, puis à nouveau vendredi : ce n'est pas forcément la même image. Ton collègue sur Mac M-series et ta CI sur x86 récupèrent des contenus différents sous le même nom. Et ton image de 1,2 Go grossit encore quand tu « supprimes » des fichiers. Ces surprises disparaissent quand on comprend ce qu'est une image.

## Une image, c'est trois types d'objets

Une image OCI n'est pas un gros fichier unique. C'est un petit graphe d'objets, chacun identifié par le hash SHA-256 de son contenu (*content-addressable*) :

```text
 index (manifest list)          ← facultatif : une entrée par plateforme
   ├── linux/amd64 → manifeste ─┬─ config (JSON : Env, Cmd, User, historique, diff_ids)
   │                            ├─ couche 1 (tar.gz)  debian slim
   │                            ├─ couche 2 (tar.gz)  paquets système
   │                            └─ couche 3 (tar.gz)  ton application
   └── linux/arm64 → manifeste ─ ... (mêmes rôles, autres contenus)
```

- **Couches** : des archives tar des fichiers ajoutés, modifiés ou supprimés par une étape de build.
- **Config** : les métadonnées d'exécution (commande par défaut, variables, utilisateur, ports déclarés) et l'ordre des couches.
- **Manifeste** : la liste « cette config + ces couches », avec leurs digests et tailles.
- **Index** : un manifeste de manifestes, pour publier plusieurs architectures sous un seul nom.

```bash
docker buildx imagetools inspect nginx:alpine
# Name:      docker.io/library/nginx:alpine
# MediaType: application/vnd.oci.image.index.v1+json
# Digest:    sha256:...
# Manifests:
#   Name: docker.io/library/nginx:alpine@sha256:...   Platform: linux/amd64
#   Name: docker.io/library/nginx:alpine@sha256:...   Platform: linux/arm64/v8
#   ...
```

## Image contre conteneur

Une **image** est un modèle immuable. Un **conteneur** est une instance : les couches de l'image en lecture seule, plus une couche inscriptible fine, plus une configuration d'exécution (réseau, volumes, limites).

```bash
docker image inspect -f '{{json .RootFS.Layers}}' nginx:alpine | jq .
docker run -d --name c1 nginx:alpine
docker inspect -f '{{json .GraphDriver.Data}}' c1 | jq .
# LowerDir : les couches de l'image (en lecture seule)
# UpperDir : la couche du conteneur, où vont les écritures
# MergedDir : la vue unifiée montée comme / du conteneur
```

Quand un conteneur modifie un fichier qui vient de l'image, OverlayFS **copie** d'abord le fichier entier dans `UpperDir` (*copy-on-write*), puis le modifie. Pour supprimer un fichier de l'image, il crée un *whiteout*, un marqueur qui masque le fichier. Deux conséquences pratiques :

1. Écrire beaucoup dans la couche du conteneur est lent et éphémère : les données à garder vont dans des **volumes**.
2. Dans une image, supprimer un fichier dans une couche ultérieure **ne libère aucune place**. Le fichier reste dans la couche qui l'a créé.

```bash
docker rm -f c1
```

## Lire l'historique d'une image

```bash
docker history nginx:alpine
# IMAGE     CREATED   CREATED BY                                      SIZE
# ...       ...       CMD ["nginx" "-g" "daemon off;"]                0B
# ...       ...       STOPSIGNAL SIGQUIT                              0B
# ...       ...       RUN /bin/sh -c set -x && addgroup -g 101 ...    ...MB
# ...       ...       ADD alpine-minirootfs-...tar.gz / # buildkit    ...MB
docker history --no-trunc --format '{{.Size}}\t{{.CreatedBy}}' python:3.12-slim | head
```

Les lignes à `0B` sont des instructions de métadonnées (CMD, ENV, EXPOSE) : elles modifient la config, pas le système de fichiers.

> [!CAUTION]
> `docker history` montre les commandes de build et les valeurs des `ARG` et `ENV`. Un mot de passe passé en `--build-arg` ou copié puis supprimé reste récupérable par quiconque télécharge l'image.

Pour explorer le contenu couche par couche, **dive** est l'outil de référence :

```bash
docker run --rm -it -v /var/run/docker.sock:/var/run/docker.sock wagoodman/dive:latest python:3.12-slim
```

Le panneau de gauche liste les couches et la commande qui les a produites, celui de droite l'arborescence avec les fichiers ajoutés, modifiés ou supprimés. dive calcule aussi un score d'efficacité et l'espace gaspillé (fichiers écrasés ou supprimés dans des couches ultérieures). En CI : `CI=true dive <image>` échoue si l'efficacité passe sous un seuil.

## Noms, tags et digests

Un nom d'image complet a cette forme :

```text
 ghcr.io / mon-org/relay : 1.4.2 @sha256:9f2c...
 └──┬──┘   └────┬─────┘   └─┬─┘  └────┬─────┘
 registre     dépôt        tag      digest
```

| Écrit | Compris comme |
|---|---|
| `nginx` | `docker.io/library/nginx:latest` |
| `bitnami/redis:7.4` | `docker.io/bitnami/redis:7.4` |
| `localhost:5000/relay:dev` | Registre local sur le port 5000 |
| `ghcr.io/org/relay@sha256:...` | Contenu exact, le tag est ignoré |

Un **tag** est une étiquette **mobile** : l'éditeur la déplace à chaque nouvelle publication. `latest` n'a rien de spécial, c'est juste le tag par défaut ; il ne garantit pas d'être le plus récent. Un **digest** est le SHA-256 du manifeste (ou de l'index) : il ne peut pas changer sans que le contenu change.

```bash
docker pull python:3.12-slim
docker images --digests python
docker image inspect -f '{{index .RepoDigests 0}}' python:3.12-slim
# python@sha256:...
docker run --rm python@sha256:<digest-copié> python -V
```

En production et dans les Dockerfile critiques, combine les deux : `FROM python:3.12-slim@sha256:...`. Le tag reste lisible pour les humains, le digest fait foi. Des outils comme Renovate ou Dependabot mettent à jour ces digests automatiquement.

## Registres : pull et push

Un registre est un serveur HTTP qui implémente l'OCI Distribution Spec (`/v2/<dépôt>/manifests/<ref>`, `/v2/<dépôt>/blobs/<digest>`). Au `pull`, le client télécharge le manifeste, puis seulement les couches qu'il n'a pas déjà : deux images partageant la même base ne la téléchargent qu'une fois.

Lance un registre local pour expérimenter sans compte :

```bash
docker run -d --name registry -p 5000:5000 registry:2
docker tag nginx:alpine localhost:5000/demo/nginx:1.0
docker push localhost:5000/demo/nginx:1.0
# The push refers to repository [localhost:5000/demo/nginx]
# ...: Pushed
# 1.0: digest: sha256:... size: ...

curl -s http://localhost:5000/v2/_catalog                 # {"repositories":["demo/nginx"]}
curl -s http://localhost:5000/v2/demo/nginx/tags/list     # {"name":"demo/nginx","tags":["1.0"]}

docker image rm localhost:5000/demo/nginx:1.0
docker pull localhost:5000/demo/nginx:1.0                 # revient du registre local
```

`docker tag` ne copie rien : il ajoute un nom de plus vers le même ID d'image. Le registre déduit de l'**hôte en tête du nom** où envoyer l'image. Pour un registre distant : `docker login ghcr.io`, puis `docker push ghcr.io/<pseudo>/relay:1.0`. La leçon registres détaille les stratégies de tags et de rétention.

> [!NOTE]
> Docker n'accepte `http://` sans TLS que pour `localhost` et `127.0.0.0/8`. Pour un registre de lab sur une autre IP, il faut le déclarer dans `insecure-registries` de `daemon.json`, ou mieux, lui donner un certificat.

## Les pièges classiques

- **Déployer `latest`** : impossible de savoir ce qui tourne, impossible de revenir en arrière proprement. Tague par version et par commit.
- **Image construite sur Mac Apple Silicon qui plante en CI x86** avec `exec format error` : l'image est en arm64. Construis en multi-architecture (`docker buildx`, vu plus loin) ou précise `--platform linux/amd64`.
- **`docker image prune` qui ne libère rien** : il ne supprime que les images *dangling* (sans tag). `docker image prune -a` supprime toutes celles qu'aucun conteneur n'utilise.
- **Croire qu'`ID d'image` = `digest`** : l'ID local est le hash de la config, le digest est celui du manifeste tel que publié sur le registre.

## À retenir

- Une image = des couches tar immuables + une config JSON, décrites par un manifeste, éventuellement regroupés dans un index multi-architecture.
- Un conteneur = les couches de l'image en lecture seule + une couche inscriptible en copy-on-write.
- Supprimer un fichier dans une couche ultérieure ne réduit pas la taille de l'image.
- Un tag se déplace, un digest jamais : épingle par digest ce qui doit être reproductible.
- `docker history` et `dive` révèlent comment une image a été construite, secrets compris.
