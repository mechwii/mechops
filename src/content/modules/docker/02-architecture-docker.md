---
title: "Architecture de Docker : du client à runc"
description: "Installer Docker sous Linux, macOS ou Windows (Docker Desktop, Colima, OrbStack, Rancher Desktop) et comprendre la chaîne client, dockerd, containerd, shim et runc, le socket et les contextes."
track: docker
order: 2
kind: lesson
level: fondamental
duration: 35
objectives:
  - "Installer Docker Engine sous Linux ou une alternative adaptée à son poste"
  - "Décrire le rôle de dockerd, containerd, containerd-shim et runc"
  - "Expliquer pourquoi l'accès au socket Docker équivaut à root"
  - "Piloter un moteur distant avec docker context"
prerequisites:
  - "docker/01-conteneurs-vs-vm"
sources:
  - title: "Installer Docker"
    url: "https://www.stephane-robert.info/docs/conteneurs/moteurs-conteneurs/docker/installation/"
    author: "Stéphane Robert"
  - title: "Docker Docs — Install Docker Engine"
    url: "https://docs.docker.com/engine/install/"
  - title: "Docker Docs — Docker overview (architecture)"
    url: "https://docs.docker.com/get-started/docker-overview/"
  - title: "Docker Docs — Docker contexts"
    url: "https://docs.docker.com/engine/manage-resources/contexts/"
videos:
  - title: "Installer Docker sur Linux (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+docker+installation"
    channel: "Xavki"
    lang: fr
  - title: "Docker architecture explained (search)"
    url: "https://www.youtube.com/results?search_query=techworld+with+nana+docker+architecture"
    channel: "TechWorld with Nana"
    lang: en
quiz:
  - q: "Quel composant crée réellement les namespaces et cgroups d'un conteneur ?"
    options: ["Le client docker", "dockerd", "containerd", "runc"]
    answer: 3
    explain: "dockerd et containerd orchestrent, mais c'est le runtime OCI bas niveau (runc par défaut) qui configure le noyau puis lance le processus avant de se retirer."
  - q: "Pourquoi un conteneur survit-il au redémarrage de dockerd quand live-restore est activé ?"
    options: ["Parce que runc reste en mémoire", "Parce que le processus est rattaché à un containerd-shim, pas directement à dockerd", "Parce que Docker sauvegarde la RAM sur disque", "C'est impossible"]
    answer: 1
    explain: "Le shim devient le parent du processus du conteneur. dockerd peut redémarrer sans tuer les conteneurs quand live-restore est activé dans daemon.json."
  - q: "Ajouter un utilisateur au groupe docker revient à…"
    options: ["Lui donner l'équivalent d'un accès root sur l'hôte", "Lui permettre seulement de lire les logs", "Rien de particulier", "Lui donner accès à Docker Hub"]
    answer: 0
    explain: "Qui parle au socket peut lancer un conteneur privilégié qui monte / de l'hôte. Le groupe docker est donc équivalent à root."
  - q: "Que fait `docker context use prod` ?"
    options: ["Change de registre par défaut", "Fait pointer le client vers le moteur décrit par le contexte prod", "Démarre un nouveau démon", "Bascule en mode Swarm"]
    answer: 1
    explain: "Un contexte mémorise un endpoint (socket local, ssh://, tcp:// avec TLS). Toutes les commandes suivantes visent ce moteur."
---

## Le problème de départ

Tu tapes `docker run nginx` et un serveur web démarre. Entre ta commande et le processus `nginx` qui tourne, il y a au moins quatre programmes différents. Tant que tout marche, peu importe. Le jour où un conteneur refuse de s'arrêter, où le démon ne répond plus, ou où tu dois piloter un serveur distant, ce découpage devient indispensable à connaître.

## Installer Docker selon ton poste

### Linux : Docker Engine

Sur un serveur ou une VM Linux, installe **Docker Engine** depuis le dépôt officiel de Docker (pas le paquet `docker.io` des distributions, souvent en retard). Pour Ubuntu :

```bash
sudo apt-get update
sudo apt-get install -y ca-certificates curl
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] \
https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" \
  | sudo tee /etc/apt/sources.list.d/docker.list > /dev/null
sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo docker run --rm hello-world
```

Pour un lab jetable, le script `curl -fsSL https://get.docker.com | sh` fait la même chose, mais ne l'utilise pas pour provisionner de la production : tu exécutes un script distant sans le relire.

