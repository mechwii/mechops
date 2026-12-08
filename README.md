# MechOps

> `sudo deviens-expert` — un parcours DevOps guidé, de zéro à ingénieur confirmé, avec labs, projets, notes et suivi de progression.

**Site** : https://mechwii.github.io/mechops/

MechOps est ma plateforme d'apprentissage DevOps personnelle. Elle part des fondamentaux (Linux, réseau, Bash, Git)
et va jusqu'aux sujets d'expert (Kubernetes en production, GitOps, observabilité, DevSecOps, platform engineering).
Le contenu s'appuie majoritairement sur la documentation de [Stéphane Robert](https://www.stephane-robert.info/docs/),
complétée par les docs officielles, les livres SRE de Google, Pro Git, OWASP, l'ANSSI et d'autres références citées
dans chaque module.

## Ce qu'il y a dedans

| | |
|---|---|
| **10 phases, 17 pistes** | Démarrer → Linux → Bash → Réseau → Git → Dev → Docker → CI/CD → Terraform → Ansible → Kubernetes → GitOps → Observabilité → DevSecOps → Cloud → Plateforme → Carrière |
| **~200 modules** | Leçons et labs pas à pas, avec objectifs, quiz, vidéos (FR/EN) et sources |
| **10 projets** | À livrer sur GitHub, avec critères d'acceptation et bonus pour se démarquer |
| **Fil rouge `relay`** | Une petite API Flask (`workspace/relay`) qu'on héberge, conteneurise, déploie et observe tout au long du parcours |
| **Bloc-notes** | Un carnet Markdown à côté de chaque leçon, lab et projet (touche `N`) |
| **Progression** | Modules terminés, missions de labs, scores de quiz, série de jours, heatmap, badges |
| **Connexion** | Façon `gh auth login` (GitHub device flow) : la progression est synchronisée dans un Gist privé |

Tout est gratuit : les labs tournent en local (Docker, kind, Multipass), sur Killercoda ou dans un Codespace,
et les modules cloud imposent une alerte budget et un nettoyage final.

## Stack

- [Astro](https://astro.build) en génération statique, TypeScript strict, contenu en Markdown (content collections validées par Zod)
- [Pagefind](https://pagefind.app) pour la recherche plein texte (`⌘K`)
- État client dans `localStorage`, synchronisé dans un **Gist privé** via l'API GitHub (fusion horodatée, le plus récent gagne)
- Connexion par **OAuth device flow** à travers un petit [Cloudflare Worker](worker/) (CORS uniquement, aucun secret)
- Hébergement **GitHub Pages**, déployé par GitHub Actions
- CI : validation du contenu, `astro check`, build, vérification des liens internes, tests + lint + image Docker de `relay`
- Sécurité : gitleaks, Trivy, Dependabot, vérification hebdomadaire des liens externes (lychee)

```text
src/
├── content/modules/<piste>/NN-slug.md   leçons et labs
├── content/projects/                    projets à livrer
├── data/curriculum.ts                   phases et pistes
├── lib/store.ts, sync.ts                progression, notes, synchro Gist
├── components/                          NotesPanel, Quiz, LabTasks, Search…
└── pages/                               parcours, labs, projets, progression, notes, connexion
worker/                                  proxy du device flow (Cloudflare)
workspace/relay/                         application fil rouge (Flask, Docker, tests)
scripts/                                 contrôle du contenu et des liens
```

## Lancer en local

```bash
npm ci
npm run dev          # http://localhost:4321/mechops/
```

```bash
make check           # contenu + types + build + liens
```

## Activer la connexion GitHub

La connexion par token et le mode invité marchent sans rien configurer. Pour le device flow
(un code à saisir sur github.com/login/device, comme la CLI `gh`), suis [worker/README.md](worker/README.md) :
une OAuth App, un `wrangler deploy` et la variable de dépôt `PUBLIC_AUTH_PROXY`. Environ cinq minutes.

## Écrire un module

Le format est décrit dans [docs/AUTHORING.md](docs/AUTHORING.md). Chaque module doit passer :

```bash
node scripts/check-content.mjs
```

## Licence

Code sous licence MIT. Contenu pédagogique (`src/content/`) sous CC BY-SA 4.0. Voir [LICENSE](LICENSE).
