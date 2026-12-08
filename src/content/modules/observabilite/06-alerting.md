---
title: "Alerting : des alertes utiles avec Prometheus et Alertmanager"
description: "Écrire des règles d'alerte sur les symptômes, router, grouper, inhiber et mettre en silence avec Alertmanager, combattre la fatigue d'alerte, rédiger des runbooks et alerter sur le burn rate multi-fenêtres."
track: observabilite
order: 6
kind: lesson
level: avance
duration: 40
objectives:
  - "Écrire des règles d'alerte Prometheus avec for, labels et annotations"
  - "Configurer le routage, le regroupement et l'inhibition dans Alertmanager"
  - "Distinguer alertes sur symptômes et alertes sur causes"
  - "Rédiger un runbook actionnable associé à une alerte"
  - "Expliquer le principe d'une alerte de burn rate multi-fenêtres"
prerequisites:
  - observabilite/05-lab-prometheus-grafana
sources:
  - title: "Alerting : les bonnes pratiques"
    url: "https://www.stephane-robert.info/docs/observabilite/pratiques/alerting/"
    author: "Stéphane Robert"
  - title: "Prometheus — Alerting rules"
    url: "https://prometheus.io/docs/prometheus/latest/configuration/alerting_rules/"
  - title: "Alertmanager — Configuration"
    url: "https://prometheus.io/docs/alerting/latest/configuration/"
  - title: "Google SRE Workbook — Alerting on SLOs"
    url: "https://sre.google/workbook/alerting-on-slos/"
videos:
  - title: "Alertmanager tutoriel (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+alertmanager"
    channel: "Xavki"
    lang: fr
  - title: "Prometheus Alertmanager explained (search)"
    url: "https://www.youtube.com/results?search_query=prometheus+alertmanager+routing+inhibition+tutorial"
    lang: en
quiz:
  - q: "À quoi sert la clause for: 5m dans une règle d'alerte ?"
    options: ["À envoyer l'alerte toutes les 5 minutes", "À n'envoyer l'alerte que si la condition reste vraie pendant 5 minutes, ce qui filtre les pics passagers", "À expirer l'alerte après 5 minutes", "À évaluer la règle toutes les 5 minutes"]
    answer: 1
    explain: "Pendant ce délai l'alerte est pending. Elle ne passe firing que si l'expression reste vraie à chaque évaluation pendant toute la durée."
  - q: "Un datacenter perd son lien réseau. Tu reçois 300 alertes « InstanceDown ». Quel mécanisme Alertmanager aurait évité ça ?"
    options: ["Les silences", "L'inhibition, qui supprime les alertes filles quand l'alerte « DatacenterUnreachable » est active, combinée au regroupement", "Le repeat_interval", "Le label severity"]
    answer: 1
    explain: "L'inhibition masque des alertes cibles quand une alerte source correspondante est active. Le regroupement aurait au minimum fusionné les 300 alertes en une notification."
  - q: "Laquelle est une alerte sur symptôme ?"
    options: ["CPU du nœud supérieur à 90 %", "Plus de 2 % des requêtes du checkout échouent depuis 10 minutes", "Le pool de connexions est à 80 %", "Un pod a redémarré"]
    answer: 1
    explain: "Le taux d'erreurs du checkout est ce que vivent les utilisateurs. Les autres sont des causes possibles, utiles en dashboard mais rarement dignes de réveiller quelqu'un."
  - q: "Pourquoi combiner une fenêtre longue (1 h) et une fenêtre courte (5 min) dans une alerte de burn rate ?"
    options: ["Pour doubler les notifications", "La longue garantit que le problème est significatif, la courte que le problème est toujours en cours, ce qui accélère la résolution de l'alerte", "Parce que Prometheus l'impose", "Pour réduire la cardinalité"]
    answer: 1
    explain: "Sans fenêtre courte, l'alerte resterait active près d'une heure après le retour à la normale. Avec les deux, elle se déclenche sur un problème réel et se résout vite."
---

## Le problème : trop d'alertes tue l'alerte

Une équipe d'astreinte reçoit 150 notifications par semaine. La plupart se résolvent seules, d'autres ne demandent aucune action. Au bout d'un mois, plus personne ne les lit. Le jour où une vraie panne arrive, l'alerte se noie dans le bruit. Ce phénomène porte un nom : la **fatigue d'alerte**.

Une bonne alerte respecte trois critères : elle signale un **impact réel** sur les utilisateurs (ou imminent), elle demande une **action humaine**, et cette action est **urgente**. Tout le reste va dans un dashboard ou un ticket.

## Deux composants, deux rôles

