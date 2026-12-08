---
title: "Lab — PostgreSQL en StatefulSet, relay connecté et sauvegardes planifiées"
description: "Déployer PostgreSQL en StatefulSet avec Service headless et PVC, y connecter relay via un Secret DATABASE_URL, prouver la persistance en tuant le pod, puis sauvegarder avec un CronJob pg_dump et restaurer."
track: kubernetes
order: 13
kind: lab
level: avance
duration: 100
objectives:
  - "Déployer une base PostgreSQL en StatefulSet avec Service headless et volumeClaimTemplates"
  - "Injecter les identifiants par Secrets et connecter relay via DATABASE_URL"
  - "Démontrer que les données survivent à la suppression du pod"
  - "Planifier une sauvegarde pg_dump avec rétention, puis valider une restauration"
prerequisites:
  - kubernetes/06-lab-deployer-relay
  - kubernetes/12-workloads
environment:
  name: "Cluster kind `mechops` du lab 02"
  url: "https://killercoda.com/playgrounds/scenario/kubernetes"
  note: "Gratuit. kind fournit la StorageClass standard (local-path). Sur Killercoda, installe d'abord local-path-provisioner (une ligne kubectl apply depuis le dépôt rancher/local-path-provisioner)."
tasks:
  - title: "Créer les Secrets postgres-auth et relay-db sans les écrire dans Git"
  - title: "Déployer le Service headless et le StatefulSet postgres (1 réplica, PVC 1Gi)"
  - title: "Vérifier le PVC data-postgres-0 Bound et se connecter avec psql"
  - title: "Connecter relay via DATABASE_URL et créer des notes par l'API"
  - title: "Supprimer postgres-0 et prouver que les notes ont survécu"
  - title: "Créer le CronJob de sauvegarde pg_dump avec rétention et le déclencher"
  - title: "Restaurer la sauvegarde dans une base de test et comparer"
quiz:
  - q: "Pourquoi définir PGDATA sur un sous-dossier du point de montage ?"
    options: ["Pour la performance", "Parce qu'initdb refuse un dossier non vide, et certains volumes contiennent déjà un dossier lost+found à leur racine", "Parce que PostgreSQL l'exige toujours", "Pour le chiffrement"]
    answer: 1
    explain: "Sur un disque bloc formaté en ext4, la racine contient lost+found. initdb échouerait. Un sous-dossier dédié évite ce piège quel que soit le provisionneur."
  - q: "Après la suppression de postgres-0, pourquoi relay renvoie-t-il des 503 sur /readyz pendant quelques secondes sans être redémarré ?"
    options: ["Parce que la liveness échoue", "Parce que /readyz vérifie la base : les pods relay sont retirés du Service le temps que la base revienne, puis réintégrés", "Parce que le Secret a changé", "C'est un bug"]
    answer: 1
    explain: "C'est exactement le rôle de la readiness : une dépendance indisponible retire le pod du trafic sans le tuer. Si /healthz vérifiait aussi la base, les pods relay seraient redémarrés inutilement."
  - q: "Pourquoi les pods du CronJob de sauvegarde se retrouvent-ils tous sur le même nœud ?"
    options: ["Hasard", "Le PV local-path porte une affinité de nœud : tout pod qui monte ce PVC est planifié sur le nœud où le dossier existe", "Le CronJob l'impose", "À cause de la taint du control plane"]
    answer: 1
    explain: "Un volume local n'existe que sur un nœud. Le PV porte une nodeAffinity que le scheduler respecte. Avec un stockage réseau (EBS, Ceph), ce ne serait pas le cas."
sources:
  - title: "Kubernetes : opérer un cluster"
    url: "https://www.stephane-robert.info/docs/conteneurs/orchestrateurs/kubernetes/operer/"
    author: "Stéphane Robert"
  - title: "Kubernetes Docs — StatefulSet Basics (tutoriel)"
    url: "https://kubernetes.io/docs/tutorials/stateful-application/basic-stateful-set/"
  - title: "Image officielle postgres — variables d'environnement"
    url: "https://hub.docker.com/_/postgres"
  - title: "PostgreSQL — pg_dump"
    url: "https://www.postgresql.org/docs/current/app-pgdump.html"
