// Le parcours MechOps : 10 phases, 17 pistes.
// L'ordre ici est l'ordre conseillé. Chaque piste pointe vers le parcours
// équivalent chez Stéphane Robert pour approfondir.

const SR = 'https://www.stephane-robert.info';

export type Phase = {
  id: string;
  num: string;
  title: string;
  tagline: string;
};

export type Track = {
  id: string;
  phase: string;
  code: string;
  title: string;
  summary: string;
  outcomes: string[];
  deepDive: { title: string; url: string }[];
};

export const phases: Phase[] = [
  { id: 'p0', num: '00', title: 'Démarrer', tagline: 'Culture, métier, méthode et poste de travail.' },
  { id: 'p1', num: '01', title: 'Fondations système', tagline: 'Linux, shell et réseau : tout repose dessus.' },
  { id: 'p2', num: '02', title: 'Code & collaboration', tagline: 'Git, formats de config et code pour les Ops.' },
  { id: 'p3', num: '03', title: 'Conteneurs', tagline: 'Empaqueter, isoler, distribuer.' },
  { id: 'p4', num: '04', title: 'Automatisation', tagline: 'Pipelines, infrastructure et configuration en code.' },
  { id: 'p5', num: '05', title: 'Orchestration', tagline: 'Kubernetes et GitOps en production.' },
  { id: 'p6', num: '06', title: 'Exploitation', tagline: 'Observer, alerter, tenir des SLO.' },
  { id: 'p7', num: '07', title: 'Sécurité', tagline: 'DevSecOps, supply chain, durcissement.' },
  { id: 'p8', num: '08', title: 'Cloud & plateforme', tagline: 'Cloud public, souverain, platform engineering.' },
  { id: 'p9', num: '09', title: 'Carrière', tagline: 'Certifications, portfolio, entretiens FR/CH.' },
];