```text
 Prometheus                          Alertmanager
 ┌──────────────────────┐  alertes  ┌───────────────────────────────────────┐
 │ règles évaluées      │─────────▶ │ dédoublonnage ─▶ regroupement         │
 │ toutes les 15 s      │           │   ─▶ inhibition ─▶ silences ─▶ routage │──▶ e-mail, Slack,
 │ inactive/pending/    │           │                                       │    PagerDuty, webhook
 │ firing               │           └───────────────────────────────────────┘
 └──────────────────────┘
```

Prometheus **décide** qu'une alerte est active. Alertmanager **décide qui est notifié, comment et quand**. Plusieurs Prometheus peuvent envoyer au même Alertmanager, et on déploie Alertmanager en cluster (trois instances) pour la haute disponibilité.

## Écrire une règle d'alerte

```yaml
# rules/relay-alerts.yml
groups:
  - name: relay-alerts
    rules:
      - alert: RelayHighErrorRate
        expr: |
          sum(rate(relay_http_requests_total{status=~"5.."}[5m]))
          / sum(rate(relay_http_requests_total[5m])) > 0.05
        for: 10m
        labels:
          severity: page
          team: plateforme
        annotations:
          summary: "relay renvoie {{ $value | humanizePercentage }} d'erreurs 5xx"
          description: "Plus de 5 % des requêtes échouent depuis 10 minutes."
          runbook_url: "https://github.com/<ton-pseudo>/devops-journey/blob/main/runbooks/relay-high-error-rate.md"
          dashboard: "http://localhost:3000/d/relay-red"

      - alert: RelayDown
        expr: up{job="relay"} == 0
        for: 2m
        labels:
          severity: page
        annotations:
          summary: "Instance relay {{ $labels.instance }} injoignable"

      - alert: RelayJobAbsent
        expr: absent(up{job="relay"})
        for: 5m
        labels:
          severity: page
        annotations:
          summary: "Aucune cible relay découverte"

      - alert: TLSCertExpiringSoon
        expr: (probe_ssl_earliest_cert_expiry - time()) / 86400 < 14
        for: 1h
        labels:
          severity: ticket
        annotations:
          summary: "Le certificat de {{ $labels.instance }} expire dans moins de 14 jours"
```

Les points clés :

- `expr` renvoie les séries en anomalie. Chaque série devient une alerte distincte, avec ses labels.
- `for` impose une durée minimale. Sans lui, un pic de 15 secondes réveille quelqu'un.
- `labels` sert au **routage** (`severity`, `team`). Pas de valeur variable ici, sinon chaque changement crée une nouvelle alerte.
- `annotations` sert à l'**humain** : résumé, description, lien vers le runbook et le dashboard. Les templates `{{ $value }}` et `{{ $labels.x }}` y sont autorisés.

Les états d'une alerte : **inactive** (condition fausse), **pending** (vraie mais `for` pas écoulé), **firing** (envoyée à Alertmanager). Teste tes règles avec `promtool test rules`, qui rejoue des séries fictives :

```yaml
# tests/relay-alerts.test.yml
rule_files: [../rules/relay-alerts.yml]
evaluation_interval: 1m
tests:
  - interval: 1m
    input_series:
      - series: 'up{job="relay", instance="relay:8080"}'
        values: "1 1 0 0 0 0"
    alert_rule_test:
      - eval_time: 5m
        alertname: RelayDown
        exp_alerts:
          - exp_labels: { severity: page, job: relay, instance: "relay:8080" }
            exp_annotations: { summary: "Instance relay relay:8080 injoignable" }
```

```bash
promtool test rules tests/relay-alerts.test.yml
```

## Symptômes plutôt que causes

| Alerte sur cause | Alerte sur symptôme |
|---|---|
| CPU > 90 % | Latence p99 > 1 s sur l'API |
| Un pod a redémarré | Taux d'erreurs > 2 % |
| Mémoire Redis à 80 % | Les commandes ne sont plus enregistrées |

Un CPU à 95 % sans impact utilisateur n'est pas un incident : c'est peut-être un batch qui fait son travail. À l'inverse, une panne peut survenir avec toutes les ressources au vert. **Réveille sur les symptômes, diagnostique avec les causes.** Les seules exceptions raisonnables sont les causes qui deviendront à coup sûr un symptôme : disque plein dans quatre heures (`predict_linear`), certificat qui expire.

## Alertmanager : routage, regroupement, inhibition, silences

