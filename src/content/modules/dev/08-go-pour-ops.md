---
title: "Go pour les Ops : le langage du cloud native"
description: "Pourquoi Kubernetes, Docker, Terraform et Prometheus sont écrits en Go, les bases du langage, les modules, et la production de binaires statiques multiplateformes prêts à livrer."
track: dev
order: 8
kind: lesson
level: avance
duration: 45
objectives:
  - "Expliquer ce qui fait de Go le langage de référence des outils cloud native"
  - "Lire et écrire un programme Go simple : types, structs, slices, maps, erreurs"
  - "Initialiser un module, gérer ses dépendances et lancer les tests"
  - "Produire un binaire statique, cross-compilé et versionné"
prerequisites:
  - dev/07-make-task-runners
sources:
  - title: "Parcours Golang"
    url: "https://www.stephane-robert.info/docs/developper/programmation/golang/parcours/"
    author: "Stéphane Robert"
  - title: "Documentation Go"
    url: "https://go.dev/doc/"
  - title: "A Tour of Go"
    url: "https://go.dev/tour/"
  - title: "Tutorial: Create a Go module"
    url: "https://go.dev/doc/tutorial/create-module"
videos:
  - title: "Apprendre Go (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+golang"
    channel: "Xavki"
    lang: fr
  - title: "Go for DevOps (search)"
    url: "https://www.youtube.com/results?search_query=golang+for+devops+tutorial"
    lang: en
quiz:
  - q: "Que produit CGO_ENABLED=0 GOOS=linux GOARCH=arm64 go build depuis un Mac Intel ?"
    options: ["Un binaire macOS", "Un binaire Linux ARM64 autonome, sans dépendance à la libc", "Une erreur : il faut une machine ARM", "Une image Docker"]
    answer: 1
    explain: "La chaîne de compilation Go sait produire nativement pour d'autres OS et architectures. Sans cgo, le binaire est statique."
  - q: "Comment Go signale-t-il qu'une opération a échoué ?"
    options: ["Par des exceptions try/catch", "En renvoyant une valeur error en dernier retour, que l'appelant doit tester", "Par un code de sortie global", "Par un log automatique"]
    answer: 1
    explain: "Les erreurs sont des valeurs. Le motif if err != nil { return ..., err } est omniprésent ; panic est réservé aux situations irrécupérables."
  - q: "À quoi sert le fichier go.sum ?"
    options: ["Il liste les fichiers source", "Il contient les empreintes cryptographiques des modules dépendants, pour garantir qu'ils n'ont pas été altérés", "Il stocke les résultats de tests", "Il remplace go.mod"]
    answer: 1
    explain: "go.mod déclare les dépendances et leurs versions, go.sum verrouille leur contenu. Les deux se commitent."
  - q: "Comment injecter un numéro de version dans un binaire Go au moment du build ?"
    options: ["En éditant le binaire", "Avec -ldflags \"-X main.version=1.2.3\" sur une variable string du paquet main", "Avec une variable d'environnement lue au démarrage uniquement", "C'est impossible"]
    answer: 1
    explain: "L'éditeur de liens remplace la valeur d'une variable string au build. Les pipelines y passent souvent la sortie de git describe."
---

## Le problème de départ

Ouvre le code source de Kubernetes, Docker (moby), containerd, Terraform, OpenTofu, Prometheus, Grafana Loki, Helm, Argo CD, Traefik, Caddy, etcd, Consul, Vault : tous sont écrits en **Go**. En tant qu'Ops, tu n'as pas besoin de devenir développeur Go, mais savoir lire ce code, écrire un petit outil ou un exporter Prometheus, et comprendre pourquoi ces outils se distribuent comme un seul fichier, est un vrai avantage.

## Pourquoi Go a gagné le cloud native

| Propriété | Conséquence pour l'exploitation |
|---|---|
| Compilation en **binaire unique** | Déploiement = copier un fichier. Pas d'interpréteur, pas de venv |
| Binaires **statiques** possibles | Image Docker `scratch` ou distroless de quelques mégaoctets |
| **Cross-compilation** intégrée | Un pipeline produit Linux, macOS, Windows, amd64 et arm64 en une passe |
| Compilation rapide | Cycle de développement court, CI rapide |
| **Concurrence** native (goroutines, channels) | Serveurs et agents qui gèrent des milliers de connexions |
| Bibliothèque standard riche | HTTP, JSON, TLS, crypto sans dépendance tierce |
| Langage volontairement simple | Code lisible par toute l'équipe, formatage imposé par `gofmt` |

## Installer et démarrer

```bash
# macOS
brew install go
# Linux : archive officielle depuis https://go.dev/dl/ (les paquets des distributions sont souvent anciens)
go version
go env GOPATH GOOS GOARCH
```

