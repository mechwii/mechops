# Guide de rédaction des modules MechOps

Ce guide fixe le format de chaque leçon et de chaque lab. Les modules vivent dans
`src/content/modules/<piste>/NN-slug.md`. L'identifiant d'un module est `<piste>/NN-slug`
(chemin sans `.md`), utilisé dans `prerequisites`.

Deux exemples de référence, à imiter en qualité et en ton :
- leçon : `src/content/modules/demarrer/01-culture-devops.md`
- lab : `src/content/modules/demarrer/04-lab-poste-de-travail.md`

Avant de rendre la main : `node scripts/check-content.mjs src/content/modules/<piste>` doit afficher 0 erreur.

## Frontmatter

```yaml
title: "…"                 # leçon : titre clair ; lab : commence par « Lab — »
description: "…"           # une phrase, 140-220 caractères
track: linux               # id de la piste (= nom du dossier)
order: 3                   # = NN du nom de fichier
kind: lesson | lab
level: fondamental | intermediaire | avance | expert
duration: 30               # minutes réalistes (leçon 15-45, lab 30-120)
objectives: ["…", "…"]     # 3 à 5 verbes d'action mesurables
prerequisites: ["linux/02-lab-premiers-pas"]   # ids existants ou planifiés, facultatif
environment:               # LABS uniquement : où le faire gratuitement
  name: "…"
  url: "https://…"         # facultatif
  note: "…"                # facultatif
tasks:                     # LABS : 4 à 8 étapes vérifiables (cases à cocher)
  - title: "…"
    detail: "…"            # facultatif
quiz:                      # 3 à 5 questions, réponses non triviales, answer = index 0-based
  - q: "…"
    options: ["…", "…", "…", "…"]
    answer: 2
    explain: "…"
sources:                   # 2 à 5. Au moins une page de Stéphane Robert pertinente + doc officielle
  - title: "…"
    url: "https://…"
    author: "Stéphane Robert"   # facultatif
videos:                    # 1 à 3, URL de RECHERCHE YouTube (jamais d'ID de vidéo inventé)
  - title: "… (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+ansible+playbook"
    channel: "Xavki"
    lang: fr               # fr | en
```

Mets entre guillemets doubles toute chaîne YAML qui contient `:`, `#`, `'`, `` ` ``, `[`, `{` ou qui commence par un caractère spécial.

## Corps

- Français, tutoiement, ton direct et concret de praticien. Aucun emoji. Pas de remplissage.
- Pas de titre H1 : sections en `##`, sous-sections en `###`.
- Leçon : 900 à 1 800 mots. Partir du problème, expliquer le modèle mental, montrer des commandes et
  fichiers réels, signaler les pièges, puis terminer par `## À retenir` (4 à 6 puces).
- Lab : un `## Contexte`, des `## Étape N — …` détaillées avec toutes les commandes, une `## Vérification`
  (commandes dont la sortie prouve la réussite), des solutions et du dépannage dans
  `<details><summary>…</summary>` (ligne vide après `</summary>` et avant `</details>`), puis
  `## Pour aller plus loin`. Un lab doit être faisable de bout en bout par un débutant motivé.
- Encadrés au format GitHub : `> [!NOTE]`, `> [!TIP]`, `> [!IMPORTANT]`, `> [!WARNING]`, `> [!CAUTION]`.
- Blocs de code toujours typés (`bash`, `yaml`, `hcl`, `dockerfile`, `python`, `text` pour les schémas ASCII).
- Tableaux markdown bienvenus pour les comparaisons.
- Rédaction 100 % originale : ne recopie aucune phrase d'une source, Stéphane Robert inclus. Cite et renvoie.
- Exactitude technique : commandes et options réelles. Pas de numéros de version précis si tu n'es pas sûr.
- Gratuit : tout lab doit se faire sans payer (local, Docker, kind, Multipass/Vagrant, Killercoda,
  Codespaces, Play with Docker). Pour le cloud, free tier avec alerte budget obligatoire et nettoyage final.

## Application fil rouge `relay`

Une petite API Python (Flask) fournie dans `workspace/relay/` du dépôt MechOps
(`https://github.com/mechwii/mechops/tree/main/workspace/relay`). Les labs la réutilisent :

- `GET /` → JSON `{service, version, hostname}` ; `GET /healthz` (liveness) ; `GET /readyz` (vérifie la base si configurée)
- `GET|POST /api/notes` → notes stockées dans PostgreSQL si `DATABASE_URL` est défini, sinon en mémoire
- `GET /metrics` → métriques Prometheus (`relay_http_requests_total`, `relay_http_request_duration_seconds`)
- Variables : `PORT` (défaut 8080), `APP_VERSION`, `DATABASE_URL`, `REDIS_URL` (compteur de visites facultatif), `LOG_LEVEL`
- Logs JSON sur stdout. Tests `pytest` dans `workspace/relay/tests/`.
- Lancement local : `pip install -r requirements.txt && python -m relay` ; image : `ghcr.io/<pseudo>/relay`.

Chaque lab dont le livrable va sur GitHub le pousse dans le dépôt de l'apprenant
(`devops-journey`, ou le dépôt de projet indiqué).

## Ressources externes fiables (à préférer)

Stéphane Robert : https://www.stephane-robert.info/docs/ (URLs par piste dans `src/data/curriculum.ts`).
Livres et docs gratuits : Pro Git (git-scm.com/book/fr/v2), The Linux Command Line (linuxcommand.org/tlcl.php),
Google SRE books (sre.google/books/), Kubernetes docs (kubernetes.io/fr/docs), Docker docs (docs.docker.com),
Terraform docs (developer.hashicorp.com/terraform), OpenTofu (opentofu.org/docs), Ansible docs
(docs.ansible.com), Prometheus (prometheus.io/docs), OpenTelemetry (opentelemetry.io/docs), OWASP (owasp.org),
ANSSI (cyber.gouv.fr), roadmap.sh/devops, 90DaysOfDevOps (github.com/MichaelCade/90DaysOfDevOps),
devops-exercises (github.com/bregman-arie/devops-exercises), OverTheWire Bandit (overthewire.org/wargames/bandit/),
Killercoda (killercoda.com), KodeKloud free labs, Kubernetes the Hard Way (github.com/kelseyhightower/kubernetes-the-hard-way).
Chaînes vidéo : Xavki, Cookieconnecté, TechWorld with Nana, KodeKloud, freeCodeCamp, NetworkChuck, That DevOps Guy.
