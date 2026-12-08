---
title: "Podman et l'écosystème au-delà de Docker"
description: "Podman sans démon et rootless par défaut, pods, Quadlet et systemd, puis Buildah, Skopeo, nerdctl et kaniko : savoir choisir l'outil adapté au poste, au serveur ou à la CI grâce aux standards OCI."
track: docker
order: 15
kind: lesson
level: avance
duration: 40
objectives:
  - "Expliquer l'architecture sans démon de Podman et ses conséquences"
  - "Faire tourner un conteneur rootless et un pod avec Podman"
  - "Déployer un conteneur comme service systemd avec Quadlet"
  - "Utiliser Skopeo et Buildah pour inspecter, copier et construire des images sans démon"
  - "Choisir un outil de build adapté à une CI sans Docker"
prerequisites:
  - "docker/13-securite-conteneurs"
sources:
  - title: "Parcours Podman"
    url: "https://www.stephane-robert.info/docs/conteneurs/moteurs-conteneurs/podman/parcours/"
    author: "Stéphane Robert"
  - title: "Podman documentation"
    url: "https://docs.podman.io/en/latest/"
  - title: "podman-systemd.unit (Quadlet)"
    url: "https://docs.podman.io/en/latest/markdown/podman-systemd.unit.5.html"
  - title: "nerdctl (containerd)"
    url: "https://github.com/containerd/nerdctl"
  - title: "Skopeo"
    url: "https://github.com/containers/skopeo"
videos:
  - title: "Podman (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+podman"
    channel: "Xavki"
    lang: fr
  - title: "Podman vs Docker (search)"
    url: "https://www.youtube.com/results?search_query=podman+vs+docker+explained"
    lang: en
quiz:
  - q: "Quelle est la différence d'architecture fondamentale entre Podman et Docker ?"
    options: ["Podman utilise un autre format d'image", "Podman n'a pas de démon central : chaque conteneur est un processus enfant (via conmon) de la commande qui l'a lancé", "Podman ne fonctionne que sous Windows", "Podman n'utilise pas les namespaces"]
    answer: 1
    explain: "Pas de démon root permanent : moins de surface d'attaque, et les conteneurs s'intègrent naturellement à systemd. Les images restent au format OCI."
  - q: "Dans un pod Podman, comment le conteneur app joint-il le conteneur db du même pod ?"
    options: ["Par le nom db sur un réseau personnalisé", "Par localhost, car les conteneurs d'un pod partagent le même namespace réseau", "Il ne peut pas", "Par l'IP de l'hôte"]
    answer: 1
    explain: "Comme dans un pod Kubernetes, le conteneur infra porte le namespace réseau partagé. Les ports se publient au niveau du pod."
  - q: "Où place-t-on un fichier relay.container pour un service Quadlet utilisateur ?"
    options: ["/etc/docker/", "~/.config/containers/systemd/", "/var/lib/containers/", "~/.docker/"]
    answer: 1
    explain: "systemctl --user daemon-reload génère alors relay.service, démarrable avec systemctl --user start relay."
  - q: "Quel outil copie une image multi-architecture d'un registre à un autre sans démon et sans la décompresser ?"
    options: ["docker save", "skopeo copy --all", "podman commit", "buildah run"]
    answer: 1
    explain: "Skopeo travaille directement avec les API des registres et les formats OCI. --all copie toutes les plateformes de l'index."
---

## Le problème de départ

Ton client RHEL n'autorise pas de démon root permanent sur ses serveurs. Ta CI tourne dans Kubernetes, où monter le socket Docker est interdit. Et Docker Desktop exige une licence payante dans ton entreprise. Bonne nouvelle : grâce aux standards OCI, Docker n'est qu'un outil parmi d'autres. Les mêmes images tournent partout, et chaque outil de l'écosystème répond à une contrainte précise.

## Podman : sans démon, rootless par défaut

Podman (Red Hat, open source) reprend la CLI de Docker presque à l'identique, mais sans démon :

```text
 Docker :  docker ──API──▶ dockerd (root) ──▶ containerd ──▶ shim ──▶ runc ──▶ processus
 Podman :  podman ──fork/exec──▶ conmon ──▶ crun/runc ──▶ processus
                                 (moniteur par conteneur, parent du processus)
```

Conséquences :

