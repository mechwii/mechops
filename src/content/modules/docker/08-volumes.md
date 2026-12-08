---
title: "Volumes, bind mounts et tmpfs : persister les données"
description: "Où vont les données d'un conteneur et comment les garder : volumes nommés, bind mounts, tmpfs, problèmes de permissions et d'UID, sauvegarde et restauration d'un volume avec un conteneur jetable."
track: docker
order: 8
kind: lesson
level: intermediaire
duration: 35
objectives:
  - "Choisir entre volume nommé, bind mount et tmpfs selon le besoin"
  - "Expliquer le comportement d'initialisation d'un volume vide"
  - "Résoudre un problème de permissions lié aux UID"
  - "Sauvegarder et restaurer un volume avec tar"
prerequisites:
  - "docker/06-lab-conteneuriser-relay"
sources:
  - title: "Parcours Docker"
    url: "https://www.stephane-robert.info/docs/conteneurs/moteurs-conteneurs/docker/parcours/"
    author: "Stéphane Robert"
  - title: "Docker Docs — Volumes"
    url: "https://docs.docker.com/engine/storage/volumes/"
  - title: "Docker Docs — Bind mounts"
    url: "https://docs.docker.com/engine/storage/bind-mounts/"
  - title: "Docker Docs — tmpfs mounts"
    url: "https://docs.docker.com/engine/storage/tmpfs/"
videos:
  - title: "Docker volumes et persistance (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+docker+volumes"
    channel: "Xavki"
    lang: fr
  - title: "Docker volumes explained (search)"
    url: "https://www.youtube.com/results?search_query=techworld+with+nana+docker+volumes"
    channel: "TechWorld with Nana"
    lang: en
quiz:
  - q: "Tu montes un volume nommé VIDE sur /usr/share/nginx/html d'une image nginx. Que contient le répertoire au démarrage ?"
    options: ["Rien", "Les fichiers que l'image avait à cet emplacement, copiés dans le volume", "Les fichiers de ton répertoire courant", "Une erreur empêche le démarrage"]
    answer: 1
    explain: "Un volume vide est initialisé avec le contenu de l'image au point de montage. Un bind mount, lui, masque simplement ce contenu."
  - q: "Quelle différence entre -v ./data:/data et --mount type=bind,src=./data,dst=/data quand ./data n'existe pas ?"
    options: ["Aucune", "-v crée le répertoire (appartenant à root), --mount renvoie une erreur", "--mount le crée, -v échoue", "Les deux échouent"]
    answer: 1
    explain: "La syntaxe -v crée silencieusement un répertoire manquant, souvent avec les mauvais droits. --mount est plus explicite et échoue, ce qui évite les surprises."
  - q: "Un conteneur tournant en UID 10001 obtient « Permission denied » en écrivant dans un bind mount. Quelle solution est correcte ?"
    options: ["chmod 777 sur tout le répertoire", "Donner la propriété du répertoire hôte à l'UID 10001, ou lancer le conteneur avec --user correspondant au propriétaire", "Passer le conteneur en --privileged", "Ajouter EXPOSE"]
    answer: 1
    explain: "Les permissions reposent sur les UID numériques, identiques dans le conteneur et sur l'hôte (sans user namespace). Aligne-les plutôt que d'ouvrir les droits à tous."
  - q: "Quelle commande supprime aussi les volumes nommés non utilisés ?"
    options: ["docker volume prune", "docker volume prune -a", "docker system prune", "docker rm -v"]
    answer: 1
    explain: "Depuis Docker 23, docker volume prune ne supprime que les volumes anonymes inutilisés. -a (ou --all) inclut les volumes nommés : à manier avec précaution."
---

## Le problème de départ

Tu lances PostgreSQL dans un conteneur, tu crées des tables, tu mets à jour l'image et tu recrées le conteneur : tout a disparu. C'est normal : les écritures vont dans la couche inscriptible du conteneur, détruite avec lui. Le principe est sain (un conteneur doit être jetable), mais les données, elles, ne le sont pas. Il faut les sortir du conteneur.

## Trois façons de monter des données

```text
             Hôte                                   Conteneur
 /var/lib/docker/volumes/pgdata/_data ──volume──▶ /var/lib/postgresql/data
 /home/moi/projet/src ──────────────bind mount──▶ /app/src
 (RAM)  ─────────────────────────────────tmpfs──▶ /tmp
```

