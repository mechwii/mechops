---
title: "Lab — Homelab final : assembler toute la plateforme"
description: "Projet de synthèse : VM durcies par Ansible, cluster k3s, Argo CD en app-of-apps, cert-manager, kube-prometheus-stack, relay livré en GitOps, sauvegardes etcd et Velero, documentés dans ton dépôt homelab."
track: plateforme
order: 7
kind: lab
level: expert
duration: 120
objectives:
  - "Provisionner et durcir un parc de VM par Ansible, puis y installer un cluster k3s à etcd embarqué"
  - "Piloter tout le contenu du cluster depuis Git avec Argo CD en app-of-apps"
  - "Exposer relay en HTTPS avec cert-manager et le superviser avec kube-prometheus-stack"
  - "Mettre en place et tester deux niveaux de sauvegarde : snapshots etcd et Velero vers un stockage S3"
  - "Documenter l'architecture et l'exploitation dans un dépôt présentable"
prerequisites:
  - "ansible/10-lab-role-durcissement"
  - "plateforme/05-kubernetes-ha-production"
  - "plateforme/06-multicluster-crossplane"
environment:
  name: "Ton poste + Multipass (Proxmox en option)"
  url: "https://canonical.com/multipass/install"
  note: "Gratuit. 16 Go de RAM recommandés (avec 8 Go, garde un seul agent). Prévois plusieurs sessions : la durée indiquée est un minimum. Un serveur Proxmox de récupération fait aussi l'affaire."
tasks:
  - title: "Créer le dépôt homelab et les quatre VM (k3s-server, k3s-agent1, k3s-agent2, backup)"
  - title: "Durcir les VM avec le rôle hardening et installer MinIO sur backup"
  - title: "Installer k3s (etcd embarqué, snapshots planifiés) par Ansible et récupérer le kubeconfig"
  - title: "Installer Argo CD et appliquer l'application racine"
  - title: "Faire synchroniser cert-manager, l'autorité de certification et kube-prometheus-stack"
  - title: "Livrer relay en GitOps : HTTPS, 3 réplicas, PDB, ServiceMonitor"
  - title: "Configurer Velero, sauvegarder relay et réussir une restauration dans un autre namespace"
  - title: "Rédiger le README : schéma, checklist d'exploitation, procédure de reconstruction"
sources:
  - title: "Monter son homelab"
    url: "https://www.stephane-robert.info/docs/homelab/"
    author: "Stéphane Robert"
  - title: "Proxmox VE : le parcours"
    url: "https://www.stephane-robert.info/docs/virtualiser/type1/proxmox/parcours/"
    author: "Stéphane Robert"
  - title: "k3s — Documentation"
    url: "https://docs.k3s.io/"
  - title: "Velero — Documentation"
    url: "https://velero.io/docs/"
  - title: "cert-manager — CA issuer"
    url: "https://cert-manager.io/docs/configuration/ca/"
videos:
  - title: "Homelab Kubernetes k3s (recherche)"
    url: "https://www.youtube.com/results?search_query=homelab+k3s+argocd+fran%C3%A7ais"
    lang: fr
  - title: "Homelab GitOps with k3s and Argo CD (search)"
    url: "https://www.youtube.com/results?search_query=homelab+k3s+argo+cd+gitops+cert-manager"
    lang: en