videos:
  - title: "PostgreSQL sur Kubernetes (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+postgresql+kubernetes+statefulset"
    channel: "Xavki"
    lang: fr
  - title: "Kubernetes StatefulSet database tutorial (search)"
    url: "https://www.youtube.com/results?search_query=kubernetes+statefulset+postgres+tutorial"
    lang: en
---

## Contexte

Jusqu'ici, `relay` garde ses notes en mémoire : chaque redémarrage de pod les efface, et chaque réplica a les siennes. Tu vas lui donner une vraie base PostgreSQL dans le cluster, puis traiter les deux questions qu'un Ops se pose toujours : **la donnée survit-elle à une panne ?** et **sait-on la restaurer ?**

```text
Ingress ─▶ Service relay ─▶ 3 pods relay ──DATABASE_URL──▶ Service headless postgres
                                                              └─▶ postgres-0 ─▶ PVC data-postgres-0
CronJob pg-backup (toutes les 15 min) ─▶ pg_dump ─▶ PVC pg-backups
```

> [!NOTE]
> Une base en StatefulSet écrit à la main est parfaite pour apprendre. En production, on préfère un **operator** (CloudNativePG notamment) qui gère réplication, basculement et sauvegardes vers du stockage objet, ou un service managé.

```bash
kubectl config use-context kind-mechops
kubectl config set-context --current --namespace=relay
mkdir -p ~/code/devops-journey/kubernetes/postgres && cd ~/code/devops-journey/kubernetes/postgres
```

## Étape 1 — Les Secrets

Le mot de passe est généré et n'apparaît dans aucun fichier versionné :

```bash
PGPASS=$(openssl rand -hex 16)

kubectl create secret generic postgres-auth \
  --from-literal=POSTGRES_USER=relay \
  --from-literal=POSTGRES_PASSWORD="$PGPASS" \
  --from-literal=POSTGRES_DB=relay

kubectl create secret generic relay-db \
  --from-literal=DATABASE_URL="postgresql://relay:${PGPASS}@postgres:5432/relay"

unset PGPASS
kubectl get secrets
```

> [!TIP]
> `openssl rand -hex` produit uniquement des caractères `0-9a-f` : aucun risque de casser l'URL avec un `@`, un `/` ou un `:`. Avec un mot de passe arbitraire, il faudrait l'encoder (percent-encoding) dans `DATABASE_URL`.

## Étape 2 — Service headless et StatefulSet

```yaml
# postgres.yaml
apiVersion: v1
kind: Service
metadata:
  name: postgres
  namespace: relay
  labels:
    app.kubernetes.io/name: postgres
spec:
  clusterIP: None
  selector:
    app.kubernetes.io/name: postgres
  ports:
    - name: pg
      port: 5432
      targetPort: pg
---
apiVersion: apps/v1
kind: StatefulSet
metadata:
  name: postgres
  namespace: relay
  labels:
    app.kubernetes.io/name: postgres
spec:
  serviceName: postgres
  replicas: 1
  selector:
    matchLabels:
      app.kubernetes.io/name: postgres
  template:
    metadata:
      labels:
        app.kubernetes.io/name: postgres
    spec:
      terminationGracePeriodSeconds: 60      # laisse PostgreSQL s'arrêter proprement
      securityContext:
        fsGroup: 999                         # groupe postgres de l'image officielle
      containers:
        - name: postgres
          image: postgres:17
          ports:
            - name: pg
              containerPort: 5432
          envFrom:
            - secretRef:
                name: postgres-auth
          env:
            - name: PGDATA
              value: /var/lib/postgresql/data/pgdata
          resources:
            requests:
              cpu: 100m
              memory: 256Mi
            limits:
              memory: 512Mi
          readinessProbe:
            exec:
              command: ["sh", "-c", "pg_isready -U \"$POSTGRES_USER\" -d \"$POSTGRES_DB\""]
            periodSeconds: 5
            failureThreshold: 3
          livenessProbe:
            exec:
              command: ["sh", "-c", "pg_isready -U \"$POSTGRES_USER\""]
            initialDelaySeconds: 30
            periodSeconds: 10
            failureThreshold: 6
          volumeMounts:
            - name: data
              mountPath: /var/lib/postgresql/data
  volumeClaimTemplates:
    - metadata:
        name: data
        labels:
          app.kubernetes.io/name: postgres
      spec:
        accessModes: ["ReadWriteOnce"]
        storageClassName: standard
        resources:
          requests:
            storage: 1Gi
```

