---
title: "Observabilité complète et SLO pour relay"
description: "Instrumenter relay avec OpenTelemetry et déployer Prometheus, Grafana, Loki et Tempo : tableau de bord SLO, alertes multi-fenêtres sur le burn rate, corrélation logs-traces et runbooks."
order: 8
level: avance
duration: "3 semaines"
repo: "relay-observability"
tracks: ["observabilite"]
stack: ["Prometheus", "kube-prometheus-stack", "Grafana", "Loki", "Tempo", "OpenTelemetry SDK et Collector", "Alertmanager", "k6", "Kubernetes (kind ou k3s)"]
deliverables:
  - "relay instrumenté avec OpenTelemetry (traces) en plus de ses métriques Prometheus et de ses logs JSON avec trace_id"
  - "Une stack déployée en code (Helm values versionnées) : kube-prometheus-stack, Loki, Tempo, OpenTelemetry Collector"
  - "Un document SLO (SLI, objectif, fenêtre, budget) et des règles d'enregistrement Prometheus"
  - "Des alertes burn rate multi-fenêtres (rapide et lente) routées par Alertmanager vers un webhook"
  - "Des tableaux de bord Grafana provisionnés en code : RED de relay, SLO et budget restant, infrastructure"
  - "Trois runbooks liés depuis les alertes, et un postmortem d'un incident simulé"
acceptance:
  - "Depuis un pic d'erreurs dans Grafana, on passe aux logs Loki filtrés sur la même période, puis à une trace Tempo via le trace_id"
  - "Le tableau de bord SLO affiche le SLI sur 30 jours, l'objectif et le budget d'erreur restant"
  - "Une injection d'erreurs (ex. 20 % de 500 pendant 10 minutes) déclenche l'alerte de burn rate rapide ; un trafic sain n'en déclenche aucune"
  - "Chaque alerte possède les annotations summary, description et runbook_url, et le runbook correspondant existe"
  - "promtool check rules et promtool test rules passent en CI sur les règles et alertes"
  - "Les tableaux de bord sont chargés automatiquement au démarrage (aucun clic manuel nécessaire)"
  - "La rétention et les ressources de la stack sont définies et documentées"
stretch:
  - "Exemplars Prometheus pour sauter d'un histogramme de latence à une trace"
  - "Générer les règles SLO avec un outil comme Sloth ou Pyrra"
  - "Profiling continu avec Pyroscope"
  - "Synthetic monitoring avec blackbox_exporter depuis l'extérieur du cluster"
---

## Contexte

Un matin, des utilisateurs se plaignent de lenteurs sur `relay`. L'équipe découvre le problème par un message sur la messagerie interne, met deux heures à trouver la cause en lisant des logs à la main, et l'alerte « CPU > 80 % » qui sonne toutes les nuits sans raison a fini par être ignorée. La direction veut un **objectif de fiabilité explicite** et des alertes qui ne sonnent **que quand les utilisateurs souffrent**. Tu construis la stack d'observabilité et la démarche SRE qui va avec.

## Ce que tu vas construire

```text
           relay (SDK OTel)                 k6 (charge + injection d'erreurs)
   métriques │   traces │   logs JSON (trace_id)
             │          ▼
             │   OpenTelemetry Collector ──▶ Tempo (traces)
             ▼                    │
        Prometheus ◀── /metrics   └──▶ (logs via Promtail/Alloy) ──▶ Loki
             │  règles d'enregistrement SLI
             │  alertes burn rate (1h/5m, 6h/30m)
             ▼
        Alertmanager ──▶ webhook (Discord, ntfy...) ──▶ runbook_url
             │
          Grafana : RED │ SLO + budget │ Explore logs ↔ traces
```

## Étapes guidées

1. **Métriques et premiers tableaux.** Avec [/parcours/observabilite/05-lab-prometheus-grafana/](/parcours/observabilite/05-lab-prometheus-grafana/), fais scraper `/metrics` de relay et construis un tableau RED (débit, erreurs, latence p50/p95/p99 à partir de `relay_http_request_duration_seconds`).
2. **Stack sur Kubernetes.** Avec [/parcours/observabilite/12-lab-kube-prometheus/](/parcours/observabilite/12-lab-kube-prometheus/), installe kube-prometheus-stack via des values versionnées, un `ServiceMonitor` pour relay, et provisionne les tableaux de bord en ConfigMaps.
3. **Traces.** Avec [/parcours/observabilite/09-lab-otel-relay/](/parcours/observabilite/09-lab-otel-relay/), instrumente relay (instrumentation Flask et client PostgreSQL), envoie vers un Collector, puis vers Tempo. Ajoute le `trace_id` dans chaque ligne de log JSON.
4. **Logs.** Installe Loki et un agent de collecte. Configure dans Grafana la datasource Loki avec un *derived field* qui transforme le `trace_id` en lien vers Tempo.
5. **Définir le SLO.** Avec [/parcours/observabilite/10-slo-error-budgets/](/parcours/observabilite/10-slo-error-budgets/), rédige `docs/slo.md` : SLI de disponibilité (requêtes non 5xx / total) et de latence (part des requêtes sous 300 ms), objectif sur 30 jours, budget en minutes. Écris les règles d'enregistrement sur plusieurs fenêtres.
6. **Alertes burn rate.** Une alerte rapide (fenêtres longue et courte, burn rate élevé, page) et une lente (burn rate modéré, ticket). Écris des tests `promtool test rules` avec des séries synthétiques.
7. **Runbooks et incident simulé.** Pour chaque alerte, un runbook : symptôme, impact, tableaux de bord, commandes de diagnostic, actions de remédiation. Lance un scénario k6 avec injection d'erreurs, suis ton runbook, puis rédige un postmortem sans recherche de coupable.

## Critères d'évaluation

| Critère | Attendu |
|---|---|
| Trois piliers | Métriques, logs et traces collectés et corrélés |
| SLO | Documenté, calculé par des règles, visible avec le budget restant |
| Alerting | Basé sur les symptômes et le burn rate, testé, sans bruit |
| Exploitabilité | Runbooks actionnables reliés aux alertes |
| Infrastructure en code | Stack et tableaux de bord reproductibles sans clic |
| Retour d'expérience | Postmortem clair avec actions correctives |

## Présenter ton projet

- **README** : schéma, extrait de `slo.md`, capture du tableau de bord SLO pendant l'incident simulé, lien vers le postmortem.
- **Démo** : une vidéo de deux minutes : l'injection d'erreurs commence, le burn rate grimpe, l'alerte arrive, tu cliques sur le runbook, puis tu navigues de Grafana à Loki puis à la trace fautive.
- **En entretien** : explique la différence entre SLI, SLO et SLA, pourquoi le burn rate multi-fenêtres réduit le bruit, comment tu choisis un objectif réaliste, et ce que l'équipe fait quand le budget est épuisé.

## Pour aller plus loin

- Exemplars pour lier un point de latence à une trace.
- Règles SLO générées par Sloth ou Pyrra.
- Monitoring synthétique depuis l'extérieur avec blackbox_exporter.