quiz:
  - q: "Tu supprimes le namespace relay. Argo CD le recrée en quelques secondes. À quoi sert encore Velero ?"
    options: ["À rien dans ce cas", "Aux données (volumes, bases) et aux objets créés hors de Git, que Git ne contient pas", "À accélérer Argo CD", "À sauvegarder les images de conteneurs"]
    answer: 1
    explain: "GitOps restaure les manifestes déclarés. Les données persistantes, les secrets générés dans le cluster et les objets créés par des operators ne sont pas dans Git : c'est le rôle de Velero."
  - q: "Pourquoi le stockage S3 des sauvegardes est-il sur une VM séparée et non dans le cluster ?"
    options: ["Pour des raisons de performance", "Une sauvegarde stockée dans le système qu'elle protège disparaît avec lui", "Velero refuse un MinIO dans le cluster", "Pour économiser de la RAM"]
    answer: 1
    explain: "Si le cluster est perdu, ses volumes aussi. La règle 3-2-1 (trois copies, deux supports, une hors site) commence par sortir la sauvegarde du périmètre protégé."
  - q: "kube-prometheus-stack n'affiche pas les métriques de relay alors que le ServiceMonitor existe. Cause la plus probable ?"
    options: ["relay n'expose pas /metrics", "Prometheus ne sélectionne que les ServiceMonitors portant le label de la release Helm, sauf si serviceMonitorSelectorNilUsesHelmValues vaut false", "Grafana est arrêté", "Le namespace n'a pas de quota"]
    answer: 1
    explain: "Par défaut, le chart configure Prometheus pour ne lire que les ServiceMonitors labellisés release=<nom>. Le réglage à false lui fait lire tous les ServiceMonitors."
---

## Contexte

C'est le projet qui clôt le parcours technique. Tu assembles ce que tu as appris dans un **homelab** reproductible, piloté par du code, que tu pourras montrer en entretien. Tout vit dans un nouveau dépôt GitHub public, `homelab`.

```text
                         Ton poste (control node)
          ansible-playbook ── kubectl ── git push ──▶ GitHub : homelab
                │                                       │
                │ SSH                                   │ pull (HTTPS)
   ┌────────────┼──────────────────────────────┐        │
   │  Réseau Multipass (ou bridge Proxmox)      │        │
   │                                            │        │
   │  ┌──────────────── cluster k3s ─────────────────────▼──────┐
   │  │ k3s-server  (control plane, etcd embarqué, snapshots)   │
   │  │   argocd ── app-of-apps ─┬─ cert-manager + CA homelab   │
   │  │                          ├─ kube-prometheus-stack       │
   │  │                          ├─ velero ──────────────┐      │
   │  │                          └─ relay (3 réplicas)   │      │
   │  │ k3s-agent1     k3s-agent2    Traefik :80/:443    │      │
   │  └──────────────────────────────────────────────────┼──────┘
   │                                                     │ S3
   │  backup : MinIO (bucket velero) ◀───────────────────┘
   └────────────────────────────────────────────┘
   Tous les nœuds : rôle hardening (SSH par clé, ufw, mises à jour, sysctl)
```

Arborescence cible du dépôt :

```text
homelab/
├── README.md
├── ansible/
│   ├── ansible.cfg  requirements.yml
│   ├── inventory/{hosts.yml,group_vars/}
│   ├── roles/hardening/            # repris du lab Ansible 10
│   └── playbooks/{site.yml,k3s.yml,minio.yml}
├── bootstrap/root-app.yaml         # l'application racine Argo CD
├── platform/                       # une Application Argo CD par composant
│   ├── cert-manager.yaml  issuers.yaml  monitoring.yaml  velero.yaml  relay.yaml
├── platform-config/issuers/ca.yaml
└── apps/relay/{deployment,service,ingress,pdb,servicemonitor}.yaml
```

> [!NOTE]
> Les versions des charts changent souvent. Partout où tu vois `<VERSION_...>`, récupère la version courante avec `helm search repo <chart>` et fixe-la : un homelab reproductible n'utilise jamais « la dernière ».

## Étape 1 — Dépôt et machines

```bash
mkdir -p ~/code/homelab && cd ~/code/homelab && git init -b main
mkdir -p ansible/{inventory/group_vars,playbooks,roles} bootstrap platform platform-config/issuers apps/relay
cp -r ~/code/devops-journey/ansible/roles/hardening ansible/roles/
cp ~/code/devops-journey/ansible/{ansible.cfg,cloud-init.yaml} ansible/
printf 'kubeconfig\n.vault_pass*\n*.retry\n' > .gitignore

multipass launch 24.04 --name k3s-server --cpus 2 --memory 4G --disk 20G --cloud-init ansible/cloud-init.yaml
for n in k3s-agent1 k3s-agent2; do
  multipass launch 24.04 --name "$n" --cpus 2 --memory 3G --disk 20G --cloud-init ansible/cloud-init.yaml
done
multipass launch 24.04 --name backup --cpus 1 --memory 1G --disk 20G --cloud-init ansible/cloud-init.yaml
multipass list
```

