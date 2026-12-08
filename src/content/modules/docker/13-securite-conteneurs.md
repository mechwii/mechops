---
title: "Sécuriser ses conteneurs : du Dockerfile au runtime"
description: "Limiter ce qu'un attaquant peut faire depuis un conteneur : non root, rootfs en lecture seule, capabilities, seccomp et AppArmor, rootless, secrets, danger du socket et scan avec Trivy et Grype."
track: docker
order: 13
kind: lesson
level: avance
duration: 45
objectives:
  - "Durcir l'exécution d'un conteneur avec user, read-only, cap-drop et no-new-privileges"
  - "Expliquer le rôle des capabilities, de seccomp et d'AppArmor"
  - "Choisir entre Docker rootless et userns-remap"
  - "Transmettre des secrets sans les exposer dans l'image ni dans docker inspect"
  - "Scanner une image et un Dockerfile avec Trivy et bloquer un pipeline sur les CVE critiques"
prerequisites:
  - "docker/07-dockerfile-avance"
  - "docker/12-lab-stack-compose"
sources:
  - title: "Sécurité Docker"
    url: "https://www.stephane-robert.info/docs/conteneurs/moteurs-conteneurs/docker/securite/"
    author: "Stéphane Robert"
  - title: "Docker rootless"
    url: "https://www.stephane-robert.info/docs/conteneurs/moteurs-conteneurs/docker/rootless/"
    author: "Stéphane Robert"
  - title: "Trivy"
    url: "https://www.stephane-robert.info/docs/securiser/analyser-code/trivy/"
    author: "Stéphane Robert"
  - title: "Docker Docs — Engine security"
    url: "https://docs.docker.com/engine/security/"
  - title: "Trivy (dépôt officiel)"
    url: "https://github.com/aquasecurity/trivy"
videos:
  - title: "Sécuriser Docker (recherche)"
    url: "https://www.youtube.com/results?search_query=s%C3%A9curit%C3%A9+docker+conteneurs+bonnes+pratiques"
    lang: fr
  - title: "Docker container security best practices (search)"
    url: "https://www.youtube.com/results?search_query=docker+container+security+best+practices"
    lang: en
  - title: "Trivy container scanning (search)"
    url: "https://www.youtube.com/results?search_query=trivy+container+image+scanning+tutorial"
    lang: en
quiz:
  - q: "Quelle option empêche un processus du conteneur de gagner des privilèges via un binaire setuid ?"
    options: ["--read-only", "--security-opt no-new-privileges", "--cap-add ALL", "--pids-limit"]
    answer: 1
    explain: "no-new-privileges positionne le flag noyau PR_SET_NO_NEW_PRIVS : execve ne peut plus accorder de privilèges supplémentaires (setuid, capabilities de fichier)."
  - q: "Ton application doit écouter sur le port 80 en non root. Quelle est la configuration minimale ?"
    options: ["--privileged", "--cap-drop ALL --cap-add NET_BIND_SERVICE", "--user root", "--network host"]
    answer: 1
    explain: "NET_BIND_SERVICE autorise l'écoute sous 1024. Retirer toutes les capabilities puis n'ajouter que celle-ci applique le moindre privilège. Plus simple encore : écouter sur 8080."
  - q: "Pourquoi un secret passé avec ENV dans un Dockerfile est-il compromis ?"
    options: ["Il est chiffré trop faiblement", "Il est stocké dans la configuration de l'image et visible avec docker history ou docker inspect par quiconque récupère l'image", "Il disparaît au démarrage", "Docker le publie sur Docker Hub"]
    answer: 1
    explain: "Les métadonnées d'image voyagent avec elle. Un secret doit être injecté au runtime (fichier monté, gestionnaire de secrets) ou au build via RUN --mount=type=secret."
  - q: "Que signifie --ignore-unfixed dans trivy image ?"
    options: ["Ignorer les images non taguées", "Ne pas signaler les vulnérabilités pour lesquelles aucune version corrigée n'existe", "Ignorer les erreurs réseau", "Ne scanner que l'OS"]
    answer: 1
    explain: "Utile pour un gate de CI : on bloque sur ce qu'on peut effectivement corriger. Les vulnérabilités non corrigées restent à suivre et à évaluer, pas à oublier."
---

## Le problème de départ

Une faille dans une bibliothèque de ton application permet d'exécuter du code. Dans un conteneur par défaut, cet attaquant est **root**, peut écrire partout dans le système de fichiers du conteneur, installer des outils, ouvrir des sockets bruts et, si quelqu'un a monté le socket Docker « pour que ça marche », prendre l'hôte. La sécurité d'un conteneur consiste à faire en sorte que, ce jour-là, l'attaquant ne puisse presque rien faire.

## Le modèle de menace

