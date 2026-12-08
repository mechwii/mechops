---
title: "Écrire un Dockerfile : chaque instruction expliquée"
description: "Les instructions d'un Dockerfile et leurs effets réels : FROM, RUN, COPY, ADD, ENV, ARG, WORKDIR, USER, EXPOSE, HEALTHCHECK, et la différence décisive entre ENTRYPOINT et CMD, forme exec et forme shell."
track: docker
order: 5
kind: lesson
level: intermediaire
duration: 40
objectives:
  - "Écrire un Dockerfile complet pour une application interprétée"
  - "Choisir entre COPY et ADD, ARG et ENV"
  - "Combiner ENTRYPOINT et CMD et prévoir leur surcharge"
  - "Expliquer pourquoi la forme exec est nécessaire à la gestion des signaux"
  - "Déclarer un HEALTHCHECK exploitable"
prerequisites:
  - "docker/04-images-couches"
sources:
  - title: "Écrire un Dockerfile"
    url: "https://www.stephane-robert.info/docs/conteneurs/images-conteneurs/ecrire-dockerfile/"
    author: "Stéphane Robert"
  - title: "Docker Docs — Dockerfile reference"
    url: "https://docs.docker.com/reference/dockerfile/"
  - title: "Docker Docs — Building best practices"
    url: "https://docs.docker.com/build/building/best-practices/"
videos:
  - title: "Écrire son premier Dockerfile (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+dockerfile"
    channel: "Xavki"
    lang: fr
  - title: "Dockerfile tutorial (search)"
    url: "https://www.youtube.com/results?search_query=dockerfile+tutorial+entrypoint+vs+cmd"
    lang: en
quiz:
  - q: "Avec ENTRYPOINT [\"python\", \"-m\", \"relay\"] et CMD [\"--debug\"], que lance docker run image --port 9000 ?"
    options: ["python -m relay --debug", "python -m relay --port 9000", "--port 9000", "python -m relay --debug --port 9000"]
    answer: 1
    explain: "Les arguments passés après le nom de l'image remplacent CMD, et sont ajoutés à ENTRYPOINT. Pour remplacer ENTRYPOINT, il faut --entrypoint."
  - q: "Pourquoi CMD python app.py (forme shell) pose-t-il problème à docker stop ?"
    options: ["Python ne démarre pas", "Le PID 1 peut être /bin/sh, qui ne transmet pas SIGTERM à Python : le conteneur est tué par SIGKILL après le délai", "La forme shell est interdite", "Le conteneur ne peut pas écrire de logs"]
    answer: 1
    explain: "La forme shell lance /bin/sh -c. Selon le shell, Python devient un enfant qui ne reçoit pas le signal : pas d'arrêt propre, et 10 secondes d'attente à chaque stop."
  - q: "Quelle est la portée d'un ARG déclaré avant le premier FROM ?"
    options: ["Tout le Dockerfile", "Uniquement les lignes FROM ; il faut le redéclarer dans une étape pour l'utiliser ailleurs", "Le conteneur à l'exécution", "Aucune, c'est une erreur"]
    answer: 1
    explain: "Un ARG global sert à paramétrer FROM. Pour l'utiliser dans une étape, redéclare ARG NOM (sans valeur) après le FROM."
  - q: "Que fait réellement EXPOSE 8080 ?"
    options: ["Publie le port 8080 sur l'hôte", "Ouvre le pare-feu", "Documente le port dans les métadonnées de l'image ; -P s'en sert pour publier vers un port aléatoire", "Fait écouter l'application sur 8080"]
    answer: 2
    explain: "EXPOSE est déclaratif. Seul -p (ou -P) publie un port, et c'est l'application qui choisit sur quel port elle écoute."
---

## Le problème de départ

Lancer un conteneur depuis une image existante, c'est facile. Fabriquer **ta** image, reproductible, légère, qui s'arrête proprement et ne tourne pas en root, demande de comprendre ce que fait chaque ligne d'un Dockerfile. La plupart des Dockerfile copiés depuis des blogs fonctionnent, mais cumulent des défauts qui coûtent cher en production : 10 secondes de blocage à chaque arrêt, images de 1 Go, secrets dans l'historique.

## Le modèle mental

Un Dockerfile est une **recette exécutée de haut en bas**. Chaque instruction qui touche au système de fichiers (`RUN`, `COPY`, `ADD`) produit une **couche**. Les autres modifient la **configuration** de l'image. Le résultat de chaque étape est mis en cache : si l'instruction et ses entrées n'ont pas changé, Docker réutilise la couche.