Inventaire (remplace les IP par celles de `multipass list`) :

```yaml
# ansible/inventory/hosts.yml
all:
  children:
    k3s_cluster:
      children:
        k3s_server:
          hosts:
            k3s-server: { ansible_host: 192.168.64.20 }
        k3s_agents:
          hosts:
            k3s-agent1: { ansible_host: 192.168.64.21 }
            k3s-agent2: { ansible_host: 192.168.64.22 }
    backup:
      hosts:
        backup: { ansible_host: 192.168.64.23 }
```

```yaml
# ansible/inventory/group_vars/all.yml
ansible_user: ansible
ansible_ssh_private_key_file: ~/.ssh/mechops_ansible
ansible_python_interpreter: /usr/bin/python3
hardening_ssh_group_members: [ubuntu]
hardening_sudo_nopasswd: true
```

```yaml
# ansible/inventory/group_vars/k3s_cluster.yml
hardening_firewall_allowed_tcp_ports: [22, 80, 443, 6443]
```

```yaml
# ansible/inventory/group_vars/backup.yml
hardening_firewall_allowed_tcp_ports: [22, 9000, 9001]
```

Proxmox en option : crée quatre VM Ubuntu à partir d'un template cloud-init (même utilisateur `ansible` et même clé), et seul l'inventaire change.

## Étape 2 — Durcissement et stockage de sauvegarde

Les identifiants MinIO sont des secrets : chiffre-les avec Ansible Vault.

```bash
cd ~/code/homelab/ansible
ansible-vault create --vault-id homelab@prompt inventory/group_vars/backup/vault.yml
#   vault_minio_root_user: velero-admin
#   vault_minio_root_password: <mot de passe long généré>
```

Déplace `group_vars/backup.yml` vers `group_vars/backup/vars.yml` pour que le dossier contienne les deux fichiers, puis écris le playbook MinIO :

```yaml
# ansible/playbooks/minio.yml
- name: Stockage S3 de sauvegarde
  hosts: backup
  become: true
  vars:
    minio_data: /srv/minio
  tasks:
    - name: Installer Docker
      ansible.builtin.apt:
        name: [docker.io, python3-docker]
        state: present
        update_cache: true

    - name: Créer le répertoire de données
      ansible.builtin.file:
        path: "{{ minio_data }}"
        state: directory
        mode: "0750"

    - name: Lancer MinIO
      community.docker.docker_container:
        name: minio
        image: quay.io/minio/minio:latest
        command: server /data --console-address :9001
        env:
          MINIO_ROOT_USER: "{{ vault_minio_root_user }}"
          MINIO_ROOT_PASSWORD: "{{ vault_minio_root_password }}"
        ports: ["9000:9000", "9001:9001"]
        volumes: ["{{ minio_data }}:/data"]
        restart_policy: unless-stopped
      no_log: true

    - name: Créer le bucket velero
      ansible.builtin.command: >-
        docker run --rm --network host
        -e MC_HOST_local=http://{{ vault_minio_root_user }}:{{ vault_minio_root_password }}@127.0.0.1:9000
        quay.io/minio/mc mb --ignore-existing local/velero
      register: mc
      changed_when: "'created successfully' in mc.stdout"
      retries: 5
      delay: 3
      until: mc.rc == 0
      no_log: true
```

> [!NOTE]
> La distribution des images communautaires de MinIO a évolué. Si l'image n'est plus disponible ou plus maintenue, remplace-la par une autre solution compatible S3 auto-hébergée (Garage, SeaweedFS) : seule l'URL du stockage change pour Velero.

```yaml
# ansible/playbooks/site.yml
- name: Durcir tout le parc
  hosts: all
  become: true
  roles:
    - hardening

- name: Stockage de sauvegarde
  ansible.builtin.import_playbook: minio.yml

- name: Cluster k3s
  ansible.builtin.import_playbook: k3s.yml
```

