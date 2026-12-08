---
title: "Lab — Auditer et durcir une VM avec Lynis"
description: "Auditer une VM Ubuntu jetable avec Lynis, lire l'indice de durcissement et les constats, corriger les principaux écarts avec un playbook Ansible, puis relancer l'audit pour mesurer le progrès."
track: devsecops
order: 3
kind: lab
level: intermediaire
duration: 90
objectives:
  - "Lancer un audit Lynis et interpréter l'indice de durcissement"
  - "Extraire et prioriser les avertissements et suggestions du rapport"
  - "Corriger les principaux constats de façon reproductible avec Ansible"
  - "Comparer deux audits pour prouver l'amélioration"
prerequisites:
  - devsecops/02-durcissement-linux
environment:
  name: "VM Ubuntu jetable avec Multipass (ou Vagrant, ou une VM locale)"
  url: "https://multipass.run/"
  note: "Gratuit. Travaille uniquement sur une VM qui t'appartient et que tu peux détruire : certaines corrections modifient SSH et le noyau."
tasks:
  - title: "Créer une VM Ubuntu jetable et y installer Lynis"
  - title: "Lancer un premier audit et noter l'indice de durcissement"
  - title: "Extraire les warnings et suggestions et en choisir dix à corriger"
  - title: "Écrire un playbook Ansible qui applique les corrections"
  - title: "Relancer l'audit et comparer les deux rapports"
  - title: "Versionner le playbook et le comparatif dans devops-journey"
quiz:
  - q: "Que représente l'indice de durcissement (hardening index) de Lynis ?"
    options: ["Un pourcentage de conformité CIS certifié", "Un indicateur interne à Lynis, utile pour suivre une progression sur une même machine, pas un score de conformité officiel", "Le nombre de vulnérabilités CVE", "La note ANSSI de la machine"]
    answer: 1
    explain: "L'indice résume les tests réussis selon la pondération de Lynis. Il est parfait pour comparer avant/après, mais ne vaut pas certificat de conformité à un référentiel."
  - q: "Pourquoi corriger par un playbook plutôt qu'à la main dans la VM ?"
    options: ["Ansible est plus rapide que le shell", "Les corrections deviennent reproductibles, relisables, versionnées et applicables à tout le parc ; un second passage ne change rien (idempotence)", "Lynis ne détecte que les corrections Ansible", "C'est obligatoire pour l'ANSSI"]
    answer: 1
    explain: "Un durcissement manuel se perd au prochain serveur. Le code documente aussi les exceptions et se teste en CI."
  - q: "Lynis suggère de désactiver le module usb-storage sur un serveur cloud. Quelle est la bonne attitude ?"
    options: ["Ignorer toutes les suggestions", "Évaluer la pertinence selon le contexte, appliquer si sans impact, sinon documenter l'exception", "Appliquer aveuglément toutes les suggestions", "Désinstaller Lynis"]
    answer: 1
    explain: "Chaque constat s'évalue au regard du rôle de la machine. Une exception assumée et documentée vaut mieux qu'une correction qui casse un usage."
sources:
  - title: "Parcours durcissement"
    url: "https://www.stephane-robert.info/docs/securiser/durcissement/parcours/"
    author: "Stéphane Robert"
  - title: "Lynis — CISOfy"
    url: "https://cisofy.com/lynis/"
  - title: "Lynis — dépôt officiel"
    url: "https://github.com/CISOfy/lynis"
  - title: "CIS Benchmarks"
    url: "https://www.cisecurity.org/cis-benchmarks"
videos:
  - title: "Lynis audit sécurité Linux (recherche)"
    url: "https://www.youtube.com/results?search_query=lynis+audit+s%C3%A9curit%C3%A9+linux"
    lang: fr
  - title: "Lynis security audit (search)"
    url: "https://www.youtube.com/results?search_query=lynis+linux+security+audit+tutorial"
    lang: en
---

## Contexte

Tu as vu les principes du durcissement. Il est temps de les **mesurer**. Lynis est un outil d'audit open source (GPLv3) écrit en shell : il ne nécessite aucune dépendance, ne modifie rien, et passe en revue plusieurs centaines de contrôles (noyau, SSH, comptes, journalisation, pare-feu, paquets...). Il produit un **indice de durcissement** sur 100 et une liste de constats avec un identifiant de test.