```dockerfile
# syntax=docker/dockerfile:1
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

RUN useradd --uid 10001 --no-create-home app
USER app

EXPOSE 8080
CMD ["python", "-m", "app"]
```

```bash
docker build -t monapp:dev .
```

Le `.` final est le **contexte de build** : le dossier envoyé au builder, seul endroit d'où `COPY` peut lire des fichiers. Un `COPY ../secret` est impossible, par conception.

## Les instructions, une par une

### FROM : l'image de base

`FROM image:tag [AS nom]` fixe le point de départ. Choisis une base officielle, maintenue, et la plus petite qui fait le travail (`-slim` pour Python, `alpine` quand musl ne pose pas de problème). `FROM scratch` part d'un système de fichiers vide, utile pour des binaires statiques. La ligne `# syntax=docker/dockerfile:1` en tête active la dernière version stable de la syntaxe BuildKit.

### RUN : exécuter au build

```dockerfile
RUN apt-get update \
 && apt-get install -y --no-install-recommends curl ca-certificates \
 && rm -rf /var/lib/apt/lists/*
```

`update` et `install` dans la même instruction : sinon la couche `apt-get update` reste en cache des mois et l'installation échoue ou récupère de vieux paquets. Le nettoyage du cache apt se fait **dans la même couche**, sinon il ne sert à rien (les couches sont immuables).

### COPY et ADD

| | `COPY` | `ADD` |
|---|---|---|
| Fichiers du contexte | Oui | Oui |
| URL distante | Non | Oui, téléchargée telle quelle |
| Archive tar locale | Copiée telle quelle | **Extraite** automatiquement |
| Dépôt Git | Non | Oui (`ADD https://github.com/...git`) |

Utilise `COPY` par défaut : son comportement est prévisible. `ADD` se justifie pour extraire une archive locale, ou pour télécharger avec vérification d'intégrité (`ADD --checksum=sha256:... https://...`). Options utiles : `COPY --chown=10001:10001 src/ /app/` et `COPY --chmod=0755 entrypoint.sh /usr/local/bin/`, qui évitent un `RUN chown` coûteux (il dupliquerait tous les fichiers dans une nouvelle couche).

### ENV et ARG

| | `ARG` | `ENV` |
|---|---|---|
| Disponible pendant le build | Oui | Oui |
| Présent dans le conteneur | Non | Oui |
| Modifiable | `docker build --build-arg NOM=valeur` | `docker run -e NOM=valeur` |
| Visible dans `docker history` | Oui | Oui |

```dockerfile
ARG PYTHON_VERSION=3.12
FROM python:${PYTHON_VERSION}-slim
ARG APP_VERSION=dev          # redéclaré après FROM pour être utilisable dans l'étape
ENV APP_VERSION=${APP_VERSION}
```

Un `ARG` placé avant `FROM` ne sert qu'aux lignes `FROM`. Ni l'un ni l'autre ne conviennent aux secrets : utilise `RUN --mount=type=secret` (leçon suivante).

### WORKDIR

Fixe le répertoire courant des instructions suivantes et du conteneur, et le crée s'il n'existe pas. Préfère-le à `RUN cd /app && ...`, dont l'effet ne survit pas à la ligne.

### USER