## Étape 3 — Le cluster k3s par Ansible

k3s se configure par un fichier `/etc/rancher/k3s/config.yaml`, lu par le binaire au démarrage. On l'active avec etcd embarqué (`cluster-init`) pour disposer des snapshots etcd.

```yaml
# ansible/playbooks/k3s.yml
- name: Ouvrir le trafic interne du cluster
  hosts: k3s_cluster
  become: true
  tasks:
    - name: Autoriser nœuds, pods et services
      community.general.ufw:
        rule: allow
        from_ip: "{{ item }}"
      loop:
        - "{{ ansible_facts['default_ipv4']['network'] }}/{{ ansible_facts['default_ipv4']['prefix'] }}"
        - 10.42.0.0/16     # pods (défaut k3s)
        - 10.43.0.0/16     # services (défaut k3s)

    - name: Créer le répertoire de configuration k3s
      ansible.builtin.file:
        path: /etc/rancher/k3s
        state: directory
        mode: "0755"

    - name: Télécharger le script d'installation
      ansible.builtin.get_url:
        url: https://get.k3s.io
        dest: /usr/local/bin/k3s-install.sh
        mode: "0755"

- name: Serveur k3s
  hosts: k3s_server
  become: true
  tasks:
    - name: Configurer le serveur
      ansible.builtin.copy:
        dest: /etc/rancher/k3s/config.yaml
        mode: "0600"
        content: |
          cluster-init: true
          write-kubeconfig-mode: "0600"
          tls-san:
            - {{ ansible_host }}
          etcd-snapshot-schedule-cron: "0 */6 * * *"
          etcd-snapshot-retention: 12

    - name: Installer k3s serveur
      ansible.builtin.command: /usr/local/bin/k3s-install.sh
      environment:
        INSTALL_K3S_CHANNEL: stable
      args:
        creates: /usr/local/bin/k3s

    - name: Attendre le jeton de jonction
      ansible.builtin.wait_for:
        path: /var/lib/rancher/k3s/server/node-token

    - name: Lire le jeton
      ansible.builtin.slurp:
        src: /var/lib/rancher/k3s/server/node-token
      register: k3s_token_raw
      no_log: true

    - name: Mémoriser le jeton
      ansible.builtin.set_fact:
        k3s_token: "{{ k3s_token_raw.content | b64decode | trim }}"
      no_log: true

    - name: Rapatrier le kubeconfig
      ansible.builtin.fetch:
        src: /etc/rancher/k3s/k3s.yaml
        dest: "{{ playbook_dir }}/../../kubeconfig"
        flat: true

    - name: Pointer le kubeconfig vers le serveur
      ansible.builtin.replace:
        path: "{{ playbook_dir }}/../../kubeconfig"
        regexp: "https://127.0.0.1:6443"
        replace: "https://{{ ansible_host }}:6443"
      delegate_to: localhost
      become: false

- name: Agents k3s
  hosts: k3s_agents
  become: true
  vars:
    k3s_server: "{{ groups['k3s_server'][0] }}"
  tasks:
    - name: Configurer l'agent
      ansible.builtin.copy:
        dest: /etc/rancher/k3s/config.yaml
        mode: "0600"
        content: |
          server: https://{{ hostvars[k3s_server]['ansible_host'] }}:6443
          token: {{ hostvars[k3s_server]['k3s_token'] }}
      no_log: true

    - name: Installer k3s agent
      ansible.builtin.command: /usr/local/bin/k3s-install.sh
      environment:
        INSTALL_K3S_CHANNEL: stable
        INSTALL_K3S_EXEC: agent
      args:
        creates: /usr/local/bin/k3s
```

```bash
ansible-galaxy collection install -r requirements.yml    # ansible.posix, community.general, community.docker
ansible-playbook playbooks/site.yml --vault-id homelab@prompt
cd ~/code/homelab && chmod 600 kubeconfig && export KUBECONFIG=$PWD/kubeconfig
kubectl get nodes -o wide          # trois nœuds Ready
```

## Étape 4 — Argo CD et l'application racine