Crée un module : c'est l'unité de versionnement et de dépendances d'un projet Go.

```bash
mkdir -p ~/code/healthcheck && cd ~/code/healthcheck
go mod init github.com/<ton-pseudo>/healthcheck
cat go.mod
```

```text
module github.com/<ton-pseudo>/healthcheck

go 1.22
```

## Les bases du langage en un programme

Voici un vérificateur de santé HTTP, utile en exploitation et représentatif du style Go :

```go
// main.go
package main

import (
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"net/http"
	"os"
	"time"
)

// version est remplacée au build avec -ldflags "-X main.version=..."
var version = "dev"

// Result décrit le résultat d'une vérification. Les tags pilotent la sérialisation JSON.
type Result struct {
	URL      string `json:"url"`
	Status   int    `json:"status"`
	Healthy  bool   `json:"healthy"`
	Duration string `json:"duration"`
	Error    string `json:"error,omitempty"`
}

func check(client *http.Client, url string) Result {
	start := time.Now()
	resp, err := client.Get(url)
	res := Result{URL: url, Duration: time.Since(start).Round(time.Millisecond).String()}
	if err != nil {
		res.Error = err.Error()
		return res
	}
	defer resp.Body.Close() // exécuté à la sortie de la fonction, quoi qu'il arrive

	res.Status = resp.StatusCode
	res.Healthy = resp.StatusCode >= 200 && resp.StatusCode < 300
	return res
}

func run(urls []string, timeout time.Duration) ([]Result, error) {
	if len(urls) == 0 {
		return nil, errors.New("au moins une URL est requise")
	}
	client := &http.Client{Timeout: timeout}
	results := make([]Result, 0, len(urls))
	for _, u := range urls {
		results = append(results, check(client, u))
	}
	return results, nil
}

func main() {
	timeout := flag.Duration("timeout", 5*time.Second, "timeout par requête")
	showVersion := flag.Bool("version", false, "affiche la version")
	flag.Parse()

	if *showVersion {
		fmt.Println(version)
		return
	}

	results, err := run(flag.Args(), *timeout)
	if err != nil {
		fmt.Fprintln(os.Stderr, "erreur :", err)
		os.Exit(2)
	}

	enc := json.NewEncoder(os.Stdout)
	enc.SetIndent("", "  ")
	failed := 0
	for _, r := range results {
		if !r.Healthy {
			failed++
		}
	}
	if err := enc.Encode(results); err != nil {
		fmt.Fprintln(os.Stderr, "erreur :", err)
		os.Exit(1)
	}
	if failed > 0 {
		os.Exit(1)
	}
}
```

```bash
go run . -timeout 3s https://go.dev https://httpbin.org/status/503
echo $?        # 1 : au moins une URL en échec
go run . -version
```

Ce qu'il faut retenir de la syntaxe :