> [!WARNING]
> L'image `postgres:18` et suivantes ont changé l'emplacement recommandé du volume (`/var/lib/postgresql`) et le chemin de PGDATA. Ce lab fixe `postgres:17` et définit PGDATA explicitement. Si tu changes de version majeure, lis la documentation de l'image : on ne monte pas une version majeure sur les fichiers d'une autre sans `pg_upgrade` ou dump/restore.

```bash
kubectl apply -f postgres.yaml
kubectl rollout status statefulset/postgres --timeout=180s
```

## Étape 3 — Vérifier la base et le volume

```bash
kubectl get statefulset,pods,pvc -l app.kubernetes.io/name=postgres -o wide
kubectl get pv
kubectl logs postgres-0 | tail -5          # « database system is ready to accept connections »

kubectl exec -it postgres-0 -- psql -U relay -d relay -c 'select version();'

# Résolution DNS du Service headless : l'IP du pod directement
kubectl run dns --image=busybox:1.36 --restart=Never --rm -it -- nslookup postgres-0.postgres.relay.svc.cluster.local
```

Note le nom du PV lié à `data-postgres-0` et le nœud du pod : tu les compareras après la panne simulée.

```bash
kubectl get pvc data-postgres-0 -o jsonpath='{.spec.volumeName}{"\n"}'
kubectl get pod postgres-0 -o jsonpath='{.spec.nodeName}{"\n"}'
```

## Étape 4 — Connecter relay

Dans le `deployment.yaml` du lab 06 (`~/code/devops-journey/kubernetes/relay/`), ajoute la variable dans `env` du conteneur `relay` :

```yaml
            - name: DATABASE_URL
              valueFrom:
                secretKeyRef:
                  name: relay-db
                  key: DATABASE_URL
```

Et mets à jour l'annotation `kubernetes.io/change-cause: "relay 1.1.0 : stockage PostgreSQL"`.

```bash
kubectl apply -f ~/code/devops-journey/kubernetes/relay/deployment.yaml
kubectl rollout status deployment/relay
kubectl logs deploy/relay --tail=5
```

Crée des notes via l'Ingress du lab 09 (ou un `port-forward svc/relay 8080:80` et `localhost:8080`) :

```bash
BASE=https://relay.localhost
CA=~/code/devops-journey/kubernetes/ingress/mechops-ca.crt

curl -s --cacert $CA -o /dev/null -w 'readyz %{http_code}\n' $BASE/readyz
for n in un deux trois; do
  curl -s --cacert $CA -X POST $BASE/api/notes \
    -H 'Content-Type: application/json' -d "{\"text\": \"note $n\"}"; echo
done
curl -s --cacert $CA $BASE/api/notes; echo
```

> [!NOTE]
> Le corps attendu par `POST /api/notes` est celui de ton implémentation de relay (ici un champ `text`). Adapte-le si besoin en lisant `workspace/relay/` ou les tests.

Les trois réplicas partagent désormais les mêmes notes : interroge plusieurs fois `GET /api/notes`, la liste est identique quel que soit le pod qui répond. Vérifie aussi côté base :

```bash
kubectl exec postgres-0 -- psql -U relay -d relay -c '\dt'
kubectl exec postgres-0 -- psql -U relay -d relay -c 'select count(*) from notes;'
```

## Étape 5 — Simuler une panne

Dans un second terminal, observe la readiness de relay :

```bash
kubectl get pods -l app.kubernetes.io/name=relay -w
```

Puis supprime le pod de la base :

```bash
kubectl delete pod postgres-0
kubectl get pods -l app.kubernetes.io/name=postgres -w      # postgres-0 revient (Ctrl-C quand Ready)
```

Constate dans le second terminal que les pods relay passent à `0/1` (readiness en échec) **sans redémarrer** (colonne RESTARTS inchangée), puis reviennent à `1/1`.

```bash
kubectl get pvc data-postgres-0 -o jsonpath='{.spec.volumeName}{"\n"}'   # même PV qu'avant
curl -s --cacert $CA $BASE/api/notes; echo                               # les 3 notes sont là
```

Va plus loin : supprime le StatefulSet entier, puis réapplique-le.