```bash
kubectl create namespace argocd
kubectl apply -n argocd --server-side -f https://raw.githubusercontent.com/argoproj/argo-cd/stable/manifests/install.yaml
kubectl -n argocd rollout status deploy/argocd-server
kubectl -n argocd get secret argocd-initial-admin-secret -o jsonpath='{.data.password}' | base64 -d; echo
kubectl -n argocd port-forward svc/argocd-server 8443:443    # https://localhost:8443, utilisateur admin
```

L'application racine surveille le dossier `platform/` : chaque fichier qui y est ajouté devient une Application.

```yaml
# bootstrap/root-app.yaml
apiVersion: argoproj.io/v1alpha1
kind: Application
metadata:
  name: root
  namespace: argocd
spec:
  project: default
  source:
    repoURL: https://github.com/<pseudo>/homelab.git
    targetRevision: main
    path: platform
  destination:
    server: https://kubernetes.default.svc
    namespace: argocd
  syncPolicy:
    automated:
      prune: true
      selfHeal: true
```

## Étape 5 — Socle : certificats et supervision

```yaml
# platform/cert-manager.yaml
apiVersion: argoproj.io/v1alpha1
kind: Application
metadata:
  name: cert-manager
  namespace: argocd
  annotations:
    argocd.argoproj.io/sync-wave: "-2"
spec:
  project: default
  source:
    repoURL: https://charts.jetstack.io
    chart: cert-manager
    targetRevision: "<VERSION_CERT_MANAGER>"
    helm:
      valuesObject:
        crds:
          enabled: true
  destination:
    server: https://kubernetes.default.svc
    namespace: cert-manager
  syncPolicy:
    automated: { prune: true, selfHeal: true }
    syncOptions: [CreateNamespace=true, ServerSideApply=true]
```

Une autorité de certification propre au homelab, signée par elle-même, qui délivre ensuite tous les certificats :

```yaml
# platform-config/issuers/ca.yaml
apiVersion: cert-manager.io/v1
kind: ClusterIssuer
metadata:
  name: selfsigned
spec:
  selfSigned: {}
---
apiVersion: cert-manager.io/v1
kind: Certificate
metadata:
  name: homelab-ca
  namespace: cert-manager
spec:
  isCA: true
  commonName: homelab-ca
  secretName: homelab-ca
  duration: 87600h
  privateKey:
    algorithm: ECDSA
    size: 256
  issuerRef:
    name: selfsigned
    kind: ClusterIssuer
    group: cert-manager.io
---
apiVersion: cert-manager.io/v1
kind: ClusterIssuer
metadata:
  name: homelab-ca
spec:
  ca:
    secretName: homelab-ca
```

```yaml
# platform/issuers.yaml
apiVersion: argoproj.io/v1alpha1
kind: Application
metadata:
  name: issuers
  namespace: argocd
  annotations:
    argocd.argoproj.io/sync-wave: "-1"
spec:
  project: default
  source:
    repoURL: https://github.com/<pseudo>/homelab.git
    targetRevision: main
    path: platform-config/issuers
  destination:
    server: https://kubernetes.default.svc
    namespace: cert-manager
  syncPolicy:
    automated: { prune: true, selfHeal: true }
    syncOptions: [SkipDryRunOnMissingResource=true]
    retry:
      limit: 10
      backoff: { duration: 15s, factor: 2, maxDuration: 5m }
```

La supervision, réglée pour k3s (certains composants du control plane ne sont pas exposés séparément) :

```yaml
# platform/monitoring.yaml
apiVersion: argoproj.io/v1alpha1
kind: Application
metadata:
  name: monitoring
  namespace: argocd
spec:
  project: default
  source:
    repoURL: https://prometheus-community.github.io/helm-charts
    chart: kube-prometheus-stack
    targetRevision: "<VERSION_KPS>"
    helm:
      valuesObject:
        kubeControllerManager: { enabled: false }
        kubeScheduler: { enabled: false }
        kubeProxy: { enabled: false }
        kubeEtcd: { enabled: false }
        prometheus:
          prometheusSpec:
            retention: 3d
            serviceMonitorSelectorNilUsesHelmValues: false
            resources:
              requests: { cpu: 200m, memory: 512Mi }
        grafana:
          ingress:
            enabled: true
            hosts: ["grafana.<IP_SERVER>.sslip.io"]
  destination:
    server: https://kubernetes.default.svc
    namespace: monitoring
  syncPolicy:
    automated: { prune: true, selfHeal: true }
    syncOptions: [CreateNamespace=true, ServerSideApply=true]
```