Pour éviter `sudo` devant chaque commande :

```bash
sudo usermod -aG docker "$USER"
newgrp docker        # ou déconnecte-toi et reconnecte-toi
docker version
```

> [!CAUTION]
> Le groupe `docker` donne l'équivalent de root sur la machine (démonstration plus bas). Acceptable sur ton poste ou une VM de lab, à proscrire pour des comptes partagés en production. L'alternative est le mode **rootless**, vu dans la leçon sécurité.

### macOS et Windows : une VM Linux cachée

Un conteneur Linux a besoin d'un noyau Linux. Sur macOS et Windows, tous les outils lancent donc une VM légère et y installent un moteur.

| Outil | Licence et coût | Moteur dans la VM | Remarques |
|---|---|---|---|
| **Docker Desktop** | Gratuit pour usage personnel, éducation, open source et petites entreprises ; abonnement payant au-delà | dockerd | Le plus intégré (GUI, extensions, Kubernetes) |
| **Colima** | Open source, gratuit | dockerd ou containerd | En ligne de commande : `brew install colima docker && colima start` |
| **OrbStack** (macOS) | Gratuit en usage personnel, payant en usage commercial | dockerd | Très rapide et léger |
| **Rancher Desktop** | Open source, gratuit | dockerd (moby) ou containerd (nerdctl) | Inclut un k3s optionnel |
| **Podman Desktop** | Open source, gratuit | Podman | Vu dans la leçon Podman |

Sous Windows, active d'abord **WSL2** : Docker Desktop utilise son backend WSL2, et tu travailles depuis ton terminal Ubuntu. Vérifie les conditions de licence de Docker Desktop si tu l'utilises dans une entreprise.