| Type | Géré par | Usage typique | Portabilité |
|---|---|---|---|
| **Volume nommé** | Docker (`/var/lib/docker/volumes/`) | Données applicatives : bases, uploads | Excellente, indépendante de l'arborescence de l'hôte |
| **Bind mount** | Toi (chemin de l'hôte) | Code en développement, fichiers de config, socket | Dépend de l'hôte |
| **tmpfs** | Le noyau (RAM) | Fichiers temporaires, données sensibles éphémères | Disparaît à l'arrêt |

## Les volumes nommés

```bash
docker volume create pgdata
docker volume ls
docker volume inspect pgdata
# "Mountpoint": "/var/lib/docker/volumes/pgdata/_data"

docker run -d --name db \
  -e POSTGRES_PASSWORD=lab \
  --mount type=volume,src=pgdata,dst=/var/lib/postgresql/data \
  postgres:16-alpine
```

La forme courte équivalente est `-v pgdata:/var/lib/postgresql/data`. Si le volume n'existe pas, Docker le crée. Supprime et recrée le conteneur : les données sont toujours là.

```bash
until docker exec db pg_isready -U postgres; do sleep 1; done    # attendre la fin de l'initialisation
docker exec db psql -U postgres -c "CREATE TABLE t(x int); INSERT INTO t VALUES (42);"
docker rm -f db
docker run -d --name db -e POSTGRES_PASSWORD=lab -v pgdata:/var/lib/postgresql/data postgres:16-alpine
sleep 3; docker exec db psql -U postgres -tc "SELECT x FROM t;"    # 42
```

### L'initialisation d'un volume vide

Quand un volume **vide** est monté sur un répertoire qui contient des fichiers dans l'image, Docker copie ces fichiers dans le volume, avec leurs propriétaires et permissions. C'est pratique : un volume monté sur `/var/lib/postgresql/data` récupère les droits de l'utilisateur `postgres`. Un volume déjà rempli n'est jamais réécrasé : si tu mets à jour l'image avec de nouveaux fichiers à cet emplacement, le volume garde l'ancien contenu. C'est un piège fréquent quand on monte un volume sur un répertoire de code ou d'assets statiques.

L'option `volume-nocopy` désactive ce comportement : `--mount type=volume,src=v,dst=/data,volume-nocopy`.

### Volumes anonymes

L'instruction `VOLUME` d'un Dockerfile (présente dans l'image officielle postgres) crée un **volume anonyme**, nommé par un hash, à chaque `docker run` qui ne fournit pas de volume pour ce chemin. Ils s'accumulent vite :

```bash
docker volume ls -f dangling=true
docker run --rm ...       # --rm supprime aussi les volumes anonymes du conteneur
docker rm -v <conteneur>  # idem pour un conteneur arrêté
```

## Les bind mounts

Un bind mount expose un chemin de l'hôte tel quel. Idéal en développement : tu édites le code dans ton éditeur, le conteneur le voit immédiatement.

```bash
mkdir -p site && echo '<h1>Monté depuis l hôte</h1>' > site/index.html
docker run -d --name web -p 8080:80 \
  --mount type=bind,src="$(pwd)/site",dst=/usr/share/nginx/html,readonly \
  nginx:alpine
curl localhost:8080
echo '<h1>Modifié à chaud</h1>' > site/index.html && curl localhost:8080
docker rm -f web
```

Contrairement à un volume, un bind mount **masque** le contenu de l'image au point de montage : aucune copie. Monte en `readonly` (ou `:ro` avec `-v`) dès que le conteneur n'a pas besoin d'écrire.

> [!WARNING]
> Un bind mount donne au conteneur l'accès au chemin de l'hôte avec les droits de son UID. Monter `/`, `/etc` ou `/var/run/docker.sock` revient à donner les clés de la machine. Sous SELinux (Fedora, RHEL), ajoute `:z` (partagé) ou `:Z` (privé) pour que le conteneur ait le droit de lire les fichiers ; n'utilise jamais `:Z` sur un répertoire système.

Sur Docker Desktop, les bind mounts traversent la frontière entre macOS ou Windows et la VM Linux : ils sont plus lents que sur Linux natif, surtout sur des milliers de petits fichiers (`node_modules`). Garde les dépendances dans un volume nommé et ne monte que le code source.

## tmpfs

```bash
docker run --rm --read-only \
  --mount type=tmpfs,dst=/tmp,tmpfs-size=64m,tmpfs-mode=1777 \
  alpine:3.20 sh -c 'df -h /tmp; echo test > /tmp/f && echo ok; echo test > /etc/f'
# /tmp en tmpfs 64M ; ok ; puis « Read-only file system » pour /etc
```

Le tmpfs vit en RAM (compté dans la limite mémoire du conteneur) et disparaît à l'arrêt. C'est le compagnon naturel de `--read-only` : système de fichiers racine en lecture seule, et seulement quelques répertoires inscriptibles et éphémères.

## Permissions : tout est affaire d'UID

Le noyau ne connaît pas les noms d'utilisateurs, seulement des nombres. Sans *user namespace*, l'UID 10001 dans le conteneur est l'UID 10001 sur l'hôte.

```bash
mkdir -p data
docker run --rm --user 10001:10001 -v "$(pwd)/data":/data alpine:3.20 touch /data/f
# touch: /data/f: Permission denied   (data appartient à ton UID, par exemple 1000)
ls -ln data
```

Solutions, de la meilleure à la pire :

1. **Aligner les UID** : `sudo chown -R 10001:10001 data`, ou lancer avec ton UID en développement : `--user "$(id -u):$(id -g)"`.
2. **Préparer le répertoire dans l'image** : `RUN mkdir /data && chown 10001:10001 /data` avant `USER` ; avec un volume nommé vide, la copie initiale reprendra ces droits.
3. **Un groupe commun** avec `chmod g+w` et `--group-add`.
4. Jamais `chmod 777` ni `--privileged` pour contourner le problème.

> [!NOTE]
> En mode rootless ou avec `userns-remap`, l'UID 0 du conteneur correspond à un UID non privilégié de l'hôte (souvent 100000 et plus) : les fichiers créés apparaissent avec ces UID sur l'hôte. Docker Desktop masque en partie le problème en traduisant les propriétaires sur les bind mounts.

## Sauvegarder et restaurer un volume

Il n'existe pas de `docker volume backup` : on utilise un conteneur jetable qui monte le volume et un répertoire de l'hôte.

```bash
# Sauvegarde (arrête d'abord l'application, ou utilise l'outil natif de la base)
docker stop db
docker run --rm \
  -v pgdata:/source:ro \
  -v "$(pwd)":/backup \
  alpine:3.20 tar czf /backup/pgdata-$(date +%F).tgz -C /source .
docker start db
ls -lh pgdata-*.tgz

# Restauration dans un nouveau volume
docker volume create pgdata_restore
docker run --rm \
  -v pgdata_restore:/target \
  -v "$(pwd)":/backup:ro \
  alpine:3.20 sh -c 'tar xzf /backup/pgdata-*.tgz -C /target'
```

`tar` conserve propriétaires et permissions numériques, indispensable pour une base. Pour une base de données en production, préfère son outil logique, qui produit une sauvegarde cohérente sans arrêt :

```bash
docker exec db pg_dump -U postgres -Fc postgres > dump-$(date +%F).pgdump
```

Copier un fichier ponctuellement fonctionne aussi sur un conteneur arrêté : `docker cp db:/var/lib/postgresql/data/postgresql.conf .`

## Inventaire et nettoyage

```bash
docker system df -v                     # espace par volume
docker ps -a --filter volume=pgdata     # qui utilise ce volume ?
docker volume prune                     # volumes anonymes inutilisés
docker volume prune -a                  # TOUS les volumes inutilisés, nommés compris
docker volume rm pgdata_restore
```

## Les pièges classiques

- **Oublier le volume sur une base** : les données vivent dans la couche du conteneur jusqu'au prochain `docker rm`.
- **Monter au mauvais chemin** : chaque image documente son répertoire de données. Les images PostgreSQL récentes (version 18 et plus) ont changé l'emplacement de `PGDATA` : lis la page de l'image avant de monter.
- **`docker compose down -v`** : supprime les volumes déclarés du projet. À ne jamais taper par réflexe.
- **Volume monté sur un répertoire de code** : le volume garde la vieille version après une mise à jour de l'image.

## À retenir

- Le système de fichiers du conteneur est jetable ; les données à garder vont dans un volume nommé.
- Un volume vide est initialisé avec le contenu de l'image ; un bind mount masque ce contenu.
- Bind mount pour le développement et la configuration, en `readonly` dès que possible ; tmpfs pour l'éphémère.
- Les permissions dépendent des UID numériques : aligne-les, ne fais jamais de `chmod 777`.
- Sauvegarde = conteneur jetable + `tar`, ou mieux, l'outil natif de la base.