- `:=` déclare et initialise avec inférence de type ; `var` déclare explicitement ;
- les **types de base** : `string`, `int`, `int64`, `float64`, `bool`, `time.Duration` ;
- une **struct** regroupe des champs ; un nom qui commence par une **majuscule est exporté** (visible hors du paquet), une minuscule est privée ;
- une **slice** (`[]Result`) est un tableau dynamique, `append` y ajoute des éléments ; une **map** s'écrit `map[string]int{"web-1": 82}` ;
- `for` est la seule boucle ; `for _, u := range urls` parcourt une slice (`_` ignore l'indice) ;
- une fonction peut renvoyer **plusieurs valeurs**, typiquement `(résultat, error)` ;
- `defer` planifie un appel à la sortie de la fonction : fermeture de fichiers, de connexions, déverrouillage ;
- les pointeurs (`*http.Client`, `&http.Client{}`) existent, mais sans arithmétique.

## Les erreurs sont des valeurs

Go n'a pas d'exceptions. Une fonction qui peut échouer renvoie une `error` en dernier, et l'appelant la traite immédiatement :

```go
data, err := os.ReadFile("/etc/relay/app.conf")
if err != nil {
	return fmt.Errorf("lecture de la configuration : %w", err) // %w enveloppe l'erreur d'origine
}

if errors.Is(err, os.ErrNotExist) {
	// cas particulier : fichier absent
}
```

C'est verbeux, mais chaque chemin d'échec est **visible** dans le code. `panic` existe, réservé aux erreurs de programmation irrécupérables.

## La concurrence en deux lignes

Les vérifications ci-dessus sont séquentielles. Avec des goroutines (des fils d'exécution très légers gérés par le runtime) et un `sync.WaitGroup`, elles partent en parallèle :

```go
results := make([]Result, len(urls))
var wg sync.WaitGroup
for i, u := range urls {
	wg.Add(1)
	go func(i int, u string) {   // go lance la fonction dans une goroutine
		defer wg.Done()
		results[i] = check(client, u) // chaque goroutine écrit dans sa propre case : pas de conflit
	}(i, u)
}
wg.Wait()
```

Les **channels** (`ch := make(chan Result)`) permettent aux goroutines de communiquer. C'est ce modèle qui permet à Prometheus de scraper des milliers de cibles ou à un contrôleur Kubernetes de surveiller des milliers d'objets.

## Modules, dépendances et outils

```bash
go get github.com/prometheus/client_golang@latest   # ajoute une dépendance à go.mod et go.sum
go mod tidy                                          # ajoute les manquantes, retire les inutiles
go list -m all                                       # toutes les dépendances résolues
go fmt ./...                                         # formatage officiel, non négociable
go vet ./...                                         # détecte des erreurs probables
go test ./...                                        # lance les tests
```

`go.mod` déclare les dépendances et leurs versions, `go.sum` contient leurs **empreintes cryptographiques**. Les deux se commitent. La syntaxe `./...` signifie « ce paquet et tous les sous-paquets ».

Les tests sont dans des fichiers `*_test.go`, avec la bibliothèque standard :

```go
// main_test.go
package main

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func TestCheckHealthy(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))
	defer srv.Close()

	res := check(&http.Client{Timeout: time.Second}, srv.URL)
	if !res.Healthy || res.Status != 200 {
		t.Fatalf("attendu sain, obtenu %+v", res)
	}
}

func TestRunWithoutURL(t *testing.T) {
	if _, err := run(nil, time.Second); err == nil {
		t.Fatal("une erreur était attendue")
	}
}
```

`httptest.NewServer` démarre un vrai serveur HTTP local pour le test : aucun réseau externe nécessaire.

## Binaires statiques et cross-compilation

C'est ici que Go brille pour les Ops.

```bash
go build -o bin/healthcheck .                       # binaire pour ta plateforme
file bin/healthcheck

# Binaire statique, allégé, versionné
CGO_ENABLED=0 go build -trimpath \
  -ldflags "-s -w -X main.version=$(git describe --tags --always --dirty 2>/dev/null || echo dev)" \
  -o bin/healthcheck .

# Cross-compilation : il suffit de changer GOOS et GOARCH
for target in linux/amd64 linux/arm64 darwin/arm64 windows/amd64; do
  os=${target%/*}; arch=${target#*/}
  ext=""; [ "$os" = windows ] && ext=".exe"
  CGO_ENABLED=0 GOOS=$os GOARCH=$arch go build -trimpath -ldflags "-s -w" \
    -o "dist/healthcheck-$os-$arch$ext" .
done
ls -lh dist/
go tool dist list | head      # toutes les combinaisons supportées
```

| Option | Effet |
|---|---|
| `CGO_ENABLED=0` | Pas de code C lié : binaire statique, sans dépendance à la libc |
| `-trimpath` | Retire les chemins locaux du binaire (reproductibilité) |
| `-ldflags "-s -w"` | Retire tables de symboles et infos de débogage : binaire plus petit |
| `-ldflags "-X main.version=..."` | Injecte une valeur dans une variable string |

Le binaire statique tient dans une image minimale :

```dockerfile
FROM golang:1.22 AS build
WORKDIR /src
COPY go.mod ./
RUN go mod download
COPY . .
RUN CGO_ENABLED=0 go build -trimpath -ldflags "-s -w" -o /healthcheck .

FROM gcr.io/distroless/static-debian12:nonroot
COPY --from=build /healthcheck /healthcheck
ENTRYPOINT ["/healthcheck"]
```

> [!TIP]
> Tu verras le build multi-étapes en détail dans la piste Docker. Pour publier des binaires multiplateformes sur GitHub Releases, l'outil **GoReleaser** automatise cross-compilation, archives, sommes de contrôle et signatures.

> [!NOTE]
> Une image `distroless/static` ne contient ni shell ni gestionnaire de paquets : surface d'attaque minimale, mais pas de `docker exec ... sh` pour déboguer. On utilise alors `kubectl debug` avec un conteneur éphémère.

## À retenir

- Go domine le cloud native grâce aux binaires uniques et statiques, à la cross-compilation et à la concurrence native.
- Syntaxe à connaître : `:=`, structs, slices, maps, `for range`, majuscule = exporté, `defer`.
- Les erreurs sont des valeurs renvoyées et testées (`if err != nil`), enveloppées avec `%w`.
- `go mod init`, `go mod tidy`, `go fmt`, `go vet`, `go test ./...` ; `go.mod` et `go.sum` se commitent.
- `CGO_ENABLED=0 GOOS=... GOARCH=... go build -ldflags "-s -w -X main.version=..."` produit un binaire prêt à livrer.