Aucune machine disponible ? [Play with Docker](https://labs.play-with-docker.com/) offre des sessions gratuites de quatre heures avec un moteur prêt, et Killercoda propose des VM Ubuntu avec Docker installé.

## La chaîne d'exécution

```text
 docker (CLI)  ──HTTP/REST──▶  dockerd  ──gRPC──▶  containerd
 compose, buildx               (API, réseaux,      (images, snapshots,
 SDK, Portainer                 volumes, build)      cycle de vie)
                                                          │ lance
                                                          ▼
                                              containerd-shim-runc-v2
                                                          │ invoque
                                                          ▼
                                                        runc  ──▶ namespaces + cgroups
                                                          │      puis exec du processus
                                                          ▼      (runc se termine)
                                                    ton processus (PID 1 du conteneur)
```

| Composant | Rôle | Ce qu'il faut savoir |
|---|---|---|
| `docker` | Client CLI | Ne fait qu'appeler l'API ; aucun conteneur ne tourne « dans » lui |
| `dockerd` | Démon Docker | Expose l'API, gère réseaux, volumes, builds (BuildKit), logs |
| `containerd` | Runtime haut niveau | Télécharge et stocke les images, gère les conteneurs. Utilisé seul par Kubernetes |
| `containerd-shim-runc-v2` | Un par conteneur | Parent du processus, garde stdio et code de sortie, permet de redémarrer les démons sans tuer les conteneurs |
| `runc` | Runtime OCI bas niveau | Lit le bundle OCI, crée namespaces et cgroups, exécute le processus, puis quitte |

Vérifie-le toi-même sur un hôte Linux :

```bash
docker run -d --name demo nginx:alpine
ps -ef --forest | grep -B2 -A3 "nginx: master"
# containerd-shim-runc-v2 -namespace moby -id <id> ...
#  \_ nginx: master process nginx -g daemon off;
#      \_ nginx: worker process
docker info --format '{{.DefaultRuntime}} / {{.Driver}} / {{.CgroupVersion}}'
# runc / overlay2 / 2
```

Tu constates que `nginx` est un processus de l'hôte, visible avec `ps`, dont le parent est le shim et non `dockerd`. C'est ce qui permet l'option `"live-restore": true` dans `/etc/docker/daemon.json` : mettre à jour le démon sans couper les conteneurs.

> [!NOTE]
> Docker peut utiliser d'autres runtimes OCI que runc : `crun` (plus rapide, en C), `runsc` de gVisor (noyau applicatif pour une isolation renforcée), ou Kata Containers (micro-VM). On les choisit avec `docker run --runtime=...` après les avoir déclarés dans `daemon.json`.

## Le socket : la porte d'entrée

Le client parle à `dockerd` par un socket Unix, `/var/run/docker.sock` par défaut :

```bash
ls -l /var/run/docker.sock
# srw-rw---- 1 root docker 0 ... /var/run/docker.sock
curl -s --unix-socket /var/run/docker.sock http://localhost/version | jq .ApiVersion
curl -s --unix-socket /var/run/docker.sock http://localhost/containers/json | jq '.[].Names'
```

C'est une API HTTP complète : tout ce que fait la CLI passe par là. Et `dockerd` tourne en root. Donc quiconque peut écrire sur ce socket peut faire ceci :

```bash
docker run --rm -it -v /:/host alpine chroot /host sh
# Tu es root sur le système de fichiers de l'hôte.
```

> [!WARNING]
> Ne monte jamais `/var/run/docker.sock` dans un conteneur sans une excellente raison (Traefik, Portainer, agents CI le font) et sans comprendre qu'un compromis de ce conteneur donne l'hôte. N'expose jamais l'API en `tcp://0.0.0.0:2375` sans TLS : des robots scannent Internet en permanence pour y lancer des mineurs de cryptomonnaie.

## Les contextes : piloter plusieurs moteurs

Un **contexte** mémorise l'adresse d'un moteur. Le plus simple et le plus sûr pour un serveur distant est SSH : rien à ouvrir de plus que le port 22.

```bash
docker context ls
docker context create vps --docker "host=ssh://deploy@203.0.113.10"
docker context use vps
docker ps                     # liste les conteneurs du serveur distant
docker --context default ps   # ponctuellement, le moteur local
docker context use default
```

La variable `DOCKER_HOST` a la priorité sur le contexte courant, puis `DOCKER_CONTEXT`. Si `docker ps` montre des conteneurs inattendus, vérifie d'abord `echo $DOCKER_HOST` et `docker context show`. Docker Desktop, Colima et OrbStack créent chacun leur propre contexte (`desktop-linux`, `colima`, `orbstack`) : c'est souvent la cause de « mes images ont disparu » après avoir installé un second outil.

## Diagnostiquer le démon

```bash
docker info                         # version, driver, runtime, nombre de conteneurs, avertissements
sudo systemctl status docker
sudo journalctl -u docker --since "10 min ago"
cat /etc/docker/daemon.json         # configuration (log-driver, registry-mirrors, live-restore...)
docker system df                    # espace disque utilisé par images, conteneurs, volumes, cache
```

Un `daemon.json` raisonnable pour un serveur :

```json
{
  "log-driver": "json-file",
  "log-opts": { "max-size": "10m", "max-file": "3" },
  "live-restore": true
}
```

Sans rotation des logs, un conteneur bavard finit par remplir `/var/lib/docker`. Après modification : `sudo systemctl restart docker`, et la rotation ne s'applique qu'aux conteneurs créés ensuite.

## Les pièges classiques

- **« Cannot connect to the Docker daemon »** : le démon est arrêté, ou tu n'as pas les droits sur le socket (groupe non rechargé après `usermod`), ou `DOCKER_HOST` pointe ailleurs.
- **Deux moteurs sur un Mac** : Docker Desktop et Colima ont des stockages d'images séparés. Choisis-en un.
- **Le paquet `docker.io` ou `podman-docker`** installé en plus du dépôt Docker : versions qui se marchent dessus. Désinstalle les paquets conflictuels listés dans la doc officielle avant d'installer.
- **Disque plein** : `docker system prune` supprime conteneurs arrêtés, réseaux inutilisés, images orphelines et cache de build. Ajoute `--volumes` seulement si tu sais ce que tu fais.

## À retenir

- Sous Linux, installe Docker Engine depuis le dépôt officiel ; ailleurs, une VM Linux est toujours là (Docker Desktop, Colima, OrbStack, Rancher Desktop).
- La CLI appelle `dockerd`, qui délègue à `containerd`, qui lance un shim, qui invoque `runc` pour créer le conteneur.
- Ton conteneur est un processus de l'hôte dont le parent est le shim.
- Le socket Docker est une API root : y accéder (groupe `docker`, montage dans un conteneur) équivaut à être root.
- `docker context` et SSH permettent de piloter un moteur distant sans exposer l'API.