Ton plan : auditer, prioriser, corriger en code, réauditer.

> [!CAUTION]
> Fais ce lab uniquement sur une VM créée pour l'occasion. Les corrections touchent SSH, le noyau et les comptes : ne les applique jamais à une machine que tu n'administres pas ou que tu ne peux pas reconstruire.

## Étape 1 — Créer la VM et installer Lynis

Avec Multipass (Linux, macOS, Windows) :

```bash
multipass launch 24.04 --name hardening --cpus 2 --memory 2G --disk 10G
multipass shell hardening
```

> [!TIP]
> Sans Multipass, n'importe quelle VM Ubuntu fait l'affaire : `vagrant init bento/ubuntu-24.04 && vagrant up && vagrant ssh`, ou une VM VirtualBox. Évite les conteneurs Docker : beaucoup de contrôles (noyau, services) n'y ont pas de sens.

Dans la VM, récupère la version à jour de Lynis depuis le dépôt officiel (le paquet de la distribution est souvent en retard) :

```bash
sudo apt update && sudo apt install -y git
git clone --depth 1 https://github.com/CISOfy/lynis.git ~/lynis
cd ~/lynis && sudo chown -R 0:0 . && ./lynis --version 2>/dev/null || sudo ./lynis show version
```

Lynis exige que ses fichiers appartiennent à root quand on le lance avec `sudo` : c'est le rôle du `chown`.

## Étape 2 — Premier audit

```bash
cd ~/lynis
sudo ./lynis audit system --quick 2>&1 | tee ~/audit-before.txt
sudo cp /var/log/lynis-report.dat ~/report-before.dat
sudo chown "$USER" ~/report-before.dat
grep '^hardening_index=' ~/report-before.dat
```

Sur une Ubuntu cloud neuve, l'indice se situe généralement autour de 60 à 65. Note-le.

La sortie à l'écran est longue. Le fichier `report.dat` est plus exploitable : une ligne `clé=valeur` par information.

```bash
# Avertissements : à traiter en priorité
grep '^warning\[\]=' ~/report-before.dat
# Suggestions : identifiant de test | description | détail | solution
grep '^suggestion\[\]=' ~/report-before.dat | cut -d= -f2 | cut -d'|' -f1,2 | sort | head -50
grep -c '^suggestion\[\]=' ~/report-before.dat
```

Pour obtenir l'explication d'un contrôle :

```bash
sudo ./lynis show details SSH-7408
```

## Étape 3 — Prioriser

Ne cherche pas à tout corriger. Classe les constats en trois groupes :

| Groupe | Exemples d'identifiants typiques | Décision |
|---|---|---|
| Fort impact, faible risque | `SSH-7408` (options SSH), `KRNL-6000` (sysctl), `ACCT-9628` (auditd), `AUTH-9328` (umask), `BANN-7126` (bannière) | Corriger |
| Utile selon le contexte | `USB-1000` (stockage USB), `HRDN-7222` (compilateurs), `FINT-4350` (intégrité des fichiers, AIDE) | Évaluer |
| Non pertinent ici | Partitionnement séparé de `/tmp` sur une VM jetable, antivirus | Documenter l'exception |

Les identifiants exacts dépendent de la version de Lynis et de la distribution : pars de **ton** rapport. Choisis une dizaine de constats du premier groupe.

## Étape 4 — Corriger en code avec Ansible

Si tu as écrit un rôle de durcissement dans la piste Ansible, applique-le ici. Sinon, voici un playbook autonome qui couvre les constats les plus fréquents. On l'exécute directement dans la VM, en connexion locale.

```bash
sudo apt install -y ansible
mkdir -p ~/hardening && cd ~/hardening
```

