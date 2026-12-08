// Ressources externes gratuites, triées sur le volet.
export type Resource = { title: string; url: string; note: string; lang: 'fr' | 'en' };
export type Group = { id: string; title: string; items: Resource[] };

export const resources: Group[] = [
  {
    id: 'reference',
    title: 'Documentation de référence',
    items: [
      { title: 'Stéphane Robert — Documentation DevOps', url: 'https://www.stephane-robert.info/docs/', note: 'Des centaines de guides en français : Linux, conteneurs, IaC, CI/CD, sécurité. La référence francophone.', lang: 'fr' },
      { title: 'roadmap.sh — DevOps', url: 'https://roadmap.sh/devops', note: 'La carte interactive des compétences DevOps, pour te situer.', lang: 'en' },
      { title: 'Kubernetes — documentation officielle', url: 'https://kubernetes.io/fr/docs/home/', note: 'Concepts, tâches et référence API. Partiellement traduite.', lang: 'fr' },
      { title: 'Docker Docs', url: 'https://docs.docker.com/', note: 'Guides, référence Dockerfile et Compose.', lang: 'en' },
      { title: 'Terraform', url: 'https://developer.hashicorp.com/terraform/docs', note: 'Langage, CLI, state, tutoriels officiels.', lang: 'en' },
      { title: 'OpenTofu', url: 'https://opentofu.org/docs/', note: 'Le fork open source de Terraform (Linux Foundation).', lang: 'en' },
      { title: 'Ansible', url: 'https://docs.ansible.com/', note: 'Guides utilisateur, modules, bonnes pratiques.', lang: 'en' },
      { title: 'Prometheus', url: 'https://prometheus.io/docs/introduction/overview/', note: 'Architecture, PromQL, alerting.', lang: 'en' },
      { title: 'OpenTelemetry', url: 'https://opentelemetry.io/docs/', note: 'Traces, métriques et logs instrumentés de façon standard.', lang: 'en' },
    ],
  },
  {
    id: 'books',
    title: 'Livres gratuits en ligne',
    items: [
      { title: 'Pro Git', url: 'https://git-scm.com/book/fr/v2', note: 'Le livre de référence sur Git, traduit en français.', lang: 'fr' },
      { title: 'The Linux Command Line', url: 'https://linuxcommand.org/tlcl.php', note: 'William Shotts. Du premier terminal aux scripts shell.', lang: 'en' },
      { title: 'Site Reliability Engineering (Google)', url: 'https://sre.google/books/', note: 'Les trois livres SRE de Google, lisibles gratuitement.', lang: 'en' },
      { title: 'Kubernetes the Hard Way', url: 'https://github.com/kelseyhightower/kubernetes-the-hard-way', note: 'Monter un cluster à la main pour tout comprendre.', lang: 'en' },
      { title: 'OWASP Top 10', url: 'https://owasp.org/www-project-top-ten/', note: 'Les risques de sécurité applicative à connaître.', lang: 'en' },
      { title: 'Guides de l’ANSSI', url: 'https://cyber.gouv.fr/publications', note: 'Durcissement Linux, administration sécurisée, bonnes pratiques.', lang: 'fr' },
    ],
  },
  {
    id: 'labs',
    title: 'Labs et terrains de jeu',
    items: [
      { title: 'Killercoda', url: 'https://killercoda.com/', note: 'Terminaux Linux et Kubernetes dans le navigateur, gratuits.', lang: 'en' },
      { title: 'Play with Docker', url: 'https://labs.play-with-docker.com/', note: 'Instances Docker jetables pendant 4 heures.', lang: 'en' },
      { title: 'OverTheWire — Bandit', url: 'https://overthewire.org/wargames/bandit/', note: 'Un wargame pour maîtriser le shell en s’amusant.', lang: 'en' },
      { title: '90DaysOfDevOps', url: 'https://github.com/MichaelCade/90DaysOfDevOps', note: 'Un parcours communautaire de 90 jours, très complet.', lang: 'en' },
      { title: 'devops-exercises', url: 'https://github.com/bregman-arie/devops-exercises', note: 'Des milliers de questions et exercices, idéal pour les entretiens.', lang: 'en' },
      { title: 'KodeKloud — labs gratuits', url: 'https://kodekloud.com/free-labs', note: 'Labs guidés Linux, Docker, Kubernetes, Terraform.', lang: 'en' },
      { title: 'GitHub Codespaces', url: 'https://github.com/features/codespaces', note: 'Un environnement de dev cloud, avec un quota mensuel gratuit.', lang: 'en' },
    ],
  },
  {
    id: 'videos',
    title: 'Chaînes vidéo',
    items: [
      { title: 'Xavki', url: 'https://www.youtube.com/results?search_query=xavki', note: 'Des centaines de tutos DevOps en français, du shell à Kubernetes.', lang: 'fr' },
      { title: 'Cookieconnecté', url: 'https://www.youtube.com/results?search_query=cookieconnect%C3%A9', note: 'Réseau, Linux et Docker expliqués simplement, en français.', lang: 'fr' },
      { title: 'TechWorld with Nana', url: 'https://www.youtube.com/results?search_query=techworld+with+nana', note: 'Cours longs et très clairs sur Docker, Kubernetes, CI/CD.', lang: 'en' },
      { title: 'KodeKloud', url: 'https://www.youtube.com/results?search_query=kodekloud', note: 'Préparation aux certifications CKA et CKAD, avec démonstrations.', lang: 'en' },
      { title: 'freeCodeCamp', url: 'https://www.youtube.com/results?search_query=freecodecamp+devops', note: 'Formations complètes de plusieurs heures, gratuites.', lang: 'en' },
      { title: 'That DevOps Guy', url: 'https://www.youtube.com/results?search_query=that+devops+guy', note: 'Kubernetes et cloud native expliqués en pratique.', lang: 'en' },
    ],
  },
  {
    id: 'community',
    title: 'Communauté et veille',
    items: [
      { title: 'Discord de Stéphane Robert', url: 'https://www.stephane-robert.info/docs/discord/', note: 'Communauté francophone d’entraide DevOps.', lang: 'fr' },
      { title: 'CNCF Landscape', url: 'https://landscape.cncf.io/', note: 'La carte de l’écosystème cloud native.', lang: 'en' },
      { title: 'DevOps’ish', url: 'https://devopsish.com/', note: 'Newsletter hebdomadaire DevOps et cloud native.', lang: 'en' },
      { title: 'Kubernetes Podcast from Google', url: 'https://kubernetespodcast.com/', note: 'Actualité et entretiens autour de Kubernetes.', lang: 'en' },
    ],
  },
];