Toutes les instructions suivantes, et le processus du conteneur, tournent sous cet utilisateur. Crée un utilisateur dédié avec un UID fixe (au-delà de 10000 pour éviter les collisions avec l'hôte) et place `USER` après les installations qui exigent root. Sans `USER`, ton application tourne en root.

### EXPOSE

Pure documentation : `EXPOSE 8080` n'ouvre rien. Seuls `-p` ou `-P` publient un port. C'est quand même une bonne pratique, car les outils (et les humains) lisent cette information.

### HEALTHCHECK

```dockerfile
HEALTHCHECK --interval=15s --timeout=3s --start-period=20s --retries=3 \
  CMD ["python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8080/healthz', timeout=2)"]
```

Docker exécute la commande dans le conteneur à intervalle régulier. Code de sortie 0 : sain ; 1 : malade. Après `retries` échecs consécutifs, l'état passe à `unhealthy` (visible dans `docker ps`). Les échecs pendant `start-period` ne comptent pas. N'ajoute pas `curl` dans une image juste pour le healthcheck : utilise l'interpréteur déjà présent, ou un petit binaire dédié. Attention, Docker seul ne redémarre **pas** un conteneur `unhealthy` ; Compose s'en sert pour `depends_on`, et Kubernetes ignore ce HEALTHCHECK au profit de ses propres sondes.

### ENTRYPOINT et CMD

C'est la partie la plus mal comprise. `ENTRYPOINT` définit l'exécutable, `CMD` les arguments par défaut. Les arguments donnés à `docker run image ...` **remplacent CMD**.

| Dockerfile | `docker run img` | `docker run img --verbose` |
|---|---|---|
| `CMD ["python", "-m", "relay"]` | `python -m relay` | `--verbose` (échec : ce n'est pas une commande) |
| `ENTRYPOINT ["python", "-m", "relay"]` | `python -m relay` | `python -m relay --verbose` |
| `ENTRYPOINT ["python", "-m", "relay"]` + `CMD ["--port", "8080"]` | `python -m relay --port 8080` | `python -m relay --verbose` |

Règle pratique : `CMD` seul pour une application (on peut facilement lancer `docker run img sh` pour déboguer) ; `ENTRYPOINT` + `CMD` pour une image qui se comporte comme un outil (`docker run trivy image nginx`). Pour remplacer l'entrypoint : `docker run --entrypoint sh -it img`.

## Forme exec contre forme shell

```dockerfile
CMD ["python", "-m", "relay"]     # forme exec : JSON, lancée directement
CMD python -m relay               # forme shell : lancée via /bin/sh -c "python -m relay"
```

En forme shell, le PID 1 du conteneur peut être `/bin/sh`, avec Python comme enfant. Or `docker stop` envoie SIGTERM au **PID 1** uniquement. Un shell qui ne relaie pas le signal laisse Python continuer, Docker attend 10 secondes puis envoie SIGKILL : pas de fermeture propre des connexions, et un déploiement ralenti d'autant pour chaque conteneur.

```bash
docker run -d --name t1 monapp:dev && time docker stop t1
# forme exec : moins d'une seconde ; forme shell avec un shell qui ne relaie pas : ~10 s
```

Le PID 1 a une autre particularité : le noyau ne lui applique pas les actions par défaut des signaux. Si ton application n'installe pas de gestionnaire SIGTERM, elle l'ignore. Les serveurs web sérieux (gunicorn, uvicorn, nginx) le gèrent ; sinon, ajoute un mini-init avec `docker run --init` (tini) ou installe `tini` comme `ENTRYPOINT`.

> [!TIP]
> Si tu as besoin d'un script de démarrage (attendre une base, générer une config), termine-le par `exec "$@"` : le shell est alors **remplacé** par ton application, qui devient PID 1 et reçoit les signaux.

```bash
#!/bin/sh
set -eu
echo "démarrage de relay version ${APP_VERSION:-dev}"
exec "$@"
```

## Les autres instructions utiles

- `LABEL org.opencontainers.image.source="https://github.com/<pseudo>/devops-journey"` : métadonnées standard OCI (source, version, licence). GHCR s'en sert pour lier l'image au dépôt.
- `STOPSIGNAL SIGQUIT` : change le signal envoyé par `docker stop` (nginx l'utilise pour un arrêt gracieux).
- `SHELL ["/bin/bash", "-o", "pipefail", "-c"]` : change le shell des `RUN` en forme shell ; utile pour qu'un pipe en échec fasse échouer le build.
- `VOLUME /data` : déclare un point de montage ; crée un volume anonyme à chaque `run`. Souvent plus gênant qu'utile dans une image applicative.

## Les pièges classiques

- **`COPY . .` en début de fichier** : chaque modification de code invalide le cache de l'installation des dépendances. Copie d'abord le fichier de dépendances, installe, puis copie le code.
- **Pas de `.dockerignore`** : `.git`, `.venv`, `node_modules` et `.env` partent dans le contexte, et parfois dans l'image.
- **`apt-get upgrade` dans le Dockerfile** : rends plutôt l'image de base à jour en reconstruisant régulièrement.
- **`latest` en `FROM`** : ton build n'est pas reproductible. Épingle au moins une version mineure, idéalement un digest.

## À retenir

- Chaque `RUN`, `COPY` ou `ADD` crée une couche immuable ; nettoie dans la même instruction.
- `COPY` par défaut, `ADD` seulement pour extraire ou télécharger avec checksum.
- `ARG` vit au build, `ENV` persiste dans le conteneur ; aucun des deux pour les secrets.
- Les arguments de `docker run` remplacent `CMD` et s'ajoutent à `ENTRYPOINT`.
- Utilise la forme exec, et `exec "$@"` dans les scripts d'entrée, pour que ton application soit PID 1 et reçoive SIGTERM.