```yaml
# ~/hardening/hardening.yml
- name: Durcissement de base (lab Lynis)
  hosts: localhost
  connection: local
  become: true
  vars:
    sysctl_hardening:
      kernel.kptr_restrict: 2
      kernel.dmesg_restrict: 1
      kernel.yama.ptrace_scope: 1
      kernel.sysrq: 0
      fs.suid_dumpable: 0
      fs.protected_fifos: 2
      net.ipv4.conf.all.accept_redirects: 0
      net.ipv4.conf.default.accept_redirects: 0
      net.ipv4.conf.all.send_redirects: 0
      net.ipv4.conf.all.log_martians: 1
      net.ipv4.conf.default.log_martians: 1
      net.ipv4.conf.all.rp_filter: 1
      net.ipv6.conf.all.accept_redirects: 0
      net.ipv6.conf.default.accept_redirects: 0

  tasks:
    - name: Paquets de sécurité et d'audit
      ansible.builtin.apt:
        name: [auditd, acct, sysstat, libpam-tmpdir, apt-listchanges, debsums, unattended-upgrades]
        state: present
        update_cache: true

    - name: Services d'audit et de comptabilité actifs
      ansible.builtin.service:
        name: "{{ item }}"
        state: started
        enabled: true
      loop: [auditd, acct, sysstat]

    - name: Paramètres noyau durcis
      ansible.posix.sysctl:
        name: "{{ item.key }}"
        value: "{{ item.value }}"
        sysctl_file: /etc/sysctl.d/90-hardening.conf
        reload: true
      loop: "{{ sysctl_hardening | dict2items }}"

    - name: Configuration SSH durcie
      ansible.builtin.copy:
        dest: /etc/ssh/sshd_config.d/50-hardening.conf
        mode: "0644"
        content: |
          PermitRootLogin no
          PasswordAuthentication no
          MaxAuthTries 3
          MaxSessions 2
          LogLevel VERBOSE
          X11Forwarding no
          AllowTcpForwarding no
          AllowAgentForwarding no
          TCPKeepAlive no
          ClientAliveCountMax 2
        validate: /usr/sbin/sshd -t -f %s
      notify: Recharger ssh

    - name: Règles auditd de base
      ansible.builtin.copy:
        dest: /etc/audit/rules.d/50-hardening.rules
        mode: "0640"
        content: |
          -w /etc/passwd -p wa -k identity
          -w /etc/shadow -p wa -k identity
          -w /etc/group -p wa -k identity
          -w /etc/sudoers -p wa -k privilege
          -w /etc/sudoers.d/ -p wa -k privilege
          -w /etc/ssh/sshd_config -p wa -k sshd
      notify: Recharger auditd

    - name: umask plus strict par défaut
      ansible.builtin.lineinfile:
        path: /etc/login.defs
        regexp: '^UMASK'
        line: 'UMASK 027'

    - name: Durée de vie maximale des mots de passe
      ansible.builtin.lineinfile:
        path: /etc/login.defs
        regexp: '^PASS_MAX_DAYS'
        line: 'PASS_MAX_DAYS 365'

    - name: Bannière légale
      ansible.builtin.copy:
        dest: "{{ item }}"
        mode: "0644"
        content: "Accès réservé aux personnes autorisées. Les connexions sont journalisées.\n"
      loop: [/etc/issue, /etc/issue.net]

    - name: Désactiver les core dumps
      ansible.builtin.copy:
        dest: /etc/security/limits.d/90-nocore.conf
        mode: "0644"
        content: "* hard core 0\n"

    - name: Désactiver le stockage USB (exception possible, à documenter)
      ansible.builtin.copy:
        dest: /etc/modprobe.d/disable-usb-storage.conf
        mode: "0644"
        content: "install usb-storage /bin/true\n"

  handlers:
    - name: Recharger ssh
      ansible.builtin.service:
        name: ssh
        state: reloaded
    - name: Recharger auditd
      ansible.builtin.command: augenrules --load
      changed_when: true
```

> [!WARNING]
> Avant de l'appliquer, vérifie que tu te connectes bien par clé : `multipass shell` utilise une clé injectée par Multipass, donc `PasswordAuthentication no` ne te bloque pas. Sur une autre VM, garde une session ouverte et teste une seconde connexion après coup.