```text
 Image ──────────────▶ Build ─────────────▶ Registre ──────────▶ Runtime ──────────▶ Hôte
 CVE des paquets       secrets dans          image modifiée        root, capabilities   noyau partagé,
 base non maintenue    les couches           ou usurpée            fs inscriptible      socket Docker
 → scan, base minimale → secret mounts       → digests, signature  → durcissement       → rootless, mises à jour
```

Cette leçon couvre l'image, le build, le runtime et l'hôte. La signature d'images (cosign) et la supply chain sont traitées dans la piste sécurité.

## 1. Ne pas tourner en root

C'est la mesure la plus rentable. Dans le Dockerfile, crée un utilisateur et termine par `USER 10001`. Au runtime, `--user` permet d'imposer un UID même si l'image ne le fait pas. Vérifie :

```bash
docker run --rm relay:dev id                     # uid=10001 attendu
docker inspect -f '{{.Config.User}}' relay:dev   # vide = root
```

Root dans un conteneur n'est pas root complet (capabilities réduites, seccomp, AppArmor), mais sans *user namespace* c'est l'UID 0 de l'hôte : la moindre évasion ou un montage malheureux donne un accès root.

## 2. Système de fichiers en lecture seule

```bash
docker run -d --name relay-ro \
  --read-only \
  --tmpfs /tmp:rw,noexec,nosuid,size=16m \
  -p 8080:8080 relay:dev
docker exec relay-ro sh -c 'touch /app/relay/x' 2>&1    # Read-only file system
docker rm -f relay-ro
```

Un attaquant ne peut plus déposer de binaire ni modifier le code. Les répertoires où l'application doit écrire passent en `tmpfs` ou en volume. En Compose : `read_only: true` et `tmpfs: [/tmp]`.

## 3. Capabilities : découper les pouvoirs de root

Le noyau découpe les privilèges de root en une quarantaine de **capabilities**. Docker n'en garde qu'une partie par défaut (`CHOWN`, `NET_BIND_SERVICE`, `SETUID`, `NET_RAW`, `KILL`...). Une API web n'en a besoin d'aucune :

```bash
docker run --rm --cap-drop ALL alpine:3.20 sh -c 'grep Cap /proc/self/status'
# CapEff: 0000000000000000
docker run --rm alpine:3.20 chown nobody /tmp && echo "chown autorisé"   # CHOWN fait partie du jeu par défaut
docker run --rm --cap-drop CHOWN alpine:3.20 chown nobody /tmp              # Operation not permitted
```

`NET_RAW` permet de forger des paquets (usurpation ARP sur le bridge) : c'est la première à retirer. N'ajoute que ce qui est justifié, et n'utilise **jamais** `--privileged` en dehors de cas très particuliers (Docker-in-Docker de lab) : il rend toutes les capabilities, l'accès à tous les périphériques et désactive seccomp et AppArmor.

## 4. no-new-privileges, seccomp, AppArmor

```bash
docker run --rm --security-opt no-new-privileges ...
```

`no-new-privileges` empêche un binaire setuid (`su`, `sudo`, `passwd`) de rendre des privilèges. Ajoute-le systématiquement.

**seccomp** filtre les appels système. Le profil par défaut de Docker bloque plusieurs dizaines d'appels dangereux ou inutiles (chargement de modules noyau, `reboot`, `mount`, `kexec_load`...). Tu peux fournir ton propre profil JSON, plus strict :

```bash
docker run --rm --security-opt seccomp=./relay-seccomp.json relay:dev
docker info --format '{{.SecurityOptions}}'      # [name=apparmor name=seccomp,profile=builtin name=cgroupns]
```

**AppArmor** (Debian, Ubuntu) ou **SELinux** (RHEL, Fedora) ajoutent un contrôle d'accès obligatoire : même root dans le conteneur ne peut pas écrire dans `/proc/sys` ou monter des systèmes de fichiers. Docker applique le profil `docker-default` automatiquement. Ne les désactive pas (`apparmor=unconfined`, `seccomp=unconfined`) pour résoudre un problème : identifie l'appel bloqué.

## 5. Limiter les ressources

Un conteneur sans limite peut provoquer un déni de service de tout l'hôte. `--memory`, `--cpus` et surtout `--pids-limit` (contre les *fork bombs*) font partie du durcissement.

Ensemble, en Compose :

```yaml
  relay:
    image: relay:dev
    user: "10001:10001"
    read_only: true
    tmpfs: ["/tmp:size=16m"]
    cap_drop: [ALL]
    security_opt: ["no-new-privileges:true"]
    pids_limit: 200
    deploy:
      resources:
        limits: { memory: 256M, cpus: "0.50" }
```

## 6. Le socket Docker et le mode rootless

Rappel de la leçon architecture : accès au socket = root sur l'hôte. Le monter dans un conteneur (outils de supervision, CI, reverse proxy) est un choix à documenter. Le monter en `:ro` ne change rien, car l'API reste entièrement utilisable ; un proxy filtrant comme `docker-socket-proxy` limite les appels autorisés.

Pour réduire l'impact d'une évasion, deux approches :