`sslip.io` est un DNS public gratuit qui résout `n'importe-quoi.192.168.64.20.sslip.io` vers `192.168.64.20` : pas de DNS à installer. Si ta box bloque les réponses en IP privée, ajoute les noms dans `/etc/hosts`.

```bash
git add . && git commit -m "homelab: ansible, k3s, argo cd root, platform" && git push -u origin main
kubectl apply -f bootstrap/root-app.yaml
kubectl -n argocd get applications -w
```

## Étape 6 — relay en GitOps

```yaml
# apps/relay/deployment.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: relay
  labels: { app.kubernetes.io/name: relay }
spec:
  replicas: 3
  selector:
    matchLabels: { app.kubernetes.io/name: relay }
  template:
    metadata:
      labels: { app.kubernetes.io/name: relay }
    spec:
      topologySpreadConstraints:
        - maxSkew: 1
          topologyKey: kubernetes.io/hostname
          whenUnsatisfiable: ScheduleAnyway
          labelSelector:
            matchLabels: { app.kubernetes.io/name: relay }
      securityContext:
        runAsNonRoot: true
        seccompProfile: { type: RuntimeDefault }
      containers:
        - name: relay
          image: ghcr.io/<pseudo>/relay:<TAG>
          ports: [{ name: http, containerPort: 8080 }]
          env:
            - { name: APP_VERSION, value: "<TAG>" }
            - { name: LOG_LEVEL, value: INFO }
          readinessProbe:
            httpGet: { path: /readyz, port: http }
          livenessProbe:
            httpGet: { path: /healthz, port: http }
          resources:
            requests: { cpu: 50m, memory: 64Mi }
            limits: { memory: 128Mi }
          securityContext:
            allowPrivilegeEscalation: false
            readOnlyRootFilesystem: true
            capabilities: { drop: [ALL] }
```

```yaml
# apps/relay/service.yaml
apiVersion: v1
kind: Service
metadata:
  name: relay
  labels: { app.kubernetes.io/name: relay }
spec:
  selector: { app.kubernetes.io/name: relay }
  ports: [{ name: http, port: 8080, targetPort: http }]
---
# apps/relay/pdb.yaml
apiVersion: policy/v1
kind: PodDisruptionBudget
metadata:
  name: relay
spec:
  maxUnavailable: 1
  selector:
    matchLabels: { app.kubernetes.io/name: relay }
```

```yaml
# apps/relay/ingress.yaml
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: relay
  annotations:
    cert-manager.io/cluster-issuer: homelab-ca
spec:
  tls:
    - hosts: ["relay.<IP_SERVER>.sslip.io"]
      secretName: relay-tls
  rules:
    - host: relay.<IP_SERVER>.sslip.io
      http:
        paths:
          - path: /
            pathType: Prefix
            backend:
              service: { name: relay, port: { name: http } }
---
# apps/relay/servicemonitor.yaml
apiVersion: monitoring.coreos.com/v1
kind: ServiceMonitor
metadata:
  name: relay
spec:
  selector:
    matchLabels: { app.kubernetes.io/name: relay }
  endpoints:
    - port: http
      path: /metrics
      interval: 30s
```

```yaml
# platform/relay.yaml
apiVersion: argoproj.io/v1alpha1
kind: Application
metadata:
  name: relay
  namespace: argocd
  annotations:
    argocd.argoproj.io/sync-wave: "1"
spec:
  project: default
  source:
    repoURL: https://github.com/<pseudo>/homelab.git
    targetRevision: main
    path: apps/relay
  destination:
    server: https://kubernetes.default.svc
    namespace: relay
  syncPolicy:
    automated: { prune: true, selfHeal: true }
    syncOptions: [CreateNamespace=true, SkipDryRunOnMissingResource=true]
    retry:
      limit: 10
      backoff: { duration: 15s, factor: 2, maxDuration: 5m }
```