```yaml
# alertmanager.yml
route:
  receiver: equipe-tickets            # récepteur par défaut
  group_by: [alertname, job]          # une notification par couple alertname/job
  group_wait: 30s                     # attendre d'autres alertes du même groupe
  group_interval: 5m                  # délai avant d'envoyer les nouveautés d'un groupe
  repeat_interval: 4h                 # relance si toujours actif
  routes:
    - matchers: [ 'severity="page"' ]
      receiver: astreinte
      repeat_interval: 1h
    - matchers: [ 'team="data"' ]
      receiver: equipe-data

receivers:
  - name: astreinte
    webhook_configs:
      - url: http://alert-relay.internal/page    # PagerDuty, Opsgenie, ntfy...
  - name: equipe-tickets
    email_configs:
      - to: ops@example.com
  - name: equipe-data
    slack_configs:
      - api_url_file: /etc/alertmanager/slack_url
        channel: "#data-alerts"

inhibit_rules:
  - source_matchers: [ 'alertname="RelayDown"' ]
    target_matchers: [ 'alertname="RelayHighErrorRate"' ]
    equal: [job]
```

- **Routage** : arbre de routes parcouru de haut en bas ; la première qui correspond gagne (sauf `continue: true`).
- **Regroupement** : 50 instances qui tombent en même temps produisent une notification, pas 50.
- **Inhibition** : si `relay` est complètement tombé, inutile de notifier aussi son taux d'erreurs.
- **Silences** : mise en sourdine temporaire, par labels, pendant une maintenance. Via l'interface web (port 9093) ou en CLI :

```bash
amtool silence add alertname=RelayDown --duration=2h --comment="Migration base, ticket OPS-123" \
  --alertmanager.url=http://localhost:9093
amtool check-config alertmanager.yml
```

> [!WARNING]
> Un silence sans date de fin raisonnable ni commentaire est une dette. Mets toujours une durée et le ticket associé, et passe en revue les silences actifs pendant la passation d'astreinte.

## Les runbooks

Chaque alerte qui réveille quelqu'un doit pointer vers un **runbook** : une page courte qui permet à une personne fatiguée, à 3 h du matin, d'agir sans connaître le service par cœur.

```text
# Runbook — RelayHighErrorRate

## Impact
Les utilisateurs reçoivent des erreurs en lisant ou créant des notes.

## Diagnostic (5 minutes)
1. Dashboard relay — RED : toutes les routes ou une seule ?
2. Un déploiement récent ? (historique du pipeline, annotations Grafana)
3. La base répond-elle ? Sonde /readyz, `pg_isready`, connexions actives.
4. Logs d'erreur : {service="relay"} | json | level="error"

## Remédiation
- Déploiement récent en cause : rollback (commande exacte ici).
- Base saturée : (procédure).

## Escalade
Si non résolu en 30 minutes : contacter l'équipe base de données.
```

Si un runbook se résume à « redémarrer le service », automatise ce redémarrage et supprime l'alerte.

## Combattre la fatigue d'alerte

- Mesure : combien de pages par semaine, combien sans action ? L'objectif courant est de **deux incidents au plus par période d'astreinte de 12 heures**.
- Revue mensuelle : chaque alerte qui n'a mené à aucune action est supprimée, rétrogradée en ticket ou retravaillée.
- Deux niveaux seulement : **page** (réveille, urgent) et **ticket** (à traiter en heures ouvrées).
- Les alertes appartiennent à une équipe identifiée, par label.

## Alertes de burn rate multi-fenêtres

Un seuil fixe (« plus de 5 % d'erreurs ») est arbitraire. L'approche SRE consiste à alerter sur la **vitesse de consommation du budget d'erreur** (*burn rate*). Avec un SLO de 99,9 %, le budget est de 0,1 % d'erreurs. Un burn rate de 14,4 signifie que tu consommes le budget 14,4 fois plus vite que prévu : 2 % du budget mensuel brûlé en une heure.

```yaml
      - alert: RelayErrorBudgetFastBurn
        expr: |
          (
            sum(rate(relay_http_requests_total{status=~"5.."}[1h]))
            / sum(rate(relay_http_requests_total[1h])) > (14.4 * 0.001)
          )
          and
          (
            sum(rate(relay_http_requests_total{status=~"5.."}[5m]))
            / sum(rate(relay_http_requests_total[5m])) > (14.4 * 0.001)
          )
        for: 2m
        labels:
          severity: page
```

La fenêtre longue confirme que le problème est significatif, la fenêtre courte vérifie qu'il est toujours en cours. On l'associe à une règle plus lente (burn rate 6 sur 6 h et 30 min) et à un ticket pour les fuites lentes (burn rate 1 sur 3 jours). Le calcul complet est détaillé dans la leçon sur les SLO.

## À retenir

- Une alerte doit signaler un impact utilisateur, demander une action et être urgente.
- Prometheus évalue les règles, Alertmanager groupe, inhibe, met en silence et route.
- `for` filtre le bruit ; les labels routent, les annotations informent et pointent vers le runbook.
- Alerte sur les symptômes, garde les causes pour le diagnostic.
- Les alertes de burn rate multi-fenêtres remplacent les seuils arbitraires.