```bash
kubectl delete statefulset postgres
kubectl get pvc                     # data-postgres-0 est toujours là
kubectl apply -f postgres.yaml
kubectl rollout status statefulset/postgres
curl -s --cacert $CA $BASE/api/notes; echo
```

## Étape 6 — Sauvegarde planifiée

```yaml
# backup.yaml
apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: pg-backups
  namespace: relay
spec:
  accessModes: ["ReadWriteOnce"]
  storageClassName: standard
  resources:
    requests:
      storage: 1Gi
---
apiVersion: batch/v1
kind: CronJob
metadata:
  name: pg-backup
  namespace: relay
spec:
  schedule: "*/15 * * * *"
  timeZone: "Europe/Paris"
  concurrencyPolicy: Forbid
  startingDeadlineSeconds: 300
  successfulJobsHistoryLimit: 3
  failedJobsHistoryLimit: 3
  jobTemplate:
    spec:
      backoffLimit: 2
      activeDeadlineSeconds: 600
      ttlSecondsAfterFinished: 86400
      template:
        metadata:
          labels:
            app.kubernetes.io/name: pg-backup
        spec:
          restartPolicy: OnFailure
          securityContext:
            runAsUser: 999
            runAsGroup: 999
            fsGroup: 999
          containers:
            - name: pg-dump
              image: postgres:17               # même version majeure que le serveur
              env:
                - name: PGHOST
                  value: postgres-0.postgres
                - name: PGUSER
                  valueFrom:
                    secretKeyRef: { name: postgres-auth, key: POSTGRES_USER }
                - name: PGPASSWORD
                  valueFrom:
                    secretKeyRef: { name: postgres-auth, key: POSTGRES_PASSWORD }
                - name: PGDATABASE
                  valueFrom:
                    secretKeyRef: { name: postgres-auth, key: POSTGRES_DB }
                - name: KEEP
                  value: "7"
              command:
                - sh
                - -ec
                - |
                  f=/backups/relay-$(date +%Y%m%d-%H%M%S).dump
                  pg_dump --format=custom --file="$f"
                  pg_restore --list "$f" > /dev/null      # le fichier est lisible
                  echo "sauvegarde OK : $f ($(du -h "$f" | cut -f1))"
                  ls -1t /backups/*.dump | tail -n +$((KEEP + 1)) | xargs -r rm -v
              resources:
                requests: { cpu: 50m, memory: 64Mi }
                limits: { memory: 256Mi }
              volumeMounts:
                - name: backups
                  mountPath: /backups
          volumes:
            - name: backups
              persistentVolumeClaim:
                claimName: pg-backups
```

```bash
kubectl apply -f backup.yaml
kubectl get cronjob pg-backup

# Ne pas attendre le créneau : déclenchement manuel
kubectl create job --from=cronjob/pg-backup pg-backup-manual
kubectl wait --for=condition=complete job/pg-backup-manual --timeout=120s
kubectl logs job/pg-backup-manual
```

> [!IMPORTANT]
> Ici, les sauvegardes restent dans le cluster, sur le même type de stockage que la base. C'est mieux que rien, pas une vraie stratégie : une sauvegarde doit sortir du cluster (stockage objet S3 compatible, autre site) et la restauration doit être testée régulièrement. Règle 3-2-1 : 3 copies, 2 supports, 1 hors site.

## Étape 7 — Restaurer et comparer

Une sauvegarde jamais restaurée n'est qu'une hypothèse. Restaure dans une base de test :

```bash
kubectl exec postgres-0 -- psql -U relay -d relay -c 'create database relay_restore;'
```

Le Job suivant prend le dump le plus récent, le restaure dans `relay_restore` et compare le nombre de notes :

```yaml
# restore-job.yaml
apiVersion: batch/v1
kind: Job
metadata:
  name: pg-restore-test
  namespace: relay
spec:
  backoffLimit: 0
  ttlSecondsAfterFinished: 3600
  template:
    spec:
      restartPolicy: Never
      containers:
        - name: restore
          image: postgres:17
          env:
            - name: PGHOST
              value: postgres-0.postgres
            - name: PGUSER
              valueFrom:
                secretKeyRef: { name: postgres-auth, key: POSTGRES_USER }
            - name: PGPASSWORD
              valueFrom:
                secretKeyRef: { name: postgres-auth, key: POSTGRES_PASSWORD }
          command:
            - sh
            - -ec
            - |
              f=$(ls -1t /backups/*.dump | head -1)
              echo "restauration de $f"
              pg_restore --no-owner --dbname=relay_restore "$f"
              psql -d relay -tAc 'select count(*) from notes' | sed 's/^/source  : /'
              psql -d relay_restore -tAc 'select count(*) from notes' | sed 's/^/restauré: /'
          volumeMounts:
            - name: backups
              mountPath: /backups
              readOnly: true
      volumes:
        - name: backups
          persistentVolumeClaim:
            claimName: pg-backups
```