L'image `ghcr.io/<pseudo>/relay` vient de ta piste CI/CD ; le paquet GHCR doit être public (ou ajoute un `imagePullSecret`). Pousse, puis observe Argo CD synchroniser.

## Étape 7 — Sauvegardes

**Niveau 1, etcd** : k3s prend déjà un snapshot toutes les six heures. Force un snapshot et liste-les :

```bash
multipass exec k3s-server -- sudo k3s etcd-snapshot save --name avant-velero
multipass exec k3s-server -- sudo k3s etcd-snapshot ls
```

Ces snapshots sont sur le disque du serveur : en option, k3s sait les envoyer vers S3 (options `etcd-s3-*` du fichier de configuration), donc vers ton MinIO.

**Niveau 2, Velero** : crée le secret hors de Git (il contient des identifiants), puis l'Application.

```bash
cat > /tmp/velero-cloud <<'EOF'
[default]
aws_access_key_id=<vault_minio_root_user>
aws_secret_access_key=<vault_minio_root_password>
EOF
kubectl create namespace velero
kubectl -n velero create secret generic velero-minio --from-file=cloud=/tmp/velero-cloud
rm /tmp/velero-cloud
```

```yaml
# platform/velero.yaml
apiVersion: argoproj.io/v1alpha1
kind: Application
metadata:
  name: velero
  namespace: argocd
spec:
  project: default
  source:
    repoURL: https://vmware-tanzu.github.io/helm-charts
    chart: velero
    targetRevision: "<VERSION_VELERO_CHART>"
    helm:
      valuesObject:
        credentials:
          useSecret: true
          existingSecret: velero-minio
        snapshotsEnabled: false
        deployNodeAgent: true
        initContainers:
          - name: velero-plugin-for-aws
            image: velero/velero-plugin-for-aws:<VERSION_PLUGIN_COMPATIBLE>
            volumeMounts:
              - { mountPath: /target, name: plugins }
        configuration:
          backupStorageLocation:
            - name: default
              provider: aws
              bucket: velero
              config:
                region: minio
                s3ForcePathStyle: "true"
                s3Url: http://<IP_BACKUP>:9000
        schedules:
          relay-quotidien:
            schedule: "0 3 * * *"
            template:
              ttl: 168h
              includedNamespaces: [relay]
  destination:
    server: https://kubernetes.default.svc
    namespace: velero
  syncPolicy:
    automated: { prune: true, selfHeal: true }
    syncOptions: [ServerSideApply=true]
```

Commit et pousse ce fichier : Argo CD installe Velero. Puis, avec le CLI `velero` installé sur ton poste :

```bash
velero backup-location get                      # PHASE Available
velero backup create relay-test --include-namespaces relay --wait
velero restore create relay-restore-test --from-backup relay-test \
  --namespace-mappings relay:relay-restore --wait
kubectl -n relay-restore get deploy,svc,pdb
```

La restauration dans un autre namespace prouve que la sauvegarde est exploitable, sans perturber le relay de production (qu'Argo CD ignore, puisque `relay-restore` n'est pas dans Git). Supprime ensuite ce namespace.

## Étape 8 — Documenter

Le README est ce qu'un recruteur lira en premier. Structure conseillée :

```text
## Homelab
Schéma d'architecture (colle le schéma ASCII du début de ce lab, adapté)
## Composants et versions        (tableau : composant, version, rôle)
## Reconstruire de zéro          (commandes de l'étape 1 à 7, dans l'ordre)
## Exploitation                  (accès Grafana, Argo CD, mise à jour de relay par PR)
## Sauvegarde et restauration    (etcd et Velero, date du dernier test de restauration)
## Checklist
- [ ] SSH par clé uniquement, root refusé, ufw actif sur les 4 VM
- [ ] 3 nœuds Ready, snapshots etcd planifiés
- [ ] Argo CD : toutes les Applications Synced et Healthy
- [ ] https://relay.<IP>.sslip.io répond avec un certificat émis par homelab-ca
- [ ] Métriques relay visibles dans Grafana
- [ ] Sauvegarde Velero quotidienne, restauration testée le <date>
- [ ] Aucun secret en clair dans le dépôt
## Limites connues et prochaines étapes
```