```bash
ansible-galaxy collection install ansible.posix
ansible-playbook -i localhost, hardening.yml --check --diff   # simulation
ansible-playbook -i localhost, hardening.yml
ansible-playbook -i localhost, hardening.yml                  # second passage : changed=0 attendu (hors handler)
```

## Étape 5 — Réauditer et comparer

```bash
cd ~/lynis
sudo ./lynis audit system --quick > ~/audit-after.txt 2>&1
sudo cp /var/log/lynis-report.dat ~/report-after.dat && sudo chown "$USER" ~/report-after.dat

grep '^hardening_index=' ~/report-before.dat ~/report-after.dat

# Suggestions résolues et nouvelles
diff <(grep '^suggestion\[\]=' ~/report-before.dat | cut -d'|' -f1 | sort -u) \
     <(grep '^suggestion\[\]=' ~/report-after.dat  | cut -d'|' -f1 | sort -u)
```

Les lignes précédées de `<` sont les constats corrigés. Un gain de 10 à 15 points est courant avec ce playbook.

## Vérification

```bash
grep '^hardening_index=' ~/report-after.dat          # supérieur à la valeur initiale
systemctl is-active auditd acct sysstat              # active ×3
sysctl kernel.kptr_restrict net.ipv4.conf.all.accept_redirects   # 2 et 0
sudo sshd -T | grep -E 'permitrootlogin|passwordauthentication|maxauthtries'
sudo auditctl -l | grep -c identity                  # 3
```

Rapatrie le playbook et un résumé dans ton dépôt, depuis ton poste :

```bash
mkdir -p ~/code/devops-journey/devsecops/lynis
multipass transfer hardening:/home/ubuntu/hardening/hardening.yml ~/code/devops-journey/devsecops/lynis/
multipass exec hardening -- bash -c "grep '^hardening_index=' ~/report-before.dat ~/report-after.dat" \
  > ~/code/devops-journey/devsecops/lynis/resultats.txt
cd ~/code/devops-journey && git add devsecops/lynis && git commit -m "sec: lynis audit and ansible hardening" && git push
```

> [!NOTE]
> Ne publie pas les rapports Lynis complets d'une vraie machine : ils décrivent précisément ses faiblesses. Pour une VM jetable, l'indice suffit.

<details>
<summary>Dépannage : « Lynis must be run as root » ou erreur de propriétaire des fichiers</summary>

Lance Lynis avec `sudo` depuis son dossier, après `sudo chown -R 0:0 ~/lynis`. Si tu préfères ne pas changer la propriété, utilise le paquet de la distribution (`sudo apt install lynis`, puis `sudo lynis audit system`), en sachant qu'il est parfois ancien.

</details>

<details>
<summary>Dépannage : le module ansible.posix.sysctl est introuvable</summary>

La collection n'est pas installée avec le paquet `ansible` minimal de certaines distributions. Lance `ansible-galaxy collection install ansible.posix`, ou installe Ansible via `pipx install ansible` qui embarque les collections courantes.

</details>

<details>
<summary>Solution : documenter les exceptions</summary>

Lynis permet d'ignorer des tests de manière explicite dans un profil personnalisé, ce qui rend l'exception visible et versionnée :

```bash
sudo mkdir -p /etc/lynis
sudo tee /etc/lynis/custom.prf >/dev/null <<'EOF'
# Exception : VM de lab sans partition /tmp séparée (décision du 2026-03-04)
skip-test=FILE-6310
EOF
```

Relance l'audit : le test apparaît comme ignoré. Avec la version clonée depuis Git, Lynis cherche aussi `custom.prf` dans son propre dossier ; `sudo ./lynis show profiles` indique les profils réellement chargés. Associe toujours à une exception un commentaire, une date et un responsable.

</details>

## Pour aller plus loin

- Compare avec **OpenSCAP** et le profil CIS de ta distribution (`oscap xccdf eval`), qui produit un rapport HTML par recommandation.
- Fais tourner le playbook en CI contre une VM éphémère et fais échouer le pipeline si l'indice baisse.
- Ajoute AIDE (contrôle d'intégrité des fichiers) et fail2ban, puis mesure l'effet sur l'indice.
- Nettoyage : `multipass delete --purge hardening`.