```bash
kubectl apply -f restore-job.yaml
kubectl wait --for=condition=complete job/pg-restore-test --timeout=120s
kubectl logs job/pg-restore-test
```

Les deux comptes doivent être identiques (sauf si tu as créé des notes après la sauvegarde).

Versionne tout sauf les Secrets :

```bash
cd ~/code/devops-journey
git add kubernetes/postgres/ kubernetes/relay/deployment.yaml
git commit -m "feat(k8s): PostgreSQL StatefulSet, relay DATABASE_URL, pg_dump CronJob and restore test"
git push
```

## Vérification

```bash
kubectl get statefulset postgres -o jsonpath='{.status.readyReplicas}{"\n"}'       # 1
kubectl get pvc data-postgres-0 pg-backups -o custom-columns=NAME:.metadata.name,STATUS:.status.phase
kubectl get deploy relay -o jsonpath='{.spec.template.spec.containers[0].env[*].name}{"\n"}'   # contient DATABASE_URL
kubectl get jobs                                                                   # pg-backup-* en Complete
kubectl logs job/pg-restore-test | tail -2                                          # deux comptes égaux
kubectl exec postgres-0 -- psql -U relay -d relay -tAc 'select count(*) from notes'
```

<details>
<summary>Dépannage : postgres-0 en CrashLoopBackOff</summary>

1. `kubectl logs postgres-0 --previous`.
2. `initdb: error: directory ... exists but is not empty` : PGDATA pointe sur la racine du volume. Vérifie la variable `PGDATA` (sous-dossier `pgdata`).
3. `Permission denied` sur le dossier : vérifie `fsGroup: 999`. Avec certains provisionneurs, ajoute un init container `chown -R 999:999 /var/lib/postgresql/data`.
4. Si tu as changé le mot de passe après la première initialisation : l'image n'applique `POSTGRES_PASSWORD` qu'à la création du cluster. Supprime le PVC (les données avec) pour repartir de zéro, ou change le mot de passe par `ALTER USER`.

</details>

<details>
<summary>Dépannage : relay en CrashLoopBackOff ou /readyz en 503 permanent</summary>

1. `kubectl logs deploy/relay` : `password authentication failed` signifie que les deux Secrets ne contiennent pas le même mot de passe. Recrée-les depuis la même variable.
2. `could not translate host name "postgres"` : le Service headless n'existe pas ou n'est pas dans le namespace `relay`.
3. Vérifie la valeur réellement injectée : `kubectl exec deploy/relay -- printenv DATABASE_URL`.
4. Le Deployment a été appliqué avant la création du Secret : pod en `CreateContainerConfigError`. Crée le Secret, le pod démarre seul.

</details>

<details>
<summary>Dépannage : le Job de sauvegarde échoue</summary>

1. `kubectl describe job pg-backup-manual` puis `kubectl logs job/pg-backup-manual`.
2. `server version mismatch` : l'image du CronJob doit avoir un pg_dump de version supérieure ou égale à celle du serveur.
3. `Permission denied` sur `/backups` : vérifie `fsGroup` et `runAsUser` dans le securityContext du Job.
4. Pod `Pending` : le PVC `pg-backups` est lié à un nœud ; vérifie que ce nœud est Ready.

</details>

## Pour aller plus loin

- Envoie les dumps vers un bucket S3 compatible (MinIO dans le cluster, ou un free tier) avec un second conteneur `rclone`, et chiffre-les avec `age`.
- Remplace le StatefulSet par **CloudNativePG** : un objet `Cluster` à 3 instances, réplication et basculement automatiques, sauvegardes vers stockage objet. Supprime le pod primaire et observe l'élection.
- Ajoute une alerte : la piste Observabilité te montrera comment détecter un CronJob dont le dernier succès date de plus d'une heure.