- **Pas de point unique de défaillance** ni de démon root à protéger.
- **Rootless par défaut** : un utilisateur normal lance des conteneurs ; root dans le conteneur est mappé vers son UID grâce aux plages `/etc/subuid` et `/etc/subgid`.
- **Chaque utilisateur a son propre stockage** d'images (`~/.local/share/containers`), séparé de celui de root (`/var/lib/containers`).
- Les conteneurs sont des processus de ta session : systemd peut les superviser directement.

```bash
sudo apt-get install -y podman          # Ubuntu ; dnf install podman sur Fedora/RHEL
podman info --format '{{.Host.Security.Rootless}}'   # true
grep "$USER" /etc/subuid                             # moi:100000:65536

podman run -d --name web -p 8080:80 docker.io/library/nginx:alpine
podman ps
curl -I http://localhost:8080
podman top web user huser          # user dans le conteneur, huser vu par l'hôte
podman rm -f web
```

`podman top ... user huser` montre que `root` (ou `nginx`) dans le conteneur correspond à ton UID ou à un UID de la plage subuid sur l'hôte.

Sur macOS et Windows, `podman machine init && podman machine start` crée la VM Linux nécessaire ; Podman Desktop fournit une interface graphique.

### Les différences qui piègent

| Sujet | Docker | Podman |
|---|---|---|
| Noms courts (`nginx`) | Toujours `docker.io` | Selon `unqualified-search-registries` de `registries.conf`, avec parfois une invite. Utilise des noms complets. |
| Ports < 1024 en rootless | Sans objet (démon root) | Interdits par défaut (`net.ipv4.ip_unprivileged_port_start`) |
| Redémarrage au boot | `--restart` + démon | Délégué à systemd (Quadlet) |
| API compatible Docker | Native | `systemctl --user enable --now podman.socket` expose une API compatible |
| Compose | `docker compose` | `podman compose` (délègue à docker-compose ou podman-compose) |
| SELinux | Optionnel | Fréquent sur RHEL : `:Z` sur les bind mounts |

Un `alias docker=podman` fonctionne pour la grande majorité des commandes du quotidien.

## Les pods

Podman reprend le concept de **pod** de Kubernetes : un groupe de conteneurs qui partagent le namespace réseau (et éventuellement IPC, UTS), porté par un petit conteneur *infra*.

```bash
podman pod create --name relay-pod -p 8080:8080
podman run -d --pod relay-pod --name db \
  -e POSTGRES_USER=relay -e POSTGRES_PASSWORD=lab -e POSTGRES_DB=relay \
  docker.io/library/postgres:16-alpine
podman run -d --pod relay-pod --name relay \
  -e DATABASE_URL=postgresql://relay:lab@localhost:5432/relay \
  localhost/relay:dev
podman pod ps
podman ps --pod
```

Dans le pod, relay joint la base par `localhost`, et les ports se publient au niveau du pod. Podman sait traduire un pod en manifeste Kubernetes et inversement :

```bash
podman kube generate relay-pod > relay-pod.yaml   # YAML Pod Kubernetes
podman pod rm -f relay-pod
podman kube play relay-pod.yaml                   # recrée le pod depuis le YAML
podman kube down relay-pod.yaml
```

Pratique pour prototyper un manifeste Kubernetes sur un poste sans cluster (l'image `localhost/relay:dev` doit exister dans le stockage Podman : `podman build -t relay:dev .`).

## Quadlet : des conteneurs gérés par systemd

Sur un serveur, la bonne pratique Podman est de confier le cycle de vie à systemd. **Quadlet** (intégré à Podman) transforme un fichier déclaratif en unité systemd. Il remplace `podman generate systemd`, déprécié.

```ini
# ~/.config/containers/systemd/relay.container
[Unit]
Description=API relay
After=network-online.target

[Container]
Image=ghcr.io/<ton-pseudo>/relay:0.3.0
ContainerName=relay
PublishPort=8080:8080
Environment=APP_VERSION=0.3.0
EnvironmentFile=%h/.config/relay/relay.env
HealthCmd=python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8080/healthz', timeout=2)"
HealthInterval=15s
ReadOnly=true
NoNewPrivileges=true
DropCapability=ALL
AutoUpdate=registry

[Service]
Restart=on-failure
TimeoutStartSec=300

[Install]
WantedBy=default.target
```

```bash
systemctl --user daemon-reload
systemctl --user start relay          # le service relay.service est généré
systemctl --user status relay
journalctl --user -u relay -f
loginctl enable-linger "$USER"        # démarre les services utilisateur au boot, sans session ouverte
/usr/lib/systemd/system-generators/podman-system-generator --user --dryrun   # voir l'unité générée
```

Quadlet gère aussi des fichiers `.pod`, `.volume`, `.network`, `.kube` et `.build`. `AutoUpdate=registry` combiné au timer `podman-auto-update` met à jour le conteneur quand le tag est republié, avec retour arrière si le service ne redémarre pas.

## Buildah et Skopeo

**Buildah** construit des images OCI sans démon, à partir d'un Dockerfile (Podman l'utilise en interne pour `podman build`) ou de façon scriptée :