export const tracks: Track[] = [
  {
    id: 'demarrer', phase: 'p0', code: 'DEM', title: 'Bien démarrer',
    summary: 'Comprendre ce qu’est vraiment le DevOps, le métier en France et en Suisse, et installer un poste et un lab gratuits.',
    outcomes: ['Expliquer CALMS et les métriques DORA', 'Avoir un poste prêt (terminal, éditeur, clés SSH)', 'Disposer d’un lab gratuit reproductible'],
    deepDive: [{ title: 'Bien démarrer', url: `${SR}/docs/demarrer/parcours/` }],
  },
  {
    id: 'linux', phase: 'p1', code: 'LNX', title: 'Linux',
    summary: 'Administrer un serveur Linux de A à Z : fichiers, droits, processus, systemd, stockage, SSH, diagnostic.',
    outcomes: ['Administrer un serveur sans interface graphique', 'Écrire et superviser un service systemd', 'Diagnostiquer un serveur en incident'],
    deepDive: [
      { title: 'Parcours Linux', url: `${SR}/docs/admin-serveurs/linux/parcours/` },
      { title: 'Exploitation des serveurs', url: `${SR}/docs/admin-serveurs/parcours/` },
    ],
  },
  {
    id: 'bash', phase: 'p1', code: 'SH', title: 'Shell & scripting',
    summary: 'Le shell comme outil de travail : pipes, outils texte, scripts Bash robustes, jq/yq, automatisation.',
    outcomes: ['Analyser des logs en une ligne', 'Écrire des scripts Bash robustes et testés', 'Manipuler JSON/YAML en CLI'],
    deepDive: [{ title: 'Parcours Linux (scripting)', url: `${SR}/docs/admin-serveurs/linux/parcours/` }],
  },
  {
    id: 'reseau', phase: 'p1', code: 'NET', title: 'Réseau',
    summary: 'TCP/IP, CIDR, DNS, HTTP/TLS, pare-feu et reverse proxy : ce qu’un Ops doit maîtriser pour déboguer.',
    outcomes: ['Découper un réseau en sous-réseaux', 'Déboguer DNS, TLS et HTTP', 'Mettre un load balancer devant une app'],
    deepDive: [
      { title: 'Réseau : les fondamentaux', url: `${SR}/docs/reseaux/fondamentaux/parcours/` },
      { title: 'HAProxy', url: `${SR}/docs/services/reseau/haproxy/` },
    ],
  },
  {
    id: 'git', phase: 'p2', code: 'GIT', title: 'Git',
    summary: 'Le modèle interne de Git, les branches, la collaboration par pull request et la réparation d’historique.',
    outcomes: ['Travailler en branches et PR proprement', 'Réparer un historique avec reflog/rebase', 'Automatiser la qualité avec pre-commit'],
    deepDive: [{ title: 'Parcours Git', url: `${SR}/docs/developper/version/git/parcours/` }],
  },
  {
    id: 'dev', phase: 'p2', code: 'DEV', title: 'Coder pour les Ops',
    summary: 'YAML, JSON, Python et un peu de Go : assez de code pour automatiser, tester et livrer l’app fil rouge.',
    outcomes: ['Éviter les pièges YAML', 'Automatiser une tâche en Python testé', 'Écrire l’app fil rouge “relay”'],
    deepDive: [
      { title: 'Développer pour les Ops', url: `${SR}/docs/developper/parcours/` },
      { title: 'YAML', url: `${SR}/docs/developper/autres-langages/yaml/parcours/` },
      { title: 'Python fondamentaux', url: `${SR}/docs/developper/programmation/python/parcours-fondamentaux/` },
    ],
  },
  {
    id: 'docker', phase: 'p3', code: 'CTR', title: 'Conteneurs & Docker',
    summary: 'Namespaces et cgroups, images, Dockerfile optimisés, réseaux, volumes, Compose, sécurité et Podman.',
    outcomes: ['Écrire un Dockerfile multi-stage minimal', 'Monter une stack complète avec Compose', 'Sécuriser et scanner ses images'],
    deepDive: [
      { title: 'Conteneurs et Docker', url: `${SR}/docs/conteneurs/moteurs-conteneurs/docker/parcours/` },
      { title: 'Podman', url: `${SR}/docs/conteneurs/moteurs-conteneurs/podman/parcours/` },
    ],
  },
  {
    id: 'cicd', phase: 'p4', code: 'CI', title: 'CI/CD',
    summary: 'Concevoir des pipelines GitHub Actions et GitLab CI : tests, build, release, déploiement et sécurité.',
    outcomes: ['Écrire un pipeline complet de la PR à la release', 'Publier des images signées sur un registre', 'Mesurer la performance avec DORA'],
    deepDive: [
      { title: 'Pipelines CI/CD', url: `${SR}/docs/pipeline-cicd/parcours/` },
      { title: 'GitHub Actions', url: `${SR}/docs/pipeline-cicd/github/parcours/` },
      { title: 'GitLab CI/CD', url: `${SR}/docs/pipeline-cicd/gitlab/parcours/` },
    ],
  },
  {
    id: 'terraform', phase: 'p4', code: 'IAC', title: 'Terraform & OpenTofu',
    summary: 'Provisionner de l’infrastructure en code : HCL, state, modules, environnements, tests et CI.',
    outcomes: ['Écrire des modules réutilisables', 'Gérer le state en équipe', 'Faire tourner Terraform en CI'],
    deepDive: [
      { title: 'IaC fondamentaux', url: `${SR}/docs/infra-as-code/parcours/` },
      { title: 'Terraform', url: `${SR}/docs/infra-as-code/provisionnement/terraform/parcours/` },
      { title: 'Packer', url: `${SR}/docs/infra-as-code/provisionnement/packer/parcours/` },
    ],
  },
  {
    id: 'ansible', phase: 'p4', code: 'CFG', title: 'Ansible',
    summary: 'Configurer des parcs de serveurs de façon idempotente : inventaires, playbooks, rôles, Vault, Molecule.',
    outcomes: ['Écrire des rôles testés avec Molecule', 'Gérer les secrets avec Vault', 'Durcir un serveur automatiquement'],
    deepDive: [{ title: 'Ansible', url: `${SR}/docs/infra-as-code/gestion-de-configuration/ansible/parcours/` }],
  },
  {
    id: 'kubernetes', phase: 'p5', code: 'K8S', title: 'Kubernetes',
    summary: 'De l’architecture du cluster au troubleshooting : workloads, réseau, stockage, sécurité, Helm.',
    outcomes: ['Déployer et exposer une app stateful', 'Sécuriser un namespace (RBAC, NetworkPolicy)', 'Déboguer un cluster en panne'],
    deepDive: [
      { title: 'Kubernetes', url: `${SR}/docs/conteneurs/orchestrateurs/kubernetes/parcours/` },
      { title: 'Helm', url: `${SR}/docs/conteneurs/orchestrateurs/outils/helm/parcours/` },
    ],
  },
  {
    id: 'gitops', phase: 'p5', code: 'OPS', title: 'GitOps',
    summary: 'Git comme source de vérité : Argo CD, Flux, multi-environnements et secrets chiffrés.',
    outcomes: ['Déployer en continu avec Argo CD', 'Promouvoir entre environnements par PR', 'Chiffrer ses secrets avec SOPS'],
    deepDive: [
      { title: 'Argo CD', url: `${SR}/docs/pipeline-cicd/argocd/parcours/` },
      { title: 'Flux CD', url: `${SR}/docs/pipeline-cicd/fluxcd/parcours/` },
    ],
  },
  {
    id: 'observabilite', phase: 'p6', code: 'OBS', title: 'Observabilité & SRE',
    summary: 'Métriques, logs, traces, alerting et SLO : savoir ce qui se passe et réagir aux incidents.',
    outcomes: ['Monter Prometheus, Grafana et Loki', 'Instrumenter une app avec OpenTelemetry', 'Définir des SLO et des error budgets'],
    deepDive: [{ title: 'Observabilité', url: `${SR}/docs/observabilite/parcours/` }],
  },
  {
    id: 'devsecops', phase: 'p7', code: 'SEC', title: 'DevSecOps',
    summary: 'Sécurité intégrée à chaque étape : durcissement, secrets, scans, supply chain, policy as code.',
    outcomes: ['Ajouter une chaîne de sécurité au pipeline', 'Signer et vérifier des images', 'Écrire des politiques Kyverno/OPA'],
    deepDive: [
      { title: 'DevSecOps', url: `${SR}/docs/devops/parcours/` },
      { title: 'Gestion des secrets', url: `${SR}/docs/securiser/secrets/parcours/` },
      { title: 'Durcissement Linux', url: `${SR}/docs/securiser/durcissement/parcours/` },
    ],
  },
  {
    id: 'cloud', phase: 'p8', code: 'CLD', title: 'Cloud',
    summary: 'Les briques du cloud public et souverain, IAM, réseau, coûts et architecture résiliente.',
    outcomes: ['Concevoir un VPC et des IAM au moindre privilège', 'Déployer sur un free tier sans payer', 'Raisonner coûts et haute disponibilité'],
    deepDive: [
      { title: 'Cloud de A à Z', url: `${SR}/docs/cloud/parcours/` },
      { title: 'Scaleway', url: `${SR}/docs/cloud/scaleway/parcours/` },
      { title: 'Outscale', url: `${SR}/docs/cloud/outscale/parcours/` },
    ],
  },
  {
    id: 'plateforme', phase: 'p8', code: 'PLT', title: 'Platform engineering',
    summary: 'Niveau expert : IDP, service mesh, operators, chaos engineering, Kubernetes en haute dispo.',
    outcomes: ['Expliquer et prototyper une IDP', 'Opérer un cluster HA et ses sauvegardes', 'Assembler un homelab complet'],
    deepDive: [{ title: 'Cloud native', url: `${SR}/docs/conteneurs/cloud-native/parcours/` }],
  },
  {
    id: 'carriere', phase: 'p9', code: 'JOB', title: 'Carrière',
    summary: 'Transformer les compétences en poste : certifications, portfolio, CV, entretiens en France et en Suisse.',
    outcomes: ['Choisir ses certifications', 'Présenter un portfolio GitHub convaincant', 'Réussir un entretien technique'],
    deepDive: [{ title: 'Certifications', url: `${SR}/certifications/` }],
  },
];

export const trackById = Object.fromEntries(tracks.map((t) => [t.id, t]));
export const phaseById = Object.fromEntries(phases.map((p) => [p.id, p]));

export const levels = {
  fondamental: 'Fondamental',
  intermediaire: 'Intermédiaire',
  avance: 'Avancé',
  expert: 'Expert',
} as const;