| | `userns-remap` | Docker rootless |
|---|---|---|
| Démon | root | Utilisateur non privilégié |
| Root du conteneur | Remappé vers un UID élevé de l'hôte | Mappé vers ton UID |
| Compromission du démon | Root sur l'hôte | Utilisateur seulement |
| Limites | Partage de volumes plus délicat | Pas de ports < 1024 sans réglage, réseau en espace utilisateur plus lent, certaines options cgroups nécessitent systemd |

```bash
# Rootless (Ubuntu) : paquets uidmap et docker-ce-rootless-extras requis
dockerd-rootless-setuptool.sh install
systemctl --user enable --now docker
export DOCKER_HOST=unix://$XDG_RUNTIME_DIR/docker.sock
docker info --format '{{.SecurityOptions}}'      # contient name=rootless
docker run -d --name rl alpine:3.20 sleep 300
docker exec rl id                                # uid=0 dans le conteneur...
ps -o user,cmd -C sleep                          # ...mais ton utilisateur sur l'hôte
docker rm -f rl
```

Podman fonctionne en rootless par défaut (leçon suivante).

## 7. Secrets : ni dans l'image, ni en clair si possible

| Méthode | Visible dans l'image | Visible avec `docker inspect` | Verdict |
|---|---|---|---|
| `ENV` / `ARG` dans le Dockerfile | Oui | Oui | À proscrire |
| `COPY secret.txt` puis `rm` | Oui (couche précédente) | Non | À proscrire |
| `RUN --mount=type=secret` | Non | Non | Secrets de build |
| `-e` / `environment:` | Non | Oui | Acceptable en lab, fuite fréquente (logs, dumps d'environnement) |
| Fichier monté (`/run/secrets/...`) | Non | Non (seulement le chemin) | Bon choix |
| Gestionnaire (Vault, SOPS, secrets cloud) | Non | Non | Production |

Vérifie qu'aucun secret ne traîne dans une image :

```bash
docker history --no-trunc relay:dev | grep -iE 'pass|token|secret|key'
trivy image --scanners secret relay:dev
```

## 8. Scanner les images

Une image hérite des vulnérabilités de chaque paquet qu'elle contient. **Trivy** (Aqua Security, open source) détecte les CVE des paquets système et des dépendances applicatives, les secrets et les erreurs de configuration.

```bash
# Sans installation, via l'image officielle
docker run --rm -v /var/run/docker.sock:/var/run/docker.sock \
  -v trivy-cache:/root/.cache aquasec/trivy:latest image relay:dev

# Gate de CI : échoue si une CVE HIGH ou CRITICAL corrigeable existe
trivy image --severity HIGH,CRITICAL --ignore-unfixed --exit-code 1 relay:dev

# Configuration : Dockerfile, compose, Kubernetes, Terraform
trivy config ../relay/
# SBOM au format CycloneDX
trivy image --format cyclonedx --output relay.cdx.json relay:dev
```

Une alternative courante est le duo **Syft** (SBOM) et **Grype** (vulnérabilités) d'Anchore : `grype relay:dev --fail-on high`. Docker propose aussi Docker Scout. Les bases de vulnérabilités diffèrent : deux scanners n'affichent jamais exactement la même liste.

Interpréter un rapport :

1. Commence par mettre à jour l'image de base et reconstruire : la majorité des CVE disparaissent.
2. Pour les dépendances applicatives, monte la version indiquée dans la colonne *Fixed Version*.
3. Pour une CVE sans correctif ou non exploitable dans ton contexte, documente-la dans `.trivyignore` avec une justification et une date de revue.
4. Réduis la surface : base slim ou distroless, multi-stage, moins de paquets = moins de CVE.

> [!WARNING]
> Les outils de sécurité font eux-mêmes partie de ta chaîne d'approvisionnement et peuvent être compromis. En CI, épingle les scanners et leurs actions par version précise ou par digest, et vérifie leur provenance plutôt que de suivre `latest`.

## 9. L'hôte

Le noyau est partagé : maintiens-le à jour, ainsi que Docker Engine et runc (plusieurs évasions de conteneur sont passées par runc). Le **CIS Docker Benchmark** liste des centaines de contrôles ; l'outil `docker-bench-security` les vérifie automatiquement sur un hôte.

## À retenir

- Non root, `--read-only`, `--cap-drop ALL`, `no-new-privileges` et des limites de ressources : le socle de tout conteneur.
- Ne désactive jamais seccomp ou AppArmor, n'utilise jamais `--privileged` pour « faire marcher » un conteneur.
- Le socket Docker est une clé root : rootless ou userns-remap réduisent l'impact d'une compromission.
- Les secrets ne vont ni dans `ENV`, ni dans une couche : secret mounts au build, fichiers montés ou gestionnaire au runtime.
- Scanne chaque image en CI (Trivy, Grype) et bloque sur les CVE critiques corrigeables.