## Vérification

```bash
cd ~/code/homelab && export KUBECONFIG=$PWD/kubeconfig
kubectl get nodes                                         # 3 Ready
kubectl -n argocd get applications                        # Synced / Healthy partout
kubectl -n relay get pods -o wide                         # 3 pods répartis sur plusieurs nœuds
kubectl -n relay get certificate relay-tls                # READY True
kubectl -n cert-manager get secret homelab-ca -o jsonpath='{.data.ca\.crt}' | base64 -d > /tmp/homelab-ca.crt
curl --cacert /tmp/homelab-ca.crt https://relay.<IP_SERVER>.sslip.io/          # JSON de relay, TLS valide
kubectl -n monitoring exec sts/prometheus-monitoring-kube-prometheus-prometheus -c prometheus -- \
  wget -qO- 'http://localhost:9090/api/v1/query?query=up{service="relay"}'   # valeurs à 1
velero backup get                                         # relay-test Completed
ansible-playbook -i ansible/inventory/hosts.yml ansible/playbooks/site.yml --vault-id homelab@prompt | grep -E "changed=[1-9]" || echo "IDEMPOTENT"
```

<details>
<summary>Dépannage : les agents ne rejoignent pas le cluster</summary>

1. Sur un agent : `sudo journalctl -u k3s-agent -n 50 --no-pager`.
2. `failed to get CA certs` ou délai : le port 6443 n'est pas joignable, vérifie `sudo ufw status` sur le serveur et la règle « Autoriser nœuds, pods et services ».
3. Pods qui ne se parlent pas entre nœuds : le trafic VXLAN de flannel (UDP 8472) est couvert par la règle sur le sous-réseau des nœuds ; vérifie que le préfixe calculé correspond bien à ton réseau Multipass.

</details>

<details>
<summary>Dépannage : Applications Argo CD bloquées en OutOfSync ou Degraded</summary>

1. `kubectl -n argocd describe application <nom>` : le message de la condition donne la cause.
2. `no matches for kind ClusterIssuer` : cert-manager n'avait pas fini d'installer ses CRD ; la politique `retry` relance, patiente une minute.
3. Erreurs de taille d'annotation sur les CRD de kube-prometheus-stack : vérifie `ServerSideApply=true`.
4. Pods relay en `ImagePullBackOff` : paquet GHCR privé ou tag inexistant.

</details>

<details>
<summary>Dépannage : Velero indique le stockage Unavailable</summary>

`velero backup-location get` puis `kubectl -n velero logs deploy/velero`. Causes : `s3Url` sans `http://`, bucket non créé (relance `minio.yml`), identifiants faux dans le secret (le fichier doit contenir la section `[default]`), port 9000 fermé par ufw sur `backup`. Teste depuis un pod : `kubectl run -it --rm s3test --image=curlimages/curl -- curl -I http://<IP_BACKUP>:9000/minio/health/live`.

</details>

## Pour aller plus loin

- Passe à trois serveurs k3s (etcd à 3 membres) et teste la perte d'un serveur ; réalise une restauration complète depuis un snapshot etcd sur des VM neuves.
- Ajoute CloudNativePG pour donner une base à relay (`DATABASE_URL`), avec sauvegardes vers MinIO, et rejoue la restauration Velero avec des données.
- Chiffre les secrets du dépôt avec SOPS et age, et fais-les déchiffrer par Argo CD.
- Lance un game day : `PodChaos` sur relay et drain d'un agent pendant un test de charge, en observant les SLO dans Grafana.
- Publie le dépôt, épingle-le sur ton profil GitHub et présente-le en entretien en cinq minutes, schéma à l'appui.
