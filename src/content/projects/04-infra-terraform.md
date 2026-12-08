---
title: "Infrastructure Terraform modulaire"
description: "Des modules Terraform réutilisables, un état distant verrouillé et une CI qui publie le plan dans chaque pull request : d'abord en local avec le provider Docker, puis sur une offre gratuite d'un cloud public."
order: 4
level: intermediaire
duration: "2 à 3 semaines"
repo: "infra-terraform"
tracks: ["terraform", "cloud"]
stack: ["Terraform ou OpenTofu", "provider Docker", "AWS, GCP, Azure ou Scaleway (offre gratuite)", "GitHub Actions", "OIDC", "tflint", "Checkov ou Trivy config", "terraform-docs"]
deliverables:
  - "modules/ : au moins deux modules versionnés (ex. relay_stack pour Docker, network + vm + bucket pour le cloud) avec variables validées et outputs"
  - "envs/local/ : relay, PostgreSQL et Nginx déployés avec le provider Docker"
  - "envs/cloud/ : une VM et un bucket sur l'offre gratuite d'un cloud, avec alerte budgétaire"
  - "Un backend d'état distant avec verrouillage et chiffrement (bucket cloud, ou backend HTTP/Terraform Cloud gratuit)"
  - "Une CI : fmt, validate, tflint, scan de sécurité, plan commenté dans la PR, apply manuel approuvé sur main"
  - "README généré en partie par terraform-docs, schéma, et procédure de destruction"
acceptance:
  - "terraform fmt -check et terraform validate passent dans chaque environnement"
  - "Un terraform plan juste après un apply affiche « No changes »"
  - "Le plan apparaît en commentaire de chaque PR qui modifie l'infra"
  - "La CI s'authentifie au cloud par OIDC, sans clé d'accès stockée dans les secrets du dépôt"
  - "Deux apply lancés en parallèle : le second échoue sur le verrou d'état"
  - "Une alerte budgétaire existe et terraform destroy supprime toutes les ressources cloud (vérifié dans la console)"
  - "Les variables ont une description, un type et au moins une règle validation"
stretch:
  - "Détection de dérive programmée (plan nocturne qui ouvre une issue en cas d'écart)"
  - "Tests de modules avec terraform test"
  - "Estimation de coût dans la PR avec un outil comme Infracost"
  - "Passer le module cloud sur un second fournisseur pour comparer les abstractions"
---

## Contexte

Une agence web de Toulouse héberge les applications de ses clients sur des machines créées à la main dans la console d'un cloud. Personne ne sait reconstruire un environnement, deux serveurs « identiques » ont des règles de pare-feu différentes, et la facture a doublé à cause de disques orphelins. La direction technique veut passer à l'**Infrastructure as Code** : tout est décrit dans Git, relu en pull request, appliqué par la CI. Tu commences par une preuve de concept **gratuite en local**, puis tu la portes sur le cloud.

## Ce que tu vas construire

```text
infra-terraform/
├── modules/
│   ├── relay_stack/      (provider Docker) réseau + postgres + relay + nginx
│   ├── network/          (cloud) VPC/réseau + sous-réseau + pare-feu
│   ├── vm/               (cloud) instance + clé SSH + cloud-init
│   └── bucket/           (cloud) stockage objet chiffré, versionné
├── envs/
│   ├── local/            module relay_stack → Docker de ta machine
│   └── cloud/            network + vm + bucket → offre gratuite
└── .github/workflows/terraform.yml

  PR ─▶ fmt ─ validate ─ tflint ─ scan ─ plan ─▶ commentaire dans la PR
  main ─▶ plan ─▶ approbation (environment protégé) ─▶ apply
                     │
          état distant verrouillé + chiffré
```

## Étapes guidées

1. **Les bases en local.** Avec [/parcours/terraform/03-lab-provider-docker/](/parcours/terraform/03-lab-provider-docker/), déploie relay et PostgreSQL via le provider Docker. Observe `plan`, `apply`, l'état, puis `destroy`.
2. **Ton premier module.** Avec [/parcours/terraform/09-lab-module/](/parcours/terraform/09-lab-module/), extrais `relay_stack` : variables typées avec `validation`, `outputs` (URL, nom du réseau), `README` généré par terraform-docs. Appelle-le depuis `envs/local/`.
3. **Passer au cloud.** Choisis un fournisseur et crée une **alerte budgétaire** avant toute ressource. Avec [/parcours/cloud/06-lab-vm-bucket-terraform/](/parcours/cloud/06-lab-vm-bucket-terraform/), écris les modules `network`, `vm` et `bucket` en restant dans l'offre gratuite. Ouvre seulement le port SSH depuis ton IP.
4. **État distant.** Crée (une fois, à part) le stockage de l'état : bucket versionné et chiffré avec verrouillage. Migre l'état avec `terraform init -migrate-state`. Teste le verrou avec deux terminaux.
5. **CI Terraform.** Avec [/parcours/terraform/13-lab-terraform-ci/](/parcours/terraform/13-lab-terraform-ci/), écris le workflow : `fmt -check`, `validate`, `tflint`, scan Checkov ou `trivy config`, `plan` publié en commentaire, `apply` sur `main` derrière un *environment* GitHub avec approbation. Authentifie-toi par **OIDC**.
6. **Nettoyage et documentation.** Documente l'ordre de création et de destruction, puis détruis tout et vérifie dans la console qu'il ne reste rien de facturable.

> [!WARNING]
> Une offre gratuite a des limites (types d'instance, région, durée, volume). Vérifie-les sur la page du fournisseur, garde l'alerte budgétaire active et détruis l'environnement cloud dès que la démonstration est enregistrée.

## Critères d'évaluation

| Critère | Attendu |
|---|---|
| Modularité | Modules réutilisables, entrées validées, sorties utiles, aucune valeur codée en dur |
| État | Distant, verrouillé, chiffré, jamais commité |
| Workflow | Plan en PR, apply contrôlé, OIDC |
| Sécurité | Scan IaC propre ou exceptions justifiées, pare-feu minimal |
| Coût | Alerte budgétaire, destruction documentée et testée |
| Documentation | README par module, schéma, procédure complète |

## Présenter ton projet

- **README** : schéma, tableau des modules (entrées, sorties), capture d'un plan commenté dans une PR, coût constaté (zéro si tu es resté dans l'offre gratuite).
- **Démo** : un GIF qui montre une PR modifiant une règle de pare-feu, le plan commenté, puis l'apply après approbation.
- **En entretien** : explique le rôle du state et pourquoi il contient des secrets, `count` contre `for_each`, comment tu gères plusieurs environnements, et comment tu détectes une dérive. Ton ADR sur le choix du backend te sert de support.

## Pour aller plus loin

- Plan programmé chaque nuit qui ouvre une issue en cas de dérive.
- Tests natifs avec `terraform test` sur le module `network`.
- Estimation de coût affichée dans chaque PR.