```bash
buildah build -t relay:dev .                    # équivalent de docker build
ctr=$(buildah from docker.io/library/alpine:3.20)
buildah run "$ctr" -- apk add --no-cache curl
buildah config --cmd '["curl","--version"]' --user 65534 "$ctr"
buildah commit "$ctr" localhost/outil-curl:1.0
buildah rm "$ctr"
```

**Skopeo** manipule images et registres sans les télécharger dans un stockage local :

```bash
skopeo inspect docker://docker.io/library/nginx:alpine | jq '.Digest, .Architecture'
skopeo list-tags docker://docker.io/library/postgres | jq '.Tags[-5:]'
skopeo copy --all docker://docker.io/library/alpine:3.20 docker://localhost:5000/mirror/alpine:3.20 --dest-tls-verify=false
skopeo copy docker://docker.io/library/alpine:3.20 oci:./alpine-oci:3.20     # vers une arborescence OCI locale
```

C'est l'outil idéal pour alimenter un registre interne ou un environnement déconnecté.

## nerdctl : la CLI Docker pour containerd

Kubernetes utilise containerd directement, sans Docker. **nerdctl** offre une CLI compatible Docker par-dessus containerd, avec Compose (`nerdctl compose`), le build via BuildKit, et des fonctions avancées (chargement paresseux d'images, chiffrement). Rancher Desktop et Lima l'utilisent. Sur un nœud Kubernetes, `nerdctl --namespace k8s.io ps` montre les conteneurs gérés par le kubelet (pour le diagnostic, `crictl` reste l'outil standard).

## Construire en CI sans Docker

| Outil | Privilèges nécessaires | Remarques |
|---|---|---|
| Docker-in-Docker (`docker:dind`) | Conteneur `--privileged` | Simple, mais privilégié |
| BuildKit rootless (`moby/buildkit:rootless`) | Aucun privilège, réglages de sécurité assouplis selon le noyau | Même moteur que `docker build`, cache distant |
| Buildah | Rootless possible | Natif dans l'écosystème Red Hat, GitLab CI |
| kaniko | Aucun | Construit dans un conteneur normal ; le projet Google a été archivé en 2025, des forks communautaires (dont celui de Chainguard) le maintiennent |

Pour une CI GitHub Actions classique, `docker/build-push-action` (BuildKit) reste le standard. Dans Kubernetes (GitLab Runner, Tekton), BuildKit rootless ou Buildah évitent les pods privilégiés.

## Les pièges classiques

- **Mélanger stockages** : une image construite avec Docker n'est pas visible par Podman, et celle de root n'est pas visible en rootless. Pousse dans un registre, ou `podman load` une archive `docker save`.
- **Conteneurs rootless qui meurent à la déconnexion SSH** : sans `loginctl enable-linger`, systemd arrête la session utilisateur.
- **Fichiers aux UID étranges** sur un bind mount rootless (100999...) : c'est le mapping de la plage subuid. `podman unshare chown` ajuste les droits depuis le namespace utilisateur.

## À retenir

- Les standards OCI rendent les images portables entre Docker, Podman, containerd et Kubernetes.
- Podman est sans démon et rootless par défaut ; ses pods préfigurent ceux de Kubernetes.
- Sur un serveur, Quadlet confie le cycle de vie des conteneurs à systemd, mises à jour automatiques comprises.
- Skopeo inspecte et copie des images entre registres sans démon ; Buildah construit sans démon.
- En CI sans privilèges : BuildKit rootless ou Buildah ; kaniko n'est plus maintenu par Google.
